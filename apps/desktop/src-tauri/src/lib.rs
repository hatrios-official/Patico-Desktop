pub mod geometry;
pub mod lifecycle;
pub mod lifecycle_controller;
pub mod resource_coordinator;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

fn reconcile(app: &tauri::AppHandle) -> tauri::Result<()> {
    let main = app.get_webview_window("main").expect("main overlay");
    let mut monitors = main.available_monitors()?;
    monitors.sort_by_key(|m| (m.position().x, m.position().y));
    for (i, monitor) in monitors.iter().enumerate() {
        let label = if i == 0 {
            "main".to_owned()
        } else {
            format!("overlay-{i}")
        };
        let window = match app.get_webview_window(&label) {
            Some(w) => w,
            None => WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
                .transparent(true)
                .decorations(false)
                .always_on_top(true)
                .resizable(false)
                .skip_taskbar(true)
                .shadow(false)
                .visible(false)
                .focused(false)
                .build()?,
        };
        window.set_ignore_cursor_events(true)?;
        if window.outer_position()? != *monitor.position() {
            window.set_position(*monitor.position())?;
        }
        if window.inner_size()? != *monitor.size() {
            window.set_size(*monitor.size())?;
        }
        if !window.is_visible()? {
            window.show()?;
        }
    }
    for (label, window) in app.webview_windows() {
        if let Some(index) = label
            .strip_prefix("overlay-")
            .and_then(|v| v.parse::<usize>().ok())
            && index >= monitors.len()
        {
            window.destroy()?;
        }
    }
    Ok(())
}
#[tauri::command]
async fn sync_overlays(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only main may reconcile overlays".into());
    }
    let app = window.app_handle().clone();
    let handle = app.clone();
    let (sender, receiver) = std::sync::mpsc::channel();

    app.run_on_main_thread(move || {
        let result = reconcile(&handle).map_err(|error| error.to_string());
        let _ = sender.send(result);
    })
    .map_err(|error| error.to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        receiver.recv().map_err(|error| error.to_string())?
    })
    .await
    .map_err(|error| error.to_string())?
}

// Read-only Win32 geometry, in desktop physical coordinates, front to back.
#[cfg(target_os = "windows")]
mod window_inventory {
    use std::ffi::c_void;
    type Hwnd = *mut c_void;
    pub type Entry = (String, i32, i32, i32, i32, bool);
    #[repr(C)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn EnumWindows(callback: unsafe extern "system" fn(Hwnd, isize) -> i32, data: isize)
        -> i32;
        fn IsWindowVisible(hwnd: Hwnd) -> i32;
        fn IsIconic(hwnd: Hwnd) -> i32;
        fn GetWindowRect(hwnd: Hwnd, rect: *mut Rect) -> i32;
        fn GetWindowThreadProcessId(hwnd: Hwnd, pid: *mut u32) -> u32;
        fn GetForegroundWindow() -> Hwnd;
        fn GetShellWindow() -> Hwnd;
        fn GetClassNameW(hwnd: Hwnd, name: *mut u16, count: i32) -> i32;
    }
    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmGetWindowAttribute(hwnd: Hwnd, attribute: u32, value: *mut c_void, size: u32) -> i32;
    }
    unsafe extern "system" fn visit(hwnd: Hwnd, data: isize) -> i32 {
        unsafe {
            let rows = &mut *(data as *mut Vec<Entry>);
            if rows.len() >= 512 {
                return 1;
            }
            if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 || hwnd == GetShellWindow() {
                return 1;
            }
            let mut pid = 0;
            if GetWindowThreadProcessId(hwnd, &mut pid) == 0 || pid == std::process::id() {
                return 1;
            }
            let mut name = [0u16; 128];
            let n = GetClassNameW(hwnd, name.as_mut_ptr(), 128);
            if n > 0
                && matches!(
                    String::from_utf16_lossy(&name[..n as usize]).as_str(),
                    "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "Progman" | "WorkerW"
                )
            {
                return 1;
            }
            let mut cloaked = 0u32;
            if DwmGetWindowAttribute(hwnd, 14, (&mut cloaked as *mut u32).cast(), 4) >= 0
                && cloaked != 0
            {
                return 1;
            }
            let mut rect = Rect {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            if DwmGetWindowAttribute(
                hwnd,
                9,
                (&mut rect as *mut Rect).cast(),
                std::mem::size_of::<Rect>() as u32,
            ) < 0
                && GetWindowRect(hwnd, &mut rect) == 0
            {
                return 1;
            }
            let Some(w) = rect.right.checked_sub(rect.left) else {
                return 1;
            };
            let Some(h) = rect.bottom.checked_sub(rect.top) else {
                return 1;
            };
            if w <= 0 || h <= 0 {
                return 1;
            }
            rows.push((
                format!("{:x}:{}", hwnd as usize, pid),
                rect.left,
                rect.top,
                w,
                h,
                hwnd == GetForegroundWindow(),
            ));
            1
        }
    }
    pub fn read() -> Result<Vec<Entry>, String> {
        let mut rows = Vec::new();
        if unsafe { EnumWindows(visit, (&mut rows as *mut Vec<Entry>) as isize) } == 0 {
            return Err("Window enumeration failed".into());
        }
        Ok(rows)
    }
}
#[tauri::command]
async fn read_desktop_windows(
    window: tauri::WebviewWindow,
) -> Result<Vec<(String, i32, i32, i32, i32, bool)>, String> {
    if window.label() != "main" {
        return Err("Only main may enumerate windows".into());
    }
    #[cfg(target_os = "windows")]
    {
        window_inventory::read()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

// Keep ordinary desktop overlays in the topmost band without taking focus.
// The native recovery loop is independent of WebView animation throttling.
#[cfg(target_os = "windows")]
fn start_overlay_recovery(app: tauri::AppHandle) {
    use std::{ffi::c_void, time::Duration};
    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowPos(
            hwnd: *mut c_void,
            after: *mut c_void,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> i32;
    }
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_NOOWNERZORDER: u32 = 0x0200;
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let handle = app.clone();
            let (done, wait) = std::sync::mpsc::sync_channel(1);
            if app
                .run_on_main_thread(move || {
                    for (label, window) in handle.webview_windows() {
                        if label != "main" && !label.starts_with("overlay-") {
                            continue;
                        }
                        if !matches!(window.is_visible(), Ok(true)) {
                            continue;
                        }
                        let stale = POINTER_HEARTBEAT
                            .lock()
                            .map(|last| {
                                last.is_none_or(|t| t.elapsed() > Duration::from_millis(500))
                            })
                            .unwrap_or(true);
                        if stale {
                            let _ = window.set_ignore_cursor_events(true);
                        }
                        if let Ok(hwnd) = window.hwnd() {
                            let result = unsafe {
                                SetWindowPos(
                                    hwnd.0,
                                    -1isize as *mut c_void,
                                    0,
                                    0,
                                    0,
                                    0,
                                    SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                                )
                            };
                            if result == 0 {
                                eprintln!(
                                    "[Patico] Overlay recovery: {}",
                                    std::io::Error::last_os_error()
                                );
                            }
                        }
                    }
                    let _ = done.send(());
                })
                .is_err()
            {
                break;
            }
            // Never accumulate recovery callbacks if the UI thread is blocked.
            if wait.recv().is_err() {
                break;
            }
        }
    });
}

// Selective pointer capture is controlled exclusively by the simulation leader.
#[cfg(target_os = "windows")]
static POINTER_HEARTBEAT: std::sync::Mutex<Option<std::time::Instant>> =
    std::sync::Mutex::new(None);

#[tauri::command]
async fn poll_desktop_pointer(
    window: tauri::WebviewWindow,
    capture: Option<String>,
) -> Result<Option<(i32, i32, bool)>, String> {
    if window.label() != "main" {
        return Err("Only main may control pointer capture".into());
    }
    #[cfg(target_os = "windows")]
    {
        #[repr(C)]
        struct Point {
            x: i32,
            y: i32,
        }
        #[link(name = "user32")]
        unsafe extern "system" {
            fn GetCursorPos(point: *mut Point) -> i32;
            fn GetAsyncKeyState(key: i32) -> i16;
        }
        let mut point = Point { x: 0, y: 0 };
        let valid = unsafe { GetCursorPos(&mut point) } != 0;
        *POINTER_HEARTBEAT.lock().map_err(|e| e.to_string())? = Some(std::time::Instant::now());
        for (label, overlay) in window.app_handle().webview_windows() {
            if label == "main" || label.starts_with("overlay-") {
                overlay
                    .set_ignore_cursor_events(!valid || capture.as_deref() != Some(label.as_str()))
                    .map_err(|e| e.to_string())?;
            }
        }
        if !valid {
            return Ok(None);
        }
        Ok(Some((point.x, point.y, unsafe { GetAsyncKeyState(1) } < 0)))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = capture;
        Ok(None)
    }
}

#[tauri::command]
fn exit_patico(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only main may exit Patico".into());
    }
    window.app_handle().exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            sync_overlays,
            read_desktop_windows,
            poll_desktop_pointer,
            exit_patico
        ])
        .setup(|app| {
            reconcile(app.handle())?;
            #[cfg(target_os = "windows")]
            start_overlay_recovery(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Patico Desktop runtime failed");
}
