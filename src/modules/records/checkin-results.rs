#[repr(u32)]
pub enum BalanceChange {
    Unchanged,
    Used,
    Rewarded,
}

#[unsafe(no_mangle)]
pub extern "C" fn balance_change(total_increase: f64, used: f64) -> BalanceChange {
    const TOLERANCE: f64 = 1e-9;
    if total_increase > TOLERANCE {
        BalanceChange::Rewarded
    } else if used > TOLERANCE {
        BalanceChange::Used
    } else {
        BalanceChange::Unchanged
    }
}

struct BalanceSnapshot<'input> {
    present: bool,
    quota: f64,
    used_quota: f64,
    from_visible_text: bool,
    visible_path: &'input [f64],
}

fn read_balance_snapshot(values: &[f64], position: usize) -> (BalanceSnapshot<'_>, usize) {
    let path_start = position + 5;
    let path_end = path_start + values[position + 4] as usize;
    (
        BalanceSnapshot {
            present: values[position] != 0.0,
            quota: values[position + 1],
            used_quota: values[position + 2],
            from_visible_text: values[position + 3] != 0.0,
            visible_path: &values[path_start..path_end],
        },
        path_end,
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn compare_checkin_balances(pointer: *mut f64, values_length: usize) {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, values_length) };
    let (before, after_position) = read_balance_snapshot(values, 0);
    let (after, _) = read_balance_snapshot(values, after_position);
    if !before.present
        || !after.present
        || (before.from_visible_text
            && after.from_visible_text
            && !before.visible_path.is_empty()
            && !after.visible_path.is_empty()
            && before.visible_path != after.visible_path)
    {
        values[0] = 0.0;
        return;
    }
    let reward = after.quota + after.used_quota - (before.quota + before.used_quota);
    let usage_delta = after.used_quota - before.used_quota;
    let balance_delta = after.quota - before.quota;
    let quota_after = after.quota;
    let verdict = balance_change(reward, usage_delta) as u32 + 1;
    values[..5].copy_from_slice(&[
        verdict as f64,
        reward,
        usage_delta,
        balance_delta,
        quota_after,
    ]);
}

#[unsafe(no_mangle)]
pub extern "C" fn login_checkin_confirmed(
    already_today: bool,
    logged_in_now: bool,
    success_message: bool,
    increased_since_login: bool,
) -> bool {
    already_today || (logged_in_now && (success_message || increased_since_login))
}

#[repr(u32)]
pub enum CheckinResponse {
    Unreadable,
    Failed,
    Already,
    Success,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_response(
    failed: bool,
    already_flag: bool,
    success_flag: bool,
    already_message: bool,
    success_message: bool,
) -> CheckinResponse {
    if already_message || (already_flag && !failed) {
        CheckinResponse::Already
    } else if failed {
        CheckinResponse::Failed
    } else if success_flag || success_message {
        CheckinResponse::Success
    } else {
        CheckinResponse::Unreadable
    }
}

#[repr(u32)]
pub enum CheckinResponseDecision {
    Unreadable,
    Failed,
    Already,
    Success,
    AuthExpired,
    MissingEndpoint,
    UnreliableHttp,
    HtmlPage,
    UnsupportedHttp,
    BodyRequired,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_response_transport(
    status: f64,
    html_response: bool,
) -> CheckinResponseDecision {
    match () {
        _ if status == 401.0 || status == 403.0 => CheckinResponseDecision::AuthExpired,
        _ if status == 404.0 || status == 405.0 => CheckinResponseDecision::MissingEndpoint,
        _ if status == 408.0 || status >= 500.0 => CheckinResponseDecision::UnreliableHttp,
        _ if html_response => CheckinResponseDecision::HtmlPage,
        _ => CheckinResponseDecision::BodyRequired,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn resolve_checkin_response(
    status: f64,
    html_response: bool,
    object_payload: bool,
    payload_success: u32,
    data_success: u32,
    payload_already: bool,
    data_already: bool,
    payload_code: f64,
    payload_ret: f64,
    current_message: bool,
    already_message: bool,
    success_message: bool,
) -> CheckinResponseDecision {
    match checkin_response_transport(status, html_response) {
        CheckinResponseDecision::BodyRequired => {}
        decision => return decision,
    }
    if !object_payload && status >= 400.0 {
        return CheckinResponseDecision::UnsupportedHttp;
    }
    let failed = status >= 400.0 || payload_success == 1 || data_success == 1;
    let success_flag = current_message
        && (payload_success == 2
            || data_success == 2
            || payload_code == 0.0
            || payload_ret == 1.0);
    match checkin_response(
        failed,
        payload_already || data_already,
        success_flag,
        current_message && already_message,
        current_message && success_message,
    ) {
        CheckinResponse::Unreadable => CheckinResponseDecision::Unreadable,
        CheckinResponse::Failed => CheckinResponseDecision::Failed,
        CheckinResponse::Already => CheckinResponseDecision::Already,
        CheckinResponse::Success => CheckinResponseDecision::Success,
    }
}

#[repr(u32)]
pub enum DirectCheckinOutcome {
    IdentityChanged,
    LedgerReward,
    BalanceReward,
    Already,
    CheckedToday,
    Unverified,
}

#[unsafe(no_mangle)]
pub extern "C" fn direct_checkin_outcome(
    same_account: bool,
    new_reward_today: bool,
    balance_increased: bool,
    already_reported: bool,
    checked_today: bool,
) -> DirectCheckinOutcome {
    match () {
        _ if !same_account => DirectCheckinOutcome::IdentityChanged,
        _ if new_reward_today => DirectCheckinOutcome::LedgerReward,
        _ if balance_increased => DirectCheckinOutcome::BalanceReward,
        _ if already_reported => DirectCheckinOutcome::Already,
        _ if checked_today => DirectCheckinOutcome::CheckedToday,
        _ => DirectCheckinOutcome::Unverified,
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn recent_balance_index(
    pointer: *const f64,
    length: usize,
    started_at: f64,
    max_age: f64,
) -> i32 {
    let snapshots = unsafe { std::slice::from_raw_parts(pointer, length) };
    let mut selected = -1;
    let mut selected_at = f64::NEG_INFINITY;
    let mut has_symbol = false;
    for (index, snapshot) in snapshots.chunks_exact(4).enumerate() {
        let recorded_at = snapshot[0];
        let age = started_at - recorded_at;
        if !(0.0..=max_age).contains(&age) || !snapshot[1].is_finite() || !snapshot[2].is_finite() {
            continue;
        }
        let symbol = snapshot[3] != 0.0;
        if recorded_at > selected_at || (recorded_at == selected_at && symbol && !has_symbol) {
            selected = index as i32;
            selected_at = recorded_at;
            has_symbol = symbol;
        }
    }
    selected
}

#[unsafe(no_mangle)]
pub extern "C" fn new_daily_reward(already_recorded: bool, reward: f64) -> bool {
    !already_recorded && reward > 0.0
}

#[unsafe(no_mangle)]
pub extern "C" fn manual_reward_baseline(
    has_first: bool,
    first_at: f64,
    latest_at: f64,
    has_previous: bool,
    within_day_gain: f64,
    previous_day_gain: f64,
) -> u32 {
    let within_day = has_first && latest_at > first_at;
    if within_day && matches!(balance_change(within_day_gain, 0.0), BalanceChange::Rewarded) {
        return 1;
    }
    if has_previous
        && (!within_day || matches!(balance_change(previous_day_gain, 0.0), BalanceChange::Rewarded))
    {
        return 2;
    }
    u32::from(within_day)
}

#[unsafe(no_mangle)]
pub extern "C" fn balance_sample_limit(
    already_completed: bool,
    page_confirmed: bool,
    has_baseline: bool,
    visible_balance: bool,
    failed: bool,
    click_unconfirmed: bool,
) -> u32 {
    if already_completed || page_confirmed {
        return 1;
    }
    if click_unconfirmed {
        return 3;
    }
    match (has_baseline, visible_balance, failed) {
        (true, true, true) => 12,
        (true, false, true) => 8,
        (true, true, false) => 10,
        _ => 3,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn daily_balance_positions(recorded_at: f64, first: f64, latest: f64) -> u32 {
    let replace_first = first.is_nan() || recorded_at < first;
    let replace_latest = latest.is_nan() || recorded_at >= latest;
    u32::from(replace_first) | (u32::from(replace_latest) << 1)
}
