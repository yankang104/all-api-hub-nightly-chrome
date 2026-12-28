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
    has_bound_id: bool,
    id_present: bool,
    same_id: bool,
    identifier_conflict: bool,
    identifier_matches: bool,
    identifier_comparable: bool,
) -> AccountMatch {
    let comparable_id = has_bound_id && id_present;
    if belongs_to_other || (comparable_id && !same_id) {
        return AccountMatch::Mismatch;
    }
    if !live_identity {
        return AccountMatch::Unknown;
    }
    if comparable_id {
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
    comparable_id: bool,
    same_id: bool,
    identifier_conflict: bool,
    same_identifier: bool,
) -> bool {
    same_source
        && if comparable_id {
            same_id
        } else {
            !identifier_conflict && same_identifier
        }
}

#[repr(u32)]
pub enum IdentityAction {
    Reuse,
    Confirm,
    SwitchMismatch,
    StopMismatch,
    ReadCheckinPage,
    StopManual,
    SwitchUnknown,
    StopUnknown,
}

#[unsafe(no_mangle)]
pub extern "C" fn checkin_identity_action(
    confirmed_this_run: bool,
    confirmed: bool,
    mismatch: bool,
    external: bool,
    manual: bool,
    can_switch: bool,
    has_checkin_page: bool,
) -> IdentityAction {
    let switch_allowed = !external || can_switch;
    if mismatch {
        return if switch_allowed {
            IdentityAction::SwitchMismatch
        } else {
            IdentityAction::StopMismatch
        };
    }
    if confirmed_this_run {
        IdentityAction::Reuse
    } else if confirmed {
        IdentityAction::Confirm
    } else if has_checkin_page {
        IdentityAction::ReadCheckinPage
    } else if manual {
        IdentityAction::StopManual
    } else if switch_allowed {
        IdentityAction::SwitchUnknown
    } else {
        IdentityAction::StopUnknown
    }
}
