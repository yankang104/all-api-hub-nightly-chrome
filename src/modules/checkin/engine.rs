use std::collections::HashSet;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn next_checkin_schedule(
    pointer: *const f64,
    length: usize,
    enabled: bool,
    weekdays: u32,
    now: f64,
) -> i32 {
    if !enabled {
        return -1;
    }
    let candidates = unsafe { std::slice::from_raw_parts(pointer, length) };
    candidates
        .chunks_exact(2)
        .position(|candidate| {
            weekdays & (1 << candidate[0] as u32) != 0 && candidate[1] > now
        })
        .map_or(-1, |index| index as i32)
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_schedule_due(
    enabled: bool,
    weekdays: u32,
    weekday: u32,
    scheduled_at: f64,
    now: f64,
) -> bool {
    enabled && weekdays & (1 << weekday) != 0 && scheduled_at <= now
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn select_scheduled_checkins(pointer: *mut u32, length: usize) -> u32 {
    let accounts = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let mut selected = 0;
    for position in (0..length).step_by(4) {
        let status = accounts[position + 2];
        let interrupted = accounts[position + 3] != 0;
        if accounts[position + 1] != 0
            && !matches!(status, 1 | 2 | 3)
            && !(status == 4 && interrupted)
        {
            accounts[selected] = accounts[position];
            selected += 1;
        }
    }
    selected as u32
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn interrupted_checkins(
    pointer: *mut u32,
    length: usize,
    occupied_count: usize,
) -> u32 {
    let accounts = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let occupied: HashSet<u32> = accounts[..occupied_count].iter().copied().collect();
    let mut interrupted_count = 0;
    for position in occupied_count..length {
        if !occupied.contains(&accounts[position]) {
            accounts[interrupted_count] = accounts[position];
            interrupted_count += 1;
        }
    }
    interrupted_count as u32
}

#[unsafe(no_mangle)]
pub extern "C" fn can_start_direct_checkin(
    supports_api: bool,
    manual_login: bool,
    learned_checkin: bool,
    has_bound_user: bool,
    has_identity_endpoint: bool,
    uses_proxy: bool,
    account_count: usize,
    duplicate_identity: bool,
    disabled_until: f64,
    now: f64,
) -> bool {
    supports_api
        && !manual_login
        && !learned_checkin
        && has_bound_user
        && has_identity_endpoint
        && !uses_proxy
        && account_count == 1
        && !duplicate_identity
        && now >= disabled_until
}

#[repr(u32)]
pub enum DirectAction {
    Complete,
    StopUnverified,
    OpenPage,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn finish_direct_attempt(
    pointer: *mut f64,
    verdict: u32,
    now: f64,
) -> DirectAction {
    let statistics = unsafe { std::slice::from_raw_parts_mut(pointer, 3) };
    match verdict {
        0 => {
            statistics.copy_from_slice(&[0.0, 0.0, 0.0]);
            DirectAction::Complete
        }
        5 => {
            statistics[2] = 3.0;
            DirectAction::StopUnverified
        }
        1 => {
            statistics[0] += 1.0;
            if statistics[0] >= 3.0 {
                statistics[1] = now + 86_400_000.0;
            }
            statistics[2] = 1.0;
            DirectAction::OpenPage
        }
        _ => {
            statistics[2] = verdict as f64;
            DirectAction::OpenPage
        }
    }
}

#[repr(u32)]
pub enum CheckinEntry {
    Identify,
    Login,
    Token,
    Stop,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_entry(
    authenticated: bool,
    login_available: bool,
    token_login: bool,
) -> CheckinEntry {
    match (authenticated, login_available, token_login) {
        (true, _, _) => CheckinEntry::Identify,
        (_, _, true) => CheckinEntry::Token,
        (_, true, _) => CheckinEntry::Login,
        _ => CheckinEntry::Stop,
    }
}

#[repr(u32)]
pub enum CheckinCompletion {
    Finish,
    RejectUnconfirmed,
    Logout,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_completion(
    confirmed: bool,
    successful: bool,
    requires_identity: bool,
) -> CheckinCompletion {
    if confirmed {
        CheckinCompletion::Logout
    } else if successful && requires_identity {
        CheckinCompletion::RejectUnconfirmed
    } else {
        CheckinCompletion::Finish
    }
}

#[repr(u32)]
pub enum LogoutAction {
    AlreadySignedOut,
    VerificationFailed,
    Blocked,
    Identify,
}

#[unsafe(no_mangle)]
pub extern "C" fn logout_action(
    login_visible: bool,
    verifying: bool,
    blocked: bool,
) -> LogoutAction {
    if login_visible {
        LogoutAction::AlreadySignedOut
    } else if verifying {
        LogoutAction::VerificationFailed
    } else if blocked {
        LogoutAction::Blocked
    } else {
        LogoutAction::Identify
    }
}
