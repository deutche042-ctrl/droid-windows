//! Windows Job Object wrapper for process-tree ownership.
//!
//! The host assigns each spawned runtime adapter (and provider helper) to a
//! kill-on-close Job Object before any prompt is written, so the adapter, Pi
//! child, and any descendants are terminated together on cancel/timeout/exit.

use std::process::Child;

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
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x2000;

    pub struct JobHandle {
        handle: *mut c_void,
    }

    unsafe impl Send for JobHandle {}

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
        use std::os::windows::io::AsRawHandle;
        self.job.assign(child.as_raw_handle() as *mut std::ffi::c_void)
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
        Ok(())
    }

    pub fn terminate(&self) {}
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};

    #[test]
    fn job_terminates_assigned_child() {
        let tree = ProcessTree::create().expect("job");
        let mut child = Command::new("cmd")
            .args(["/C", "ping -n 20 127.0.0.1 > nul"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn");
        tree.assign(&child).expect("assign");
        tree.terminate();
        let status = child.wait().expect("wait");
        assert!(!status.success());
    }

    #[test]
    fn job_contains_grandchild_tree_and_closes_inherited_pipes() {
        let tree = ProcessTree::create().expect("job");
        let mut child = Command::new("cmd")
            .args([
                "/C",
                "start /B ping -n 30 127.0.0.1 & ping -n 30 127.0.0.1",
            ])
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
