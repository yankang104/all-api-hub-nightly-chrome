const NO_ROUTE_INDEX: u32 = u32::MAX;
const STEP_WIDTH: usize = 7;
const STEP_ROUTE_INDEX: usize = 6;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn workflow_route_position(pointer: *mut u32, length: usize) -> u32 {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let current_page = values[0];
    let login_page = values[1];
    let start_index = values[2] as usize;
    values[3] = NO_ROUTE_INDEX;
    values[4] = NO_ROUTE_INDEX;
    let route = &values[5..];
    if route.is_empty() {
        return 0;
    }
    if let Some(current_index) = route
        .iter()
        .enumerate()
        .skip(start_index)
        .find_map(|(index, page)| (*page == current_page).then_some(index))
    {
        let next_index = current_index + 1;
        let route_length = route.len();
        values[3] = current_index as u32;
        if next_index == route_length {
            return 1;
        }
        values[4] = next_index as u32;
        return 2;
    }
    if let Some(entry_index) = route
        .iter()
        .enumerate()
        .skip(start_index)
        .find_map(|(index, page)| (*page != login_page).then_some(index))
    {
        values[4] = entry_index as u32;
        return 3;
    }
    4
}

fn assign_step_routes(
    route: &[u32],
    records: &mut [u32],
    cursor: &mut usize,
    step_count: usize,
    start_index: usize,
    advance_path_condition: bool,
) {
    let mut route_index = start_index;
    for _ in 0..step_count {
        let record_position = *cursor * STEP_WIDTH;
        let step_kind = records[record_position];
        let condition_page = records[record_position + 2];
        let then_count = records[record_position + 3] as usize;
        let else_count = records[record_position + 4] as usize;
        let subtree_end = records[record_position + 5] as usize;
        *cursor += 1;
        if step_kind == 3 {
            *cursor = subtree_end;
            continue;
        }
        let condition_index = if step_kind == 2 {
            route
                .iter()
                .enumerate()
                .skip(route_index)
                .find_map(|(index, page)| (*page == condition_page).then_some(index))
                .unwrap_or(route_index)
        } else {
            route_index
        };
        records[record_position + STEP_ROUTE_INDEX] = condition_index as u32;
        if step_kind == 0 {
            continue;
        }
        assign_step_routes(route, records, cursor, then_count, condition_index, false);
        assign_step_routes(route, records, cursor, else_count, condition_index, false);
        if advance_path_condition && step_kind == 2 {
            route_index = (condition_index + 1).min(route.len() - 1);
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn workflow_assign_step_routes(pointer: *mut u32, length: usize) -> bool {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let route_length = values[0] as usize;
    let step_count = values[1] as usize;
    let (header_and_route, records) = values.split_at_mut(2 + route_length);
    let route = &header_and_route[2..];
    let has_route_position = records
        .chunks_exact(STEP_WIDTH)
        .any(|record| record[1] != 0);
    let has_repeated_page = route
        .iter()
        .enumerate()
        .any(|(index, page)| route[..index].contains(page));
    if has_route_position || !has_repeated_page {
        return false;
    }
    assign_step_routes(route, records, &mut 0, step_count, 0, true);
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn workflow_step_target(
    step_route_index: u32,
    current_route_index: u32,
    step_page: u32,
    current_page: u32,
) -> u32 {
    if step_route_index != NO_ROUTE_INDEX && step_route_index != current_route_index {
        return 0;
    }
    if step_page != NO_ROUTE_INDEX && step_page != current_page {
        return 2;
    }
    1
}

#[repr(u32)]
pub enum WorkflowPageAction {
    ContinueRoute,
    VisitProfile,
    PreparePage,
    VerifyProfile,
}

#[unsafe(no_mangle)]
pub extern "C" fn workflow_page_action(
    has_route: bool,
    has_profile: bool,
    on_profile: bool,
    on_target: bool,
    _login_only: bool,
    profile_verified: bool,
    identity_confirmed: bool,
    checkin_ready: bool,
) -> WorkflowPageAction {
    if has_profile && !profile_verified {
        return if on_profile {
            WorkflowPageAction::VerifyProfile
        } else {
            WorkflowPageAction::VisitProfile
        };
    }
    let prepare = if has_profile {
        on_profile
    } else {
        checkin_ready || on_target
    };
    if !prepare {
        return WorkflowPageAction::ContinueRoute;
    }
    if !identity_confirmed && (has_profile || !has_route || on_target) {
        WorkflowPageAction::VerifyProfile
    } else {
        WorkflowPageAction::PreparePage
    }
}
