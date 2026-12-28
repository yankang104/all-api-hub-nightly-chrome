#[repr(u32)]
pub enum CheckinFlow {
    Configured,
    Workflow,
    LearnedLogin,
}

#[repr(u32)]
pub enum SiteFamily {
    Unsupported,
    Sub2Api,
    VoApiV2,
    NewApi,
}

#[unsafe(no_mangle)]
pub extern "C" fn site_family_for_type(site_type_code: u32) -> SiteFamily {
    match site_type_code {
        1 => SiteFamily::Sub2Api,
        2 => SiteFamily::VoApiV2,
        3 => SiteFamily::NewApi,
        _ => SiteFamily::Unsupported,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn site_checkin_flow(
    workflow: bool,
    login_only: bool,
    learned_login: bool,
) -> CheckinFlow {
    if workflow {
        CheckinFlow::Workflow
    } else if login_only && learned_login {
        CheckinFlow::LearnedLogin
    } else {
        CheckinFlow::Configured
    }
}

#[repr(u32)]
pub enum LogoutMethod {
    Api,
    Button,
    Browser,
}

#[unsafe(no_mangle)]
pub extern "C" fn site_logout_method(has_api: bool, has_button: bool) -> LogoutMethod {
    match (has_api, has_button) {
        (true, _) => LogoutMethod::Api,
        (_, true) => LogoutMethod::Button,
        _ => LogoutMethod::Browser,
    }
}

#[repr(u32)]
pub enum BalanceSource {
    Current,
    BeforeButton,
    BeforeLogin,
    BeforeRelogin,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_balance_source(
    relogin: bool,
    resumed_button: bool,
    login_baseline: bool,
) -> BalanceSource {
    match (relogin, resumed_button, login_baseline) {
        (true, _, _) => BalanceSource::BeforeRelogin,
        (_, true, _) => BalanceSource::BeforeButton,
        (_, _, true) => BalanceSource::BeforeLogin,
        _ => BalanceSource::Current,
    }
}
