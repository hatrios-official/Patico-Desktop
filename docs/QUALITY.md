# Patico Desktop - Quality Standards

Version: 0.1.0
Status: Preliminary engineering specification

## RNF-001 - Rendering performance

Target 60 FPS under normal supported conditions.

Support adaptive rendering up to 120 FPS when the display
refresh rate and available resources permit.

Rendering frequency must not determine simulation speed.

## RNF-002 - Physics consistency

Use a fixed simulation timestep targeting 60 Hz.

Limit accumulated simulation time after interruptions.

Prevent unbounded catch-up processing.

## RNF-003 - Sprite animation

Target 16-24 animation frames per second.

Use distinct sprite frames and nearest-neighbor filtering.

Animation timing must remain independent of rendering FPS.

## RNF-004 - CPU utilization

Preliminary target: no more than 3 percent average
system-wide CPU utilization attributable to the application
under the reference workload.

Measure native and WebView child processes together.

Final thresholds require hardware benchmarking.

## RNF-005 - Memory utilization

Preliminary target: no more than 150 MB of combined
private working-set memory under the reference workload.

Include relevant native and WebView child processes.

Measure startup, steady state and extended execution.

Final thresholds require hardware benchmarking.

## RNF-006 - GPU utilization

Use hardware-accelerated rendering where available.

Avoid unnecessary texture uploads, draw calls and
per-frame graphical resource allocation.

Provide adaptive workload reduction when required.

## RNF-007 - Resource lifecycle

Reuse graphical resources where appropriate.

Release unused textures, listeners, timers and entities.

Bound the number of active characters and particles.

Prevent unbounded memory growth.

## RNF-008 - Desktop transparency

Native desktop mode must not render an opaque background.

Only characters, shadows and environmental effects
may produce visible graphical content.

## RNF-009 - Input isolation

The native overlay must not intercept normal desktop input.

The application must not steal keyboard focus.

Underlying applications must remain fully usable.

## RNF-010 - Window awareness

Prefer event-driven native window notifications.

Use bounded polling only when required.

Do not inspect private window contents.

Do not enumerate browser tabs through unauthorized methods.

## RNF-011 - Display compatibility

Support display scaling and monitor geometry.

Handle resolution changes and desktop work-area changes.

Validate multiple monitors and mixed DPI configurations.

## RNF-012 - Autonomous lifecycle

Initialize automatically without a start control.

Support controlled termination through the associated
console and operating system lifecycle events.

Release native resources during shutdown.

## RNF-013 - Offline operation

Desktop operation must not require internet access.

Production graphical resources must be packaged locally.

The web application must not require a remote API.

## RNF-014 - Security

Normal operation must not require administrator privileges.

Apply least privilege to native capabilities.

Do not expose arbitrary shell execution to the frontend.

Validate all native command arguments.

## RNF-015 - Privacy

No mandatory telemetry.

No keystroke recording.

No private document inspection.

No screen capture requirement.

No transmission of desktop activity.

## RNF-016 - Dependency integrity

Maintain npm and Cargo dependency lockfiles.

Review third-party dependency licenses.

Review security audit findings before releases.

Avoid unnecessary runtime dependencies.

## RNF-017 - Automated testing

Maintain unit, integration, end-to-end and performance tests.

Cover character capabilities, physics, animation,
resource lifecycle and platform boundaries.

## RNF-018 - Flight restrictions

Only eligible ducks and geese may enter aerial states.

Humans and other terrestrial characters must never
enter takeoff, flight or landing states.

## RNF-019 - Mobile lifecycle

Handle browser visibility changes safely.

Resume without uncontrolled simulation catch-up.

Do not promise unrestricted background execution
or cross-application overlays in browser mode.

## RNF-020 - Long-running stability

Test continuous execution for at least 60 minutes
during development and 8 hours before stable releases.

Monitor memory, CPU, GPU, active entities and errors.

## Reference workload

Initial benchmark configuration:

- One 1920x1080 display.
- 60 Hz refresh rate.
- 12 active characters.
- Up to 128 environmental particles.
- Hardware acceleration enabled.
- Release build.
- Normal desktop activity.
- Five-minute warm-up.
- Ten-minute steady-state measurement.

Record operating system, hardware, display scaling,
process tree and measurement methodology.

The reference workload is a preliminary test configuration,
not a permanent character or particle limit.

## Release acceptance

- Successful TypeScript type checking.
- Successful Rust compilation.
- Successful production builds.
- Automated tests passing.
- Native transparency verified visually.
- Input pass-through verified manually.
- Character flight restrictions verified.
- Resource lifecycle verified.
- Browser compatibility verified.
- No unresolved critical security findings.
- Documented performance measurements.
