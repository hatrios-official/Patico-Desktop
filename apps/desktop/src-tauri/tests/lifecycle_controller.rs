use patico_desktop_lib::lifecycle::{LifecycleState as S, TransitionOutcome as O};
use patico_desktop_lib::lifecycle_controller::{
    LifecycleController as Controller, ShutdownReason as R,
};

fn running() -> Controller {
    let mut controller = Controller::new();
    controller.initialize().unwrap();
    controller.mark_ready().unwrap();
    controller
}

#[test]
fn initial_state() {
    let controller = Controller::new();
    assert_eq!(controller.state(), S::Created);
    assert_eq!(controller.shutdown_reason(), None);
    assert_eq!(controller.failure_reason(), None);
}

#[test]
fn default_matches_constructor() {
    assert_eq!(Controller::default(), Controller::new());
}

#[test]
fn initialization_changes_state() {
    let mut controller = Controller::new();
    assert_eq!(controller.initialize(), Ok(O::Changed));
    assert_eq!(controller.state(), S::Initializing);
}

#[test]
fn ready_changes_state() {
    let controller = running();
    assert_eq!(controller.state(), S::Running);
    assert!(controller.is_running());
}

#[test]
fn ready_before_initialization_is_rejected() {
    let mut controller = Controller::new();
    assert!(controller.mark_ready().is_err());
    assert_eq!(controller.state(), S::Created);
}

#[test]
fn repeated_initialization_is_rejected() {
    let mut controller = running();
    assert!(controller.initialize().is_err());
    assert_eq!(controller.state(), S::Running);
}

#[test]
fn console_interrupt_requests_shutdown() {
    let mut controller = running();
    assert_eq!(
        controller.request_shutdown(R::ConsoleInterrupt),
        Ok(O::Changed)
    );
    assert_eq!(controller.state(), S::Stopping);
    assert_eq!(controller.shutdown_reason(), Some(R::ConsoleInterrupt));
}

#[test]
fn operating_system_requests_shutdown() {
    let mut controller = running();
    controller.request_shutdown(R::OperatingSystem).unwrap();
    assert_eq!(controller.state(), S::Stopping);
    assert_eq!(controller.shutdown_reason(), Some(R::OperatingSystem));
}

#[test]
fn runtime_exit_requests_shutdown() {
    let mut controller = running();
    controller.request_shutdown(R::RuntimeExit).unwrap();
    assert_eq!(controller.state(), S::Stopping);
    assert_eq!(controller.shutdown_reason(), Some(R::RuntimeExit));
}

#[test]
fn first_shutdown_reason_is_preserved() {
    let mut controller = running();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert_eq!(
        controller.request_shutdown(R::OperatingSystem),
        Ok(O::Unchanged)
    );

    assert_eq!(controller.shutdown_reason(), Some(R::ConsoleInterrupt));
}

#[test]
fn repeated_shutdown_requests_are_idempotent() {
    let mut controller = running();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();

    for _ in 0..10_000 {
        assert_eq!(
            controller.request_shutdown(R::ConsoleInterrupt),
            Ok(O::Unchanged)
        );
    }

    assert_eq!(controller.state(), S::Stopping);
}

#[test]
fn shutdown_can_precede_initialization() {
    let mut controller = Controller::new();
    controller.request_shutdown(R::OperatingSystem).unwrap();
    assert_eq!(controller.state(), S::Stopping);
    assert!(controller.initialize().is_err());
}

#[test]
fn shutdown_can_interrupt_initialization() {
    let mut controller = Controller::new();
    controller.initialize().unwrap();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();
    assert!(controller.mark_ready().is_err());
    assert_eq!(controller.state(), S::Stopping);
}

#[test]
fn shutdown_completion_is_terminal() {
    let mut controller = running();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();
    assert_eq!(controller.complete_shutdown(), Ok(O::Changed));
    assert_eq!(controller.state(), S::Stopped);
    assert!(controller.is_terminal());
    assert!(!controller.is_running());
}

#[test]
fn premature_completion_is_rejected() {
    let mut controller = running();
    assert!(controller.complete_shutdown().is_err());
    assert_eq!(controller.state(), S::Running);
    assert_eq!(controller.shutdown_reason(), None);
}

#[test]
fn repeated_completion_is_idempotent() {
    let mut controller = running();
    controller.request_shutdown(R::RuntimeExit).unwrap();
    controller.complete_shutdown().unwrap();

    assert_eq!(controller.complete_shutdown(), Ok(O::Unchanged));
}

#[test]
fn stopped_controller_cannot_restart() {
    let mut controller = running();
    controller.request_shutdown(R::RuntimeExit).unwrap();
    controller.complete_shutdown().unwrap();

    assert!(controller.initialize().is_err());
    assert!(controller.mark_ready().is_err());
    assert_eq!(controller.state(), S::Stopped);
}

#[test]
fn initialization_failure_is_terminal() {
    let mut controller = Controller::new();
    controller.initialize().unwrap();

    assert_eq!(controller.fail(R::InitializationFailure), Ok(O::Changed));

    assert_eq!(controller.state(), S::Failed);
    assert_eq!(controller.failure_reason(), Some(R::InitializationFailure));
    assert!(controller.is_terminal());
}

#[test]
fn runtime_failure_is_terminal() {
    let mut controller = running();
    controller.fail(R::RuntimeFailure).unwrap();
    assert_eq!(controller.state(), S::Failed);
    assert!(!controller.is_running());
}

#[test]
fn first_failure_reason_is_preserved() {
    let mut controller = running();
    controller.fail(R::RuntimeFailure).unwrap();

    assert_eq!(controller.fail(R::InitializationFailure), Ok(O::Unchanged));

    assert_eq!(controller.failure_reason(), Some(R::RuntimeFailure));
}

#[test]
fn failure_preserves_original_shutdown_reason() {
    let mut controller = running();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();
    controller.fail(R::RuntimeFailure).unwrap();

    assert_eq!(controller.shutdown_reason(), Some(R::ConsoleInterrupt));
    assert_eq!(controller.failure_reason(), Some(R::RuntimeFailure));
    assert_eq!(controller.state(), S::Failed);
}

#[test]
fn failed_controller_cannot_restart() {
    let mut controller = running();
    controller.fail(R::RuntimeFailure).unwrap();

    assert!(controller.initialize().is_err());
    assert!(controller.mark_ready().is_err());
    assert!(controller.complete_shutdown().is_err());
    assert_eq!(controller.state(), S::Failed);
}

#[test]
fn shutdown_after_failure_does_not_change_reason() {
    let mut controller = running();
    controller.fail(R::RuntimeFailure).unwrap();

    assert_eq!(
        controller.request_shutdown(R::OperatingSystem),
        Ok(O::Unchanged)
    );

    assert_eq!(controller.shutdown_reason(), None);
    assert_eq!(controller.failure_reason(), Some(R::RuntimeFailure));
}

#[test]
fn failure_after_successful_shutdown_is_rejected() {
    let mut controller = running();
    controller.request_shutdown(R::RuntimeExit).unwrap();
    controller.complete_shutdown().unwrap();

    assert!(controller.fail(R::RuntimeFailure).is_err());
    assert_eq!(controller.failure_reason(), None);
    assert_eq!(controller.state(), S::Stopped);
}

#[test]
fn controllers_are_independent() {
    let mut first = running();
    let second = running();

    first.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert_eq!(first.state(), S::Stopping);
    assert_eq!(second.state(), S::Running);
    assert_eq!(second.shutdown_reason(), None);
}
