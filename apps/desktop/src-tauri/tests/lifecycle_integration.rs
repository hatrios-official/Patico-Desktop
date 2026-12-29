use std::sync::{Arc, Barrier};
use std::thread;

use patico_desktop_lib::lifecycle::{LifecycleState as S, TransitionOutcome as O};
use patico_desktop_lib::lifecycle_controller::{LifecycleController, ShutdownReason as R};
use patico_desktop_lib::resource_coordinator::{
    ResourceCoordinator as Coordinator, ResourceError as E,
};

fn running() -> Coordinator {
    let coordinator = Coordinator::new();
    coordinator.initialize().unwrap();
    coordinator.mark_ready().unwrap();
    coordinator
}

#[test]
fn complete_resource_lifecycle() {
    let coordinator = Coordinator::new();

    assert_eq!(coordinator.snapshot().unwrap().state, S::Created);

    coordinator.initialize().unwrap();
    assert_eq!(coordinator.snapshot().unwrap().state, S::Initializing);

    coordinator.mark_ready().unwrap();
    assert_eq!(coordinator.snapshot().unwrap().state, S::Running);

    let leases: Vec<_> = (0..64).map(|_| coordinator.acquire().unwrap()).collect();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopping);
    assert_eq!(coordinator.complete_shutdown(), Err(E::ResourcesActive));

    drop(leases);

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));

    let snapshot = coordinator.snapshot().unwrap();

    assert_eq!(snapshot.state, S::Stopped);
    assert_eq!(snapshot.active_resources, 0);
    assert_eq!(snapshot.shutdown_reason, Some(R::ConsoleInterrupt));
}

#[test]
fn shutdown_reasons_survive_resource_drain() {
    for reason in [R::ConsoleInterrupt, R::OperatingSystem, R::RuntimeExit] {
        let coordinator = running();
        let lease = coordinator.acquire().unwrap();

        coordinator.request_shutdown(reason).unwrap();

        drop(lease);

        coordinator.complete_shutdown().unwrap();

        assert_eq!(
            coordinator.snapshot().unwrap().shutdown_reason,
            Some(reason)
        );
    }
}

#[test]
fn shutdown_before_initialization_is_terminal() {
    let coordinator = Coordinator::new();

    coordinator.request_shutdown(R::OperatingSystem).unwrap();

    assert!(coordinator.initialize().is_err());
    assert!(coordinator.mark_ready().is_err());
    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));

    coordinator.complete_shutdown().unwrap();

    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn shutdown_during_initialization_is_terminal() {
    let coordinator = Coordinator::new();

    coordinator.initialize().unwrap();
    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert!(coordinator.mark_ready().is_err());
    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));

    coordinator.complete_shutdown().unwrap();

    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn controller_and_coordinator_have_equivalent_normal_states() {
    let mut controller = LifecycleController::new();
    let coordinator = Coordinator::new();

    assert_eq!(controller.state(), coordinator.snapshot().unwrap().state);

    controller.initialize().unwrap();
    coordinator.initialize().unwrap();

    assert_eq!(controller.state(), coordinator.snapshot().unwrap().state);

    controller.mark_ready().unwrap();
    coordinator.mark_ready().unwrap();

    assert_eq!(controller.state(), coordinator.snapshot().unwrap().state);

    controller.request_shutdown(R::RuntimeExit).unwrap();
    coordinator.request_shutdown(R::RuntimeExit).unwrap();

    assert_eq!(controller.state(), coordinator.snapshot().unwrap().state);

    controller.complete_shutdown().unwrap();
    coordinator.complete_shutdown().unwrap();

    assert_eq!(controller.state(), coordinator.snapshot().unwrap().state);
}

#[test]
fn shutdown_cannot_be_completed_with_partial_release() {
    let coordinator = running();

    let first = coordinator.acquire().unwrap();
    let second = coordinator.acquire().unwrap();
    let third = coordinator.acquire().unwrap();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    drop(first);
    drop(second);

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 1);
    assert_eq!(coordinator.complete_shutdown(), Err(E::ResourcesActive));

    drop(third);

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
}

#[test]
fn repeated_requests_preserve_first_reason_during_drain() {
    let coordinator = running();
    let lease = coordinator.acquire().unwrap();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    for _ in 0..1000 {
        assert_eq!(
            coordinator.request_shutdown(R::OperatingSystem),
            Ok(O::Unchanged)
        );
    }

    drop(lease);

    coordinator.complete_shutdown().unwrap();

    assert_eq!(
        coordinator.snapshot().unwrap().shutdown_reason,
        Some(R::ConsoleInterrupt)
    );
}

#[test]
fn stopped_instance_cannot_be_reactivated() {
    let coordinator = running();

    coordinator.request_shutdown(R::RuntimeExit).unwrap();
    coordinator.complete_shutdown().unwrap();

    assert!(coordinator.initialize().is_err());
    assert!(coordinator.mark_ready().is_err());
    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));

    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn independent_lifecycle_cycles_remain_consistent() {
    for _ in 0..1000 {
        let coordinator = running();

        let leases: Vec<_> = (0..16).map(|_| coordinator.acquire().unwrap()).collect();

        coordinator.request_shutdown(R::RuntimeExit).unwrap();

        drop(leases);

        coordinator.complete_shutdown().unwrap();

        let snapshot = coordinator.snapshot().unwrap();

        assert_eq!(snapshot.state, S::Stopped);
        assert_eq!(snapshot.active_resources, 0);
    }
}

#[test]
fn independent_instances_do_not_share_shutdown() {
    let first = running();
    let second = running();

    let first_lease = first.acquire().unwrap();
    let second_lease = second.acquire().unwrap();

    first.request_shutdown(R::ConsoleInterrupt).unwrap();

    drop(first_lease);

    first.complete_shutdown().unwrap();

    assert_eq!(first.snapshot().unwrap().state, S::Stopped);
    assert_eq!(second.snapshot().unwrap().state, S::Running);
    assert_eq!(second.snapshot().unwrap().active_resources, 1);

    drop(second_lease);

    second.request_shutdown(R::RuntimeExit).unwrap();
    second.complete_shutdown().unwrap();
}

#[test]
fn concurrent_workers_release_before_shutdown_completion() {
    let coordinator = running();

    let acquired = Arc::new(Barrier::new(9));
    let release = Arc::new(Barrier::new(9));

    let workers: Vec<_> = (0..8)
        .map(|_| {
            let coordinator = coordinator.clone();
            let acquired = Arc::clone(&acquired);
            let release = Arc::clone(&release);

            thread::spawn(move || {
                let leases: Vec<_> = (0..32).map(|_| coordinator.acquire().unwrap()).collect();

                acquired.wait();
                release.wait();

                drop(leases);
            })
        })
        .collect();

    acquired.wait();

    let before = coordinator.snapshot().unwrap();

    let requested = coordinator.request_shutdown(R::ConsoleInterrupt);
    let premature = coordinator.complete_shutdown();
    let acquisition = coordinator.acquire();

    release.wait();

    for worker in workers {
        worker.join().unwrap();
    }

    assert_eq!(before.active_resources, 256);
    assert_eq!(requested, Ok(O::Changed));
    assert_eq!(premature, Err(E::ResourcesActive));
    assert!(matches!(acquisition, Err(E::NotRunning)));

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
}

#[test]
fn concurrent_shutdown_completion_changes_state_once() {
    let coordinator = running();

    coordinator.request_shutdown(R::RuntimeExit).unwrap();

    let workers: Vec<_> = (0..16)
        .map(|_| {
            let coordinator = coordinator.clone();

            thread::spawn(move || coordinator.complete_shutdown().unwrap())
        })
        .collect();

    let changed = workers
        .into_iter()
        .map(|worker| worker.join().unwrap())
        .filter(|outcome| *outcome == O::Changed)
        .count();

    assert_eq!(changed, 1);
    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn shutdown_reason_is_stable_under_concurrent_requests() {
    let coordinator = running();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    let workers: Vec<_> = (0..16)
        .map(|_| {
            let coordinator = coordinator.clone();

            thread::spawn(move || coordinator.request_shutdown(R::OperatingSystem).unwrap())
        })
        .collect();

    for worker in workers {
        assert_eq!(worker.join().unwrap(), O::Unchanged);
    }

    assert_eq!(
        coordinator.snapshot().unwrap().shutdown_reason,
        Some(R::ConsoleInterrupt)
    );

    coordinator.complete_shutdown().unwrap();
}

#[test]
fn unwind_during_shutdown_releases_resource() {
    let coordinator = running();
    let lease = coordinator.acquire().unwrap();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    let result = thread::spawn(move || {
        let _lease = lease;
        panic!("intentional lifecycle integration panic");
    })
    .join();

    assert!(result.is_err());
    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
}

#[test]
fn cloned_handle_observes_terminal_state() {
    let coordinator = running();
    let observer = coordinator.clone();

    coordinator.request_shutdown(R::RuntimeExit).unwrap();
    coordinator.complete_shutdown().unwrap();

    drop(coordinator);

    assert_eq!(observer.snapshot().unwrap().state, S::Stopped);
    assert_eq!(observer.snapshot().unwrap().active_resources, 0);
}

#[test]
fn failure_preserves_shutdown_context() {
    let mut controller = LifecycleController::new();

    controller.initialize().unwrap();
    controller.mark_ready().unwrap();
    controller.request_shutdown(R::ConsoleInterrupt).unwrap();
    controller.fail(R::RuntimeFailure).unwrap();

    assert_eq!(controller.state(), S::Failed);
    assert_eq!(controller.shutdown_reason(), Some(R::ConsoleInterrupt));
    assert_eq!(controller.failure_reason(), Some(R::RuntimeFailure));
    assert!(controller.is_terminal());
    assert!(controller.initialize().is_err());
}
