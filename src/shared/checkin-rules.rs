#[repr(u32)]
pub enum AccountMatch {
    Unknown,
    Confirmed,
    Mismatch,
}

#[unsafe(no_mangle)]
pub extern "C" fn account_match(
    live_identity: bool,
    belongs_to_other: bool,
    id_required: bool,
    id_present: bool,
    same_id: bool,
    identifier_conflict: bool,
    identifier_matches: bool,
    identifier_comparable: bool,
) -> AccountMatch {
    if belongs_to_other || (id_required && id_present && !same_id) {
        return AccountMatch::Mismatch;
    }
    if !live_identity || (id_required && !id_present) {
        return AccountMatch::Unknown;
    }
    if id_required {
        return AccountMatch::Confirmed;
    }
    if identifier_conflict {
        return AccountMatch::Mismatch;
    }
    if identifier_matches {
        return AccountMatch::Confirmed;
    }
    if identifier_comparable {
        return AccountMatch::Mismatch;
    }
    AccountMatch::Unknown
}

#[unsafe(no_mangle)]
pub extern "C" fn stable_identity(
    same_source: bool,
    has_id: bool,
    same_id: bool,
    same_login: bool,
    same_email: bool,
) -> bool {
    same_source
        && if has_id {
            same_id
        } else {
            same_login && same_email
        }
}

#[repr(u32)]
pub enum LoginState {
    Away,
    SecondFactor,
    Challenge,
    CompletionRequired,
    LoginRejected,
    LoginForm,
    IdentityPending,
    IdentityConflict,
    StableIdentity,
    IdentityUnstable,
    IdentityVerifying,
    PageControls,
}

#[unsafe(no_mangle)]
pub extern "C" fn login_state(
    same_origin: bool,
    second_factor: bool,
    challenge: bool,
    completion_required: bool,
    login_error: bool,
    login_form: bool,
    identity_pending: bool,
    identity_conflict: bool,
    stable: bool,
    previous_identity: bool,
    current_identity: bool,
    repeated_read: bool,
) -> LoginState {
    match () {
        _ if !same_origin => LoginState::Away,
        _ if second_factor => LoginState::SecondFactor,
        _ if challenge => LoginState::Challenge,
        _ if completion_required => LoginState::CompletionRequired,
        _ if login_error => LoginState::LoginRejected,
        _ if login_form => LoginState::LoginForm,
        _ if identity_pending => LoginState::IdentityPending,
        _ if identity_conflict => LoginState::IdentityConflict,
        _ if stable => LoginState::StableIdentity,
        _ if previous_identity || (current_identity && repeated_read) => {
            LoginState::IdentityUnstable
        }
        _ if current_identity => LoginState::IdentityVerifying,
        _ => LoginState::PageControls,
    }
}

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
