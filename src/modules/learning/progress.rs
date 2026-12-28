#[repr(u32)]
pub enum LearningStage {
    Login,
    Profile,
    Checkin,
    Done,
}

#[repr(u32)]
pub enum CheckinEvidence {
    None,
    Action,
    Confirmed,
    Already,
}

#[derive(Default)]
struct LearningProgress {
    logged_out: bool,
    credentials: bool,
    form_submitted: bool,
    oauth_started: bool,
    signed_in: bool,
    reached_checkin: bool,
    evidence: u32,
}

impl LearningProgress {
    fn recorded_login(&self) -> bool {
        self.oauth_started || (self.credentials && self.form_submitted)
    }

    fn stage(&self, learns_checkin: bool) -> LearningStage {
        if !self.signed_in {
            LearningStage::Login
        } else if self.evidence != 0 || (!learns_checkin && self.recorded_login()) {
            LearningStage::Done
        } else if self.reached_checkin {
            LearningStage::Checkin
        } else {
            LearningStage::Profile
        }
    }

    fn record(&mut self, event: &[u32], learns_checkin: bool) {
        let [logout, filled, form_submitted, oauth_started, login_state, checkin_page, evidence] =
            event else { unreachable!() };
        if *logout != 0 {
            *self = Self { logged_out: true, ..Self::default() };
            return;
        }
        self.credentials |= *filled != 0;
        self.form_submitted |= *form_submitted != 0;
        self.oauth_started |= *oauth_started != 0;
        if *form_submitted != 0 || *oauth_started != 0 || *login_state == 2 {
            self.signed_in = false;
            self.reached_checkin = false;
            self.evidence = CheckinEvidence::None as u32;
        }
        if *login_state == 1 {
            self.signed_in = true;
        }
        if !self.signed_in {
            return;
        }
        if !learns_checkin {
            self.logged_out &= !self.recorded_login();
            return;
        }
        if self.form_submitted || self.oauth_started || self.credentials {
            self.logged_out = false;
        }
        self.reached_checkin |= *checkin_page != 0;
        self.evidence = self.evidence.max(*evidence);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn learning_progress(pointer: *mut u32, length: usize, learns_checkin: bool) {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let (result, events) = values.split_at_mut(7);
    let mut progress = LearningProgress::default();
    for event in events.chunks_exact(7) {
        progress.record(event, learns_checkin);
    }
    let login_checkin = learns_checkin
        && progress.recorded_login()
        && progress.signed_in
        && !progress.logged_out
        && progress.evidence == 0
        && !progress.reached_checkin;
    result.copy_from_slice(&[
        progress.stage(learns_checkin) as u32,
        progress.evidence,
        progress.credentials as u32,
        progress.signed_in as u32,
        progress.recorded_login() as u32,
        progress.logged_out as u32,
        login_checkin as u32,
    ]);
}

#[unsafe(no_mangle)]
pub extern "C" fn learning_session_status(created_at: f64, now: f64, event_count: usize) -> u32 {
    if !created_at.is_finite() || now - created_at > 1_800_000.0 {
        1
    } else if event_count >= 100 {
        2
    } else {
        0
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn classify_click_evidence(
    login_path: bool,
    login_action: bool,
    submit_non_checkin: bool,
    logout_event: bool,
    account_label: bool,
    evidence_already: bool,
    evidence_success: bool,
    external_navigation: bool,
    lottery_action: bool,
    checkin_label: bool,
) -> CheckinEvidence {
    if login_path
        || (login_action && !submit_non_checkin)
        || logout_event
        || account_label
    {
        return CheckinEvidence::None;
    }
    if evidence_already {
        return CheckinEvidence::Already;
    }
    if evidence_success {
        return CheckinEvidence::Confirmed;
    }
    if external_navigation {
        return CheckinEvidence::None;
    }
    if lottery_action || checkin_label {
        CheckinEvidence::Action
    } else {
        CheckinEvidence::None
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn classify_after_text_evidence(
    already_visible: bool,
    confirmed_visible: bool,
) -> CheckinEvidence {
    if already_visible {
        CheckinEvidence::Already
    } else if confirmed_visible {
        CheckinEvidence::Confirmed
    } else {
        CheckinEvidence::None
    }
}

#[repr(u32)]
pub enum LearningPrompt {
    Save,
    LoginOnly,
    ConfirmWorkflow,
}

#[unsafe(no_mangle)]
pub extern "C" fn learning_completion_prompt(
    learns_checkin: bool,
    prompted: bool,
    login_requested: bool,
    has_login: bool,
    can_learn_login: bool,
    has_checkin: bool,
    workflow: bool,
    has_evidence: bool,
) -> LearningPrompt {
    if !learns_checkin || prompted {
        return LearningPrompt::Save;
    }
    if !login_requested && has_login && can_learn_login && !has_checkin {
        LearningPrompt::LoginOnly
    } else if workflow && !has_evidence {
        LearningPrompt::ConfirmWorkflow
    } else {
        LearningPrompt::Save
    }
}
