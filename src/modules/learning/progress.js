import { withRustU32 } from '../../shared/rust-buffer.js';

const evidenceNames = ['none', 'action', 'confirmed', 'already'];
const stageNames = ['login', 'profile', 'checkin', 'done'];

export function isLearningLoginAction(event, evidence) {
  if (event.type === 'click' && evidence !== 'none') return false;
  return (
    event.loginAction === 'submit' ||
    (event.type === 'click' && event.loginAction === 'oauth') ||
    (event.type === 'fill' && event.key === 'Enter' && event.fieldRole === 'password')
  );
}

export function findLatestLearningLogin(events, readEvidence) {
  let latest;
  for (const event of events) {
    if (latest && event.at < latest.at) continue;
    if (isLearningLoginAction(event, readEvidence(event))) latest = event;
  }
  return latest;
}

export function summarizeLearningProgress(events, kind, readers) {
  const orderedEvents = events.toSorted((first, second) => first.at - second.at);
  const values = [0, 0, 0, 0, 0, 0, 0];
  const paths = [];
  let actions = 0;
  for (const event of orderedEvents) {
    const path = readers.eventPath(event);
    const loginPage = !!path && readers.isLoginPath(path);
    const filled =
      event.type === 'fill' && (event.fieldRole !== undefined || (loginPage && event.hasValue));
    const evidence = readers.checkinEvidence(event);
    const loginAction = isLearningLoginAction(event, evidence);
    const loginState =
      event.type === 'login-state' ? (event.status === 'authenticated' ? 1 : 2) : 0;
    values.push(
      Number(readers.isLogoutEvent(event)),
      Number(filled),
      Number(loginAction && event.loginAction !== 'oauth'),
      Number(loginAction && event.loginAction === 'oauth'),
      loginState,
      Number(!!path && readers.isCheckinPath(path)),
      evidenceNames.indexOf(evidence),
    );
    if (path && path !== paths.at(-1)) paths.push(path);
    if (event.type !== 'navigation' && event.type !== 'login-state') actions += 1;
  }
  const summary = withRustU32(values, (rules, pointer, length) => {
    rules.learning_progress(pointer, length, kind !== 'login');
    return Array.from(new Uint32Array(rules.memory.buffer, pointer, 7));
  });
  const lastEvent = orderedEvents.at(-1);
  const lastPath = lastEvent ? readers.eventPath(lastEvent) : undefined;
  return {
    kind,
    stage: stageNames[summary[0]],
    ...(lastPath ? { path: lastPath } : {}),
    pages: paths.length,
    actions,
    checkin: evidenceNames[summary[1]],
    credentials: !!summary[2],
    signedIn: !!summary[3],
    login: !!summary[4],
    logout: !!summary[5],
    loginAsCheckinAvailable: !!summary[6],
  };
}
