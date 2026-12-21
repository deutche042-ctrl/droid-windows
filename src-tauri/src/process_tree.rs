//! Windows Job Object wrapper for process-tree ownership.
//!
//! The host assigns each spawned runtime adapter (and provider helper) to a
//! kill-on-close Job Object before any prompt is written, so the adapter, Pi
//! child, and any descendants are terminated together on cancel/timeout/exit.

use std::process::Child;

#[cfg(test)]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(test)]
use std::sync::Mutex;

#[cfg(test)]
pub(crate) static ASSIGN_TEST_LOCK: Mutex<()> = Mutex::new(());

#[cfg(test)]
static FAIL_NEXT_ASSIGN: AtomicBool = AtomicBool::new(false);

/// Test-only hook used to exercise the host's assignment-failure ordering
/// deterministically without spawning Pi.
#[cfg(test)]
pub(crate) fn fail_next_assign() {
    FAIL_NEXT_ASSIGN.store(true, Ordering::SeqCst);
}

fn consume_test_assign_failure() -> bool {
    #[cfg(test)]
    {
        FAIL_NEXT_ASSIGN.swap(false, Ordering::SeqCst)
    }
    #[cfg(not(test))]
    {
        false
    }
}

#[cfg(target_os = "windows")]
mod windows_job {
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};

    #[repr(C)]
    #[allow(dead_code)]
    struct BasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    #[allow(dead_code)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    #[allow(dead_code)]
    struct ExtendedLimitInformation {
        basic_limit_information: BasicLimitInformation,
        io_info: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(attributes: *mut c_void, name: *const u16) -> *mut c_void;
        fn SetInformationJobObject(
            job: *mut c_void,
            info_class: u32,
            info: *const c_void,
            length: u32,
        ) -> i32;
        fn AssignProcessToJobObject(job: *mut c_void, process: *mut c_void) -> i32;
        fn TerminateJobObject(job: *mut c_void, exit_code: u32) -> i32;
        fn IsProcessInJob(process: *mut c_void, job: *mut c_void, result: *mut i32) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x2000;

    pub struct JobHandle {
        handle: *mut c_void,
    }

    unsafe impl Send for JobHandle {}
    // A Job Object handle is immutable after creation and its Win32 operations
    // are synchronized by the kernel, so shared reads/termination are safe.
    unsafe impl Sync for JobHandle {}

    impl JobHandle {
        pub fn create() -> Result<Self, String> {
            let handle = unsafe { CreateJobObjectW(std::ptr::null_mut(), std::ptr::null()) };
            if handle.is_null() {
                return Err("Unable to create the runtime containment job.".to_string());
            }
            let mut info: ExtendedLimitInformation = unsafe { zeroed() };
            info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let set_ok = unsafe {
                SetInformationJobObject(
                    handle,
                    JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                    &info as *const ExtendedLimitInformation as *const c_void,
                    size_of::<ExtendedLimitInformation>() as u32,
                )
            };
            if set_ok == 0 {
                unsafe {
                    CloseHandle(handle);
                }
                return Err("Unable to configure the runtime containment job.".to_string());
            }
            Ok(Self { handle })
        }

        pub fn assign(&self, process: *mut c_void) -> Result<(), String> {
            let ok = unsafe { AssignProcessToJobObject(self.handle, process) };
            if ok == 0 {
                Err("Unable to assign the runtime process to its containment job.".to_string())
            } else {
                Ok(())
            }
        }

        pub fn contains_process(&self, process: *mut c_void) -> Result<bool, String> {
            let mut result = 0i32;
            let ok = unsafe { IsProcessInJob(process, self.handle, &mut result) };
            if ok == 0 {
                Err("Unable to query runtime process Job membership.".to_string())
            } else {
                Ok(result != 0)
            }
        }

        pub fn terminate(&self) {
            unsafe {
                TerminateJobObject(self.handle, 1);
            }
        }
    }

    impl Drop for JobHandle {
        fn drop(&mut self) {
            if !self.handle.is_null() {
                unsafe {
                    CloseHandle(self.handle);
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
#[allow(dead_code)]
mod process_queries {
    use std::ffi::c_void;

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const SYNCHRONIZE: u32 = 0x0010_0000;
    const WAIT_OBJECT_0: u32 = 0;

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
        fn WaitForSingleObject(handle: *mut c_void, milliseconds: u32) -> u32;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    pub fn process_handle(pid: u32) -> *mut c_void {
        unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) }
    }

    pub fn close_handle(handle: *mut c_void) {
        unsafe {
            CloseHandle(handle);
        }
    }

    pub fn wait_for_exit(pid: u32, timeout: std::time::Duration) -> bool {
        let deadline = std::time::Instant::now() + timeout;
        loop {
            let handle =
                unsafe { OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
            if handle.is_null() {
                return true;
            }
            let wait = unsafe { WaitForSingleObject(handle, 0) };
            unsafe {
                CloseHandle(handle);
            }
            if wait == WAIT_OBJECT_0 {
                return true;
            }
            if std::time::Instant::now() >= deadline {
                return false;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
}

#[cfg(target_os = "windows")]
pub struct ProcessTree {
    job: windows_job::JobHandle,
}

#[cfg(target_os = "windows")]
impl ProcessTree {
    pub fn create() -> Result<Self, String> {
        Ok(Self {
            job: windows_job::JobHandle::create()?,
        })
    }

    pub fn assign(&self, child: &Child) -> Result<(), String> {
        if consume_test_assign_failure() {
            return Err("simulated Job Object assignment failure".to_string());
        }
        use std::os::windows::io::AsRawHandle;
        self.job.assign(child.as_raw_handle())
    }

    pub fn contains(&self, child: &Child) -> Result<bool, String> {
        use std::os::windows::io::AsRawHandle;
        self.job.contains_process(child.as_raw_handle())
    }

    pub fn contains_pid(&self, pid: u32) -> Result<bool, String> {
        let handle = process_queries::process_handle(pid);
        if handle.is_null() {
            return Err("Unable to open the runtime process for Job membership check.".to_string());
        }
        let result = self.job.contains_process(handle);
        process_queries::close_handle(handle);
        result
    }

    pub fn terminate(&self) {
        self.job.terminate();
    }
}

#[cfg(not(target_os = "windows"))]
pub struct ProcessTree;

#[cfg(not(target_os = "windows"))]
impl ProcessTree {
    pub fn create() -> Result<Self, String> {
        Ok(Self)
    }

    pub fn assign(&self, _child: &Child) -> Result<(), String> {
        if consume_test_assign_failure() {
            return Err("simulated Job Object assignment failure".to_string());
        }
        Ok(())
    }

    pub fn contains(&self, _child: &Child) -> Result<bool, String> {
        Ok(false)
    }

    pub fn contains_pid(&self, _pid: u32) -> Result<bool, String> {
        Ok(false)
    }

    pub fn terminate(&self) {}
}

#[cfg(all(test, target_os = "windows"))]
pub(crate) fn wait_for_process_exit(pid: u32, timeout: std::time::Duration) -> bool {
    process_queries::wait_for_exit(pid, timeout)
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};

    #[test]
    fn job_terminates_assigned_child() {
        let _guard = ASSIGN_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let tree = ProcessTree::create().expect("job");
        let mut child = Command::new("cmd")
            .args(["/C", "ping -n 20 127.0.0.1 > nul"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn");
        tree.assign(&child).expect("assign");
        assert!(tree.contains(&child).expect("contains"));
        assert!(tree.contains_pid(child.id()).expect("contains pid"));
        tree.terminate();
        let status = child.wait().expect("wait");
        assert!(!status.success());
    }

    #[test]
    fn job_contains_grandchild_tree_and_closes_inherited_pipes() {
        let _guard = ASSIGN_TEST_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let tree = ProcessTree::create().expect("job");
        let child = Command::new("cmd")
            .args(["/C", "start /B ping -n 30 127.0.0.1 & ping -n 30 127.0.0.1"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn");
        tree.assign(&child).expect("assign");
        let started = std::time::Instant::now();
        tree.terminate();
        let output = child.wait_with_output().expect("wait");
        assert!(!output.status.success());
        assert!(started.elapsed() < std::time::Duration::from_secs(10));
    }
}
