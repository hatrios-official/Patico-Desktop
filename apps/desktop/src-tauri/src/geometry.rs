#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

impl Rect {
    pub fn new(left: i32, top: i32, right: i32, bottom: i32) -> Option<Self> {
        if right <= left || bottom <= top {
            return None;
        }

        Some(Self {
            left,
            top,
            right,
            bottom,
        })
    }

    pub fn left(self) -> i32 {
        self.left
    }

    pub fn top(self) -> i32 {
        self.top
    }

    pub fn right(self) -> i32 {
        self.right
    }

    pub fn bottom(self) -> i32 {
        self.bottom
    }

    pub fn width(self) -> i64 {
        i64::from(self.right) - i64::from(self.left)
    }

    pub fn height(self) -> i64 {
        i64::from(self.bottom) - i64::from(self.top)
    }

    pub fn contains(self, point: Point) -> bool {
        point.x >= self.left && point.x < self.right && point.y >= self.top && point.y < self.bottom
    }

    pub fn contains_rect(self, other: Self) -> bool {
        other.left >= self.left
            && other.top >= self.top
            && other.right <= self.right
            && other.bottom <= self.bottom
    }

    pub fn intersection(self, other: Self) -> Option<Self> {
        Self::new(
            self.left.max(other.left),
            self.top.max(other.top),
            self.right.min(other.right),
            self.bottom.min(other.bottom),
        )
    }

    pub fn bounding_union(self, other: Self) -> Self {
        Self {
            left: self.left.min(other.left),
            top: self.top.min(other.top),
            right: self.right.max(other.right),
            bottom: self.bottom.max(other.bottom),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MonitorGeometry {
    bounds: Rect,
    work_area: Rect,
    dpi: u32,
}

impl MonitorGeometry {
    pub fn new(bounds: Rect, work_area: Rect, dpi: u32) -> Option<Self> {
        if dpi == 0 || !bounds.contains_rect(work_area) {
            return None;
        }

        Some(Self {
            bounds,
            work_area,
            dpi,
        })
    }

    pub fn bounds(self) -> Rect {
        self.bounds
    }

    pub fn work_area(self) -> Rect {
        self.work_area
    }

    pub fn dpi(self) -> u32 {
        self.dpi
    }

    pub fn scale_factor(self) -> f64 {
        f64::from(self.dpi) / 96.0
    }

    pub fn ground_y(self, character_height: u32) -> Option<i32> {
        let height = i64::from(character_height);

        if height == 0 || height > self.work_area.height() {
            return None;
        }

        i32::try_from(i64::from(self.work_area.bottom()) - height).ok()
    }
}

pub fn desktop_bounds(monitors: &[MonitorGeometry]) -> Option<Rect> {
    monitors
        .iter()
        .map(|monitor| monitor.bounds())
        .reduce(Rect::bounding_union)
}

pub fn monitor_at(monitors: &[MonitorGeometry], point: Point) -> Option<&MonitorGeometry> {
    monitors
        .iter()
        .find(|monitor| monitor.bounds().contains(point))
}

impl Rect {
    pub fn intersects(self, other: Self) -> bool {
        self.intersection(other).is_some()
    }

    pub fn translated(self, dx: i32, dy: i32) -> Option<Self> {
        Self::new(
            self.left.checked_add(dx)?,
            self.top.checked_add(dy)?,
            self.right.checked_add(dx)?,
            self.bottom.checked_add(dy)?,
        )
    }

    pub fn clamp_rect(self, other: Self) -> Option<Self> {
        let width = other.width();
        let height = other.height();

        if width > self.width() || height > self.height() {
            return None;
        }

        let min_x = i64::from(self.left);
        let min_y = i64::from(self.top);

        let max_x = i64::from(self.right) - width;
        let max_y = i64::from(self.bottom) - height;

        let x = i64::from(other.left).clamp(min_x, max_x);
        let y = i64::from(other.top).clamp(min_y, max_y);

        Self::new(
            i32::try_from(x).ok()?,
            i32::try_from(y).ok()?,
            i32::try_from(x + width).ok()?,
            i32::try_from(y + height).ok()?,
        )
    }
}

impl MonitorGeometry {
    pub fn fits_work_area(self, character: Rect) -> bool {
        self.work_area.contains_rect(character)
    }

    pub fn place_on_ground(self, character: Rect) -> Option<Rect> {
        let bounded = self.work_area.clamp_rect(character)?;

        let bottom = self.work_area.bottom();
        let top = i64::from(bottom) - bounded.height();

        Rect::new(
            bounded.left(),
            i32::try_from(top).ok()?,
            bounded.right(),
            bottom,
        )
    }
}

pub fn monitor_for_rect(monitors: &[MonitorGeometry], character: Rect) -> Option<&MonitorGeometry> {
    let mut best = None;
    let mut best_area = 0_u128;

    for monitor in monitors {
        if let Some(overlap) = monitor.bounds().intersection(character) {
            let area = overlap.width() as u128 * overlap.height() as u128;

            if area > best_area {
                best_area = area;
                best = Some(monitor);
            }
        }
    }

    best
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LogicalPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PhysicalSize {
    pub width: u32,
    pub height: u32,
}

pub fn logical_to_physical(value: f64, dpi: u32) -> Option<i32> {
    if dpi == 0 || !value.is_finite() {
        return None;
    }

    let physical = (value * (f64::from(dpi) / 96.0)).round();

    if !physical.is_finite() || physical < f64::from(i32::MIN) || physical > f64::from(i32::MAX) {
        return None;
    }

    Some(physical as i32)
}

pub fn physical_to_logical(value: i32, dpi: u32) -> Option<f64> {
    if dpi == 0 {
        return None;
    }

    Some(f64::from(value) / (f64::from(dpi) / 96.0))
}

impl MonitorGeometry {
    pub fn logical_to_screen(self, point: LogicalPoint) -> Option<Point> {
        let x = logical_to_physical(point.x, self.dpi)?;
        let y = logical_to_physical(point.y, self.dpi)?;

        Some(Point {
            x: self.bounds.left().checked_add(x)?,
            y: self.bounds.top().checked_add(y)?,
        })
    }

    pub fn screen_to_logical(self, point: Point) -> LogicalPoint {
        let x = i64::from(point.x) - i64::from(self.bounds.left());
        let y = i64::from(point.y) - i64::from(self.bounds.top());
        let scale = self.scale_factor();

        LogicalPoint {
            x: x as f64 / scale,
            y: y as f64 / scale,
        }
    }

    pub fn logical_size_to_physical(self, width: f64, height: f64) -> Option<PhysicalSize> {
        if width <= 0.0 || height <= 0.0 {
            return None;
        }

        let width = logical_to_physical(width, self.dpi)?;
        let height = logical_to_physical(height, self.dpi)?;

        if width <= 0 || height <= 0 {
            return None;
        }

        Some(PhysicalSize {
            width: u32::try_from(width).ok()?,
            height: u32::try_from(height).ok()?,
        })
    }
}
