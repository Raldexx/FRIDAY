use serde::Serialize;
use sysinfo::{Components, Disks, Networks, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use std::sync::Mutex;
use std::time::{Duration, Instant};

// ── Persistent sysinfo state ──────────────────────────────────────────────────
// Everything lives in one place and is kept between polls. Rebuilding Disks /
// Components / Networks on every call was slow, and CPU / network numbers need the
// previous sample to be meaningful anyway.

#[derive(Clone, Copy)]
struct SlowStats {
    disk_percent: f64,
    disk_free_gb: f64,
    cpu_temp:     Option<f32>,
    gpu_temp:     Option<f32>,
}

pub(crate) struct SysState {
    pub(crate) sys: System,
    networks:   Networks,
    disks:      Disks,
    components: Components,
    /// Disk usage and temperatures change slowly and are costly to read: refreshed every 5 s
    slow_cache: Option<(Instant, SlowStats)>,
    last_proc_refresh: Option<Instant>,
    last_net:   Instant,
}

static SYS: Mutex<Option<SysState>> = Mutex::new(None);

pub(crate) fn with_sys<F, R>(f: F) -> R
where
    F: FnOnce(&mut SysState) -> R,
{
    let mut guard = SYS.lock().unwrap_or_else(|e| e.into_inner());
    if guard.is_none() {
        let mut sys = System::new();
        sys.refresh_cpu_usage(); // first sample = baseline for the next one
        sys.refresh_memory();
        *guard = Some(SysState {
            sys,
            networks:   Networks::new_with_refreshed_list(),
            disks:      Disks::new_with_refreshed_list(),
            components: Components::new_with_refreshed_list(),
            slow_cache: None,
            last_proc_refresh: None,
            last_net:   Instant::now(),
        });
    }
    f(guard.as_mut().unwrap())
}

/// Process list refresh, shared by the top-processes list and Auto Mode.
/// At most once per ~second, so both together cost one scan instead of two.
pub(crate) fn refresh_processes_throttled(st: &mut SysState) {
    if st.last_proc_refresh.map_or(true, |t| t.elapsed() > Duration::from_millis(900)) {
        st.sys.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory().with_exe(UpdateKind::OnlyIfNotSet),
        );
        st.last_proc_refresh = Some(Instant::now());
    }
}

// ── Response Types ────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
pub struct SystemStats {
    pub cpu_percent:  f32,
    pub ram_percent:  f32,
    pub ram_used_gb:  f64,
    pub ram_total_gb: f64,
    pub disk_percent: f64,
    pub disk_free_gb: f64,
    pub uptime_secs:  u64,
    pub cpu_temp:     Option<f32>,
    pub gpu_temp:     Option<f32>,
    /// GPU usage and video memory (gpu.rs); `None` when they cannot be read.
    pub gpu_percent:      Option<f32>,
    pub gpu_mem_used_gb:  Option<f64>,
    pub gpu_mem_total_gb: Option<f64>,
    pub battery:      Option<BatteryInfo>,
}

#[derive(Clone, Serialize)]
pub struct BatteryInfo {
    pub percent:  f32,
    pub charging: bool,
}

#[derive(Clone, Serialize)]
pub struct NetworkStats {
    /// bytes per second since the previous sample
    pub download_bytes: u64,
    /// bytes per second since the previous sample
    pub upload_bytes:   u64,
    pub total_recv_mb:  f64,
    pub total_sent_mb:  f64,
}

/// One reading of everything the metrics engine collects.
#[derive(Clone, Serialize)]
pub struct Sample {
    /// Unix time in milliseconds
    pub ts_ms: u64,
    pub stats: SystemStats,
    pub net:   NetworkStats,
}

#[derive(Serialize)]
pub struct ProcessInfo {
    pub name:        String,
    pub cpu_percent: f32,
    pub mem_percent: f32,
    pub pid:         u32,
    pub exe:         Option<String>,
}

pub fn sample_now() -> Sample {
    let ts_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Sample { ts_ms, stats: read_system(), net: read_network() }
}

fn read_system() -> SystemStats {
    // Outside `with_sys`: reading the counters must not hold up the other users of it.
    let gpu = crate::gpu::read();
    with_sys(|st| {
        st.sys.refresh_cpu_usage();
        st.sys.refresh_memory();

        let cpu_percent  = st.sys.global_cpu_usage();
        let ram_used     = st.sys.used_memory();
        let ram_total    = st.sys.total_memory();
        let ram_percent  = if ram_total > 0 { ram_used as f32 / ram_total as f32 * 100.0 } else { 0.0 };
        let ram_used_gb  = ram_used  as f64 / 1_073_741_824.0;
        let ram_total_gb = ram_total as f64 / 1_073_741_824.0;

        if st.slow_cache.map_or(true, |(t, _)| t.elapsed() > Duration::from_secs(5)) {
            st.disks.refresh(true);
            st.components.refresh(true);

            let (disk_percent, disk_free_gb) = st.disks.iter().next().map(|d| {
                let total = d.total_space() as f64;
                let free  = d.available_space() as f64;
                (if total > 0.0 { (total - free) / total * 100.0 } else { 0.0 }, free / 1_073_741_824.0)
            }).unwrap_or((0.0, 0.0));

            let cpu_temp: Option<f32> = st.components.iter()
                .find(|c| { let l = c.label().to_lowercase(); l.contains("cpu") || l.contains("core") || l.contains("package") || l.contains("tdie") })
                .and_then(|c| c.temperature());
            let gpu_temp: Option<f32> = st.components.iter()
                .find(|c| { let l = c.label().to_lowercase(); l.contains("gpu") || l.contains("nvidia") || l.contains("amd") || l.contains("radeon") })
                .and_then(|c| c.temperature());
            // The NVIDIA driver is the better source; the sensor list rarely has a GPU on Windows.
            let gpu_temp = crate::gpu::temperature().or(gpu_temp);

            st.slow_cache = Some((Instant::now(), SlowStats { disk_percent, disk_free_gb, cpu_temp, gpu_temp }));
        }
        let slow = st.slow_cache.map(|(_, v)| v).unwrap_or(SlowStats { disk_percent: 0.0, disk_free_gb: 0.0, cpu_temp: None, gpu_temp: None });

        SystemStats {
            cpu_percent, ram_percent, ram_used_gb, ram_total_gb,
            disk_percent: slow.disk_percent, disk_free_gb: slow.disk_free_gb,
            uptime_secs: System::uptime(),
            cpu_temp: slow.cpu_temp, gpu_temp: slow.gpu_temp, battery: None,
            gpu_percent: gpu.percent, gpu_mem_used_gb: gpu.mem_used_gb, gpu_mem_total_gb: gpu.mem_total_gb,
        }
    })
}

/// Speeds are measured against the previous call, so only `sample_now` may call this.
/// A second caller would split the byte counts between the two.
fn read_network() -> NetworkStats {
    with_sys(|st| {
        st.networks.refresh(true);
        let secs = st.last_net.elapsed().as_secs_f64().max(0.1);
        st.last_net = Instant::now();

        let (mut dl, mut ul, mut tr, mut ts) = (0u64, 0u64, 0u64, 0u64);
        for (_, d) in &st.networks { dl += d.received(); ul += d.transmitted(); tr += d.total_received(); ts += d.total_transmitted(); }
        NetworkStats {
            download_bytes: (dl as f64 / secs) as u64,
            upload_bytes:   (ul as f64 / secs) as u64,
            total_recv_mb:  tr as f64 / 1_048_576.0,
            total_sent_mb:  ts as f64 / 1_048_576.0,
        }
    })
}

/// System and background processes that nobody wants to see in a list of apps.
pub(crate) fn is_background_process(name: &str) -> bool {
    #[cfg(target_os = "windows")]
    {
        const EXCLUDE: &[&str] = &[
            "msedgewebview2.exe", "RuntimeBroker.exe", "svchost.exe",
            "SearchHost.exe", "SearchIndexer.exe", "WmiPrvSE.exe",
            "audiodg.exe", "dwm.exe", "csrss.exe", "lsass.exe",
            "services.exe", "smss.exe", "wininit.exe", "winlogon.exe",
            "System", "Registry", "Idle", "conhost.exe", "fontdrvhost.exe",
            "MsMpEng.exe", "NisSrv.exe", "SecurityHealthService.exe",
            "spoolsv.exe", "msdtc.exe", "dllhost.exe", "taskhostw.exe",
            "ctfmon.exe", "sihost.exe", "ShellExperienceHost.exe",
            "StartMenuExperienceHost.exe", "TextInputHost.exe",
        ];
        EXCLUDE.contains(&name)
    }
    #[cfg(not(target_os = "windows"))]
    {
        const EXCLUDE_PREFIXES: &[&str] = &[
            "kernel_task", "launchd", "kextd", "notifyd", "configd",
            "diskarbitrationd", "systemd", "kworker", "ksoftirqd",
            "migration", "rcu_", "irq/", "scsi_",
        ];
        EXCLUDE_PREFIXES.iter().any(|e| name.starts_with(e))
    }
}

#[tauri::command(async)]
pub fn get_processes() -> Vec<ProcessInfo> {
    with_sys(|st| {
        refresh_processes_throttled(st);
        let ram_total = st.sys.total_memory() as f32;
        let mut procs: Vec<ProcessInfo> = st.sys.processes().values()
            .filter(|p| !is_background_process(&p.name().to_string_lossy()) && p.cpu_usage() > 0.0)
            .map(|p| ProcessInfo {
                name:        p.name().to_string_lossy().to_string(),
                cpu_percent: p.cpu_usage(),
                mem_percent: if ram_total > 0.0 { p.memory() as f32 / ram_total * 100.0 } else { 0.0 },
                pid:         p.pid().as_u32(),
                exe:         p.exe().map(|e| e.to_string_lossy().to_string()),
            })
            .collect();
        procs.sort_by(|a, b| b.cpu_percent.partial_cmp(&a.cpu_percent).unwrap_or(std::cmp::Ordering::Equal));
        procs.truncate(10);
        procs
    })
}
