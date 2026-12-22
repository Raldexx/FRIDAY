//! Hardware Insights: turns the engine's history into a short report (min / average /
//! max and a small graph per metric). Nothing is measured here, the numbers come from
//! the samples the metrics engine already keeps.

use crate::metrics::Sample;
use serde::Serialize;

/// The history holds roughly one hour, so asking for more would only return the same data.
const MAX_MINUTES: u32 = 60;

/// Enough points for a smooth little graph, few enough to send every few seconds.
const GRAPH_POINTS: usize = 90;

/// A temperature outside this range is a broken sensor reading, not a temperature.
const VALID_TEMP: std::ops::RangeInclusive<f32> = 1.0..=150.0;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Stat {
    pub min: f32,
    pub avg: f32,
    pub max: f32,
}

/// One metric over the chosen time span. `stat` is `None` when the metric could not be
/// read at all (no sensor, no permission): the window shows "no data" instead of zeros.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Series {
    pub stat: Option<Stat>,
    /// Oldest first. `None` marks a stretch where nothing could be read.
    pub points: Vec<Option<f32>>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Report {
    pub minutes: u32,
    pub samples: usize,
    /// How much time the samples really cover (can be less than asked for).
    pub span_secs: u64,
    pub cpu: Series,
    pub ram: Series,
    pub cpu_temp: Series,
    pub gpu_temp: Series,
    /// GPU usage in percent.
    pub gpu: Series,
    /// Download speed in KB/s.
    pub net_down: Series,
    pub disk_percent: Option<f32>,
    pub disk_free_gb: Option<f64>,
}

fn stat(values: &[Option<f32>]) -> Option<Stat> {
    let mut count = 0usize;
    let (mut min, mut max, mut sum) = (f32::MAX, f32::MIN, 0.0f64);
    for v in values.iter().flatten().filter(|v| v.is_finite()) {
        count += 1;
        min = min.min(*v);
        max = max.max(*v);
        sum += *v as f64;
    }
    if count == 0 {
        return None;
    }
    Some(Stat { min, avg: (sum / count as f64) as f32, max })
}

/// Shrinks `values` to at most `max_points` by averaging neighbours. A group where nothing
/// could be read stays `None`.
fn downsample(values: &[Option<f32>], max_points: usize) -> Vec<Option<f32>> {
    if max_points == 0 {
        return Vec::new();
    }
    if values.len() <= max_points {
        return values.to_vec();
    }
    (0..max_points)
        .map(|i| {
            let from = i * values.len() / max_points;
            let to = ((i + 1) * values.len() / max_points).max(from + 1);
            let group: Vec<f32> = values[from..to].iter().flatten().copied().filter(|v| v.is_finite()).collect();
            if group.is_empty() {
                None
            } else {
                Some(group.iter().sum::<f32>() / group.len() as f32)
            }
        })
        .collect()
}

fn series(values: Vec<Option<f32>>) -> Series {
    Series { stat: stat(&values), points: downsample(&values, GRAPH_POINTS) }
}

fn valid_temp(t: Option<f32>) -> Option<f32> {
    t.filter(|v| VALID_TEMP.contains(v))
}

/// `samples` must be the ones inside the time span, oldest first.
pub fn build_report(samples: &[Sample], minutes: u32) -> Report {
    let span_secs = match (samples.first(), samples.last()) {
        (Some(a), Some(b)) => b.ts_ms.saturating_sub(a.ts_ms) / 1000,
        _ => 0,
    };
    let last = samples.last();
    Report {
        minutes,
        samples: samples.len(),
        span_secs,
        cpu: series(samples.iter().map(|s| Some(s.stats.cpu_percent)).collect()),
        ram: series(samples.iter().map(|s| Some(s.stats.ram_percent)).collect()),
        cpu_temp: series(samples.iter().map(|s| valid_temp(s.stats.cpu_temp)).collect()),
        gpu_temp: series(samples.iter().map(|s| valid_temp(s.stats.gpu_temp)).collect()),
        gpu: series(samples.iter().map(|s| s.stats.gpu_percent).collect()),
        net_down: series(samples.iter().map(|s| Some(s.net.download_bytes as f32 / 1024.0)).collect()),
        disk_percent: last.map(|s| s.stats.disk_percent as f32),
        disk_free_gb: last.map(|s| s.stats.disk_free_gb),
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn insights_report(minutes: u32) -> Report {
    let minutes = minutes.clamp(1, MAX_MINUTES);
    let since = now_ms().saturating_sub(minutes as u64 * 60_000);
    build_report(&crate::engine::samples_since(since), minutes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metrics::{NetworkStats, SystemStats};

    fn sample(ts_ms: u64, cpu: f32, cpu_temp: Option<f32>) -> Sample {
        Sample {
            ts_ms,
            stats: SystemStats {
                cpu_percent: cpu,
                ram_percent: 50.0,
                ram_used_gb: 8.0,
                ram_total_gb: 16.0,
                disk_percent: 40.0,
                disk_free_gb: 100.0,
                uptime_secs: 1,
                cpu_temp,
                gpu_temp: None,
                gpu_percent: None,
                gpu_mem_used_gb: None,
                gpu_mem_total_gb: None,
                battery: None,
            },
            net: NetworkStats { download_bytes: 2048, upload_bytes: 0, total_recv_mb: 0.0, total_sent_mb: 0.0 },
        }
    }

    #[test]
    fn stat_gives_min_avg_max() {
        let s = stat(&[Some(10.0), Some(20.0), Some(60.0)]).unwrap();
        assert_eq!(s, Stat { min: 10.0, avg: 30.0, max: 60.0 });
    }

    #[test]
    fn stat_ignores_missing_readings_and_is_none_without_any() {
        let s = stat(&[None, Some(40.0), None, Some(60.0)]).unwrap();
        assert_eq!((s.min, s.avg, s.max), (40.0, 50.0, 60.0));
        assert_eq!(stat(&[None, None]), None);
        assert_eq!(stat(&[]), None);
    }

    #[test]
    fn downsample_keeps_short_series_as_they_are() {
        let v = vec![Some(1.0), None, Some(3.0)];
        assert_eq!(downsample(&v, 10), v);
    }

    #[test]
    fn downsample_averages_neighbours() {
        let v: Vec<Option<f32>> = (1..=8).map(|n| Some(n as f32)).collect();
        assert_eq!(downsample(&v, 4), vec![Some(1.5), Some(3.5), Some(5.5), Some(7.5)]);
    }

    #[test]
    fn downsample_keeps_a_gap_when_a_whole_group_has_no_data() {
        let v = vec![Some(1.0), Some(3.0), None, None];
        assert_eq!(downsample(&v, 2), vec![Some(2.0), None]);
    }

    #[test]
    fn downsample_never_returns_more_than_asked() {
        let v: Vec<Option<f32>> = (0..1000).map(|n| Some(n as f32)).collect();
        assert_eq!(downsample(&v, 90).len(), 90);
        assert!(downsample(&v, 0).is_empty());
    }

    #[test]
    fn report_covers_the_span_and_the_numbers() {
        let samples = vec![
            sample(1_000, 10.0, Some(50.0)),
            sample(31_000, 30.0, Some(60.0)),
            sample(61_000, 50.0, Some(70.0)),
        ];
        let r = build_report(&samples, 5);
        assert_eq!((r.minutes, r.samples, r.span_secs), (5, 3, 60));
        assert_eq!(r.cpu.stat.as_ref().map(|s| (s.min, s.avg, s.max)), Some((10.0, 30.0, 50.0)));
        assert_eq!(r.cpu_temp.stat.as_ref().map(|s| s.max), Some(70.0));
        assert_eq!(r.net_down.stat.as_ref().map(|s| s.avg), Some(2.0));
        assert_eq!(r.disk_percent, Some(40.0));
    }

    #[test]
    fn unreadable_temperature_is_no_data_not_zero() {
        let samples = vec![sample(1_000, 10.0, None), sample(2_000, 20.0, None)];
        let r = build_report(&samples, 5);
        assert_eq!(r.cpu_temp.stat, None);
        assert_eq!(r.gpu_temp.stat, None);
        assert!(r.cpu_temp.points.iter().all(|p| p.is_none()));
    }

    #[test]
    fn broken_sensor_values_are_dropped() {
        let samples = vec![sample(1_000, 10.0, Some(0.0)), sample(2_000, 10.0, Some(300.0)), sample(3_000, 10.0, Some(55.0))];
        let r = build_report(&samples, 5);
        assert_eq!(r.cpu_temp.stat.as_ref().map(|s| (s.min, s.max)), Some((55.0, 55.0)));
    }

    #[test]
    fn empty_history_gives_an_empty_report() {
        let r = build_report(&[], 15);
        assert_eq!((r.samples, r.span_secs), (0, 0));
        assert_eq!(r.cpu.stat, None);
        assert_eq!(r.disk_percent, None);
    }
}
