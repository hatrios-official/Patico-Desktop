use std::sync::{Arc, Barrier};
use std::thread;

use patico_desktop_lib::lifecycle::{LifecycleState as S, TransitionOutcome as O};
use patico_desktop_lib::lifecycle_controller::ShutdownReason as R;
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
fn initial_snapshot() {
    let snapshot = Coordinator::new().snapshot().unwrap();

    assert_eq!(snapshot.state, S::Created);
    assert_eq!(snapshot.active_resources, 0);
    assert_eq!(snapshot.shutdown_reason, None);
}

#[test]
fn acquisition_before_initialization_is_rejected() {
    assert!(matches!(Coordinator::new().acquire(), Err(E::NotRunning)));
}

#[test]
fn acquisition_during_initialization_is_rejected() {
    let coordinator = Coordinator::new();
    coordinator.initialize().unwrap();

    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));
}

#[test]
fn acquisition_increments_counter() {
    let coordinator = running();
    let _lease = coordinator.acquire().unwrap();

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 1);
}

#[test]
fn drop_releases_resource() {
    let coordinator = running();

    {
        let _lease = coordinator.acquire().unwrap();
        assert_eq!(coordinator.snapshot().unwrap().active_resources, 1);
    }

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
}

#[test]
fn multiple_resources_are_tracked() {
    let coordinator = running();

    let leases: Vec<_> = (0..1000).map(|_| coordinator.acquire().unwrap()).collect();

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 1000);

    drop(leases);

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
}

#[test]
fn cloned_coordinators_share_state() {
    let coordinator = running();
    let clone = coordinator.clone();
    let _lease = clone.acquire().unwrap();

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 1);
}

#[test]
fn independent_coordinators_are_isolated() {
    let first = running();
    let second = running();
    let _lease = first.acquire().unwrap();

    assert_eq!(first.snapshot().unwrap().active_resources, 1);
    assert_eq!(second.snapshot().unwrap().active_resources, 0);
}

#[test]
fn shutdown_blocks_new_resources() {
    let coordinator = running();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));
}

#[test]
fn shutdown_waits_for_active_resources() {
    let coordinator = running();
    let lease = coordinator.acquire().unwrap();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert_eq!(coordinator.complete_shutdown(), Err(E::ResourcesActive));

    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopping);

    drop(lease);

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn shutdown_without_resources_completes() {
    let coordinator = running();

    coordinator.request_shutdown(R::OperatingSystem).unwrap();

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopped);
}

#[test]
fn shutdown_reason_is_preserved() {
    let coordinator = running();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    assert_eq!(
        coordinator.request_shutdown(R::OperatingSystem),
        Ok(O::Unchanged)
    );

    assert_eq!(
        coordinator.snapshot().unwrap().shutdown_reason,
        Some(R::ConsoleInterrupt)
    );
}

#[test]
fn stopped_coordinator_rejects_acquisition() {
    let coordinator = running();

    coordinator.request_shutdown(R::RuntimeExit).unwrap();
    coordinator.complete_shutdown().unwrap();

    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));
}

#[test]
fn premature_completion_is_rejected() {
    let coordinator = running();

    assert!(matches!(
        coordinator.complete_shutdown(),
        Err(E::Transition(_))
    ));
}

#[test]
fn repeated_completion_is_idempotent() {
    let coordinator = running();

    coordinator.request_shutdown(R::RuntimeExit).unwrap();
    coordinator.complete_shutdown().unwrap();

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Unchanged));
}

#[test]
fn resource_can_be_released_on_another_thread() {
    let coordinator = running();
    let lease = coordinator.acquire().unwrap();

    thread::spawn(move || drop(lease)).join().unwrap();

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
}

#[test]
fn concurrent_acquisition_and_release() {
    let coordinator = running();

    let workers: Vec<_> = (0..8)
        .map(|_| {
            let coordinator = coordinator.clone();

            thread::spawn(move || {
                for _ in 0..2000 {
                    let lease = coordinator.acquire().unwrap();
                    drop(lease);
                }
            })
        })
        .collect();

    for worker in workers {
        worker.join().unwrap();
    }

    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
    assert_eq!(coordinator.snapshot().unwrap().state, S::Running);
}

#[test]
fn simultaneous_resources_are_counted() {
    let coordinator = running();
    let acquired = Arc::new(Barrier::new(9));
    let release = Arc::new(Barrier::new(9));

    let workers: Vec<_> = (0..8)
        .map(|_| {
            let coordinator = coordinator.clone();
            let acquired = Arc::clone(&acquired);
            let release = Arc::clone(&release);

            thread::spawn(move || {
                let lease = coordinator.acquire().unwrap();
                acquired.wait();
                release.wait();
                drop(lease);
            })
        })
        .collect();

    acquired.wait();

    let snapshot = coordinator.snapshot().unwrap();

    release.wait();

    for worker in workers {
        worker.join().unwrap();
    }

    assert_eq!(snapshot.active_resources, 8);
    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
}

#[test]
fn concurrent_shutdown_has_one_transition() {
    let coordinator = running();

    let workers: Vec<_> = (0..16)
        .map(|_| {
            let coordinator = coordinator.clone();

            thread::spawn(move || coordinator.request_shutdown(R::ConsoleInterrupt).unwrap())
        })
        .collect();

    let changed = workers
        .into_iter()
        .map(|worker| worker.join().unwrap())
        .filter(|outcome| *outcome == O::Changed)
        .count();

    assert_eq!(changed, 1);
    assert_eq!(coordinator.snapshot().unwrap().state, S::Stopping);
}

#[test]
fn shutdown_and_acquisition_are_serialized() {
    let coordinator = running();
    let barrier = Arc::new(Barrier::new(2));

    let worker = {
        let coordinator = coordinator.clone();
        let barrier = Arc::clone(&barrier);

        thread::spawn(move || {
            barrier.wait();
            coordinator.acquire()
        })
    };

    barrier.wait();

    coordinator.request_shutdown(R::ConsoleInterrupt).unwrap();

    match worker.join().unwrap() {
        Ok(lease) => {
            assert_eq!(coordinator.complete_shutdown(), Err(E::ResourcesActive));

            drop(lease);
        }
        Err(error) => assert_eq!(error, E::NotRunning),
    }

    assert!(matches!(coordinator.acquire(), Err(E::NotRunning)));
    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
}

#[test]
fn resource_is_released_during_unwind() {
    let coordinator = running();

    let result = {
        let coordinator = coordinator.clone();

        thread::spawn(move || {
            let _lease = coordinator.acquire().unwrap();
            panic!("intentional test panic");
        })
        .join()
    };

    assert!(result.is_err());
    assert_eq!(coordinator.snapshot().unwrap().active_resources, 0);
}

#[test]
fn shutdown_during_initialization_blocks_ready() {
    let coordinator = Coordinator::new();

    coordinator.initialize().unwrap();
    coordinator.request_shutdown(R::OperatingSystem).unwrap();

    assert!(matches!(coordinator.mark_ready(), Err(E::Transition(_))));

    assert_eq!(coordinator.complete_shutdown(), Ok(O::Changed));
}
