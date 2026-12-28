import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { withRustU32 } from '../../shared/rust-buffer.js';

export const queueHeaderLength = 18;
export const queueOperations = {
  enqueue: 1,
  claim: 2,
  bind: 3,
  release: 4,
  finish: 5,
  cancel: 6,
  rebind: 7,
  syncSchedule: 8,
};

export function applyQueueCommand(queue, operation, command = {}) {
  const pending = queue.pendingAccountIds;
  const run = queue.scheduledRun;
  const runPending = run?.pendingAccountIds ?? [];
  const requested = command.accountIds ?? [];
  const accounts = [
    ...new Set(
      [
        ...pending,
        ...runPending,
        ...requested,
        queue.active?.accountId,
        run?.activeAccountId,
        command.accountId,
      ].filter(Boolean),
    ),
  ];
  const tokens = new Map(accounts.map((accountId, index) => [accountId, index + 1]));
  const encode = (accountId) => tokens.get(accountId) ?? 0;
  const decode = (token) => accounts[token - 1];
  const previousActive = queue.active;
  const values = new Uint32Array(
    queueHeaderLength + pending.length + runPending.length + requested.length * 2,
  );
  values.set([
    encode(previousActive?.accountId),
    previousActive?.tabId ?? 0,
    Number(previousActive?.launching === true),
    Number(!!run),
    encode(run?.activeAccountId),
    pending.length,
    runPending.length,
    requested.length,
    Number(!!command.scheduledRun),
    Number(!!command.previousDay),
    encode(command.accountId),
    command.tabId ?? 0,
  ]);
  values[17] = command.nextTabId ?? 0;
  values.set([...pending, ...runPending, ...requested].map(encode), queueHeaderLength);
  return withRustU32(values, (rules, pointer, length) => {
    rules.queue_apply(operation, pointer, length);
    const output = new Uint32Array(rules.memory.buffer, pointer, length);
    const transition = {
      accepted: output[12] !== 0,
      affected: output[13],
      abandoned: output[14] ? previousActive : undefined,
      scheduleComplete: output[16] !== 0,
    };
    if (!transition.accepted) return transition;
    let cursor = queueHeaderLength;
    const readAccounts = (count) => {
      const selected = Array.from(output.subarray(cursor, cursor + count), decode);
      cursor += count;
      return selected;
    };
    queue.pendingAccountIds = readAccounts(output[5]);
    const scheduledPending = readAccounts(output[6]);
    if (output[0] === 0) {
      delete queue.active;
    } else if (operation === queueOperations.claim) {
      queue.active = {
        accountId: decode(output[0]),
        tabId: 0,
        startedAt: command.startedAt,
        launching: true,
      };
    } else if (operation === queueOperations.bind) {
      queue.active = {
        accountId: decode(output[0]),
        tabId: output[1],
        startedAt: previousActive.startedAt,
      };
    } else if (operation === queueOperations.rebind) {
      queue.active = { ...previousActive, tabId: output[1] };
    }
    if (output[3]) {
      const scheduled = command.scheduledRun ? { ...command.scheduledRun } : { ...run };
      scheduled.pendingAccountIds = scheduledPending;
      if (output[4]) {
        scheduled.activeAccountId = decode(output[4]);
        scheduled.startedAt = output[15] === 1 ? queue.active.startedAt : run.startedAt;
      } else {
        delete scheduled.activeAccountId;
        delete scheduled.startedAt;
      }
      queue.scheduledRun = scheduled;
    }
    return transition;
  });
}

export function isQueueBusy(queue) {
  return !!checkinRules().queue_busy(!!queue.active, queue.pendingAccountIds.length);
}

export function queueLaunchInFlight(active, now, timeout) {
  return !!checkinRules().queue_launch_in_flight(
    active.tabId,
    Number(active.launching === true),
    now - active.startedAt,
    timeout,
  );
}
