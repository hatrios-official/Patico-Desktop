use std::sync::{Arc, Mutex, MutexGuard};

use crate::lifecycle::{LifecycleState, TransitionError, TransitionOutcome};
use crate::lifecycle_controller::{LifecycleController, ShutdownReason};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResourceError {
    NotRunning,
    ResourcesActive,
    CounterOverflow,
    Poisoned,
    Transition(TransitionError),
}

impl From<TransitionError> for ResourceError {
    fn from(error: TransitionError) -> Self {
        Self::Transition(error)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResourceSnapshot {
    pub state: LifecycleState,
    pub active_resources: usize,
    pub shutdown_reason: Option<ShutdownReason>,
}

#[derive(Debug, Default)]
struct SharedState {
    controller: LifecycleController,
    active_resources: usize,
}

#[derive(Debug, Clone, Default)]
pub struct ResourceCoordinator {
    shared: Arc<Mutex<SharedState>>,
}

#[derive(Debug)]
pub struct ResourceLease {
    shared: Arc<Mutex<SharedState>>,
}

impl ResourceCoordinator {
    pub fn new() -> Self {
        Self::default()
    }

    fn lock(&self) -> Result<MutexGuard<'_, SharedState>, ResourceError> {
        self.shared.lock().map_err(|_| ResourceError::Poisoned)
    }

    pub fn initialize(&self) -> Result<TransitionOutcome, ResourceError> {
        Ok(self.lock()?.controller.initialize()?)
    }

    pub fn mark_ready(&self) -> Result<TransitionOutcome, ResourceError> {
        Ok(self.lock()?.controller.mark_ready()?)
    }

    pub fn snapshot(&self) -> Result<ResourceSnapshot, ResourceError> {
        let shared = self.lock()?;

        Ok(ResourceSnapshot {
            state: shared.controller.state(),
            active_resources: shared.active_resources,
            shutdown_reason: shared.controller.shutdown_reason(),
        })
    }

    pub fn acquire(&self) -> Result<ResourceLease, ResourceError> {
        let mut shared = self.lock()?;

        if !shared.controller.is_running() {
            return Err(ResourceError::NotRunning);
        }

        shared.active_resources = shared
            .active_resources
            .checked_add(1)
            .ok_or(ResourceError::CounterOverflow)?;

        Ok(ResourceLease {
            shared: Arc::clone(&self.shared),
        })
    }

    pub fn request_shutdown(
        &self,
        reason: ShutdownReason,
    ) -> Result<TransitionOutcome, ResourceError> {
        Ok(self.lock()?.controller.request_shutdown(reason)?)
    }

    pub fn complete_shutdown(&self) -> Result<TransitionOutcome, ResourceError> {
        let mut shared = self.lock()?;

        if shared.active_resources != 0 {
            return Err(ResourceError::ResourcesActive);
        }

        Ok(shared.controller.complete_shutdown()?)
    }
}

impl Drop for ResourceLease {
    fn drop(&mut self) {
        let mut shared = self
            .shared
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);

        debug_assert!(shared.active_resources > 0);
        shared.active_resources = shared.active_resources.saturating_sub(1);
    }
}
