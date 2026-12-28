use std::collections::HashSet;

const HEADER_LENGTH: usize = 18;
const ENQUEUE: u32 = 1;
const CLAIM: u32 = 2;
const BIND: u32 = 3;
const RELEASE: u32 = 4;
const FINISH: u32 = 5;
const CANCEL: u32 = 6;
const REBIND: u32 = 7;
const SYNC_SCHEDULE: u32 = 8;

struct Queue {
    account: u32,
    tab: u32,
    launching: bool,
    pending: Vec<u32>,
    scheduled: bool,
    scheduled_account: u32,
    scheduled_pending: Vec<u32>,
}

impl Queue {
    fn enqueue(&mut self, requests: &[u32], scheduled: bool, previous_day: bool) -> usize {
        let mut occupied: HashSet<u32> = self.pending.iter().copied().collect();
        if !(scheduled && previous_day) {
            occupied.insert(self.account);
        }
        let previous_count = self.pending.len();
        self.pending.extend(
            requests
                .iter()
                .copied()
                .filter(|account| *account != 0 && occupied.insert(*account)),
        );
        if scheduled {
            self.scheduled = true;
            self.scheduled_pending = self.pending[previous_count..].to_vec();
            if !previous_day {
                self.scheduled_account = 0;
            }
        }
        self.pending.len() - previous_count
    }

    fn owns_account(&self, account: u32) -> bool {
        self.account != 0 && self.account == account
    }

    fn owns_tab(&self, tab: u32) -> bool {
        self.account != 0 && self.tab == tab
    }

    fn clear_active(&mut self) {
        self.account = 0;
        self.tab = 0;
        self.launching = false;
    }

    fn cancel(&mut self, requests: &[u32]) -> (usize, bool) {
        let canceled: HashSet<u32> = requests.iter().copied().collect();
        let previous_count = self.pending.len();
        self.pending.retain(|account| !canceled.contains(account));
        let abandoned = self.account != 0 && canceled.contains(&self.account);
        if abandoned {
            self.clear_active();
        }
        (previous_count - self.pending.len() + usize::from(abandoned), abandoned)
    }

    fn sync_schedule(&mut self) -> bool {
        let remaining: HashSet<u32> = self.pending.iter().copied().collect();
        let started = self.account != 0
            && !remaining.contains(&self.account)
            && self.scheduled_pending.contains(&self.account);
        if started {
            self.scheduled_account = self.account;
        } else if self.account != self.scheduled_account {
            self.scheduled_account = 0;
        }
        self.scheduled_pending
            .retain(|account| remaining.contains(account));
        started
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn queue_apply(operation: u32, pointer: *mut u32, length: usize) {
    let buffer = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let (header, accounts) = buffer.split_at_mut(HEADER_LENGTH);
    let pending_end = header[5] as usize;
    let scheduled_end = pending_end + header[6] as usize;
    let requests = &accounts[scheduled_end..scheduled_end + header[7] as usize];
    let mut queue = Queue {
        account: header[0],
        tab: header[1],
        launching: header[2] != 0,
        scheduled: header[3] != 0,
        scheduled_account: header[4],
        pending: accounts[..pending_end].to_vec(),
        scheduled_pending: accounts[pending_end..scheduled_end].to_vec(),
    };
    let account = header[10];
    let tab = header[11];
    let mut affected = 0;
    let mut abandoned = false;
    let mut started = false;
    let mut complete = false;
    let accepted = match operation {
        ENQUEUE => {
            affected = queue.enqueue(requests, header[8] != 0, header[9] != 0);
            true
        }
        CLAIM if queue.account == 0 && !queue.pending.is_empty() => {
            queue.account = queue.pending.remove(0);
            queue.launching = true;
            true
        }
        BIND if queue.launching && queue.owns_account(account) => {
            queue.tab = tab;
            queue.launching = false;
            true
        }
        RELEASE if queue.owns_account(account) && queue.owns_tab(tab) => {
            queue.clear_active();
            true
        }
        FINISH if queue.owns_tab(tab) => {
            queue.clear_active();
            true
        }
        CANCEL => {
            (affected, abandoned) = queue.cancel(requests);
            affected != 0
        }
        REBIND if queue.owns_tab(tab) => {
            queue.tab = header[17];
            true
        }
        SYNC_SCHEDULE if queue.scheduled => {
            started = queue.sync_schedule();
            complete = queue.scheduled_account == 0 && queue.scheduled_pending.is_empty();
            true
        }
        _ => false,
    };
    header[12..17].copy_from_slice(&[
        accepted as u32,
        affected as u32,
        abandoned as u32,
        started as u32,
        complete as u32,
    ]);
    if !accepted {
        return;
    }
    header[..8].copy_from_slice(&[
        queue.account,
        queue.tab,
        queue.launching as u32,
        queue.scheduled as u32,
        queue.scheduled_account,
        queue.pending.len() as u32,
        queue.scheduled_pending.len() as u32,
        0,
    ]);
    let (pending, scheduled) = accounts.split_at_mut(queue.pending.len());
    pending.copy_from_slice(&queue.pending);
    scheduled[..queue.scheduled_pending.len()].copy_from_slice(&queue.scheduled_pending);
}

#[unsafe(no_mangle)]
pub extern "C" fn queue_busy(has_active: bool, pending_count: usize) -> bool {
    has_active || pending_count != 0
}

#[unsafe(no_mangle)]
pub extern "C" fn queue_launch_in_flight(
    tab_id: i32,
    launching: u32,
    elapsed: f64,
    timeout: f64,
) -> u32 {
    u32::from(tab_id <= 0 && launching != 0 && elapsed < timeout)
}
