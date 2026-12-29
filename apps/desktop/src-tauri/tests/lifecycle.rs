use patico_desktop_lib::lifecycle::{
    Lifecycle, LifecycleEvent as E, LifecycleState as S, TransitionError, TransitionOutcome as O,
};

fn machine_at(state: S) -> Lifecycle {
    let mut machine = Lifecycle::new();

    match state {
        S::Created => {}
        S::Initializing => {
            machine.transition(E::Initialize).unwrap();
        }
        S::Running => {
            machine.transition(E::Initialize).unwrap();
            machine.transition(E::Ready).unwrap();
        }
        S::Stopping => {
            machine.transition(E::RequestStop).unwrap();
        }
        S::Stopped => {
            machine.transition(E::RequestStop).unwrap();
            machine.transition(E::CompleteStop).unwrap();
        }
        S::Failed => {
            machine.transition(E::Fail).unwrap();
        }
    }

    assert_eq!(machine.state(), state);
    machine
}

fn verify(state: S, event: E, expected: Option<(S, O)>) {
    let mut machine = machine_at(state);

    match expected {
        Some((next, outcome)) => {
            assert_eq!(machine.transition(event), Ok(outcome));
            assert_eq!(machine.state(), next);
        }
        None => {
            assert_eq!(
                machine.transition(event),
                Err(TransitionError { state, event })
            );
            assert_eq!(machine.state(), state);
        }
    }
}

macro_rules! transition_case {
    ($name:ident, $state:expr, $event:expr, $expected:expr) => {
        #[test]
        fn $name() {
            verify($state, $event, $expected);
        }
    };
}

// Complete state/event transition matrix: 30 cases.

transition_case!(
    created_initialize,
    S::Created,
    E::Initialize,
    Some((S::Initializing, O::Changed))
);
transition_case!(created_ready, S::Created, E::Ready, None);
transition_case!(
    created_stop,
    S::Created,
    E::RequestStop,
    Some((S::Stopping, O::Changed))
);
transition_case!(created_complete, S::Created, E::CompleteStop, None);
transition_case!(
    created_fail,
    S::Created,
    E::Fail,
    Some((S::Failed, O::Changed))
);

transition_case!(
    initializing_initialize,
    S::Initializing,
    E::Initialize,
    None
);
transition_case!(
    initializing_ready,
    S::Initializing,
    E::Ready,
    Some((S::Running, O::Changed))
);
transition_case!(
    initializing_stop,
    S::Initializing,
    E::RequestStop,
    Some((S::Stopping, O::Changed))
);
transition_case!(
    initializing_complete,
    S::Initializing,
    E::CompleteStop,
    None
);
transition_case!(
    initializing_fail,
    S::Initializing,
    E::Fail,
    Some((S::Failed, O::Changed))
);

transition_case!(running_initialize, S::Running, E::Initialize, None);
transition_case!(running_ready, S::Running, E::Ready, None);
transition_case!(
    running_stop,
    S::Running,
    E::RequestStop,
    Some((S::Stopping, O::Changed))
);
transition_case!(running_complete, S::Running, E::CompleteStop, None);
transition_case!(
    running_fail,
    S::Running,
    E::Fail,
    Some((S::Failed, O::Changed))
);

transition_case!(stopping_initialize, S::Stopping, E::Initialize, None);
transition_case!(stopping_ready, S::Stopping, E::Ready, None);
transition_case!(
    stopping_stop,
    S::Stopping,
    E::RequestStop,
    Some((S::Stopping, O::Unchanged))
);
transition_case!(
    stopping_complete,
    S::Stopping,
    E::CompleteStop,
    Some((S::Stopped, O::Changed))
);
transition_case!(
    stopping_fail,
    S::Stopping,
    E::Fail,
    Some((S::Failed, O::Changed))
);

transition_case!(stopped_initialize, S::Stopped, E::Initialize, None);
transition_case!(stopped_ready, S::Stopped, E::Ready, None);
transition_case!(
    stopped_stop,
    S::Stopped,
    E::RequestStop,
    Some((S::Stopped, O::Unchanged))
);
transition_case!(
    stopped_complete,
    S::Stopped,
    E::CompleteStop,
    Some((S::Stopped, O::Unchanged))
);
transition_case!(stopped_fail, S::Stopped, E::Fail, None);

transition_case!(failed_initialize, S::Failed, E::Initialize, None);
transition_case!(failed_ready, S::Failed, E::Ready, None);
transition_case!(
    failed_stop,
    S::Failed,
    E::RequestStop,
    Some((S::Failed, O::Unchanged))
);
transition_case!(failed_complete, S::Failed, E::CompleteStop, None);
transition_case!(
    failed_fail,
    S::Failed,
    E::Fail,
    Some((S::Failed, O::Unchanged))
);

#[test]
fn initial_state() {
    assert_eq!(Lifecycle::new().state(), S::Created);
}

#[test]
fn default_state() {
    assert_eq!(Lifecycle::default(), Lifecycle::new());
}

#[test]
fn running_predicate() {
    for state in [
        S::Created,
        S::Initializing,
        S::Running,
        S::Stopping,
        S::Stopped,
        S::Failed,
    ] {
        assert_eq!(machine_at(state).is_running(), state == S::Running);
    }
}

#[test]
fn terminal_predicate() {
    for state in [
        S::Created,
        S::Initializing,
        S::Running,
        S::Stopping,
        S::Stopped,
        S::Failed,
    ] {
        assert_eq!(
            machine_at(state).is_terminal(),
            matches!(state, S::Stopped | S::Failed)
        );
    }
}

#[test]
fn complete_normal_lifecycle() {
    let mut machine = Lifecycle::new();

    for (event, expected) in [
        (E::Initialize, S::Initializing),
        (E::Ready, S::Running),
        (E::RequestStop, S::Stopping),
        (E::CompleteStop, S::Stopped),
    ] {
        assert_eq!(machine.transition(event), Ok(O::Changed));
        assert_eq!(machine.state(), expected);
    }

    assert!(machine.is_terminal());
}

#[test]
fn repeated_shutdown_requests() {
    let mut machine = machine_at(S::Running);

    assert_eq!(machine.transition(E::RequestStop), Ok(O::Changed));

    for _ in 0..10_000 {
        assert_eq!(machine.transition(E::RequestStop), Ok(O::Unchanged));
        assert_eq!(machine.state(), S::Stopping);
    }

    assert_eq!(machine.transition(E::CompleteStop), Ok(O::Changed));
    assert_eq!(machine.state(), S::Stopped);
}

#[test]
fn invalid_events_preserve_state() {
    let mut machine = machine_at(S::Running);

    for _ in 0..1_000 {
        assert!(machine.transition(E::Initialize).is_err());
        assert!(machine.transition(E::Ready).is_err());
        assert!(machine.transition(E::CompleteStop).is_err());
        assert_eq!(machine.state(), S::Running);
    }
}

#[test]
fn stop_during_initialization() {
    let mut machine = machine_at(S::Initializing);

    assert_eq!(machine.transition(E::RequestStop), Ok(O::Changed));
    assert!(machine.transition(E::Ready).is_err());
    assert_eq!(machine.transition(E::CompleteStop), Ok(O::Changed));
    assert_eq!(machine.state(), S::Stopped);
}

#[test]
fn failure_during_shutdown() {
    let mut machine = machine_at(S::Stopping);

    assert_eq!(machine.transition(E::Fail), Ok(O::Changed));
    assert!(machine.is_terminal());
    assert!(machine.transition(E::CompleteStop).is_err());
    assert_eq!(machine.state(), S::Failed);
}

#[test]
fn independent_lifecycle_instances() {
    let mut first = Lifecycle::new();
    let mut second = Lifecycle::new();

    first.transition(E::Initialize).unwrap();
    first.transition(E::Ready).unwrap();
    second.transition(E::RequestStop).unwrap();

    assert_eq!(first.state(), S::Running);
    assert_eq!(second.state(), S::Stopping);
}
