use patico_desktop_lib::geometry::{
    LogicalPoint, MonitorGeometry, PhysicalSize, Point, Rect, logical_to_physical,
    physical_to_logical,
};

fn monitor(x: i32, y: i32, dpi: u32) -> MonitorGeometry {
    let bounds = Rect::new(x, y, x + 1920, y + 1080).unwrap();
    MonitorGeometry::new(bounds, bounds, dpi).unwrap()
}

fn near(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() < 1e-9,
        "Expected {expected}, obtained {actual}"
    );
}

#[test]
fn standard_dpi_preserves_units() {
    assert_eq!(logical_to_physical(48.0, 96), Some(48));
}

#[test]
fn dpi_125_percent() {
    assert_eq!(logical_to_physical(48.0, 120), Some(60));
}

#[test]
fn dpi_150_percent() {
    assert_eq!(logical_to_physical(48.0, 144), Some(72));
}

#[test]
fn dpi_175_percent() {
    assert_eq!(logical_to_physical(48.0, 168), Some(84));
}

#[test]
fn dpi_200_percent() {
    assert_eq!(logical_to_physical(48.0, 192), Some(96));
}

#[test]
fn dpi_250_percent() {
    assert_eq!(logical_to_physical(48.0, 240), Some(120));
}

#[test]
fn dpi_300_percent() {
    assert_eq!(logical_to_physical(48.0, 288), Some(144));
}

#[test]
fn zero_dpi_is_rejected() {
    assert!(logical_to_physical(48.0, 0).is_none());
}

#[test]
fn zero_position_is_preserved() {
    assert_eq!(logical_to_physical(0.0, 144), Some(0));
}

#[test]
fn negative_position_is_supported() {
    assert_eq!(logical_to_physical(-48.0, 144), Some(-72));
}

#[test]
fn positive_fraction_is_rounded() {
    assert_eq!(logical_to_physical(1.0, 144), Some(2));
}

#[test]
fn negative_fraction_is_rounded() {
    assert_eq!(logical_to_physical(-1.0, 144), Some(-2));
}

#[test]
fn nan_is_rejected() {
    assert!(logical_to_physical(f64::NAN, 96).is_none());
}

#[test]
fn positive_infinity_is_rejected() {
    assert!(logical_to_physical(f64::INFINITY, 96).is_none());
}

#[test]
fn negative_infinity_is_rejected() {
    assert!(logical_to_physical(f64::NEG_INFINITY, 96).is_none());
}

#[test]
fn conversion_overflow_is_rejected() {
    assert!(logical_to_physical(f64::from(i32::MAX), 192).is_none());
}

#[test]
fn conversion_underflow_is_rejected() {
    assert!(logical_to_physical(f64::from(i32::MIN), 192).is_none());
}

#[test]
fn maximum_integer_is_supported() {
    assert_eq!(logical_to_physical(f64::from(i32::MAX), 96), Some(i32::MAX),);
}

#[test]
fn minimum_integer_is_supported() {
    assert_eq!(logical_to_physical(f64::from(i32::MIN), 96), Some(i32::MIN),);
}

#[test]
fn physical_to_logical_at_standard_dpi() {
    near(physical_to_logical(48, 96).unwrap(), 48.0);
}

#[test]
fn physical_to_logical_at_scaled_dpi() {
    near(physical_to_logical(72, 144).unwrap(), 48.0);
}

#[test]
fn physical_to_logical_supports_negative_values() {
    near(physical_to_logical(-72, 144).unwrap(), -48.0);
}

#[test]
fn physical_to_logical_rejects_zero_dpi() {
    assert!(physical_to_logical(48, 0).is_none());
}

#[test]
fn primary_monitor_local_origin() {
    assert_eq!(
        monitor(0, 0, 144).logical_to_screen(LogicalPoint { x: 0.0, y: 0.0 }),
        Some(Point { x: 0, y: 0 }),
    );
}

#[test]
fn secondary_monitor_local_origin() {
    assert_eq!(
        monitor(1920, 0, 96).logical_to_screen(LogicalPoint { x: 0.0, y: 0.0 }),
        Some(Point { x: 1920, y: 0 }),
    );
}

#[test]
fn scaled_monitor_position() {
    assert_eq!(
        monitor(0, 0, 144).logical_to_screen(LogicalPoint { x: 100.0, y: 200.0 }),
        Some(Point { x: 150, y: 300 }),
    );
}

#[test]
fn secondary_monitor_position() {
    assert_eq!(
        monitor(1920, 0, 96).logical_to_screen(LogicalPoint { x: 100.0, y: 200.0 }),
        Some(Point { x: 2020, y: 200 }),
    );
}

#[test]
fn negative_monitor_origin() {
    assert_eq!(
        monitor(-1920, -1080, 144).logical_to_screen(LogicalPoint { x: 100.0, y: 200.0 }),
        Some(Point { x: -1770, y: -780 }),
    );
}

#[test]
fn screen_coordinate_overflow_is_rejected() {
    let bounds = Rect::new(i32::MAX - 100, 0, i32::MAX, 100).unwrap();

    let screen = MonitorGeometry::new(bounds, bounds, 96).unwrap();

    assert!(
        screen
            .logical_to_screen(LogicalPoint { x: 200.0, y: 0.0 })
            .is_none()
    );
}

#[test]
fn screen_coordinate_underflow_is_rejected() {
    let bounds = Rect::new(i32::MIN, 0, i32::MIN + 100, 100).unwrap();

    let screen = MonitorGeometry::new(bounds, bounds, 96).unwrap();

    assert!(
        screen
            .logical_to_screen(LogicalPoint { x: -1.0, y: 0.0 })
            .is_none()
    );
}

#[test]
fn screen_to_logical_respects_monitor_origin() {
    let point = monitor(1920, 0, 96).screen_to_logical(Point { x: 2020, y: 200 });

    near(point.x, 100.0);
    near(point.y, 200.0);
}

#[test]
fn screen_to_logical_respects_scale() {
    let point = monitor(0, 0, 144).screen_to_logical(Point { x: 150, y: 300 });

    near(point.x, 100.0);
    near(point.y, 200.0);
}

#[test]
fn screen_to_logical_supports_negative_origin() {
    let point = monitor(-1920, -1080, 144).screen_to_logical(Point { x: -1770, y: -780 });

    near(point.x, 100.0);
    near(point.y, 200.0);
}

#[test]
fn logical_size_at_standard_dpi() {
    assert_eq!(
        monitor(0, 0, 96).logical_size_to_physical(48.0, 48.0),
        Some(PhysicalSize {
            width: 48,
            height: 48
        }),
    );
}

#[test]
fn logical_size_at_scaled_dpi() {
    assert_eq!(
        monitor(0, 0, 144).logical_size_to_physical(48.0, 48.0),
        Some(PhysicalSize {
            width: 72,
            height: 72
        }),
    );
}

#[test]
fn non_square_character_preserves_dimensions() {
    assert_eq!(
        monitor(0, 0, 144).logical_size_to_physical(32.0, 48.0),
        Some(PhysicalSize {
            width: 48,
            height: 72
        }),
    );
}

#[test]
fn zero_size_is_rejected() {
    assert!(
        monitor(0, 0, 96)
            .logical_size_to_physical(0.0, 48.0)
            .is_none()
    );
}

#[test]
fn negative_size_is_rejected() {
    assert!(
        monitor(0, 0, 96)
            .logical_size_to_physical(48.0, -1.0)
            .is_none()
    );
}

#[test]
fn subpixel_size_rounding_to_zero_is_rejected() {
    assert!(
        monitor(0, 0, 96)
            .logical_size_to_physical(0.1, 48.0)
            .is_none()
    );
}

#[test]
fn nonfinite_size_is_rejected() {
    let screen = monitor(0, 0, 144);

    assert!(screen.logical_size_to_physical(f64::NAN, 48.0).is_none());

    assert!(
        screen
            .logical_size_to_physical(48.0, f64::INFINITY)
            .is_none()
    );
}

#[test]
fn oversized_physical_size_is_rejected() {
    assert!(
        monitor(0, 0, 192)
            .logical_size_to_physical(f64::from(i32::MAX), 48.0)
            .is_none()
    );
}

#[test]
fn roundtrip_error_is_bounded_by_half_physical_pixel() {
    for dpi in [96, 120, 144, 168, 192, 240, 288] {
        let scale = f64::from(dpi) / 96.0;

        for sample in -1000..=1000 {
            let logical = f64::from(sample) / 7.0;

            let physical = logical_to_physical(logical, dpi).unwrap();
            let restored = physical_to_logical(physical, dpi).unwrap();

            assert!((logical - restored).abs() <= 0.5 / scale + 1e-9);
        }
    }
}

#[test]
fn mixed_dpi_character_keeps_logical_dimensions() {
    let primary = monitor(0, 0, 144);
    let secondary = monitor(1920, 0, 96);

    let a = primary.logical_size_to_physical(48.0, 48.0).unwrap();
    let b = secondary.logical_size_to_physical(48.0, 48.0).unwrap();

    near(
        physical_to_logical(a.width as i32, primary.dpi()).unwrap(),
        48.0,
    );

    near(
        physical_to_logical(b.width as i32, secondary.dpi()).unwrap(),
        48.0,
    );
}

#[test]
fn extreme_global_coordinates_do_not_overflow() {
    let bounds = Rect::new(i32::MIN, i32::MIN, i32::MAX, i32::MAX).unwrap();

    let screen = MonitorGeometry::new(bounds, bounds, 96).unwrap();

    let point = screen.screen_to_logical(Point {
        x: i32::MAX,
        y: i32::MAX,
    });

    near(point.x, 4_294_967_295.0);
    near(point.y, 4_294_967_295.0);
}
