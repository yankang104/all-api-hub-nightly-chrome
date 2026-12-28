const RANDOM_VALUES: usize = 128;
const OUTPUT_START: usize = 2 + RANDOM_VALUES;
fn clamp(value: f64, minimum: f64, maximum: f64) -> f64 {
    value.min(maximum).max(minimum)
}

fn next_random(values: &[f64], cursor: &mut usize) -> f64 {
    let value = values[*cursor];
    *cursor += 1;
    value
}

fn valid_rectangle(x: f64, y: f64, width: f64, height: f64) -> bool {
    [x, y, width, height].iter().all(|value| value.is_finite()) && width > 0.0 && height > 0.0
}

fn intersection_ratio(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    viewport_width: f64,
    viewport_height: f64,
) -> f64 {
    let left = x.max(0.0);
    let top = y.max(0.0);
    let right = (x + width).min(viewport_width);
    let bottom = (y + height).min(viewport_height);
    ((right - left).max(0.0) * (bottom - top).max(0.0)) / (width * height).max(1.0)
}

fn geometry_error(values: &[f64]) -> u32 {
    let viewport_width = values[0];
    let viewport_height = values[1];
    if !viewport_width.is_finite()
        || !viewport_height.is_finite()
        || viewport_width < 100.0
        || viewport_height < 100.0
    {
        return 1;
    }
    for offset in [2, 6, 10, 14] {
        if !valid_rectangle(
            values[offset],
            values[offset + 1],
            values[offset + 2],
            values[offset + 3],
        ) {
            return 2;
        }
    }
    if values[18] != 0.0
        && !valid_rectangle(values[19], values[20], values[21], values[22])
    {
        return 3;
    }
    let background_width = values[8];
    let background_height = values[9];
    if background_width < 80.0 || background_height < 40.0 {
        return 4;
    }
    let track_y = values[11];
    let track_width = values[12];
    let track_height = values[13];
    let handle_x = values[14];
    let handle_y = values[15];
    let handle_width = values[16];
    let handle_height = values[17];
    if track_width - handle_width < 20.0 {
        return 5;
    }
    if intersection_ratio(
        values[6],
        values[7],
        background_width,
        background_height,
        viewport_width,
        viewport_height,
    ) < 0.96
    {
        return 6;
    }
    if intersection_ratio(
        handle_x,
        handle_y,
        handle_width,
        handle_height,
        viewport_width,
        viewport_height,
    ) < 0.98
    {
        return 7;
    }
    let center_y = handle_y + handle_height / 2.0;
    if center_y < track_y - handle_height || center_y > track_y + track_height + handle_height {
        return 8;
    }
    0
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn slider_geometry_error(pointer: *const f64, length: usize) -> u32 {
    let values = unsafe { std::slice::from_raw_parts(pointer, length) };
    geometry_error(values)
}

#[unsafe(no_mangle)]
pub extern "C" fn slider_probe_distance(
    has_piece: f64,
    piece_width: f64,
    handle_width: f64,
    track_x: f64,
    track_width: f64,
    handle_x: f64,
) -> f64 {
    let width = if has_piece != 0.0 {
        piece_width
    } else {
        30.0_f64.max(handle_width)
    };
    let remaining = track_x + track_width - (handle_x + handle_width);
    (width + 8.0).min(remaining * 0.42).max(12.0)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn slider_evaluate_plan(pointer: *mut f64, length: usize) -> u32 {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let input = values[..38].to_vec();
    let geometry = geometry_error(&input);
    if geometry != 0 {
        return geometry;
    }
    let scale_x = input[23];
    let scale_y = input[24];
    if !scale_x.is_finite() || !scale_y.is_finite() || scale_x <= 0.0 || scale_y <= 0.0 {
        return 9;
    }
    let confidence = input[28];
    if !confidence.is_finite() || confidence < 0.45 {
        return 10;
    }
    if input[29] != 0.0 && input[30] < 0.006 && confidence < 0.72 {
        return 11;
    }
    if input[31] > 0.0 && confidence < 0.86 {
        return 12;
    }
    let candidate_x = input[32];
    let crop_offset_x = input[25];
    let gap_x = (candidate_x - crop_offset_x) / scale_x;
    let has_piece = input[18] != 0.0;
    let raw_image = input[27] != 0.0;
    let piece_x = input[19];
    let background_x = input[6];
    let background_width = input[8];
    let piece_width = input[21];
    let template_offset_x = input[34];
    let template_width = input[35];
    let original_width = input[36].max(1.0);
    let offset = if has_piece && raw_image {
        template_offset_x / original_width * piece_width
    } else {
        template_offset_x / scale_x
    };
    let piece_offset = if has_piece {
        piece_x - background_x + offset - input[26] / scale_x
    } else {
        0.0
    };
    let template_css_width = if has_piece && raw_image {
        template_width / original_width * piece_width
    } else {
        template_width / scale_x
    };
    let image_distance = gap_x - piece_offset;
    let piece_range = background_width - if has_piece { piece_width } else { template_css_width };
    let track_width = input[12];
    let handle_width = input[16];
    let handle_range = track_width - handle_width;
    let handle_range_max = input[10] + track_width - (input[14] + handle_width);
    if piece_range < 20.0 || handle_range < 20.0 || handle_range_max < 2.0 {
        return 13;
    }
    if image_distance <= 1.0
        || image_distance > piece_range + 3.0_f64.max(template_css_width * 0.15)
    {
        values[2] = image_distance;
        return 14;
    }
    let ratio = handle_range / piece_range;
    let conversion = if (0.45..=1.8).contains(&ratio) {
        ratio
    } else {
        1.0
    };
    let correction = clamp(
        if input[37].is_finite() {
            input[37]
        } else {
            0.0
        },
        -10.0,
        10.0,
    );
    let distance = image_distance * conversion + correction;
    if distance < 2.0 || distance > handle_range_max {
        values[1] = distance;
        values[8] = handle_range_max;
        return 15;
    }
    values[..9].copy_from_slice(&[
        gap_x,
        distance,
        image_distance,
        handle_range,
        piece_range,
        conversion,
        correction,
        crop_offset_x,
        handle_range_max,
    ]);
    0
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn slider_drag_path(
    pointer: *mut f64,
    length: usize,
    start_x: f64,
    start_y: f64,
    viewport_width: f64,
    viewport_height: f64,
) -> u32 {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let distance = values[0];
    let maximum = values[1];
    let random_values = values[2..OUTPUT_START].to_vec();
    let mut random_cursor = 0;
    let mut steps = Vec::new();
    if !distance.is_finite() || distance <= 0.0 {
        steps.push((0.0, 20.0));
        steps.push((0.0, 20.0));
    } else {
        let total = distance.min(maximum);
        let delay_count = clamp(
            14.0 + (total / 45.0).round() + (next_random(&random_values, &mut random_cursor) * 3.0).round(),
            14.0,
            23.0,
        );
        let final_count = if total >= 45.0 { 3 } else { 2 };
        let main_count = delay_count - final_count as f64;
        let main_distance = total * if total >= 45.0 { 0.965 } else { 0.93 };
        let mut previous: f64 = 0.0;
        for step in 1..=(main_count as usize) {
            let progress = step as f64 / main_count;
            let eased = if progress < 0.5 {
                4.0 * progress.powi(3)
            } else {
                1.0 - (-2.0 * progress + 2.0).powi(3) / 2.0
            };
            let position = main_distance.min(previous.max((main_distance * eased).round()));
            let delay = if progress < 0.7 {
                14.0 + (next_random(&random_values, &mut random_cursor) * 14.0).round()
            } else {
                22.0 + (next_random(&random_values, &mut random_cursor) * 24.0).round()
            };
            steps.push((position - previous, delay));
            previous = position;
        }
        for step in 1..=final_count {
            let remaining = total - previous;
            let distance_part = if step == final_count {
                remaining
            } else {
                remaining * 0.5
            };
            let position = if step == final_count {
                total
            } else {
                previous + distance_part
            };
            let delay = 34.0
                + step as f64 * 12.0
                + (next_random(&random_values, &mut random_cursor) * 26.0).round();
            steps.push((position - previous, delay));
            previous = position;
        }
        let sum: f64 = steps.iter().map(|step| step.0).sum();
        if let Some(last) = steps.last_mut() {
            last.0 += total - sum;
        }
    }

    let mut current_x = start_x;
    let curve = (next_random(&random_values, &mut random_cursor) - 0.5) * 2.4;
    let travel: f64 = steps.iter().map(|step| step.0).sum();
    let maximum_x = clamp(start_x + travel, 1.0, viewport_width - 1.0);
    let mut minimum_x = clamp(start_x, 1.0, viewport_width - 1.0);
    let mut output = Vec::new();
    for (index, (delta, delay)) in steps.iter().enumerate() {
        current_x += delta;
        let progress = (index + 1) as f64 / steps.len() as f64;
        let remaining = 1.0 - progress;
        let jitter = if index + 1 == steps.len() {
            0.0
        } else {
            (next_random(&random_values, &mut random_cursor) - 0.5) * 1.5 * remaining
        };
        let curve_y = start_y + (progress * std::f64::consts::PI).sin() * curve + jitter;
        let point_x = maximum_x.min(
            minimum_x.max(clamp(current_x, 1.0, viewport_width - 1.0).round()),
        );
        let point_y = clamp(curve_y, 1.0, viewport_height - 1.0).round();
        output.extend([point_x, point_y, *delay]);
        minimum_x = point_x;
    }
    if let Some(last) = output.last_chunk_mut::<3>() {
        last[0] = clamp(start_x + travel, 1.0, viewport_width - 1.0);
        last[1] = clamp(start_y, 1.0, viewport_height - 1.0);
    }
    let count = output.len() / 3;
    for (index, value) in output.into_iter().enumerate() {
        values[OUTPUT_START + index] = value;
    }
    count as u32
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn slider_probe_path(
    pointer: *mut f64,
    length: usize,
    start_x: f64,
    start_y: f64,
    distance: f64,
) -> u32 {
    let values = unsafe { std::slice::from_raw_parts_mut(pointer, length) };
    let random_values = values[..14].to_vec();
    for index in 0..7 {
        let progress = 1.0 - (1.0 - (index + 1) as f64 / 7.0).powi(2);
        let x = start_x + distance * progress;
        let y = start_y + (random_values[index * 2] - 0.5) * 1.2;
        let delay = 16.0 + (random_values[index * 2 + 1] * 14.0).round();
        values[14 + index * 3] = x;
        values[14 + index * 3 + 1] = y;
        values[14 + index * 3 + 2] = delay;
    }
    7
}

#[unsafe(no_mangle)]
pub extern "C" fn slider_image_usable(
    width: f64,
    height: f64,
    piece: bool,
    background_limit: f64,
) -> bool {
    let (min_width, min_height, limit) = if piece {
        (6.0, 6.0, 4_000_000.0)
    } else {
        (80.0, 40.0, background_limit)
    };
    width >= min_width && height >= min_height && width * height <= limit
}
