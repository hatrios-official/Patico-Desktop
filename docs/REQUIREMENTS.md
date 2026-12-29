# Patico Desktop - Functional Requirements

Version: 0.1.0

## RF-001 - Automatic startup

The application must start its simulation automatically.

No start button is required.

## RF-002 - Autonomous operation

Characters must behave autonomously without requiring
user interaction.

## RF-003 - Transparent desktop

The native desktop application must not render
an opaque background.

The real desktop and application windows must remain visible.

## RF-004 - Input pass-through

The desktop overlay must not interfere with normal mouse,
keyboard or application interaction.

## RF-005 - Native window awareness

Characters must react to real desktop window geometry
where supported by the operating system.

## RF-006 - Window movement

Characters must react to window movement, resizing,
opening, closing and minimization.

## RF-007 - Natural arrival

Characters must gradually enter from screen boundaries.

Characters must not appear abruptly at arbitrary positions.

## RF-008 - Natural departure

Characters must gradually leave through screen boundaries.

## RF-009 - Terrestrial movement

Humans and other non-flying characters must walk or run
along the lower desktop area.

They may observe and react to application windows.

## RF-010 - Flight restrictions

Only ducks and geese may fly.

Other characters must remain terrestrial regardless of
their visual design.

## RF-011 - Bird movement

Ducks and geese must support walking, wing flapping,
takeoff, flight and landing.

## RF-012 - Wind

The environment must include dynamic wind.

Wind may influence birds, leaves and particles.

## RF-013 - Falling leaves

Leaves must move naturally according to gravity,
wind and environmental variation.

## RF-014 - Particles

Environmental particles must have bounded lifetimes
and must not accumulate indefinitely.

## RF-015 - Pixel art

Characters must use original or legally licensed
high-quality pixel-art sprites.

Pixel edges must remain sharp.

## RF-016 - Animation

Character animation must use distinct sprite frames,
with natural movement and state transitions.

## RF-017 - Movement responsiveness

Movement must be fluid, responsive and sufficiently fast.

Final speed values require visual validation.

## RF-018 - Minimal interface

The application must not include pause, continue,
restart or start controls in its normal presentation.

## RF-019 - Desktop lifecycle

The Windows executable must initialize immediately.

The intended manual termination mechanism is Ctrl+C
from its associated console.

Operating system termination and shutdown remain supported.

## RF-020 - Mobile browser lifecycle

The GitHub Pages application must start automatically
when opened.

It must resume appropriately when the page becomes visible.

Browser background execution is subject to browser
and operating system restrictions.

## RF-021 - Mobile platform restrictions

A web page cannot overlay unrelated applications.

Android native overlays require a separate implementation
and explicit operating system permissions.

iOS does not provide unrestricted cross-application overlays.

## RF-022 - Offline desktop operation

The native desktop application must operate without
an internet connection after installation.

## RF-023 - Local resources

Production graphical assets must be included in
the application distribution.

## RF-024 - Collections

The initial character catalog must contain nine collections
and 27 character variants.

## RF-025 - Privacy

The application must not inspect private document contents,
record keystrokes or transmit user activity.

## RF-026 - Resource management

Characters, particles and graphical resources must be
released when no longer required.

## RF-027 - Display adaptation

The desktop application must account for monitor geometry,
display scaling and available desktop work areas.

## RF-028 - Responsive web presentation

The browser version must adapt to mobile and desktop
viewport dimensions.

## RF-029 - Distribution

The desktop executable must be distributed through
GitHub Releases.

The browser version must be published through GitHub Pages.

## RF-030 - No mandatory remote services

Normal application operation must not require
authentication, a paid API or a remote backend.
