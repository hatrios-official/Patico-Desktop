#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LifecycleState {
    Created,
    Initializing,
    Running,
    Stopping,
    Stopped,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LifecycleEvent {
    Initialize,
    Ready,
    RequestStop,
    CompleteStop,
    Fail,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransitionOutcome {
    Changed,
    Unchanged,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TransitionError {
    pub state: LifecycleState,
    pub event: LifecycleEvent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Lifecycle {
    state: LifecycleState,
}

impl Default for Lifecycle {
    fn default() -> Self {
        Self::new()
    }
}

impl Lifecycle {
    pub const fn new() -> Self {
        Self {
            state: LifecycleState::Created,
        }
    }

    pub const fn state(&self) -> LifecycleState {
        self.state
    }

    pub const fn is_running(&self) -> bool {
        matches!(self.state, LifecycleState::Running)
    }

    pub const fn is_terminal(&self) -> bool {
        matches!(self.state, LifecycleState::Stopped | LifecycleState::Failed)
    }

    pub fn transition(
        &mut self,
        event: LifecycleEvent,
    ) -> Result<TransitionOutcome, TransitionError> {
        use LifecycleEvent as E;
        use LifecycleState as S;

        let next = match (self.state, event) {
            (S::Created, E::Initialize) => S::Initializing,
            (S::Initializing, E::Ready) => S::Running,

            (S::Created | S::Initializing | S::Running, E::RequestStop) => S::Stopping,

            (S::Stopping, E::CompleteStop) => S::Stopped,

            (S::Created | S::Initializing | S::Running | S::Stopping, E::Fail) => S::Failed,

            (S::Stopping | S::Stopped | S::Failed, E::RequestStop) => {
                return Ok(TransitionOutcome::Unchanged);
            }

            (S::Stopped, E::CompleteStop) | (S::Failed, E::Fail) => {
                return Ok(TransitionOutcome::Unchanged);
            }

            _ => {
                return Err(TransitionError {
                    state: self.state,
                    event,
                });
            }
        };

        self.state = next;
        Ok(TransitionOutcome::Changed)
    }
}
