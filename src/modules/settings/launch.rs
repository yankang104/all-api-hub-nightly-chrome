#[unsafe(no_mangle)]
pub extern "C" fn can_sync_launch_mode(
    pending: usize,
    submitted_before: u32,
    submitted_now: u32,
) -> bool {
    pending == 0 && submitted_before == submitted_now
}

#[repr(u32)]
pub enum LaunchModeAction {
    Apply,
    Ignore,
    Restore,
}

#[unsafe(no_mangle)]
pub extern "C" fn launch_mode_action(
    requested: u32,
    latest: u32,
    already_applied: bool,
) -> LaunchModeAction {
    match (requested == latest, already_applied) {
        (true, _) => LaunchModeAction::Apply,
        (false, true) => LaunchModeAction::Restore,
        (false, false) => LaunchModeAction::Ignore,
    }
}
