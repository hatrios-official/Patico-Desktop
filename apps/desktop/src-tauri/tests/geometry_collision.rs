use patico_desktop_lib::geometry::{MonitorGeometry, Rect, monitor_for_rect};

fn rect(l: i32, t: i32, r: i32, b: i32) -> Rect {
    Rect::new(l, t, r, b).unwrap()
}

fn primary() -> MonitorGeometry {
    MonitorGeometry::new(rect(0, 0, 1920, 1080), rect(0, 0, 1920, 1008), 144).unwrap()
}

fn secondary() -> MonitorGeometry {
    let bounds = rect(1920, 0, 3286, 768);
    MonitorGeometry::new(bounds, bounds, 96).unwrap()
}

#[test]
fn overlapping_rectangles_collide() {
    assert!(rect(0, 0, 100, 100).intersects(rect(50, 50, 150, 150)));
}

#[test]
fn separated_rectangles_do_not_collide() {
    assert!(!rect(0, 0, 100, 100).intersects(rect(101, 0, 200, 100)));
}

#[test]
fn touching_edges_do_not_collide() {
    assert!(!rect(0, 0, 100, 100).intersects(rect(100, 0, 200, 100)));
}

#[test]
fn touching_corners_do_not_collide() {
    assert!(!rect(0, 0, 100, 100).intersects(rect(100, 100, 200, 200)));
}

#[test]
fn contained_rectangle_collides() {
    assert!(rect(0, 0, 100, 100).intersects(rect(20, 20, 30, 30)));
}

#[test]
fn collision_is_symmetric() {
    let a = rect(-50, -50, 50, 50);
    let b = rect(0, 0, 100, 100);
    assert_eq!(a.intersects(b), b.intersects(a));
}

#[test]
fn translation_preserves_dimensions() {
    let moved = rect(0, 0, 48, 48).translated(100, 200).unwrap();
    assert_eq!(moved, rect(100, 200, 148, 248));
}

#[test]
fn translation_supports_negative_coordinates() {
    assert_eq!(
        rect(0, 0, 48, 48).translated(-100, -200),
        Some(rect(-100, -200, -52, -152)),
    );
}

#[test]
fn zero_translation_preserves_rectangle() {
    let bounds = rect(0, 0, 48, 48);
    assert_eq!(bounds.translated(0, 0), Some(bounds));
}

#[test]
fn horizontal_overflow_is_rejected() {
    assert!(
        rect(i32::MAX - 48, 0, i32::MAX, 48)
            .translated(1, 0)
            .is_none()
    );
}

#[test]
fn vertical_overflow_is_rejected() {
    assert!(
        rect(0, i32::MAX - 48, 48, i32::MAX)
            .translated(0, 1)
            .is_none()
    );
}

#[test]
fn horizontal_underflow_is_rejected() {
    assert!(
        rect(i32::MIN, 0, i32::MIN + 48, 48)
            .translated(-1, 0)
            .is_none()
    );
}

#[test]
fn vertical_underflow_is_rejected() {
    assert!(
        rect(0, i32::MIN, 48, i32::MIN + 48)
            .translated(0, -1)
            .is_none()
    );
}

#[test]
fn clamp_preserves_valid_position() {
    let bounds = rect(0, 0, 100, 100);
    let character = rect(20, 20, 68, 68);
    assert_eq!(bounds.clamp_rect(character), Some(character));
}

#[test]
fn clamp_corrects_left_boundary() {
    assert_eq!(
        rect(0, 0, 100, 100).clamp_rect(rect(-20, 20, 28, 68)),
        Some(rect(0, 20, 48, 68)),
    );
}

#[test]
fn clamp_corrects_right_boundary() {
    assert_eq!(
        rect(0, 0, 100, 100).clamp_rect(rect(80, 20, 128, 68)),
        Some(rect(52, 20, 100, 68)),
    );
}

#[test]
fn clamp_corrects_top_boundary() {
    assert_eq!(
        rect(0, 0, 100, 100).clamp_rect(rect(20, -20, 68, 28)),
        Some(rect(20, 0, 68, 48)),
    );
}

#[test]
fn clamp_corrects_bottom_boundary() {
    assert_eq!(
        rect(0, 0, 100, 100).clamp_rect(rect(20, 80, 68, 128)),
        Some(rect(20, 52, 68, 100)),
    );
}

#[test]
fn clamp_corrects_two_axes() {
    assert_eq!(
        rect(0, 0, 100, 100).clamp_rect(rect(-20, 80, 28, 128)),
        Some(rect(0, 52, 48, 100)),
    );
}

#[test]
fn clamp_rejects_oversized_width() {
    assert!(
        rect(0, 0, 100, 100)
            .clamp_rect(rect(0, 0, 101, 48))
            .is_none()
    );
}

#[test]
fn clamp_rejects_oversized_height() {
    assert!(
        rect(0, 0, 100, 100)
            .clamp_rect(rect(0, 0, 48, 101))
            .is_none()
    );
}

#[test]
fn clamp_supports_negative_monitor_coordinates() {
    assert_eq!(
        rect(-1920, -1080, 0, 0).clamp_rect(rect(-2000, -40, -1952, 8)),
        Some(rect(-1920, -48, -1872, 0)),
    );
}

#[test]
fn clamp_supports_extreme_coordinates() {
    let bounds = rect(i32::MIN, i32::MIN, i32::MAX, i32::MAX);
    assert_eq!(bounds.clamp_rect(bounds), Some(bounds));
}

#[test]
fn character_fits_inside_work_area() {
    assert!(primary().fits_work_area(rect(100, 960, 148, 1008)));
}

#[test]
fn character_inside_taskbar_does_not_fit() {
    assert!(!primary().fits_work_area(rect(100, 1008, 148, 1056)));
}

#[test]
fn character_partially_outside_work_area_does_not_fit() {
    assert!(!primary().fits_work_area(rect(100, 980, 148, 1028)));
}

#[test]
fn primary_ground_placement_respects_taskbar() {
    assert_eq!(
        primary().place_on_ground(rect(100, 0, 148, 48)),
        Some(rect(100, 960, 148, 1008)),
    );
}

#[test]
fn secondary_ground_placement_respects_monitor_height() {
    assert_eq!(
        secondary().place_on_ground(rect(2000, 0, 2048, 48)),
        Some(rect(2000, 720, 2048, 768)),
    );
}

#[test]
fn ground_placement_corrects_horizontal_position() {
    assert_eq!(
        primary().place_on_ground(rect(1900, 0, 1948, 48)),
        Some(rect(1872, 960, 1920, 1008)),
    );
}

#[test]
fn ground_placement_rejects_oversized_character() {
    assert!(primary().place_on_ground(rect(0, 0, 48, 1009)).is_none());
}

#[test]
fn monitor_selection_prefers_largest_overlap() {
    let monitors = [primary(), secondary()];

    assert_eq!(
        monitor_for_rect(&monitors, rect(1910, 100, 1958, 148)),
        Some(&monitors[1]),
    );
}

#[test]
fn monitor_selection_prefers_first_on_equal_overlap() {
    let monitors = [primary(), secondary()];

    assert_eq!(
        monitor_for_rect(&monitors, rect(1896, 100, 1944, 148)),
        Some(&monitors[0]),
    );
}

#[test]
fn nonphysical_region_has_no_monitor() {
    let monitors = [primary(), secondary()];

    assert!(monitor_for_rect(&monitors, rect(2500, 900, 2548, 948)).is_none());
}

#[test]
fn empty_monitor_list_has_no_match() {
    assert!(monitor_for_rect(&[], rect(0, 0, 48, 48)).is_none());
}

#[test]
fn monitor_selection_handles_extreme_surface_area() {
    let bounds = rect(i32::MIN, i32::MIN, i32::MAX, i32::MAX);
    let monitors = [MonitorGeometry::new(bounds, bounds, 96).unwrap()];

    assert_eq!(monitor_for_rect(&monitors, bounds), Some(&monitors[0]),);
}

#[test]
fn monitor_selection_supports_negative_coordinates() {
    let bounds = rect(-1920, 0, 0, 1080);

    let monitors = [primary(), MonitorGeometry::new(bounds, bounds, 96).unwrap()];

    assert_eq!(
        monitor_for_rect(&monitors, rect(-100, 100, -52, 148)),
        Some(&monitors[1]),
    );
}
