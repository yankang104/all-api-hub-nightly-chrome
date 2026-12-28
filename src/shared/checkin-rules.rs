#[path = "../modules/accounts/identity.rs"]
mod identity;
#[path = "../modules/accounts/login-state.rs"]
mod login_state;
#[path = "../modules/sites/checkin.rs"]
mod site_checkin;
#[path = "../modules/learning/progress.rs"]
mod learning_progress;
#[path = "../modules/proxies/lease.rs"]
mod proxy_lease;
#[path = "../modules/slider/trajectory.rs"]
mod slider_trajectory;
#[path = "../modules/checkin/engine.rs"]
mod checkin_engine;
#[path = "../modules/checkin/queue.rs"]
mod queue;
#[path = "../modules/checkin/workflow.rs"]
mod workflow;
#[path = "../modules/records/checkin-results.rs"]
mod checkin_results;
#[path = "../modules/settings/launch.rs"]
mod launch;

#[unsafe(no_mangle)]
pub extern "C" fn rules_alloc_u32(length: usize) -> *mut u32 {
    Box::into_raw(vec![0; length].into_boxed_slice()) as *mut u32
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn rules_free_u32(pointer: *mut u32, length: usize) {
    unsafe { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(pointer, length))) }
}

#[unsafe(no_mangle)]
pub extern "C" fn rules_alloc_f64(length: usize) -> *mut f64 {
    Box::into_raw(vec![0.0; length].into_boxed_slice()) as *mut f64
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn rules_free_f64(pointer: *mut f64, length: usize) {
    unsafe { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(pointer, length))) }
}
