use patico_desktop_lib::geometry::{MonitorGeometry, Point, Rect, desktop_bounds, monitor_at};

fn rect(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
    Rect::new(left, top, right, bottom).unwrap()
}

fn primary() -> MonitorGeometry {
    MonitorGeometry::new(rect(0, 0, 1920, 1080), rect(0, 0, 1920, 1008), 144).unwrap()
}

fn secondary() -> MonitorGeometry {
    let bounds = rect(1920, 0, 3286, 768);
    MonitorGeometry::new(bounds, bounds, 96).unwrap()
}

#[test]
fn valid_rectangle_dimensions() {
    let bounds = rect(0, 0, 1920, 1080);
    assert_eq!(bounds.width(), 1920);
    assert_eq!(bounds.height(), 1080);
}

#[test]
fn rectangle_edges_are_preserved() {
    let bounds = rect(-100, -50, 200, 300);
    assert_eq!(bounds.left(), -100);
    assert_eq!(bounds.top(), -50);
    assert_eq!(bounds.right(), 200);
    assert_eq!(bounds.bottom(), 300);
}

#[test]
fn zero_width_is_rejected() {
    assert!(Rect::new(0, 0, 0, 100).is_none());
}

#[test]
fn zero_height_is_rejected() {
    assert!(Rect::new(0, 0, 100, 0).is_none());
}

#[test]
fn reversed_horizontal_edges_are_rejected() {
    assert!(Rect::new(100, 0, 0, 100).is_none());
}

#[test]
fn reversed_vertical_edges_are_rejected() {
    assert!(Rect::new(0, 100, 100, 0).is_none());
}

#[test]
fn negative_coordinates_are_supported() {
    let bounds = rect(-1920, -1080, 0, 0);
    assert_eq!(bounds.width(), 1920);
    assert_eq!(bounds.height(), 1080);
}

#[test]
fn extreme_dimensions_do_not_overflow() {
    let bounds = rect(i32::MIN, i32::MIN, i32::MAX, i32::MAX);
    assert_eq!(bounds.width(), 4_294_967_295);
    assert_eq!(bounds.height(), 4_294_967_295);
}

#[test]
fn interior_point_is_contained() {
    assert!(rect(0, 0, 100, 100).contains(Point { x: 50, y: 50 }));
}

#[test]
fn top_left_boundary_is_included() {
    assert!(rect(0, 0, 100, 100).contains(Point { x: 0, y: 0 }));
}

#[test]
fn right_boundary_is_excluded() {
    assert!(!rect(0, 0, 100, 100).contains(Point { x: 100, y: 50 }));
}

#[test]
fn bottom_boundary_is_excluded() {
    assert!(!rect(0, 0, 100, 100).contains(Point { x: 50, y: 100 }));
}

#[test]
fn contained_rectangle_is_detected() {
    assert!(rect(0, 0, 100, 100).contains_rect(rect(10, 10, 90, 90)));
}

#[test]
fn identical_rectangle_is_contained() {
    let bounds = rect(0, 0, 100, 100);
    assert!(bounds.contains_rect(bounds));
}

#[test]
fn external_rectangle_is_rejected() {
    assert!(!rect(0, 0, 100, 100).contains_rect(rect(-1, 0, 100, 100)));
}

#[test]
fn overlapping_rectangles_intersect() {
    assert_eq!(
        rect(0, 0, 100, 100).intersection(rect(50, 50, 150, 150)),
        Some(rect(50, 50, 100, 100)),
    );
}

#[test]
fn disjoint_rectangles_do_not_intersect() {
    assert!(
        rect(0, 0, 100, 100)
            .intersection(rect(200, 200, 300, 300))
            .is_none()
    );
}

#[test]
fn touching_rectangles_do_not_overlap() {
    assert!(
        rect(0, 0, 100, 100)
            .intersection(rect(100, 0, 200, 100))
            .is_none()
    );
}

#[test]
fn bounding_union_preserves_outer_edges() {
    assert_eq!(
        rect(-100, -50, 100, 100).bounding_union(rect(100, 0, 300, 200)),
        rect(-100, -50, 300, 200),
    );
}

#[test]
fn valid_monitor_preserves_geometry() {
    let monitor = primary();
    assert_eq!(monitor.bounds(), rect(0, 0, 1920, 1080));
    assert_eq!(monitor.work_area(), rect(0, 0, 1920, 1008));
    assert_eq!(monitor.dpi(), 144);
}

#[test]
fn zero_dpi_is_rejected() {
    let bounds = rect(0, 0, 100, 100);
    assert!(MonitorGeometry::new(bounds, bounds, 0).is_none());
}

#[test]
fn invalid_work_area_is_rejected() {
    assert!(MonitorGeometry::new(rect(0, 0, 100, 100), rect(0, 0, 101, 100), 96,).is_none());
}

#[test]
fn standard_dpi_scale_is_one() {
    assert_eq!(secondary().scale_factor(), 1.0);
}

#[test]
fn scaled_dpi_factor_is_one_point_five() {
    assert_eq!(primary().scale_factor(), 1.5);
}

#[test]
fn primary_ground_respects_reserved_area() {
    assert_eq!(primary().ground_y(48), Some(960));
}

#[test]
fn secondary_ground_respects_monitor_bottom() {
    assert_eq!(secondary().ground_y(48), Some(720));
}

#[test]
fn oversized_character_is_rejected() {
    assert!(primary().ground_y(1009).is_none());
}

#[test]
fn zero_height_character_is_rejected() {
    assert!(primary().ground_y(0).is_none());
}

#[test]
fn empty_desktop_has_no_bounds() {
    assert!(desktop_bounds(&[]).is_none());
}

#[test]
fn dual_monitor_desktop_has_expected_bounds() {
    assert_eq!(
        desktop_bounds(&[primary(), secondary()]),
        Some(rect(0, 0, 3286, 1080)),
    );
}

#[test]
fn primary_monitor_is_detected() {
    let monitors = [primary(), secondary()];

    assert_eq!(
        monitor_at(&monitors, Point { x: 100, y: 100 }),
        Some(&monitors[0]),
    );
}

#[test]
fn secondary_monitor_is_detected_at_shared_edge() {
    let monitors = [primary(), secondary()];

    assert_eq!(
        monitor_at(&monitors, Point { x: 1920, y: 100 }),
        Some(&monitors[1]),
    );
}

#[test]
fn nonphysical_desktop_region_is_excluded() {
    let monitors = [primary(), secondary()];
    let point = Point { x: 2500, y: 900 };

    assert!(desktop_bounds(&monitors).unwrap().contains(point));
    assert!(monitor_at(&monitors, point).is_none());
}

#[test]
fn external_desktop_point_has_no_monitor() {
    let monitors = [primary(), secondary()];

    assert!(monitor_at(&monitors, Point { x: -1, y: 0 }).is_none());
}
