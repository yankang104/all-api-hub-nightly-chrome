#[repr(u32)]
pub enum ProxyLeaseAction {
    Keep,
    Refuse,
    Acquire,
    Replace,
    Transfer,
    Clear,
}

#[repr(u32)]
pub enum ProxyConnection {
    Connected,
    DirectConflict,
    MissingProxy,
    WrongProxy,
}

#[unsafe(no_mangle)]
pub extern "C" fn proxy_connection_decision(
    has_configured: bool,
    has_controlled: bool,
    endpoints_equal: bool,
) -> ProxyConnection {
    if !has_configured {
        if has_controlled {
            ProxyConnection::DirectConflict
        } else {
            ProxyConnection::Connected
        }
    } else if !has_controlled {
        ProxyConnection::MissingProxy
    } else if endpoints_equal {
        ProxyConnection::Connected
    } else {
        ProxyConnection::WrongProxy
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn acquire_proxy_lease(
    holder: i32,
    requested: i32,
    holder_alive: bool,
) -> ProxyLeaseAction {
    if holder == 0 || holder == requested {
        ProxyLeaseAction::Acquire
    } else if holder_alive {
        ProxyLeaseAction::Refuse
    } else {
        ProxyLeaseAction::Replace
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn transfer_proxy_lease(
    holder: i32,
    source: i32,
    target: i32,
    target_alive: bool,
) -> ProxyLeaseAction {
    if source == target {
        ProxyLeaseAction::Keep
    } else if !target_alive {
        ProxyLeaseAction::Refuse
    } else if holder == target {
        ProxyLeaseAction::Keep
    } else if holder == source {
        ProxyLeaseAction::Transfer
    } else {
        ProxyLeaseAction::Refuse
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn release_proxy_lease(
    holder: i32,
    requested: i32,
    holder_alive: bool,
) -> ProxyLeaseAction {
    if holder == 0 || (holder != requested && holder_alive) {
        ProxyLeaseAction::Keep
    } else {
        ProxyLeaseAction::Clear
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn assign_listener_ports(
    pointer: *mut u32,
    length: usize,
    reserved_count: usize,
    previous_count: usize,
    start: u32,
    limit: u32,
) {
    let ports = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let (reserved, rest) = ports.split_at_mut(reserved_count);
    let (previous, requested) = rest.split_at_mut(previous_count);
    let occupied: std::collections::HashSet<_> =
        reserved.iter().chain(previous.iter()).copied().collect();
    let mut available = start..=limit;
    for port in requested {
        if *port != 0 && !reserved.contains(port) {
            continue;
        }
        *port = available.find(|candidate| !occupied.contains(candidate)).unwrap_or(0);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn can_recover_proxy(has_task: bool, tab: i32, launching: bool) -> bool {
    (!has_task || tab > 0) && !launching
}

#[unsafe(no_mangle)]
pub extern "C" fn recover_proxy_lease(holder: i32, allowed: bool, alive: bool) -> ProxyLeaseAction {
    if holder == 0 || (allowed && alive) {
        ProxyLeaseAction::Keep
    } else {
        ProxyLeaseAction::Clear
    }
}
