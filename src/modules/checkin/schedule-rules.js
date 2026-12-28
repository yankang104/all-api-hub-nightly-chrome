import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { withRustF64, withRustU32 } from '../../shared/rust-buffer.js';

const scheduleStatuses = new Map([
  ['done', 1],
  ['running', 2],
  ['attention', 3],
  ['failed', 4],
]);

const scheduleTimePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function createDefaultSchedule() {
  return { enabled: false, time: '09:00', weekdays: [1, 2, 3, 4, 5] };
}

function isScheduleAccountId(accountId) {
  return typeof accountId === 'string' && accountId.length > 0;
}

export function normalizeSchedule(storedSchedule) {
  const schedule = createDefaultSchedule();
  if (!storedSchedule || typeof storedSchedule !== 'object') return schedule;

  const { enabled, time, weekdays, accountIds } = storedSchedule;
  const validTime = typeof time === 'string' && scheduleTimePattern.test(time);
  if (validTime) schedule.time = time;
  const selectedDays = new Set();
  if (Array.isArray(weekdays)) {
    for (const day of weekdays) {
      if (Number.isInteger(day) && day >= 0 && day <= 6) selectedDays.add(day);
    }
  }
  if (selectedDays.size) schedule.weekdays = [...selectedDays].sort();
  schedule.enabled = enabled === true && validTime && selectedDays.size > 0;

  if (accountIds === undefined) return schedule;
  const selectedAccounts = new Set();
  if (Array.isArray(accountIds)) {
    for (const accountId of accountIds) {
      if (isScheduleAccountId(accountId)) selectedAccounts.add(accountId);
      else schedule.enabled = false;
    }
  } else {
    schedule.enabled = false;
  }
  schedule.accountIds = [...selectedAccounts].sort();
  return schedule;
}

export function retainScheduleAccounts(storedSchedule, accountIds) {
  const schedule = normalizeSchedule(storedSchedule);
  if (schedule.accountIds === undefined) return schedule;
  const remaining = new Set(accountIds);
  schedule.accountIds = schedule.accountIds.filter((accountId) => remaining.has(accountId));
  return schedule;
}

function scheduleWeekdays(weekdays) {
  return weekdays.reduce((mask, weekday) => mask | (1 << weekday), 0);
}

export function findNextSchedule(schedule, now) {
  const [hour, minute] = schedule.time.split(':').map(Number);
  const candidates = Array.from({ length: 8 }, (_, offset) => {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    return candidate;
  });
  const index = withRustF64(
    candidates.flatMap((candidate) => [candidate.getDay(), candidate.getTime()]),
    (rules, pointer, length) =>
      rules.next_checkin_schedule(
        pointer,
        length,
        schedule.enabled,
        scheduleWeekdays(schedule.weekdays),
        now.getTime(),
      ),
  );
  return index === -1 ? null : candidates[index];
}

export function findDueSchedule(schedule, now) {
  const [hour, minute] = schedule.time.split(':').map(Number);
  const due = new Date(now);
  due.setHours(hour, minute, 0, 0);
  return checkinRules().checkin_schedule_due(
    schedule.enabled,
    scheduleWeekdays(schedule.weekdays),
    now.getDay(),
    due.getTime(),
    now.getTime(),
  )
    ? due
    : null;
}

export function selectScheduledAccounts(selected, eligible, statuses, results, day) {
  const values = selected.flatMap((accountId, index) => [
    index,
    Number(eligible.has(accountId)),
    scheduleStatuses.get(statuses[`${accountId}:${day}`]) ?? 0,
    Number(!!results[accountId]?.scheduledCheckinInterrupted),
  ]);
  return withRustU32(values, (rules, pointer, length) => {
    const count = rules.select_scheduled_checkins(pointer, length);
    return Array.from(
      new Uint32Array(rules.memory.buffer, pointer, count),
      (index) => selected[index],
    );
  });
}

export function selectInterruptedAccounts(occupied, candidates) {
  const accounts = [...new Set([...occupied, ...candidates])];
  const tokens = new Map(accounts.map((accountId, index) => [accountId, index]));
  return withRustU32(
    [...occupied, ...candidates].map((accountId) => tokens.get(accountId)),
    (rules, pointer, length) => {
      const count = rules.interrupted_checkins(pointer, length, occupied.length);
      return Array.from(
        new Uint32Array(rules.memory.buffer, pointer, count),
        (index) => accounts[index],
      );
    },
  );
}
