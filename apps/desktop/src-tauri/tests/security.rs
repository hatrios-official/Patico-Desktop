const CONFIG: &str = include_str!("../tauri.conf.json");
const CAPABILITY: &str = include_str!("../capabilities/default.json");
const MANIFEST: &str = include_str!("../Cargo.toml");

fn compact(source: &str) -> String {
    source
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect()
}

fn config_value(key: &str) -> String {
    let anchor = format!("\"{key}\"");
    let (_, remainder) = CONFIG
        .split_once(&anchor)
        .expect("Configuration key missing");

    let (_, value) = remainder
        .split_once(':')
        .expect("Configuration value missing");

    let value = value.trim_start();

    assert!(
        value.starts_with('"'),
        "Expected string configuration value"
    );

    value[1..]
        .split_once('"')
        .expect("Unterminated configuration string")
        .0
        .to_owned()
}

fn directive<'a>(policy: &'a str, name: &str) -> &'a str {
    policy
        .split(';')
        .map(str::trim)
        .find_map(|entry| {
            let (key, value) = entry.split_once(' ')?;
            (key == name).then_some(value.trim())
        })
        .expect("Required CSP directive missing")
}

#[test]
fn production_csp_denies_default_sources() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "default-src"), "'none'");
}

#[test]
fn production_scripts_are_local_only() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "script-src"), "'self'");
    assert!(!policy.contains("'unsafe-eval'"));
}

#[test]
fn production_styles_have_bounded_sources() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "style-src"), "'self' 'unsafe-inline'");
}

#[test]
fn production_images_and_fonts_are_restricted() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "img-src"), "'self' data:");
    assert_eq!(directive(&policy, "font-src"), "'self'");
}

#[test]
fn production_connections_are_local_ipc_only() {
    let policy = config_value("csp");

    assert_eq!(
        directive(&policy, "connect-src"),
        "'self' ipc: http://ipc.localhost"
    );
}

#[test]
fn production_policy_blocks_embedded_objects() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "object-src"), "'none'");
}

#[test]
fn production_policy_blocks_base_uri_changes() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "base-uri"), "'none'");
}

#[test]
fn production_policy_blocks_form_submissions() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "form-action"), "'none'");
}

#[test]
fn production_policy_blocks_frames() {
    let policy = config_value("csp");

    assert_eq!(directive(&policy, "frame-src"), "'none'");
}

#[test]
fn development_websocket_is_isolated() {
    let production = config_value("csp");
    let development = config_value("devCsp");

    assert!(!production.contains("ws://"));

    assert_eq!(
        directive(&development, "connect-src"),
        "'self' ipc: http://ipc.localhost ws://127.0.0.1:18602"
    );
}

#[test]
fn development_preserves_other_security_directives() {
    let production = config_value("csp");
    let development = config_value("devCsp");

    for name in [
        "default-src",
        "script-src",
        "style-src",
        "img-src",
        "font-src",
        "object-src",
        "base-uri",
        "form-action",
        "frame-src",
    ] {
        assert_eq!(
            directive(&production, name),
            directive(&development, name),
            "Unexpected development policy difference: {name}"
        );
    }
}

#[test]
fn global_tauri_api_is_disabled() {
    assert!(compact(CONFIG).contains("\"withGlobalTauri\":false"));
}

#[test]
fn only_desktop_capability_is_enabled() {
    assert!(compact(CONFIG).contains("\"capabilities\":[\"desktop-main\"]"));
}

#[test]
fn capability_is_local_and_window_scoped() {
    let capability = compact(CAPABILITY);

    assert!(capability.contains("\"identifier\":\"desktop-main\""));
    assert!(capability.contains("\"local\":true"));
    assert!(capability.contains("\"windows\":[\"main\",\"overlay-*\"]"));
    assert!(!capability.contains("\"remote\":"));
}

#[test]
fn capability_grants_only_native_geometry_read_permissions() {
    let capability = compact(CAPABILITY);

    assert!(capability.contains(concat!(
        "\"permissions\":[",
        "\"core:window:allow-inner-size\",",
        "\"core:window:allow-scale-factor\",",
        "\"core:window:allow-available-monitors\"]"
    )));
}

#[test]
fn native_manifest_has_no_privileged_plugins() {
    let manifest = MANIFEST.to_ascii_lowercase();

    for forbidden in [
        "tauri-plugin-shell",
        "tauri-plugin-fs",
        "tauri-plugin-http",
        "tauri-plugin-process",
        "tauri-plugin-updater",
        "tauri-plugin-global-shortcut",
    ] {
        assert!(
            !manifest.contains(forbidden),
            "Unexpected privileged dependency: {forbidden}"
        );
    }
}

#[test]
fn custom_protocol_feature_is_mapped() {
    assert!(compact(MANIFEST).contains("custom-protocol=[\"tauri/custom-protocol\"]"));
}

#[test]
fn production_frontend_uses_packaged_resources() {
    assert_eq!(config_value("frontendDist"), "../dist");
}

#[test]
fn development_url_uses_reserved_local_port() {
    assert_eq!(config_value("devUrl"), "http://127.0.0.1:18602");
}

#[test]
fn native_identity_is_stable() {
    assert_eq!(config_value("productName"), "Patico Desktop");

    assert_eq!(config_value("identifier"), "com.hatrios.paticodesktop");
}
