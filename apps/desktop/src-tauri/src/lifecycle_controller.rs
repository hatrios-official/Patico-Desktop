use crate::lifecycle::{
    Lifecycle, LifecycleEvent, LifecycleState, TransitionError, TransitionOutcome,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShutdownReason {
    ConsoleInterrupt,
    OperatingSystem,
    RuntimeExit,
    InitializationFailure,
    RuntimeFailure,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct LifecycleController {
    lifecycle: Lifecycle,
    shutdown_reason: Option<ShutdownReason>,
    failure_reason: Option<ShutdownReason>,
}

impl LifecycleController {
    pub const fn new() -> Self {
        Self {
            lifecycle: Lifecycle::new(),
            shutdown_reason: None,
            failure_reason: None,
        }
    }

    pub const fn state(&self) -> LifecycleState {
        self.lifecycle.state()
    }

    pub const fn shutdown_reason(&self) -> Option<ShutdownReason> {
        self.shutdown_reason
    }

    pub const fn failure_reason(&self) -> Option<ShutdownReason> {
        self.failure_reason
    }

    pub const fn is_running(&self) -> bool {
        self.lifecycle.is_running()
    }

    pub const fn is_terminal(&self) -> bool {
        self.lifecycle.is_terminal()
    }

    pub fn initialize(&mut self) -> Result<TransitionOutcome, TransitionError> {
        self.lifecycle.transition(LifecycleEvent::Initialize)
    }

    pub fn mark_ready(&mut self) -> Result<TransitionOutcome, TransitionError> {
        self.lifecycle.transition(LifecycleEvent::Ready)
    }

    pub fn request_shutdown(
        &mut self,
        reason: ShutdownReason,
    ) -> Result<TransitionOutcome, TransitionError> {
        let outcome = self.lifecycle.transition(LifecycleEvent::RequestStop)?;

        if outcome == TransitionOutcome::Changed {
            self.shutdown_reason = Some(reason);
        }

        Ok(outcome)
    }

    pub fn complete_shutdown(&mut self) -> Result<TransitionOutcome, TransitionError> {
        self.lifecycle.transition(LifecycleEvent::CompleteStop)
    }

    pub fn fail(&mut self, reason: ShutdownReason) -> Result<TransitionOutcome, TransitionError> {
        let outcome = self.lifecycle.transition(LifecycleEvent::Fail)?;

        if outcome == TransitionOutcome::Changed {
            self.failure_reason = Some(reason);
        }

        Ok(outcome)
    }
}
