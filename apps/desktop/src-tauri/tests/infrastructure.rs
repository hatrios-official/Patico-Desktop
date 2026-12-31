use std::path::Path;

fn manifest_directory() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

#[test]
fn package_identity_is_correct() {
    assert_eq!(env!("CARGO_PKG_NAME"), "patico-desktop");
}

#[test]
fn package_version_is_correct() {
    assert_eq!(env!("CARGO_PKG_VERSION"), "0.1.0");
}

#[test]
fn package_license_is_mit() {
    assert_eq!(env!("CARGO_PKG_LICENSE"), "MIT");
}

#[test]
fn package_repository_is_official() {
    assert_eq!(
        env!("CARGO_PKG_REPOSITORY"),
        "https://github.com/hatrios-official/Patico-Desktop"
    );
}

#[test]
fn target_operating_system_is_supported() {
    assert!(matches!(std::env::consts::OS, "windows" | "linux"));
}

#[test]
fn target_architecture_is_x86_64() {
    assert_eq!(std::env::consts::ARCH, "x86_64");
    assert_eq!(usize::BITS, 64);
}

#[test]
fn target_environment_matches_platform() {
    const {
        assert!(cfg!(any(
            all(target_os = "windows", target_env = "msvc"),
            all(target_os = "linux", target_env = "gnu")
        )))
    };
}

#[test]
fn custom_protocol_feature_is_enabled() {
    const { assert!(cfg!(feature = "custom-protocol")) };
}

#[test]
fn library_exposes_runtime_entrypoint() {
    let entrypoint: fn() = patico_desktop_lib::run;
    std::hint::black_box(entrypoint);
}

#[test]
fn tauri_configuration_is_available() {
    let configuration = manifest_directory().join("tauri.conf.json");

    assert!(configuration.is_file());

    let contents =
        std::fs::read_to_string(configuration).expect("Tauri configuration must be readable");

    assert!(!contents.trim().is_empty());
}

#[test]
fn local_capability_configuration_is_available() {
    let capability = manifest_directory()
        .join("capabilities")
        .join("default.json");

    assert!(capability.is_file());

    let contents =
        std::fs::read_to_string(capability).expect("Capability configuration must be readable");

    assert!(!contents.trim().is_empty());
}

#[test]
fn production_frontend_is_available() {
    let frontend = manifest_directory()
        .join("..")
        .join("dist")
        .join("index.html");

    assert!(frontend.is_file());

    let contents = std::fs::read_to_string(frontend).expect("Production frontend must be readable");

    assert!(contents.contains("Patico Desktop"));
    assert!(contents.contains("id=\"app\""));
}
