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
enum LoginReason {
    IdentitySourcesDisagree = 6,
    StableApiIdentity = 8,
    IdentityUnstable = 9,
    IdentityVerifying = 10,
    NetworkPageIdentity = 12,
    StablePageIdentity = 13,
    SessionProbeRejected = 14,
    SuccessIndicator = 15,
    LogoutControl = 16,
    CheckinControl = 17,
    AccountShellUnverified = 18,
    LoginEntryVisible = 19,
    SuccessEvidenceMissing = 20,
    SessionTokenMissing = 21,
    IdentityResponseUnusable = 22,
    IdentityApiUnavailable = 23,
}

const NO_LOGIN_REASON: u32 = u32::MAX;

#[unsafe(no_mangle)]
pub extern "C" fn login_page_evidence(
    success_indicator: bool,
    logout_control: bool,
    checkin_control: bool,
    account_shell_visible: bool,
    login_entry: bool,
) -> u32 {
    match () {
        _ if success_indicator => LoginReason::SuccessIndicator as u32,
        _ if logout_control => LoginReason::LogoutControl as u32,
        _ if checkin_control => LoginReason::CheckinControl as u32,
        _ if account_shell_visible => LoginReason::AccountShellUnverified as u32,
        _ if login_entry => LoginReason::LoginEntryVisible as u32,
        _ => LoginReason::SuccessEvidenceMissing as u32,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn login_state_evidence(
    state: u32,
    session_rejected: bool,
    page_corroborated: bool,
    api_identity: bool,
    success_indicator: bool,
    logout_control: bool,
    checkin_control: bool,
    account_shell_visible: bool,
    login_entry: bool,
) -> u32 {
    match state {
        state if state == LoginState::IdentityPending as u32 && session_rejected => {
            LoginReason::SessionProbeRejected as u32
        }
        state if state == LoginState::StableIdentity as u32 => {
            if page_corroborated {
                LoginReason::NetworkPageIdentity as u32
            } else if api_identity {
                LoginReason::StableApiIdentity as u32
            } else {
                LoginReason::StablePageIdentity as u32
            }
        }
        state if state == LoginState::PageControls as u32 => login_page_evidence(
            success_indicator,
            logout_control,
            checkin_control,
            account_shell_visible,
            login_entry,
        ),
        state => state,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn login_probe_reason(
    session_token_missing: bool,
    session_rejected: bool,
    response_unusable: bool,
    api_unavailable: bool,
) -> u32 {
    match () {
        _ if session_token_missing => LoginReason::SessionTokenMissing as u32,
        _ if session_rejected => LoginReason::SessionProbeRejected as u32,
        _ if response_unusable => LoginReason::IdentityResponseUnusable as u32,
        _ if api_unavailable => LoginReason::IdentityApiUnavailable as u32,
        _ => NO_LOGIN_REASON,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn login_observed_state(
    reason: u32,
    authenticated: bool,
    identity: bool,
    remembered_identity: bool,
) -> u32 {
    if reason == LoginState::LoginForm as u32 {
        1
    } else if authenticated && !identity && remembered_identity {
        2
    } else {
        0
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn login_wait_interrupted(
    status: u32,
    reason: u32,
    stop_on_login_form: bool,
) -> bool {
    status == 2
        || status == 3
        || reason == LoginState::Away as u32
        || reason == LoginReason::SessionProbeRejected as u32
        || (stop_on_login_form && reason == LoginState::LoginForm as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn login_sample_update(
    previous_identity: bool,
    current_identity: bool,
    identity_pending: bool,
) -> u32 {
    u32::from(previous_identity) | (u32::from(current_identity || identity_pending) << 1)
}

#[repr(u32)]
enum LoginWaitAction {
    Wait,
    ReturnState,
    ReadIdentity,
    ReturnRejectedProbe,
    RepeatImmediately,
    ReturnUnstableIdentity,
    ReturnRememberedIdentity,
    ReturnProbe,
    ReturnProbeWithPage,
}

fn login_deadline_action(reason: u32, last_identity_reason: u32, last_probe_reason: u32) -> u32 {
    if reason == LoginReason::IdentityVerifying as u32
        || reason == LoginReason::IdentityUnstable as u32
        || last_identity_reason == LoginReason::IdentityVerifying as u32
        || last_identity_reason == LoginReason::IdentityUnstable as u32
    {
        return LoginWaitAction::ReturnUnstableIdentity as u32;
    }
    if last_identity_reason != NO_LOGIN_REASON {
        return LoginWaitAction::ReturnRememberedIdentity as u32;
    }
    if last_probe_reason != NO_LOGIN_REASON {
        if reason == LoginReason::AccountShellUnverified as u32 {
            return LoginWaitAction::ReturnProbeWithPage as u32;
        }
        if reason == LoginReason::SuccessEvidenceMissing as u32
            || reason == LoginReason::LoginEntryVisible as u32
        {
            return LoginWaitAction::ReturnProbe as u32;
        }
    }
    LoginWaitAction::ReturnState as u32
}

#[unsafe(no_mangle)]
pub extern "C" fn login_wait_action(
    after_identity: bool,
    status: u32,
    reason: u32,
    last_identity_reason: u32,
    last_probe_reason: u32,
    stop_on_login_form: bool,
    identity_reader: bool,
    login_form: bool,
    deadline_reached: bool,
    success_controls: bool,
) -> u32 {
    if after_identity {
        if last_probe_reason == LoginReason::SessionProbeRejected as u32 {
            return LoginWaitAction::ReturnRejectedProbe as u32;
        }
        if status == 1 {
            return LoginWaitAction::ReturnState as u32;
        }
        let remember_identity = reason == LoginReason::IdentityVerifying as u32
            || reason == LoginReason::IdentityUnstable as u32
            || reason == LoginReason::IdentitySourcesDisagree as u32;
        let memory_flag = if remember_identity { 256 } else { 0 };
        let remembered_reason = if remember_identity { reason } else { last_identity_reason };
        if reason == LoginReason::IdentityVerifying as u32 && success_controls {
            return memory_flag | LoginWaitAction::RepeatImmediately as u32;
        }
        if stop_on_login_form
            && reason == LoginReason::LoginEntryVisible as u32
            && remembered_reason == NO_LOGIN_REASON
            && last_probe_reason == NO_LOGIN_REASON
        {
            return LoginWaitAction::ReturnState as u32;
        }
        if deadline_reached {
            return memory_flag | login_deadline_action(reason, remembered_reason, last_probe_reason);
        }
        return memory_flag | LoginWaitAction::Wait as u32;
    }
    if status == 1 && (!identity_reader || deadline_reached) {
        return LoginWaitAction::ReturnState as u32;
    }
    if identity_reader && !login_form && !deadline_reached {
        return LoginWaitAction::ReadIdentity as u32;
    }
    if deadline_reached {
        return login_deadline_action(reason, last_identity_reason, last_probe_reason);
    }
    LoginWaitAction::Wait as u32
}

#[repr(u32)]
pub enum LoginRequirement {
    Ready,
    UnknownMethod,
    MissingUsername,
    MissingPassword,
    MissingGithubCredentials,
    MissingPasskey,
    MissingToken,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_login_requirement(
    method: u32,
    has_username: bool,
    has_password: bool,
    has_github_credentials: bool,
    has_passkey: bool,
    has_token: bool,
    has_session: bool,
) -> LoginRequirement {
    match method {
        0 => LoginRequirement::UnknownMethod,
        _ if method > 7 => LoginRequirement::UnknownMethod,
        _ if !has_username => LoginRequirement::MissingUsername,
        1 if !has_password => LoginRequirement::MissingPassword,
        2 if !has_github_credentials => LoginRequirement::MissingGithubCredentials,
        3 if !has_passkey => LoginRequirement::MissingPasskey,
        4 if !has_token && !has_session => LoginRequirement::MissingToken,
        _ => LoginRequirement::Ready,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn can_use_checkin_identity(
    method: u32,
    from_api: bool,
    verified_login: bool,
    verified_learning: bool,
) -> bool {
    !matches!(method, 2 | 3 | 5 | 6) || from_api || verified_login || verified_learning
}
