# Patico Desktop - Architecture

Version: 0.1.0
Status: Initial development

## 1. Purpose

Patico Desktop is an autonomous pixel-art desktop companion
application designed for computers and mobile devices.

The application must operate locally without requiring
a remote backend or paid services.

## 2. Repository

Official repository:

https://github.com/hatrios-official/Patico-Desktop

The project uses a single modular monorepo.

Independent nested Git repositories are not permitted.

## 3. Technology

- TypeScript
- Vite
- PixiJS
- Tauri
- Rust
- Windows native APIs
- npm Workspaces
- Vitest
- Playwright
- GitHub Actions
- GitHub Pages
- GitHub Releases

## 4. Applications

### apps/desktop

Native desktop application.

Responsibilities:

- Transparent overlay.
- Native window discovery.
- Monitor geometry.
- Desktop work area.
- Window geometry.
- Input pass-through.
- Process lifecycle.
- Native platform integration.

### apps/web

Static browser application.

Responsibilities:

- Shared graphical engine.
- Mobile browser compatibility.
- Responsive viewport.
- Automatic initialization.
- Local asset loading.
- GitHub Pages deployment.

The browser application must not claim access to operating
system windows or other applications.

## 5. Shared packages

### engine

Application lifecycle, simulation loop, clock and coordination.

### renderer

Pixel-art rendering, layers, textures and viewport management.

### characters

Character definitions, collections and capabilities.

### animation

Sprite frames, animation states and transitions.

### behavior

Autonomous decisions, spawning, exploration and departure.

### physics

Movement, gravity, collisions, flight and landing.

### atmosphere

Wind, falling leaves and environmental particles.

### platform

Platform contracts and native or browser adapters.

## 6. Dependency boundaries

- Shared packages must not directly depend on native OS APIs.
- Platform-specific capabilities require explicit adapters.
- Rendering must not control autonomous character decisions.
- Physics must remain independent of graphical frame rate.
- Character definitions must declare movement capabilities.
- Native and web applications must reuse the shared engine.

## 7. Assets

All production assets must be original or legally licensed.

Assets must be local and versioned.

No mandatory runtime CDN dependencies.

## 8. Distribution

Desktop:

- Native Windows executable.
- GitHub Releases.

Web and mobile browser:

- Static GitHub Pages deployment.
- No mandatory backend.

Other native platforms require separate capability validation.

## 9. Security

- Least privilege.
- No administrative privileges during normal operation.
- No remote command execution.
- No collection of private window contents.
- No keyboard recording.
- No screen capture requirement.
- No mandatory telemetry.

## 10. Development

- Feature branches.
- Reproducible dependency lockfiles.
- Automated tests.
- Explicit platform validation.
- No generated binaries committed to source control.
