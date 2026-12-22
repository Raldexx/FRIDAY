//! GPU readings on Windows.
//!  * Usage and used video memory: the same performance counters Task Manager reads (PDH).
//!  * Total video memory: DXGI.
//!  * Temperature: NVIDIA only, through the driver's own `nvml.dll`.
//! Anything that cannot be read is `None`; the window shows "no data", never a made-up number.
//! With more than one GPU, the one with the most video memory of its own is shown.

#![cfg_attr(not(target_os = "windows"), allow(dead_code))]

use std::collections::HashMap;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct GpuReading {
    pub percent:      Option<f32>,
    pub mem_used_gb:  Option<f64>,
    pub mem_total_gb: Option<f64>,
}

/// The adapter part of a counter instance name, for example
/// `pid_8_luid_0x00000000_0x0000d1b2_phys_0_eng_0_engtype_3d` -> `luid_0x00000000_0x0000d1b2`.
fn adapter_of(instance: &str) -> Option<String> {
    let name = instance.to_lowercase();
    let rest = &name[name.find("luid_")?..];
    let end = rest.find("_phys_")?;
    Some(rest[..end].to_string())
}

/// The engine part: everything from "luid_" on, so all processes on one engine share it.
fn engine_of(instance: &str) -> Option<String> {
    let name = instance.to_lowercase();
    Some(name[name.find("luid_")?..].to_string())
}

/// Usage of one adapter the way Task Manager counts it: add up all processes per engine,
/// then take the busiest engine. `adapter` = `None` looks at every adapter.
fn busiest_engine(items: &[(String, f64)], adapter: Option<&str>) -> Option<f32> {
    let mut engines: HashMap<String, f64> = HashMap::new();
    for (instance, value) in items {
        if adapter.is_some() && adapter_of(instance).as_deref() != adapter {
            continue;
        }
        if let Some(engine) = engine_of(instance) {
            *engines.entry(engine).or_default() += value;
        }
    }
    engines.values().copied().reduce(f64::max).map(|v| v.clamp(0.0, 100.0) as f32)
}

/// Used dedicated memory of one adapter, in bytes.
fn memory_of(items: &[(String, f64)], adapter: &str) -> Option<f64> {
    let mine: Vec<f64> = items
        .iter()
        .filter(|(instance, _)| adapter_of(instance).as_deref() == Some(adapter))
        .map(|(_, v)| *v)
        .collect();
    if mine.is_empty() { None } else { Some(mine.iter().sum()) }
}

#[cfg(target_os = "windows")]
pub use win::{read, temperature};

#[cfg(not(target_os = "windows"))]
pub fn read() -> GpuReading {
    GpuReading::default()
}

#[cfg(not(target_os = "windows"))]
pub fn temperature() -> Option<f32> {
    None
}

#[cfg(target_os = "windows")]
mod win {
    use super::*;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};
    use windows::core::{s, w, PCWSTR};
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
    use windows::Win32::System::LibraryLoader::{
        GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR,
        LOAD_LIBRARY_SEARCH_SYSTEM32,
    };
    use windows::Win32::System::Performance::{
        PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW,
        PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_MORE_DATA,
    };

    /// Programs started after a query was made may be missing from it, so it is renewed.
    const RENEW_AFTER: Duration = Duration::from_secs(10);
    const GB: f64 = 1_073_741_824.0;

    struct Query {
        query:  isize,
        usage:  isize,
        memory: isize,
        made:   Instant,
    }

    impl Query {
        /// Makes the query and takes the first reading; usage needs two to mean something.
        fn new() -> Option<Query> {
            unsafe {
                let mut query = 0isize;
                if PdhOpenQueryW(PCWSTR::null(), 0, &mut query) != 0 {
                    return None;
                }
                let mut q = Query { query, usage: 0, memory: 0, made: Instant::now() };
                if PdhAddEnglishCounterW(q.query, w!("\\GPU Engine(*)\\Utilization Percentage"), 0, &mut q.usage) != 0 {
                    return None;
                }
                // Without this one there is still a usage number.
                let _ = PdhAddEnglishCounterW(q.query, w!("\\GPU Adapter Memory(*)\\Dedicated Usage"), 0, &mut q.memory);
                if PdhCollectQueryData(q.query) != 0 {
                    return None;
                }
                Some(q)
            }
        }
    }

    impl Drop for Query {
        fn drop(&mut self) {
            unsafe {
                let _ = PdhCloseQuery(self.query);
            }
        }
    }

    /// Every instance of a counter with its value.
    fn values(counter: isize) -> Vec<(String, f64)> {
        unsafe {
            let (mut bytes, mut count) = (0u32, 0u32);
            if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut bytes, &mut count, None) != PDH_MORE_DATA {
                return Vec::new();
            }
            // u64 keeps the buffer aligned for the structs Windows writes into it.
            let mut buf = vec![0u64; (bytes as usize + 7) / 8];
            let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut bytes, &mut count, Some(items)) != 0 {
                return Vec::new();
            }
            std::slice::from_raw_parts(items, count as usize)
                .iter()
                .filter(|i| i.FmtValue.CStatus <= 1) // valid or new data
                .filter_map(|i| Some((i.szName.to_string().ok()?, i.FmtValue.Anonymous.doubleValue)))
                .collect()
        }
    }

    /// The adapter to show (as the counters name it) and its total video memory in GB.
    fn main_adapter() -> Option<(String, f64)> {
        unsafe {
            let factory: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
            let mut best: Option<(String, usize)> = None;
            let mut index = 0;
            while let Ok(adapter) = factory.EnumAdapters1(index) {
                index += 1;
                let Ok(desc) = adapter.GetDesc1() else { continue };
                if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                    continue;
                }
                if best.as_ref().map_or(true, |(_, mem)| desc.DedicatedVideoMemory > *mem) {
                    let id = format!("luid_0x{:08x}_0x{:08x}", desc.AdapterLuid.HighPart, desc.AdapterLuid.LowPart);
                    best = Some((id, desc.DedicatedVideoMemory));
                }
            }
            best.map(|(id, mem)| (id, mem as f64 / GB))
        }
    }

    struct State {
        current: Option<Query>,
        /// The replacement, waiting for its second reading.
        next:    Option<Query>,
        adapter: Option<(String, f64)>,
    }

    static STATE: Mutex<Option<State>> = Mutex::new(None);

    /// Call once per sample (the usage number covers the time since the previous call).
    pub fn read() -> GpuReading {
        let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
        let st = guard.get_or_insert_with(|| State { current: Query::new(), next: None, adapter: main_adapter() });

        if let Some(next) = st.next.take() {
            st.current = Some(next);
            st.adapter = main_adapter(); // a driver restart gives the adapter a new id
        }
        let Some(q) = &st.current else { return GpuReading::default() };
        if unsafe { PdhCollectQueryData(q.query) } != 0 {
            st.current = Query::new();
            return GpuReading::default();
        }

        let id = st.adapter.as_ref().map(|(id, _)| id.as_str());
        let reading = GpuReading {
            percent:      busiest_engine(&values(q.usage), id),
            mem_used_gb:  id.and_then(|id| memory_of(&values(q.memory), id)).map(|b| b / GB),
            mem_total_gb: st.adapter.as_ref().map(|(_, gb)| *gb).filter(|gb| *gb > 0.0),
        };
        if q.made.elapsed() > RENEW_AFTER {
            st.next = Query::new();
        }
        reading
    }

    type Init = unsafe extern "C" fn() -> i32;
    type GetHandle = unsafe extern "C" fn(u32, *mut usize) -> i32;
    type GetTemp = unsafe extern "C" fn(usize, i32, *mut u32) -> i32;

    fn old_driver_nvml() -> Option<HMODULE> {
        let path = std::path::Path::new(&std::env::var_os("ProgramW6432")?).join(r"NVIDIA Corporation\NVSMI\nvml.dll");
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let flags = LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32;
        unsafe { LoadLibraryExW(PCWSTR(wide.as_ptr()), None, flags).ok() }
    }

    /// The first NVIDIA card and the function that reads its temperature, or which step failed.
    fn nvml() -> Result<(usize, GetTemp), String> {
        unsafe {
            // Current drivers put it in System32, older ones (391.xx and before) only in the
            // NVSMI folder. Both need administrator rights to write to.
            let dll = LoadLibraryExW(w!("nvml.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32)
                .ok()
                .or_else(old_driver_nvml)
                .ok_or("nvml.dll not found or not loadable")?;
            let init: Init = std::mem::transmute(GetProcAddress(dll, s!("nvmlInit_v2")).ok_or("no nvmlInit_v2")?);
            let handle: GetHandle = std::mem::transmute(
                GetProcAddress(dll, s!("nvmlDeviceGetHandleByIndex_v2")).ok_or("no nvmlDeviceGetHandleByIndex_v2")?,
            );
            let temp: GetTemp = std::mem::transmute(
                GetProcAddress(dll, s!("nvmlDeviceGetTemperature")).ok_or("no nvmlDeviceGetTemperature")?,
            );
            let code = init();
            if code != 0 {
                return Err(format!("nvmlInit_v2 returned {code}"));
            }
            let mut device = 0usize;
            let code = handle(0, &mut device);
            if code != 0 {
                return Err(format!("nvmlDeviceGetHandleByIndex_v2 returned {code}"));
            }
            // One test reading, so the log says whether the sensor answers.
            let mut degrees = 0u32;
            let code = temp(device, 0, &mut degrees);
            if code != 0 {
                return Err(format!("nvmlDeviceGetTemperature returned {code}"));
            }
            crate::applog::info("gpu", &format!("NVIDIA temperature works: {degrees} C"));
            Ok((device, temp))
        }
    }

    pub fn temperature() -> Option<f32> {
        static NVML: OnceLock<Option<(usize, GetTemp)>> = OnceLock::new();
        let (device, get) = (*NVML.get_or_init(|| nvml().map_err(|e| crate::applog::warn("gpu", &format!("no GPU temperature: {e}"))).ok()))?;
        let mut degrees = 0u32;
        // 0 = the GPU core sensor
        (unsafe { get(device, 0, &mut degrees) } == 0).then_some(degrees as f32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: &str = "luid_0x00000000_0x0000aaaa";

    fn item(pid: u32, luid: &str, engine: u32, value: f64) -> (String, f64) {
        (format!("pid_{pid}_{luid}_phys_0_eng_{engine}_engtype_3D"), value)
    }

    #[test]
    fn processes_on_one_engine_are_added_and_the_busiest_engine_wins() {
        let items = [item(1, A, 0, 30.0), item(2, A, 0, 25.0), item(1, A, 1, 40.0)];
        assert_eq!(busiest_engine(&items, Some(A)), Some(55.0));
    }

    #[test]
    fn other_adapters_are_ignored() {
        let other = "luid_0x00000000_0x0000bbbb";
        let items = [item(1, A, 0, 10.0), item(1, other, 0, 90.0)];
        assert_eq!(busiest_engine(&items, Some(A)), Some(10.0));
        assert_eq!(busiest_engine(&items, None), Some(90.0));
    }

    #[test]
    fn no_readings_is_none_and_the_total_is_capped() {
        assert_eq!(busiest_engine(&[], None), None);
        assert_eq!(busiest_engine(&[item(1, A, 0, 80.0), item(2, A, 0, 80.0)], None), Some(100.0));
    }

    #[test]
    fn upper_case_names_match_and_memory_is_per_adapter() {
        let items = [("luid_0x00000000_0x0000AAAA_phys_0".to_string(), 5.0)];
        assert_eq!(memory_of(&items, A), Some(5.0));
        assert_eq!(memory_of(&items, "luid_0x00000000_0x0000bbbb"), None);
    }
}
