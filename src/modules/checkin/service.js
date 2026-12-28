import { workflowErrors } from './workflow-config.js';
import { withRustF64 } from '../../shared/rust-buffer.js';
import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';
import {
  compareAccountIdentity,
  parseIdentityResponse,
  readIdentitySource,
  stableIdentitySamples,
} from '../../shared/account-identity.js';
import { withSiteIdentityRecipe } from '../../shared/site-login-recipes.js';
import {
  checkinSuccessWords,
  checkinAlreadyWords,
  readCheckinResponse,
  checkinRequestHeaders,
  directCheckinOutcome,
} from '../../shared/checkin-results.js';

import {
  createDefaultSchedule,
  normalizeSchedule,
  retainScheduleAccounts,
  findNextSchedule,
  findDueSchedule,
  selectScheduledAccounts,
  selectInterruptedAccounts,
} from './schedule-rules.js';

import {
  applyQueueCommand,
  isQueueBusy,
  queueOperations,
  queueLaunchInFlight,
} from './queue-rules.js';

export const bgCheckinState = { store: {} };

let checkinAccounts;
let checkinSites;
let checkinLearning;
let checkinProxies;
let checkinRecords;
let checkinSlider;
let checkinSettings;

export function configureCheckinServiceDependencies({
  accounts,
  sites,
  learning,
  proxies,
  records,
  slider,
  settings,
}) {
  checkinAccounts = accounts;
  checkinSites = sites;
  checkinLearning = learning;
  checkinProxies = proxies;
  checkinRecords = records;
  checkinSlider = slider;
  checkinSettings = settings;
}

function getSiteOrigin(e) {
  let t = normalizeLocalUrl(e.loginUrl);
  return t ? new URL(t).origin : null;
}

function normalizeLocalUrl(e) {
  try {
    let t = new URL(e.trim());
    return isLocalSecureUrl(t) ? t.href : null;
  } catch {
    return null;
  }
}

function isLocalSecureUrl(e) {
  let t = e.hostname === `localhost` || e.hostname === `127.0.0.1` || e.hostname === `[::1]`;
  return e.protocol === `https:` || (e.protocol === `http:` && t);
}

function ownsTaskPage(e, t) {
  let n = getSiteOrigin(e.site);
  if (!n || !t) return !1;
  try {
    return new URL(t).origin === n;
  } catch {
    return !1;
  }
}

function isSameOrigin(e, t) {
  if (!t) return !0;
  let n = getSiteOrigin(e);
  if (!n) return !1;
  try {
    return new URL(t, e.loginUrl).origin === n;
  } catch {
    return !1;
  }
}

function getIdentitySource(site) {
  return readIdentitySource(withSiteIdentityRecipe(site));
}

function allowsIdentityEndpoint(e, t) {
  if (!t) return !1;
  let n = getSiteOrigin(e);
  if (!n) return !1;
  let r, i;
  try {
    ((r = new URL(t)), (i = new URL(n).hostname.toLowerCase()));
  } catch {
    return !1;
  }
  if (r.protocol !== `https:`) return !1;
  let a = r.hostname.toLowerCase();
  return a.includes(`.`) ? a === i || a.endsWith(`.${i}`) || i.endsWith(`.${a}`) : !1;
}

function isGithubLogin(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return t.protocol === `https:` && t.hostname === `github.com` && t.pathname === `/login`;
  } catch {
    return !1;
  }
}

function isGithubLogout(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return t.protocol === `https:` && t.hostname === `github.com` && t.pathname === `/logout`;
  } catch {
    return !1;
  }
}

function isGithubHomeOrLogin(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return (
      t.protocol === `https:` &&
      t.hostname === `github.com` &&
      (t.pathname === `/login` || t.pathname === `/`)
    );
  } catch {
    return !1;
  }
}

function isGithubAuthorization(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return (
      t.protocol === `https:` &&
      t.hostname === `github.com` &&
      t.pathname.startsWith(`/login/oauth/authorize`)
    );
  } catch {
    return !1;
  }
}

function isGithubAuthPage(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return t.protocol !== `https:` || t.hostname !== `github.com`
      ? !1
      : t.pathname === `/login` ||
          t.pathname === `/logout` ||
          t.pathname.startsWith(`/login/`) ||
          t.pathname.startsWith(`/sessions/`) ||
          t.pathname.startsWith(`/account_verifications/`);
  } catch {
    return !1;
  }
}

function isGoogleAuthorization(e) {
  if (!e) return !1;
  try {
    let t = new URL(e);
    return t.protocol !== `https:` || t.hostname !== `accounts.google.com`
      ? !1
      : t.pathname.startsWith(`/o/oauth2/`) ||
          t.pathname.startsWith(`/signin/`) ||
          t.pathname.startsWith(`/v3/signin/`) ||
          t.pathname === `/ServiceLogin` ||
          t.pathname === `/AccountChooser`;
  } catch {
    return !1;
  }
}

function isSiteLoginPage(e, t) {
  if (!t) return !1;
  let n = getSiteOrigin(e);
  if (!n) return !1;
  let r;
  try {
    r = new URL(t, e.loginUrl);
  } catch {
    return !1;
  }
  if (r.protocol !== `https:` && r.protocol !== `http:`) return !1;
  let i = `${r.pathname}${r.search}`;
  return r.origin === n
    ? bgCheckinState.St.test(r.pathname) || bgCheckinState.Ct.test(r.search)
    : bgCheckinState.xt.test(r.hostname) ||
        bgCheckinState.St.test(r.pathname) ||
        bgCheckinState.Ct.test(r.search) ||
        /(?:oauth|openid|sso|authorize|login|signin|passkey|webauthn)/i.test(i);
}

function isLoginStage(e) {
  return [
    `login`,
    `verify-oauth`,
    `verify-manual`,
    `relogin`,
    `relogin-verify`,
    `relogin-verify-manual`,
  ].includes(e);
}

function siteConfigErrors(e) {
  let t = [];
  getSiteOrigin(e) || t.push(`登录页必须使用 HTTPS（本机测试可使用 localhost HTTP）`);
  let n = e.loginMethod ?? `form`;
  if (n === `token`) {
    let n = e.tokenConfig;
    (n?.storageKey?.trim() || t.push(`Token 认证需要填写存储键名（如 auth_token）`),
      n?.headerName?.trim() || t.push(`Token 认证需要填写请求头名称（如 Authorization）`),
      n?.identityEndpoint &&
        !isSameOrigin(e, n.identityEndpoint) &&
        t.push(`身份接口必须与登录站点同源`));
  }
  let r = getIdentitySource(e);
  (r?.endpoint &&
    !isSameOrigin(e, r.endpoint) &&
    !allowsIdentityEndpoint(e, r.endpoint) &&
    t.push(`跨域身份接口必须使用 HTTPS，且主机必须是登录站点域名的自身或子域`),
    r?.endpoint &&
      !isSameOrigin(e, r.endpoint) &&
      !r.tokenKey &&
      t.push(`跨域身份接口需要同时填写 token 存储键（tokenKey）`),
    r?.pagePath && !isSameOrigin(e, r.pagePath) && t.push(`身份资料页必须与登录站点同源`),
    e.logoutApiUrl && !isSameOrigin(e, e.logoutApiUrl) && t.push(`退出接口必须与登录站点同源`));
  let i = e.authBootstrap?.endpoint?.trim();
  if (i) {
    let n = null;
    try {
      n = new URL(i, e.loginUrl).href;
    } catch {
      n = null;
    }
    (!n || !isSameOrigin(e, n)) && t.push(`令牌引导接口必须是登录站点同源的地址`);
  }
  let a = e.checkin,
    o = a?.method === `workflow` && !a.workflow?.route?.length;
  if (a?.entry && (!checkinSites.hasWorkflow(e) || o)) {
    if (
      (a.entry.readySelector?.trim() || t.push(`签到入口需要填写页面就绪选择器`),
      !Array.isArray(a.entry.steps) || a.entry.steps.length === 0)
    )
      t.push(`签到入口至少需要一个站内点击步骤`);
    else
      for (let [e, n] of a.entry.steps.entries())
        n?.selector?.trim() || t.push(`签到入口第 ${e + 1} 步缺少点击选择器`);
  }
  if (
    (a?.method === `api` &&
      (a.apiUrl?.trim()
        ? isSameOrigin(e, a.apiUrl) || t.push(`签到接口必须与登录站点同源`)
        : t.push(`API 签到需要填写接口地址`)),
    a?.method === `button` &&
      (a.buttonSelector?.trim() || t.push(`按钮签到需要填写按钮选择器`),
      a.url && !isSameOrigin(e, a.url) && t.push(`签到页面必须与登录站点同源`)),
    a?.method === `claim`)
  ) {
    (a.claimEntrySelector?.trim() || t.push(`领取签到需要填写领取入口选择器`),
      a.claimInputSelector?.trim() || t.push(`领取签到需要填写输入框选择器`),
      a.claimSubmitSelector?.trim() || t.push(`领取签到需要填写提交按钮选择器`));
    let n = a.claimMinLength ?? 10,
      r = a.claimText?.trim();
    (r && r.length < n && t.push(`领取文本至少需要 ${n} 字，当前 ${r.length} 字`),
      a.url && !isSameOrigin(e, a.url) && t.push(`领取页面必须与登录站点同源`));
  }
  return (
    a?.method === `relogin` &&
      (!a.logoutApiUrl?.trim() &&
        !a.logoutSelector?.trim() &&
        t.push(`退出重登需要填写退出接口或退出按钮选择器`),
      a.logoutApiUrl && !isSameOrigin(e, a.logoutApiUrl) && t.push(`退出接口必须与登录站点同源`)),
    checkinSites.hasWorkflow(e) && t.push(...workflowErrors(e, a?.workflow)),
    t
  );
}

function assertSiteConfig(e) {
  let t = siteConfigErrors(e);
  if (t.length) throw Error(t[0]);
}

function statusKey(e, t = bgPlatformState.formatLocalDate()) {
  return `${e}:${t}`;
}

function checkinDay(startedAt = Date.now()) {
  return bgPlatformState.formatLocalDate(new Date(startedAt));
}

function selectScheduleTargets(schedule, eligibleAccounts) {
  const eligible = [...new Set(eligibleAccounts)];
  if (schedule.accountIds === undefined) return eligible;
  const selected = new Set(schedule.accountIds);
  return eligible.filter((accountId) => selected.has(accountId));
}

function scheduleSignature(schedule) {
  const selection = schedule.accountIds === undefined ? '*' : schedule.accountIds.join(',');
  return [schedule.time, schedule.weekdays.join(','), selection].join('|');
}

function scheduleRunKey(e, t) {
  return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, `0`)}-${String(e.getDate()).padStart(2, `0`)}@${t}`;
}

const directAttemptActions = [`complete`, `stop-unverified`, `open-page`];
const directVerdictCodes = {
  confirmed: 0,
  already: 0,
  unsupported: 1,
  'auth-expired': 2,
  inconclusive: 3,
  error: 4,
  'write-unverified': 5,
};

function shouldStartDirectCheckin({
  supportsApi,
  manualLogin,
  learnedCheckin,
  hasBoundUser,
  hasIdentityEndpoint,
  usesProxy,
  accountCount,
  duplicateIdentity,
  statistics,
  now,
}) {
  return !!checkinRules().can_start_direct_checkin(
    supportsApi,
    manualLogin,
    learnedCheckin,
    hasBoundUser,
    hasIdentityEndpoint,
    usesProxy,
    accountCount,
    duplicateIdentity,
    statistics?.disabledUntil ?? 0,
    now,
  );
}

function finishDirectAttempt(statistics, siteId, verdict, now) {
  const previous = statistics[siteId] ?? { consecutiveFailures: 0, disabledUntil: 0 };
  return withRustF64(
    [previous.consecutiveFailures, previous.disabledUntil, 0],
    (rules, pointer) => {
      const action = rules.finish_direct_attempt(pointer, directVerdictCodes[verdict], now);
      const output = new Float64Array(rules.memory.buffer, pointer, 3);
      const siteStatistics = {
        consecutiveFailures: output[0],
        lastAttemptAt: now,
        lastVerdict: output[2],
      };
      if (output[1]) siteStatistics.disabledUntil = output[1];
      return {
        action: directAttemptActions[action],
        statistics: { ...statistics, [siteId]: siteStatistics },
      };
    },
  );
}

function pruneHeadlessStats(e, t) {
  let n = new Set(t),
    r = Object.entries(e).filter(([e]) => n.has(e));
  return r.length === Object.keys(e).length ? e : Object.fromEntries(r);
}

function createCheckinQueue(tasks) {
  let lastChange = Promise.resolve();
  let runningBatch = null;
  let runRequested = false;

  function serializeChange(change) {
    const result = lastChange.then(change, change);
    lastChange = result;
    return result;
  }

  function readQueue() {
    return bgPlatformState.n.get('checkinQueue', { pendingAccountIds: [] });
  }

  async function saveQueue(queue) {
    if (queue.scheduledRun) {
      const progress = applyQueueCommand(queue, queueOperations.syncSchedule);
      await bgPlatformState.t.set(bgCheckinState.Vp, queue.scheduledRun);
      if (progress.scheduleComplete) delete queue.scheduledRun;
    }
    await bgPlatformState.n.set('checkinQueue', queue);
  }

  function changeQueue(operation, command) {
    return serializeChange(async () => {
      const queue = await readQueue();
      const transition = applyQueueCommand(queue, operation, command);
      if (transition.accepted) await saveQueue(queue);
      return transition;
    });
  }

  function requestRun() {
    runRequested = true;
    if (!runningBatch) {
      runningBatch = runBatch().finally(() => {
        runningBatch = null;
        if (runRequested) requestRun();
      });
    }
    return runningBatch;
  }

  async function runBatch() {
    while (runRequested) {
      runRequested = false;
      await launchPendingTasks();
    }
  }

  function claimTask() {
    return serializeChange(async () => {
      const queue = await readQueue();
      const claim = applyQueueCommand(queue, queueOperations.claim, { startedAt: Date.now() });
      if (!claim.accepted) return null;
      await saveQueue(queue);
      return queue.active;
    });
  }

  function completeDirectTask(active, result) {
    return serializeChange(async () => {
      const queue = await readQueue();
      const release = applyQueueCommand(queue, queueOperations.release, active);
      if (!release.accepted) return false;
      try {
        await tasks.complete(result, active.startedAt);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        await tasks.fail(active.accountId, `签到结果落库失败：${reason}`, active.startedAt);
      } finally {
        await saveQueue(queue);
      }
      return true;
    });
  }

  async function launchPendingTasks() {
    for (;;) {
      const active = await claimTask();
      if (!active) return;
      const { accountId, startedAt } = active;
      const bindTab = async (tabId) => {
        const binding = await changeQueue(queueOperations.bind, { accountId, tabId });
        if (!binding.accepted) throw Error('签到任务已被取消');
        active.tabId = tabId;
      };
      const launch = await tasks.launch(accountId, bindTab, startedAt).catch((error) => ({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }));
      if (!launch.ok) {
        const release = await changeQueue(queueOperations.release, active);
        if (!release.accepted) return;
        await tasks.fail(accountId, launch.error, startedAt);
      } else if (launch.completedResult) {
        if (!(await completeDirectTask(active, launch.completedResult))) return;
      } else {
        tasks.changed();
        return;
      }
      tasks.changed();
    }
  }

  function launchInFlight(active) {
    return queueLaunchInFlight(active, Date.now(), 60_000);
  }

  return {
    async enqueue(accountIds, scheduledRun) {
      const queued = await serializeChange(async () => {
        const queue = await readQueue();
        const transition = applyQueueCommand(queue, queueOperations.enqueue, {
          accountIds,
          scheduledRun,
          previousDay: !!queue.active && checkinDay(queue.active.startedAt) !== checkinDay(),
        });
        await saveQueue(queue);
        return transition.affected;
      });
      tasks.changed();
      requestRun();
      return { queued, skipped: accountIds.length - queued };
    },
    async finish(tabId) {
      const finished = await changeQueue(queueOperations.finish, { tabId });
      if (!finished.accepted) return;
      tasks.changed();
      requestRun();
    },
    async cancel(accountIds) {
      const currentBatch = runningBatch;
      const cancellation = await changeQueue(queueOperations.cancel, { accountIds });
      if (!cancellation.accepted) return 0;
      if (cancellation.abandoned) await tasks.abandon(cancellation.abandoned);
      tasks.changed();
      if (cancellation.abandoned && currentBatch) await currentBatch;
      requestRun();
      return cancellation.affected;
    },
    async recover() {
      const { active, pendingAccountIds } = await readQueue();
      if (!active && !pendingAccountIds.length) await recordInterruptedSchedule();
      if (active && !launchInFlight(active) && !(await tasks.isAlive(active))) {
        await tasks.abandon(active);
        const release = await changeQueue(queueOperations.release, active);
        if (release.accepted) {
          await tasks.fail(active.accountId, '浏览器后台重启，原签到页面已失效', active.startedAt);
        }
      }
      tasks.changed();
      await requestRun();
    },
    async rebindActiveTab(tabId, nextTabId) {
      const transfer = await changeQueue(queueOperations.rebind, { tabId, nextTabId });
      if (transfer.accepted) tasks.changed();
      return transfer.accepted;
    },
    async active() {
      return (await readQueue()).active;
    },
    snapshot: readQueue,
    async launchInFlight() {
      const { active } = await readQueue();
      return active ? launchInFlight(active) : false;
    },
    async busy() {
      return isQueueBusy(await readQueue());
    },
  };
}

function listStoredTasks(e) {
  let t = [];
  for (let [n, r] of Object.entries(e)) {
    if (!n.startsWith(bgCheckinState.To) || !r || typeof r != `object`) continue;
    let e = r;
    e.runId &&
      e.accountId &&
      t.push({
        accountId: e.accountId,
        siteId: e.siteId ?? ``,
        tabId: typeof e.tabId == `number` ? e.tabId : 0,
        runId: e.runId,
        stage: e.stage ?? `login`,
        method: e.effectiveCheckinMethod ?? e.site?.checkin?.method,
        steps: Array.isArray(e.steps) ? e.steps.map((e) => String(e)) : [],
        startedAt: typeof e.createdAt == `number` ? e.createdAt : Date.now(),
      });
  }
  return t.sort((e, t) => e.startedAt - t.startedAt);
}

function findInterruptedAccounts(snapshot) {
  const occupied = [...(snapshot.pendingAccountIds ?? []), ...(snapshot.liveAccountIds ?? [])];
  if (snapshot.activeAccountId) occupied.push(snapshot.activeAccountId);
  const suffix = `:${snapshot.day}`;
  const candidates = Object.entries(snapshot.statuses)
    .filter(([key, status]) => key.endsWith(suffix) && bgCheckinState.Do.has(status))
    .map(([key]) => key.slice(0, -suffix.length))
    .filter(Boolean);
  return selectInterruptedAccounts(occupied, candidates);
}

function serializeTaskChange(e) {
  let t = bgCheckinState.Fo.then(e, e);
  return (
    (bgCheckinState.Fo = t.then(
      () => void 0,
      () => void 0,
    )),
    t
  );
}

function serializePopupChange(e) {
  let t = bgCheckinState.Ro.then(e, e);
  return (
    (bgCheckinState.Ro = t.then(
      () => void 0,
      () => void 0,
    )),
    t
  );
}

async function savePopupOpeners(e) {
  Object.keys(e).length
    ? await bgPlatformState.n.set(bgCheckinState.Lo, e)
    : await bgPlatformState.n.remove(bgCheckinState.Lo);
}

async function updatePopupOpeners(e) {
  let t = await bgCheckinState.Bo();
  (e(t), await savePopupOpeners(t));
}

function isWaitingForLoginResult(task) {
  if (task.effectiveLoginMethod === 'form')
    return task.formCredentialsSubmitted && ['verify', 'relogin-verify'].includes(task.stage);
  return ['verify-oauth', 'relogin-verify'].includes(task.stage);
}

async function rememberLoginTarget({ sourceTabId, sourceFrameId, tabId }) {
  if (sourceFrameId !== 0) return;
  const task = await bgCheckinState.V.get(sourceTabId);
  if (task && isWaitingForLoginResult(task))
    await bgCheckinState.H.remember(tabId, sourceTabId, task.runId);
}

function canUseLoginPopup(e) {
  let t = e.effectiveLoginMethod ?? `auto`;
  return (
    isLoginStage(e.stage) &&
    (t === `oauth` ||
      t === `github` ||
      t === `passkey` ||
      e.stage === `verify-oauth` ||
      e.stage === `relogin-verify`)
  );
}

function identifyLoginProvider(e, t) {
  return isGithubAuthPage(t)
    ? `github`
    : isGoogleAuthorization(t)
      ? `google`
      : e.effectiveLoginMethod === `github`
        ? `github`
        : `generic`;
}

function isLoginPopupUrl(e, t) {
  if (!t || /^about:blank(?:$|#)/i.test(t) || /^chrome-(?:extension|error):/i.test(t)) return !1;
  if (isGithubAuthPage(t) || isGoogleAuthorization(t) || isSiteLoginPage(e.site, t)) return !0;
  if (e.stage !== `verify-oauth` && e.stage !== `relogin-verify`) return !1;
  try {
    let n = new URL(t, e.site.loginUrl);
    return n.protocol === `https:` || n.protocol === `http:`;
  } catch {
    return !1;
  }
}

function isLoginPopupTab(e, t) {
  let n = t.pendingUrl ?? t.url ?? ``;
  return /^about:blank(?:$|#)/i.test(n)
    ? e.stage === `verify-oauth` || e.stage === `relogin-verify`
    : isLoginPopupUrl(e, n);
}

function canTransferGithubTask(e, t) {
  return e.effectiveLoginMethod === `github`
    ? isGithubAuthPage(t)
      ? !0
      : e.stage !== `verify-oauth` && e.stage !== `relogin-verify`
        ? !1
        : /^about:blank(?:$|#)/i.test(t)
          ? !0
          : isSameOrigin(e.site, t) && isSiteLoginPage(e.site, t)
    : !1;
}

function escapePattern(e) {
  return e.replace(bgCheckinState.vs, (e) => bgCheckinState._s[e] ?? e);
}

function expandTextPattern(e) {
  let t = ``,
    n = !1,
    r = ``,
    i = e.source;
  for (let e = 0; e < i.length; e += 1) {
    let a = i[e];
    if (a === `\\`) {
      ((t += i.slice(e, e + 2)), (e += 1));
      continue;
    }
    if (n) {
      if (a === `]`) {
        ((t += `${r}]`), (n = !1), (r = ``));
        continue;
      }
      ((r += bgCheckinState.bs.get(a) ?? ``), (t += a));
      continue;
    }
    if (a === `[`) {
      ((n = !0), (t += a));
      continue;
    }
    let o = bgCheckinState.bs.get(a);
    t += o ? `[${a}${o}]` : a;
  }
  return new RegExp(t, e.flags);
}

function matchResultWords(e, t) {
  let n = escapePattern(e).toLowerCase();
  return t.filter((e) => n.includes(escapePattern(e).toLowerCase()));
}

function resolveDirectAdapter(e, t, n) {
  let r = bgCheckinState.As[e];
  return t?.trim()
    ? {
        checkin: [t.trim()],
        balance: r?.balance ?? [...bgCheckinState.Os.balance, ...bgCheckinState.ks.balance],
        auth: r?.auth ?? `userIdHeaders`,
        method: n ?? r?.method ?? `POST`,
        explicit: !0,
      }
    : r
      ? {
          checkin: r.checkin,
          balance: r.balance,
          auth: r.auth,
          method: r.method ?? `POST`,
          explicit: !1,
        }
      : null;
}

function parseDirectResponse(status, contentType, body, words) {
  return readCheckinResponse(status, contentType, body, words, checkinRecords.hasResultWord);
}

function buildDirectHeaders(e, t, n) {
  let r = { Accept: `application/json` },
    i = e.identity?.userId ?? t.adapter?.userId;
  Object.assign(r, checkinSites.identityHeaders(i));
  let a = e.identity?.session?.accessToken?.trim() || e.apiToken?.trim();
  if (a) {
    let e = t.tokenConfig?.headerPrefix ?? `Bearer `,
      n = t.tokenConfig?.headerName ?? `Authorization`;
    r[n] = `${e}${a}`;
  } else n === `bearer` && (r.__missingBearer = `1`);
  return r;
}

function isTokenExpiring(e, t) {
  let n = e.identity?.session?.tokenExpiresAt;
  return n ? t >= n - 3e4 : !1;
}

async function fetchDirectResponse(e, t, n, r = bgCheckinState.Vs) {
  let i = new AbortController(),
    a = setTimeout(() => i.abort(), r);
  try {
    let r = await e.fetch(t, {
        ...n,
        credentials: `include`,
        redirect: `error`,
        signal: i.signal,
      }),
      a = (await r.text()).slice(0, 4e3);
    return { status: r.status, contentType: r.headers.get(`content-type`) ?? ``, body: a };
  } catch {
    return null;
  } finally {
    clearTimeout(a);
  }
}

async function readDirectBalance(e, t, n, r) {
  for (let i of n) {
    let n = sameOriginEndpoint(t, i);
    if (!n) continue;
    let a = await fetchDirectResponse(e, n, { method: `GET`, headers: r }, 4e3);
    if (!a || a.status !== 200 || !a.contentType.toLowerCase().includes(`json`)) continue;
    let o;
    try {
      o = JSON.parse(a.body);
    } catch {
      continue;
    }
    let s = checkinRecords.parseBalanceResponse(o);
    if (s)
      return {
        quota: s.quota,
        usedQuota: s.usedQuota,
        ...(s.symbol ? { symbol: s.symbol } : {}),
        at: e.now(),
      };
  }
  return null;
}

function sameOriginEndpoint(e, t) {
  try {
    let n = new URL(t, e.loginUrl).href;
    return isSameOrigin(e, n) ? n : null;
  } catch {
    return null;
  }
}

function canReadCheckinLedger(e, t, n, r) {
  if (
    n.method !== `POST` ||
    (e !== checkinSites.getFamilies().NEW_API && e !== checkinSites.getFamilies().VO_API_V2)
  )
    return !1;
  let i = sameOriginEndpoint(t, r);
  if (!i) return !1;
  try {
    let e = new URL(i);
    return e.pathname.replace(/\/+$/, ``) === `/api/user/checkin` && e.search === ``;
  } catch {
    return !1;
  }
}

async function readCheckinLedger(e, t, n, r, i) {
  let a = sameOriginEndpoint(t, n);
  if (!a) return null;
  let o;
  try {
    let e = new URL(a);
    (e.searchParams.set(`month`, i), (o = e.href));
  } catch {
    return null;
  }
  let s = await fetchDirectResponse(e, o, { method: `GET`, headers: r }, 4e3);
  return s ? checkinRecords.parseDailyLedger(s.status, s.contentType, s.body) : null;
}

function getSiteResultWords(e) {
  return {
    success: e.checkin?.successText?.length ? e.checkin.successText : bgCheckinState.Cs,
    already: e.checkin?.alreadyText?.length ? e.checkin.alreadyText : bgCheckinState.ws,
  };
}

async function readDirectCheckinIdentity(site, client, headers) {
  const source = getIdentitySource(site);
  const endpoint = source?.endpoint && sameOriginEndpoint(site, source.endpoint);
  if (!endpoint) return null;
  const response = await fetchDirectResponse(
    client,
    endpoint,
    { method: `GET`, headers, cache: `no-store` },
    4000,
  );
  if (response?.status !== 200) return null;
  let payload;
  try {
    payload = JSON.parse(response.body);
  } catch {
    return null;
  }
  const identity = parseIdentityResponse(payload, source.responseFields);
  return identity && { ...identity, source: `api` };
}

async function runDirectCheckin(
  account,
  site,
  client = bgCheckinState.qs,
  startedAt = client.now(),
) {
  const steps = [];
  const result = (verdict, message) => ({ verdict, message, steps });
  if (checkinSites.hasWorkflow(site))
    return result(`inconclusive`, `本站已保存签到流程，完成登录后由浏览器回放，不使用接口签到替代`);
  if (checkinSites.isLearnedLoginCheckin(site))
    return result(
      `inconclusive`,
      `本站已学会「登录即签到」，由浏览器完成登录后确认，不使用接口签到替代`,
    );
  const deadline = startedAt + bgCheckinState.Hs;
  const family = checkinSites.getAdapter(site).family;
  const adapter = resolveDirectAdapter(family, site.checkin?.apiUrl, site.checkin?.apiMethod);
  if (!adapter) return result(`unsupported`, `站点类型未知且未配置签到接口地址，无法直连`);
  const endpoints = adapter.checkin.map((path) => sameOriginEndpoint(site, path)).filter(Boolean);
  if (!endpoints.length) return result(`unsupported`, `站点没有可安全访问的同源签到接口`);
  const headers = buildDirectHeaders(account, site, adapter.auth);
  if (headers.__missingBearer)
    return result(`auth-expired`, `该站点需要 Bearer 令牌，但账号还没有抓取过登录态`);
  if (isTokenExpiring(account, client.now()))
    return result(`auth-expired`, `抓取的访问令牌已过期，需要重新登录`);
  const identityPending = result(`inconclusive`, `后台未能连续确认目标账号，交由网页核对身份`);
  if (!account.identity?.userId) return identityPending;
  const initialIdentity = await readDirectCheckinIdentity(site, client, headers);
  if (
    compareAccountIdentity(initialIdentity, account.username, account.identity.userId).match !==
    `confirmed`
  )
    return identityPending;
  const sameAccount = async () =>
    stableIdentitySamples(initialIdentity, await readDirectCheckinIdentity(site, client, headers));
  const readBalance = () => readDirectBalance(client, site, adapter.balance, headers);
  const today = checkinDay(startedAt);
  const ledgerEndpoint = endpoints[0];
  const readLedger = () =>
    readCheckinLedger(client, site, ledgerEndpoint, headers, today.slice(0, 7));
  steps.push(
    `尝试 API 直连签到（${adapter.explicit ? `站点配置的接口` : `${family} 家族默认接口`}）`,
  );
  const ledgerBefore = canReadCheckinLedger(family, site, adapter, ledgerEndpoint)
    ? await readLedger()
    : null;
  if (ledgerBefore) {
    steps.push(`已读到站点签到台账（本月 ${ledgerBefore.records.length} 条记录）`);
    if (!ledgerBefore.enabled) return result(`unsupported`, `站点已关闭签到功能`);
    if (ledgerBefore.checkedInToday) {
      const balance = await readBalance();
      if (!(await sameAccount())) return identityPending;
      steps.push(`台账显示今日已签到，无需再发签到请求`);
      if (balance) steps.push(`已采集当前额度`);
      return { ...result(`already`, `站点台账显示今日已签到`), ...(balance ? { balance } : {}) };
    }
  }
  const balanceBefore = await readBalance();
  steps.push(
    balanceBefore ? `已采集签到前额度快照` : `读不到签到前额度，本次无法用额度变化确认结果`,
  );
  if (!ledgerBefore && !balanceBefore) {
    steps.push(`无法读取签到记录或额度，未发送签到请求`);
    return result(`inconclusive`, `直连缺少可用的只读验证通道，改用浏览器签到`);
  }
  const body = adapter.method === `GET` ? undefined : (site.checkin?.apiBody ?? undefined);
  const requestHeaders = checkinRequestHeaders(adapter.method, body, headers);
  let unsupportedMessage;
  for (const endpoint of endpoints) {
    if (client.now() > deadline) return result(`error`, `直连超出时间预算，改用浏览器签到`);
    if (!(await sameAccount())) return identityPending;
    const reply = await fetchDirectResponse(client, endpoint, {
      method: adapter.method,
      headers: requestHeaders,
      body,
    });
    const response = reply
      ? parseDirectResponse(reply.status, reply.contentType, reply.body, getSiteResultWords(site))
      : { verdict: `unreadable`, message: `签到请求发出后未收到响应` };
    steps.push(reply ? `签到接口返回 HTTP ${reply.status}：${response.message}` : response.message);
    if (response.verdict === `auth-expired`) return result(`auth-expired`, response.message);
    if (response.verdict === `claims-failure`) return result(`inconclusive`, response.message);
    if (response.verdict === `unsupported`) {
      unsupportedMessage = response.message;
      continue;
    }
    await client.sleep(bgCheckinState.Us);
    const ledgerAfter = ledgerBefore && endpoint === ledgerEndpoint ? await readLedger() : null;
    const balanceAfter = await readBalance();
    return resolveDirectCheckin({
      sameAccount: await sameAccount(),
      ledgerReward: checkinRecords.newDailyReward(ledgerBefore, ledgerAfter, today),
      checkedToday: ledgerAfter?.checkedInToday === true,
      balanceBefore,
      balanceAfter,
      response,
      steps,
    });
  }
  return result(`unsupported`, unsupportedMessage);
}

function resolveDirectCheckin({
  sameAccount,
  ledgerReward,
  checkedToday,
  balanceBefore,
  balanceAfter,
  response,
  steps,
}) {
  const balanceChange = checkinRecords.compareBalances(balanceBefore, balanceAfter);
  const outcome = directCheckinOutcome({
    sameAccount,
    ledgerReward,
    checkedToday,
    balanceChange,
    response,
  });
  if (outcome === `identity-unverified`)
    return {
      verdict: `write-unverified`,
      message: `提交后未能核对原账号身份，未保存奖励和余额，扩展未重复提交`,
      steps,
    };
  steps.push(balanceAfter ? `已采集签到后额度快照` : `读不到签到后额度快照`);
  const result = (verdict, message, metrics) => ({
    verdict,
    message,
    steps,
    ...(balanceAfter ? { balance: balanceAfter } : {}),
    ...(metrics ? { metrics } : {}),
  });
  const currentBalance = balanceAfter
    ? {
        verdict: `unknown`,
        quotaAfter: balanceAfter.quota,
        ...(balanceAfter.symbol ? { balanceSymbol: balanceAfter.symbol } : {}),
      }
    : undefined;
  const comparable = balanceBefore && balanceAfter ? balanceChange : undefined;
  switch (outcome) {
    case `ledger-reward`:
      steps.push(`签到台账已记入本次奖励`);
      return result(`confirmed`, `站点已记录今日签到奖励`, {
        ...currentBalance,
        ...balanceChange,
        reward: ledgerReward,
        verdict: `rewarded`,
      });
    case `balance-reward`:
      steps.push(`签到后总额度增加`);
      return result(`confirmed`, `总额度增加，签到奖励已到账`, balanceChange);
    case `already`:
      return result(`already`, response.message, comparable);
    case `checked-today`:
      steps.push(`台账已从未签到改为已签到`);
      return result(`confirmed`, `站点记录显示今日已签到`, currentBalance);
    case `unverified`: {
      const submission = response.verdict === `unreadable` ? response.message : `签到接口返回成功`;
      const reason = comparable ? `未读到额度增加` : `无法核对签到前后的额度`;
      steps.push(`签到请求已发出，${reason}，扩展未重复提交`);
      return result(`write-unverified`, `${submission}，${reason}，扩展未重复提交`, comparable);
    }
  }
}

async function closeTaskTab(e, t = bgPlatformState.Np) {
  if (!Number.isFinite(e) || e <= 0) return `gone`;
  let n = await t.get(e);
  return n
    ? n.windowId == null || (await t.queryWindow(n.windowId)).filter((t) => t.id !== e).length === 0
      ? `kept`
      : (await t.remove(e), `removed`)
    : `gone`;
}

function restoreTaskProgress(e, t) {
  if (e.accountId !== t) return e;
  let n = checkinSites.normalizeConfig(e.site),
    r = n.checkin?.method ?? `auto`;
  if (n === e.site && e.effectiveCheckinMethod === r) return e;
  let i = e.effectiveCheckinMethod ?? e.site.checkin?.method ?? `auto`,
    a = `；签到方式：`,
    o = !1,
    s = (e.steps ?? []).map((e) => {
      let t = e.indexOf(a);
      return t < 0 ? e : ((o = !0), `${e.slice(0, t)}${a}${r}（站点配置）`);
    });
  return (
    i !== r &&
      (o || s.push(`签到方式：${r}（站点配置）`),
      s.push(`后台恢复任务时已同步最新签到方式（${i} -> ${r}）`)),
    {
      ...e,
      site: n,
      effectiveCheckinMethod: r,
      ...(JSON.stringify(n.checkin?.workflow) === JSON.stringify(e.site.checkin?.workflow)
        ? {}
        : { workflowRouteIndex: void 0 }),
      steps: s,
    }
  );
}

async function recoverTaskProgress(e) {
  !e ||
    e.tabId <= 0 ||
    (await bgCheckinState.V.update(e.tabId, (t) => restoreTaskProgress(t, e.accountId)));
}

function schedulePopupTransfer(e, t, n) {
  let r = bgCheckinState.om.catch(() => {}).then(() => transferLoginPopup(e, t, n));
  return ((bgCheckinState.om = r.catch(() => {})), r);
}

async function transferLoginPopup(e, t, n) {
  let r = await bgCheckinState.H.get(e);
  if (
    (!r &&
      n != null &&
      (await bgCheckinState.V.get(n))?.runId &&
      (await bgCheckinState.H.remember(e, n), (r = { openerTabId: n })),
    !r || !t)
  )
    return;
  let i = r.openerTabId,
    a = await bgCheckinState.V.get(i);
  if (
    (a?.runId &&
      canUseLoginPopup(a) &&
      a.usesExtensionProxy &&
      isLoginPopupUrl(a, t) &&
      (await transferPopupProxy(e, i, identifyLoginProvider(a, t)),
      (r = (await bgCheckinState.H.get(e)) ?? r)),
    !a?.runId || !isLoginStage(a.stage))
  )
    return;
  let o = canTransferGithubTask(a, t),
    s =
      (a.effectiveLoginMethod === `oauth` ||
        a.effectiveLoginMethod === `github` ||
        a.effectiveLoginMethod === `passkey`) &&
      isGoogleAuthorization(t);
  if (o || s) {
    if (s) {
      if (!a.usesExtensionProxy || !(await transferPopupProxy(e, i, `google`))) return;
      if (
        !(await chrome.tabs
          .get(e)
          .then(() => !0)
          .catch(() => !1))
      ) {
        (await checkinProxies.release(e).catch(() => {}), await bgCheckinState.H.forget(e));
        return;
      }
    } else if (a.usesExtensionProxy && !(await transferPopupProxy(e, i, `github`)))
      await bgCheckinState.H.clearProxyTransferred(e);
    else if (await bgCheckinState.V.rebind(i, e, a.runId))
      (await bgCheckinState.queue.rebindActiveTab(i, e))
        ? (await bgCheckinState.H.forget(e), bgPlatformState.notifyStatusChanged())
        : (await bgCheckinState.V.rebind(e, i, a.runId).catch(() => null),
          a.usesExtensionProxy &&
            (await checkinProxies.transfer(e, i).catch(() => {}),
            await bgCheckinState.H.clearProxyTransferred(e)));
    else {
      if ((await bgCheckinState.V.get(e))?.runId === a.runId) return;
      a.usesExtensionProxy &&
        (await checkinProxies.transfer(e, i).catch(() => {}),
        await bgCheckinState.H.clearProxyTransferred(e));
    }
  }
}

async function handleRemovedTaskTab(tabId) {
  const popup = await bgCheckinState.H.get(tabId);
  if (popup) {
    await bgCheckinState.H.forget(tabId);
    if (popup.proxyTransferred) {
      const source = await bgCheckinState.V.get(popup.openerTabId);
      if (source) await checkinProxies.transfer(tabId, popup.openerTabId);
      else await checkinProxies.release(tabId);
    }
  }
  const task = await bgCheckinState.V.get(tabId);
  if (task) {
    const active = await bgCheckinState.queue.active();
    if (
      active?.tabId === tabId &&
      active.accountId === task.accountId &&
      (await resumeInLoginPopup(task))
    )
      return;
  }
  await releaseTaskPopups(tabId, task);
  if (task)
    await finishCheckinWhileLocked({
      tabId,
      failure: '标签页被关闭，签到中断',
      keepAttention: true,
    });
}

async function releaseTaskPopups(e, t) {
  let r = await bgCheckinState.H.entriesOf(e),
    i = !!(t?.usesExtensionProxy && canUseLoginPopup(t));
  for (let [n, a] of r) {
    let r = await chrome.tabs.get(n).catch(() => null);
    r
      ? (!i && !a.proxyTransferred) || (t && !a.proxyTransferred && !isLoginPopupTab(t, r))
        ? await bgCheckinState.H.forget(n)
        : ((await checkinProxies.transfer(e, n).catch(() => !1)) &&
            (await bgCheckinState.H.markProxyTransferred(n, a.provider ?? `generic`)),
          (await bgCheckinState.H.get(n))?.proxyTransferred &&
            (await bgCheckinState.H.markProxyRetained(n)))
      : await bgCheckinState.H.forget(n);
  }
}

async function moveLoginTask(task, tabId, popup) {
  const sourceTabId = task.tabId;
  if (
    task.usesExtensionProxy &&
    !(await transferPopupProxy(tabId, sourceTabId, popup.provider ?? identifyLoginProvider(task)))
  ) {
    console.warn('代理转移失败，签到任务未转到新页面');
    return null;
  }
  const moved = await bgCheckinState.V.rebind(sourceTabId, tabId, task.runId);
  if (!moved || !(await bgCheckinState.queue.rebindActiveTab(sourceTabId, tabId))) {
    if (moved) await bgCheckinState.V.rebind(tabId, sourceTabId, task.runId);
    if (task.usesExtensionProxy) {
      await checkinProxies.transfer(tabId, sourceTabId);
      await bgCheckinState.H.clearProxyTransferred(tabId);
    }
    console.warn('签到任务已变更，未转到新页面');
    return null;
  }
  for (const [popupId] of await bgCheckinState.H.entriesOf(sourceTabId))
    await bgCheckinState.H.forget(popupId);
  bgPlatformState.notifyStatusChanged();
  return moved;
}

async function getTaskForLoginTarget(tabId, url) {
  const task = await bgCheckinState.V.get(tabId);
  if (task) return task;
  const popup = await bgCheckinState.H.get(tabId);
  if (!popup?.loginRunId) return null;
  const source = await bgCheckinState.V.get(popup.openerTabId);
  if (
    source?.runId !== popup.loginRunId ||
    !isWaitingForLoginResult(source) ||
    !ownsTaskPage(source, url)
  )
    return null;
  const moved = await moveLoginTask(source, tabId, popup);
  if (moved) await closeFinishedTab(source.tabId);
  return moved;
}

async function resumeInLoginPopup(task) {
  const waitingForLogin = isWaitingForLoginResult(task);
  const usesProviderPopup = canUseLoginPopup(task);
  if (!waitingForLogin && !usesProviderPopup) return false;
  const popups = await bgCheckinState.H.entriesOf(task.tabId);
  for (const [tabId, popup] of popups) {
    const tab = await bgPlatformState.Np.get(tabId);
    if (!tab) {
      await bgCheckinState.H.forget(tabId);
      continue;
    }
    const loginTarget = waitingForLogin && popup.loginRunId === task.runId;
    const providerPopup =
      usesProviderPopup && (popup.proxyTransferred || isLoginPopupTab(task, tab));
    if ((loginTarget || providerPopup) && (await moveLoginTask(task, tabId, popup))) return true;
  }
  return false;
}

async function transferPopupProxy(e, t, n) {
  let r = await bgCheckinState.H.get(e);
  if (r?.proxyTransferred) {
    let n = await checkinProxies.getLeaseHolder();
    if (n === e) return !0;
    if (n !== t) return !1;
  } else
    (r || (await bgCheckinState.H.remember(e, t)),
      await bgCheckinState.H.markProxyTransferred(e, n));
  return (await checkinProxies.transfer(t, e))
    ? !0
    : (await checkinProxies.getLeaseHolder()) === e
      ? (await bgCheckinState.H.markProxyTransferred(e, n), !0)
      : (await bgCheckinState.H.clearProxyTransferred(e), !1);
}

export function initializeCheckinRecovery({ loadSiteData }) {
  bgCheckinState.loadSiteData = loadSiteData;
  bgCheckinState.recoveryPromise = Promise.resolve();
}

function recoverCheckinTasks() {
  const recover = async () => {
    (await applyLaunchMode(), await bgCheckinState.queue.recover());
    let e = await bgCheckinState.H.pruneDeadTabs(),
      t = await bgCheckinState.queue.active();
    await recoverTaskProgress(t);
    for (let [n, r] of e)
      r.proxyTransferred &&
        ((t?.tabId === r.openerTabId &&
          (await bgCheckinState.V.get(r.openerTabId))?.runId &&
          (await checkinProxies.transfer(n, r.openerTabId))) ||
          (await checkinProxies.release(n)));
    let n = await bgCheckinState.H.transferredPopups();
    if (
      checkinProxies.canRecoverLease({
        activeTabId: t?.tabId ?? null,
        launchInFlight: await bgCheckinState.queue.launchInFlight(),
      })
    ) {
      let { active: e } = checkinLearning.classifySessions(
          Object.entries(await chrome.storage.session.get(null)),
        ),
        r = e.map((e) => e.tabId).filter((e) => e > 0),
        i = [...new Set([...(t ? [t.tabId] : []), ...n, ...r])];
      await checkinProxies.recover(i);
    }
    (await scheduleNextAlarm(), await runScheduleInOrder(runDueCheckin));
  };
  bgCheckinState.recoveryPromise = bgCheckinState.recoveryPromise
    .then(recover, recover)
    .catch((error) => {
      console.error(`[后台恢复] 失败`, error);
    });
  return bgCheckinState.recoveryPromise;
}

async function applyLaunchMode() {
  await syncLaunchMode(
    await bgPlatformState.t.get(
      bgPlatformState.r.launchMode,
      checkinSettings.getDefaultLaunchMode(),
    ),
  );
}

async function syncLaunchMode(e) {
  await checkinSettings.syncLaunchMode(e).catch((e) => {
    console.error(`[启动模式] 应用失败`, e);
  });
}

function scheduleNextAlarm() {
  let e = bgPlatformState.nm.then(armScheduleAlarm, armScheduleAlarm);
  return (
    (bgPlatformState.nm = e.then(
      () => void 0,
      () => void 0,
    )),
    e
  );
}

async function readSchedule() {
  const storedSchedule = await bgPlatformState.t.get(bgPlatformState.r.schedule);
  return normalizeSchedule(storedSchedule);
}

async function armScheduleAlarm() {
  const nextRun = findNextSchedule(await readSchedule(), new Date());
  if (nextRun) await chrome.alarms.create(bgCheckinState.zp, { when: nextRun.getTime() });
  else await chrome.alarms.clear(bgCheckinState.zp).catch(() => false);
}

let pendingScheduledCheckin = null;

function runScheduleInOrder(run) {
  const result = bgPlatformState.tm.then(run, run);
  bgPlatformState.tm = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function handleScheduleAlarm() {
  await bgCheckinState.recoveryPromise;
  try {
    await runScheduleInOrder(runDueCheckin);
  } finally {
    await scheduleNextAlarm().catch((e) => console.error(`[定时签到] 重排闹钟失败`, e));
  }
}

async function retryScheduledCheckin() {
  const pending = pendingScheduledCheckin;
  if (!pending) return;
  await bgCheckinState.recoveryPromise;
  return runScheduleInOrder(() => runDueCheckin(pending));
}

async function runDueCheckin(pending) {
  try {
    const schedule = await readSchedule();
    const due = findDueSchedule(schedule, new Date());
    if (
      pending &&
      (pending.time !== due?.getTime() || pending.signature !== scheduleSignature(schedule))
    ) {
      if (pending === pendingScheduledCheckin) pendingScheduledCheckin = null;
      return;
    }
    if (due) await startDueSchedule(schedule, due);
  } catch (e) {
    console.error(`[定时签到] 补跑检查失败`, e);
  }
}

async function recordInterruptedSchedule() {
  const run = await bgPlatformState.t.get(bgCheckinState.Vp, {});
  const { activeAccountId: accountId, startedAt, ...remaining } = run;
  if (!accountId) return;
  await bgPlatformState.withAppDataLock(async () => {
    const { status, results } = bgPlatformState.r;
    const statuses = await bgPlatformState.t.get(status, {});
    const key = statusKey(accountId, checkinDay(startedAt));
    const changes = { [bgCheckinState.Vp]: remaining };
    if (statuses[key] !== `done` && statuses[key] !== `failed`) {
      const outcomes = await bgPlatformState.t.get(results, {});
      statuses[key] = `failed`;
      outcomes[accountId] = {
        accountId,
        ok: false,
        scheduledCheckinInterrupted: true,
        message: `浏览器关闭，定时签到中断，无法确认网站是否已签到。请先查看网站记录，再决定是否重试。`,
        steps: [],
        at: startedAt,
      };
      changes[status] = statuses;
      changes[results] = outcomes;
    }
    await bgPlatformState.t.setMany(changes);
  });
}

async function startDueSchedule(schedule, due) {
  const run = { key: scheduleRunKey(due, schedule.time), signature: scheduleSignature(schedule) };
  const previous = await bgPlatformState.t.get(bgCheckinState.Vp, {});
  const resuming = previous.key === run.key && previous.signature === run.signature;
  if (
    resuming &&
    (!previous.pendingAccountIds?.length || (await bgCheckinState.queue.snapshot()).scheduledRun)
  )
    return;
  const day = bgPlatformState.formatLocalDate(due);
  const [accounts, statuses, results, sites, removedBuiltinSiteIds] = await Promise.all([
    bgPlatformState.t.get(bgPlatformState.r.accounts, []),
    bgPlatformState.t.get(bgPlatformState.r.status, {}),
    bgPlatformState.t.get(bgPlatformState.r.results, {}),
    bgPlatformState.t.get(bgPlatformState.r.sites, []),
    bgPlatformState.t.get(bgPlatformState.r.removedBuiltinSiteIds, []),
  ]);
  const removed = new Set(removedBuiltinSiteIds);
  const siteIds = new Set([
    ...sites.map((site) => site.id),
    ...checkinSites
      .getBuiltinSites()
      .filter((site) => !removed.has(site.id))
      .map((site) => site.id),
  ]);
  const eligible = accounts
    .filter((account) => siteIds.has(account.siteId))
    .map((account) => account.id);
  const eligibleIds = new Set(eligible);
  const selected = resuming
    ? previous.pendingAccountIds
    : selectScheduleTargets(schedule, eligible);
  const ids = selectScheduledAccounts(selected, eligibleIds, statuses, results, day);
  if (ids.length) {
    const result = await startCheckinBatch(ids, run);
    if (!result.ok) {
      pendingScheduledCheckin = { time: due.getTime(), signature: run.signature };
      console.warn(`[定时签到] 入队失败：${result.error}`);
      return;
    }
    console.info(`[定时签到] 已加入 ${result.queued} 个账号，跳过 ${result.skipped} 个`);
    bgPlatformState.notifyStatusChanged();
  } else await bgPlatformState.t.set(bgCheckinState.Vp, run);
  pendingScheduledCheckin = null;
}

function createGithubTask(e, t) {
  let n = e.githubUsername?.trim(),
    r = e.stage === `github-logout` && (isGithubLogout(t) || isGithubHomeOrLogin(t)),
    i = isGithubAuthPage(t) && isLoginStage(e.stage);
  return (!r && !i) || e.effectiveLoginMethod !== `github` || !n || !e.githubPassword
    ? null
    : {
        tabId: e.tabId,
        runId: e.runId,
        unattended: e.unattended,
        accountId: e.accountId,
        siteId: e.siteId,
        username: ``,
        password: ``,
        ...(i ? { githubUsername: n, githubPassword: e.githubPassword } : {}),
        site: {
          id: `github-auth`,
          name: `GitHub`,
          loginUrl: `https://github.com/login`,
          pointerMode: e.site.pointerMode,
          selectors: {
            username: `#login_field`,
            password: `#password`,
            submit: `input[name="commit"]`,
          },
          closeModalSelectors: [],
        },
        effectiveLoginMethod: `github`,
        effectiveCheckinMethod: e.effectiveCheckinMethod,
        usesExtensionProxy: e.usesExtensionProxy,
        createdAt: e.createdAt,
        stage: e.stage,
        steps: e.steps,
      };
}

async function readGithubTask(e, t, n) {
  if (!t) return null;
  let r = await readOpenerTask(e, n);
  return r ? createGithubTask(r, t) : null;
}

async function readOpenerTask(e, t) {
  let n = await bgCheckinState.queue.active();
  if (!n || n.tabId <= 0 || ((await bgCheckinState.H.get(e))?.openerTabId ?? t) !== n.tabId)
    return null;
  let r = await bgCheckinState.V.get(n.tabId);
  return r?.runId && r.accountId === n.accountId ? r : null;
}

async function retryCleanup(e, t) {
  let n;
  for (let e of bgCheckinState.Km) {
    e && (await new Promise((t) => setTimeout(t, e)));
    try {
      return (await t(), !0);
    } catch (e) {
      n = e;
    }
  }
  return (console.error(`[任务收尾] ${e}失败，已重试 ${bgCheckinState.Km.length} 次`, n), !1);
}

async function closeFinishedTab(e) {
  await retryCleanup(`关闭标签页 ${e}`, async () => {
    await closeTaskTab(e);
  });
}

async function saveMissingBalance(e, n) {
  let i = n?.quotaAfter;
  if (i != null && Number.isFinite(i))
    try {
      let a = (await bgPlatformState.t.get(bgPlatformState.r.balances, {}))[e];
      if (a && !a.error) return;
      (await checkinRecords.saveBalance(e, {
        quota: i,
        usedQuota: null,
        ...(n?.balanceSymbol ? { symbol: n.balanceSymbol } : {}),
        at: Date.now(),
        source: `api`,
      }),
        bgPlatformState.notifyStatusChanged());
    } catch {}
}

async function rememberClaimedText(e, n) {
  let i = n.trim();
  i &&
    (await bgPlatformState.X(async () => {
      let n = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
        a = n.findIndex((t) => t.id === e);
      if (a < 0) return { ok: !0 };
      let o = n[a];
      if (!o.checkin) return { ok: !0 };
      let s = o.checkin.claimUsedTexts ?? [];
      if (s.includes(i)) return { ok: !0 };
      let c = [...s, i].slice(-60);
      return (
        (n[a] = { ...o, checkin: { ...o.checkin, claimUsedTexts: c } }),
        await bgPlatformState.t.set(bgPlatformState.r.sites, n),
        { ok: !0 }
      );
    }));
}

async function startCheckinBatch(e, scheduledRun) {
  return bgPlatformState.X(async () => {
    let {
        accounts: t,
        userSites: n,
        removedBuiltinSiteIds: r,
      } = await bgCheckinState.loadSiteData(),
      i = new Set(r),
      a = new Set([
        ...n.map((e) => e.id),
        ...checkinSites
          .getBuiltinSites()
          .filter((e) => !i.has(e.id))
          .map((e) => e.id),
      ]),
      o = new Set(t.filter((e) => a.has(e.siteId)).map((e) => e.id)),
      s = e.filter((e) => o.has(e));
    if (s.length === 0) return { ok: !1, error: `没有找到已归属站点的可执行账号` };
    if (!(await bgCheckinState.queue.busy())) {
      let e = await checkinProxies.networkOperationBlock(`queue`);
      if (e) return { ok: !1, error: e };
    }
    let c = await bgCheckinState.queue.enqueue(s, scheduledRun);
    return { ok: !0, queued: c.queued, skipped: e.length - c.queued };
  });
}

async function cancelCheckinAccounts(accountIds) {
  let uniqueAccountIds = [...new Set(accountIds.filter(Boolean))];
  if (uniqueAccountIds.length === 0) return 0;
  let accountIdSet = new Set(uniqueAccountIds),
    activeTask = await bgCheckinState.queue.active(),
    storedSessionTasks = listStoredTasks(await chrome.storage.session.get(null)).filter(
      (storedTask) => accountIdSet.has(storedTask.accountId),
    ),
    tabsToStop = new Set(
      storedSessionTasks.map((storedTask) => storedTask.tabId).filter((tabId) => tabId > 0),
    );
  activeTask &&
    accountIdSet.has(activeTask.accountId) &&
    activeTask.tabId > 0 &&
    tabsToStop.add(activeTask.tabId);
  for (const tabId of tabsToStop) {
    const task = await bgCheckinState.V.take(tabId);
    if (task?.checkinResult) {
      const outcome = withLogoutOutcome(
        task.checkinResult,
        false,
        '退出期间取消了任务',
        task.steps,
      );
      await bgCheckinState.V.complete(outcome, task.createdAt);
    }
    await closeTaskPopups(tabId, true).catch(() => {});
    await closeTaskTab(tabId).catch(() => {});
  }
  let canceledQueueTaskCount = await bgCheckinState.queue.cancel(uniqueAccountIds),
    clearedInFlightTaskCount = 0;
  const starts = new Map(storedSessionTasks.map((task) => [task.accountId, task.startedAt]));
  const storedTaskAccountCount = starts.size;
  if (activeTask) starts.set(activeTask.accountId, activeTask.startedAt);
  for (const accountId of uniqueAccountIds)
    if (await bgCheckinState.V.clearInFlight(accountId, starts.get(accountId)))
      clearedInFlightTaskCount += 1;
  return Math.max(canceledQueueTaskCount, clearedInFlightTaskCount, storedTaskAccountCount);
}

async function hasCurrentAccountBinding(e) {
  return (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).some(
    (t) => t.id === e.accountId && t.siteId === e.siteId,
  );
}

async function manualWaitLeaseActive(task) {
  if (!task?.manualLoginWaitUntil) return !0;
  const active = await bgCheckinState.queue.active();
  return (
    task.manualLoginWaitUntil > Date.now() &&
    active?.tabId === task.tabId &&
    active?.accountId === task.accountId
  );
}

function getCheckinUrl(e) {
  let t = e.checkin?.url?.trim() || checkinSites.getCheckinPath(e);
  if (!t) return e.loginUrl;
  try {
    let n = new URL(t, e.loginUrl);
    return isSameOrigin(e, n.href) ? n.href : e.loginUrl;
  } catch {
    return e.loginUrl;
  }
}

function quotaPerUnit(e) {
  return e.adapter?.quotaPerUnit && e.adapter.quotaPerUnit > 0
    ? e.adapter.quotaPerUnit
    : e.adapter?.family === `new-api`
      ? 5e5
      : 1;
}

async function findSiteTab(e, t = {}) {
  let n = getSiteOrigin(e);
  if (!n) return;
  let r = await chrome.tabs.query({ url: `${n}/*` }).catch(() => []);
  if (!t.preferCheckinPage) return (r.find((e) => e.active) ?? r[0])?.id;
  let i = getCheckinUrl(e),
    a = r.find((e) => matchesSitePage(e.url, i));
  if (a) return a.id;
  if (matchesSitePage(e.loginUrl, i)) return (r.find((e) => e.active) ?? r[0])?.id;
}

function matchesSitePage(candidateUrl, referenceUrl) {
  if (!candidateUrl) return !1;
  try {
    let candidate = new URL(candidateUrl),
      reference = new URL(referenceUrl),
      normalizePath = (path) => path.replace(/\/+$/, ``) || `/`;
    return (
      candidate.origin === reference.origin &&
      normalizePath(candidate.pathname) === normalizePath(reference.pathname)
    );
  } catch {
    return !1;
  }
}

async function resolveAccountProxy(e, n) {
  let i = e.proxyMode ?? `inherit`;
  if (i === `none`) return { ok: !0 };
  if (i === `custom`) {
    let t = e.customProxy;
    return !t?.host || !t.port
      ? { ok: !1, error: `账号选择了自定义代理，但地址或端口没填完整` }
      : {
          ok: !0,
          proxy: {
            id: `account:${e.id}`,
            name: `${t.host}:${t.port}`,
            scheme: t.scheme,
            host: t.host,
            port: t.port,
            ...(t.username ? { username: t.username } : {}),
            ...(t.password ? { password: t.password } : {}),
          },
        };
  }
  let a = i === `pool` ? e.proxyId : n.proxyId;
  if (!a)
    return i === `pool`
      ? { ok: !1, error: `账号选择了「使用代理池节点」，但没有指定是哪个` }
      : { ok: !0 };
  let o = (await bgPlatformState.t.get(bgPlatformState.r.proxies, [])).find((e) => e.id === a);
  return o
    ? checkinSites.isNameOnlyProxy(o)
      ? {
          ok: !1,
          error: `「${o.name}」只是节点名称，没有浏览器能用的出口。请打开代理管理，选择 Clash Verge 配置并点击“同步配置”`,
        }
      : { ok: !0, proxy: o }
    : {
        ok: !1,
        error:
          i === `pool`
            ? `账号配置的代理已不存在，请重新选择`
            : `站点配置的代理已不存在，请重新选择`,
      };
}

async function navigateTaskTab(e, t) {
  let n = `标签页导航未生效`;
  for (let r = 1; r <= 5; r += 1) {
    if (!(await chrome.tabs.get(e).catch(() => null))) throw Error(`任务标签页已关闭`);
    try {
      await chrome.tabs.update(e, { url: t });
    } catch (e) {
      ((n = e instanceof Error ? e.message : String(e)),
        await new Promise((e) => setTimeout(e, 150 * r)));
      continue;
    }
    let i = (() => {
      try {
        return new URL(t).origin;
      } catch {
        return null;
      }
    })();
    for (let t = 0; t < 10; t += 1) {
      await new Promise((e) => setTimeout(e, 100));
      let t = await chrome.tabs.get(e).catch(() => null);
      if (!t) throw Error(`任务标签页已关闭`);
      let n = t.pendingUrl ?? t.url ?? ``;
      if (
        (i && n && new URL(n).origin === i) ||
        (n && n !== `about:blank` && !n.startsWith(`chrome://`))
      )
        return;
    }
    n = `标签页导航后仍未离开空白页`;
  }
  throw Error(
    checkinProxies.describeConnectionError(
      n,
      await checkinProxies.getControlledProxy().catch(() => null),
    ),
  );
}

async function launchCheckin(accountId, bindTab, startedAt = Date.now()) {
  let accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
    account = accounts.find((candidate) => candidate.id === accountId);
  if (!account) return { ok: !1, error: `账号不存在` };
  let sites = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
    configuredSite = checkinSites.getConfig(account.siteId, sites);
  if (!configuredSite) return { ok: !1, error: `站点配置不存在` };
  let site = withSiteIdentityRecipe(configuredSite),
    policy = checkinAccounts.resolveLoginPolicy(account, site),
    loginCheck = checkinAccounts.loginRequirements(policy.loginMethod, account);
  if (!loginCheck.ok) return { ok: !1, error: loginCheck.message };
  let configErrors = siteConfigErrors({
    ...site,
    loginMethod: policy.loginMethod,
    checkin: { ...site.checkin, method: policy.checkinMethod },
  });
  if (configErrors.length) return { ok: !1, error: `站点配置无效: ${configErrors[0]}` };
  let previousBalance =
      policy.checkinMethod === `none`
        ? (await bgPlatformState.t.get(bgPlatformState.r.balances, {}))[account.id]
        : void 0,
    siteAccounts = accounts.filter((account) => account.siteId === site.id),
    identity = checkinAccounts.canUseCheckinIdentity(policy.loginMethod, account.identity)
      ? account.identity
      : void 0,
    duplicateOwner = account.identity?.userId
      ? siteAccounts.find(
          (candidate) =>
            candidate.id !== account.id && candidate.identity?.userId === account.identity?.userId,
        )
      : void 0,
    userId = duplicateOwner ? void 0 : identity?.userId,
    taskSite =
      (!site.adapter && !userId) || site.adapter?.userId === userId
        ? site
        : { ...site, adapter: { ...site.adapter, userId: userId } },
    proxySelection = await resolveAccountProxy(account, site);
  if (!proxySelection.ok) return { ok: !1, error: proxySelection.error };
  let proxy = proxySelection.proxy;
  if (proxy) {
    let { active: learningSessions } = checkinLearning.classifySessions(
      Object.entries(await chrome.storage.session.get(null)),
    );
    if (learningSessions.length > 0)
      return {
        ok: !1,
        error: `有账号正在学习流程，学习会话占用着网络配置；请先结束学习再开始签到（两者不能同时使用代理）`,
      };
  } else {
    let controlledProxy = await checkinProxies.getControlledProxy();
    if (controlledProxy) {
      let mismatch = checkinProxies.describeProxyMismatch(void 0, controlledProxy);
      if (mismatch) return { ok: !1, error: mismatch };
    }
  }
  const busyOperation = await checkinProxies.getNetworkOperation();
  if (busyOperation)
    return {
      ok: false,
      error: `${busyOperation === 'scan' ? '本机端口扫描' : '代理测活'}正在使用网络配置，请完成后再开始签到`,
    };
  let directCheckinResult;
  const headlessStats = await bgPlatformState.t.get(bgPlatformState.r.headlessStats, {});
  if (
    shouldStartDirectCheckin({
      supportsApi: [`auto`, `api`].includes(policy.checkinMethod),
      manualLogin: policy.loginMethod === `manual`,
      learnedCheckin: checkinSites.hasLearnedCheckin(site),
      hasBoundUser: !!identity?.userId,
      hasIdentityEndpoint: !!getIdentitySource(site)?.endpoint,
      usesProxy: !!proxy,
      accountCount: siteAccounts.length,
      duplicateIdentity: !!duplicateOwner,
      statistics: headlessStats[site.id],
      now: Date.now(),
    })
  ) {
    const directResult = await runDirectCheckin(account, taskSite, bgCheckinState.qs, startedAt),
      attempt = finishDirectAttempt(headlessStats, site.id, directResult.verdict, Date.now());
    await bgPlatformState.t.set(bgPlatformState.r.headlessStats, attempt.statistics);
    if (attempt.action === 'open-page') {
      console.info('[headless]', site.name, directResult.verdict, directResult.message);
    } else {
      if (directResult.balance) await checkinRecords.saveBalance(account.id, directResult.balance);
      directCheckinResult = {
        accountId: account.id,
        ok: attempt.action === 'complete',
        message: directResult.message,
        steps: directResult.steps,
        ...(directResult.metrics ? { metrics: directResult.metrics } : {}),
        via: 'headless',
      };
    }
  }
  let tab = await chrome.tabs.create({ url: `about:blank`, active: !0 }).catch(() => null);
  if (!tab || tab.id == null) {
    if (directCheckinResult)
      return {
        ok: true,
        completedResult: withLogoutOutcome(
          directCheckinResult,
          false,
          '无法创建退出标签页',
          directCheckinResult.steps,
        ),
      };
    return { ok: false, error: '无法创建标签页' };
  }
  let githubUsername = account.githubUsername?.trim(),
    loginBaseline = checkinRecords.recentBalanceBefore(previousBalance, startedAt),
    loginEntry = checkinSites.sanitizeLoginEntry(account.loginEntry),
    task = {
      tabId: tab.id,
      runId: bgPlatformState.createPrefixedId(`run`),
      unattended: true,
      accountId: account.id,
      siteId: site.id,
      username: account.username,
      ...(policy.loginMethod !== `manual`
        ? {
            password: account.password,
            ...(githubUsername ? { githubUsername: githubUsername } : {}),
            ...(account.githubPassword ? { githubPassword: account.githubPassword } : {}),
            ...(account.apiToken ? { apiToken: account.apiToken } : {}),
          }
        : {}),
      ...(account.passkey ? { passkey: !0 } : {}),
      ...(account.identity?.session ? { session: account.identity.session } : {}),
      site: {
        ...taskSite,
        loginEntry: loginEntry?.method === policy.loginMethod ? loginEntry : void 0,
      },
      loginMethodPreference: account.loginMethod || `auto`,
      effectiveLoginMethod: policy.loginMethod,
      ...(loginEntry?.method === policy.loginMethod ? { loginEntry } : {}),
      effectiveCheckinMethod: policy.checkinMethod,
      usesExtensionProxy: !!proxy,
      ...(identity?.userId ? { accountIdentityUserId: identity.userId } : {}),
      ...(identity?.username ? { accountIdentityUsername: identity.username } : {}),
      ...(identity?.email ? { accountIdentityEmail: identity.email } : {}),
      siteAccountIdentities: siteAccounts
        .filter((otherAccount) => otherAccount.id !== account.id)
        .map((account) => ({
          userId: account.identity?.userId,
          username: account.identity?.username,
          email: account.identity?.email,
          label: account.label || account.username,
        })),
      siteAccountCount: siteAccounts.length,
      siteAccountUserIds: Object.fromEntries(
        siteAccounts
          .filter((otherAccount) => otherAccount.id !== account.id && otherAccount.identity?.userId)
          .map((otherAccount) => [
            otherAccount.identity.userId,
            otherAccount.label || otherAccount.username,
          ]),
      ),
      createdAt: startedAt,
      ...(directCheckinResult
        ? { stage: 'logout', checkinResult: directCheckinResult }
        : { stage: 'login' }),
      ...(loginBaseline ? { context: { loginCheckinBalanceBefore: loginBaseline } } : {}),
      steps: [
        `扩展版本 ${bgPlatformState.getExtensionVersion()}`,
        checkinAccounts.describeLoginPolicy(policy),
        ...(directCheckinResult
          ? [...directCheckinResult.steps, '接口签到已结束，只核对并退出本站账号']
          : []),
        proxy
          ? (() => {
              let endpoint = checkinProxies.normalizeEndpoint(proxy),
                schemeChange =
                  endpoint.scheme === proxy.scheme ? `` : `，已将本地 https 网关修正为 http`,
                proxySource = (account.proxyMode ?? `inherit`) === `inherit` ? `站点` : `账号`;
              return `已启用扩展代理「${proxy.name}」(${endpoint.scheme}://${endpoint.host}:${endpoint.port}${schemeChange})，来自${proxySource}配置`;
            })()
          : `使用 Chrome/系统网络设置（扩展未覆盖代理）`,
        ...(policy.checkinMethod === `none`
          ? [
              loginBaseline
                ? checkinRecords.reusedBalanceMessage()
                : checkinRecords.describeBalanceBaseline(previousBalance, startedAt),
            ]
          : []),
        ...(duplicateOwner
          ? [
              `检测到旧数据冲突：站点用户 ID ${account.identity.userId} 也绑定给账号 ${duplicateOwner.label || duplicateOwner.username}，已禁用 API 直连并改为页面重新核对`,
            ]
          : []),
      ],
    };
  try {
    if (proxy && !(await checkinProxies.acquire(tab.id, proxy)))
      throw Error(`代理正被其他签到任务占用，请等它完成后再试`);
    (await bgCheckinState.V.start(tab.id, task),
      await bindTab(tab.id),
      await navigateTaskTab(tab.id, site.loginUrl));
  } catch (error) {
    await bgCheckinState.V.remove(tab.id).catch(() => {});
    await closeTaskTab(tab.id).catch(() => {});
    await checkinProxies.release(tab.id).catch(() => {});
    const reason = error instanceof Error ? error.message : String(error);
    if (directCheckinResult)
      return {
        ok: true,
        completedResult: withLogoutOutcome(directCheckinResult, false, reason, task.steps),
      };
    return { ok: false, error: reason };
  }
  return (bgPlatformState.notifyStatusChanged(), { ok: !0, tabId: tab.id });
}

async function closeTaskPopups(e, t = !1) {
  let n = await bgCheckinState.H.entriesOf(e);
  for (let [r, i] of n) {
    if (!t && i.proxyRetained && i.proxyTransferred) {
      if (
        (await chrome.tabs
          .get(r)
          .then(() => !0)
          .catch(() => !1)) &&
        ((await checkinProxies.getLeaseHolder()) === e &&
          (await checkinProxies.transfer(e, r).catch(() => !1)),
        (await checkinProxies.getLeaseHolder()) === r)
      )
        continue;
      await bgCheckinState.H.forget(r);
    }
    i.proxyTransferred &&
      (await bgCheckinState.H.clearProxyTransferred(r), await checkinProxies.release(r));
  }
  await checkinProxies.release(e);
}

function finishCheckin(options) {
  return bgPlatformState.rm(() => finishCheckinWhileLocked(options));
}

function withLogoutOutcome(checkinResult, loggedOut, detail, steps) {
  const outcome = loggedOut ? detail : '退出未确认，请在本站检查登录状态。' + detail;
  return {
    ...checkinResult,
    message: checkinResult.message + ' · ' + outcome,
    steps: [...steps, outcome],
  };
}

async function finishCheckinWhileLocked(options) {
  const { tabId, runId, accountId, result, failure = `签到任务已中断` } = options;
  if (options.requireActive) {
    const active = await bgCheckinState.queue.active();
    if (!active || active.tabId !== tabId || (accountId && active.accountId !== accountId))
      return false;
  }
  const task = await bgCheckinState.V.take(tabId, runId, accountId);
  if (!task) return false;
  try {
    if (task.checkinResult) {
      const outcome = withLogoutOutcome(
        task.checkinResult,
        result?.ok === true,
        result?.message ?? failure,
        result?.steps ?? task.steps,
      );
      await bgCheckinState.V.complete(outcome, task.createdAt);
      if (outcome.ok) await saveMissingBalance(task.accountId, outcome.metrics);
    } else if (result) await bgCheckinState.V.complete(result, task.createdAt);
    else if (options.keepAttention) {
      await bgCheckinState.V.closedTab(task.accountId, failure, task.steps, task.createdAt);
    } else {
      await bgCheckinState.V.fail(task.accountId, failure, task.steps, task.createdAt);
    }
  } catch (error) {
    await bgCheckinState.V.put(tabId, task).catch(() => {});
    throw error;
  }
  if (options.closeTab) await closeFinishedTab(tabId);
  await retryCleanup(`释放代理`, () => closeTaskPopups(tabId));
  await retryCleanup(`推进签到队列`, () => bgCheckinState.queue.finish(tabId));
  return true;
}

async function endUnattendedCheckinWhileLocked(task, report) {
  const { tabId, accountId } = task;
  const completed = await finishCheckinWhileLocked({
    tabId,
    accountId,
    runId: report.runId,
    requireActive: true,
    closeTab: true,
    result: { accountId, ok: false, message: report.message, steps: report.steps },
  });
  return completed
    ? { ok: true, feature: { unattendedEnded: true } }
    : { ok: false, error: `任务已结束` };
}

async function handleTaskNavigationError(e, t) {
  let n = await bgCheckinState.V.get(e);
  if (!n) return;
  let r = n.usesExtensionProxy ?? !!n.site.proxyId,
    i = checkinProxies.describeNavigationError(
      t,
      r,
      r ? await checkinProxies.getControlledProxy() : null,
    );
  i &&
    (await finishCheckin({
      tabId: e,
      runId: n.runId,
      accountId: n.accountId,
      failure: i,
      closeTab: !0,
      requireActive: !0,
    }));
}

async function expireStalledTasks() {
  let e = await bgCheckinState.queue.active();
  const task = e?.tabId > 0 ? await bgCheckinState.V.get(e.tabId) : null;
  if (
    task?.manualLoginWaitUntil &&
    (Date.now() >= task.manualLoginWaitUntil || Date.now() - e.startedAt > bgCheckinState.Hp)
  )
    return finishCheckin({
      tabId: e.tabId,
      runId: task.runId,
      accountId: e.accountId,
      failure: `等待页面登录超过时限，后台已结束任务，请完成验证后重新签到`,
      closeTab: !0,
      requireActive: !0,
    });
  !e ||
    Date.now() - e.startedAt <= bgCheckinState.Hp ||
    ((await bgCheckinState.V.statusOf(e.accountId, e.startedAt)) === `attention`
      ? (await closeTaskPopups(e.tabId).catch(() => {}),
        await bgCheckinState.queue.finish(e.tabId),
        bgPlatformState.notifyStatusChanged())
      : (e.tabId > 0 &&
          (await finishCheckin({
            tabId: e.tabId,
            accountId: e.accountId,
            failure: `签到超过 10 分钟未完成，后台已结束任务`,
            closeTab: !0,
            requireActive: !0,
          }))) ||
        (await bgPlatformState.rm(async () => {
          let t = await bgCheckinState.queue.active();
          if (!t || t.accountId !== e.accountId || t.tabId !== e.tabId) return;
          t.tabId > 0 &&
            (await closeTaskTab(t.tabId).catch(() => {}), await closeTaskPopups(t.tabId));
          let n = await bgCheckinState.V.statusOf(t.accountId, t.startedAt);
          (n !== `done` &&
            n !== `failed` &&
            (await bgCheckinState.V.fail(
              t.accountId,
              `签到任务状态丢失，后台已安全结束`,
              [],
              t.startedAt,
            )),
            await bgCheckinState.queue.finish(t.tabId),
            bgPlatformState.notifyStatusChanged());
        })));
}

async function clearInterruptedStatuses() {
  let [e, i, a] = await Promise.all([
      bgPlatformState.t.get(bgPlatformState.r.status, {}),
      bgCheckinState.queue.snapshot(),
      chrome.storage.session.get(null),
    ]),
    o = findInterruptedAccounts({
      statuses: e,
      day: bgPlatformState.formatLocalDate(),
      activeAccountId: i.active?.accountId,
      pendingAccountIds: i.pendingAccountIds,
      liveAccountIds: listStoredTasks(a).map((e) => e.accountId),
    });
  if (o.length === 0) return;
  let s = 0;
  for (let e of o) (await bgCheckinState.V.clearInFlight(e)) && (s += 1);
  s && bgPlatformState.notifyStatusChanged();
}

async function handleCheckinResult(report, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null) return { ok: false, error: '缺少任务标签页' };
  const task = await bgCheckinState.V.get(tabId);
  const active = await bgCheckinState.queue.active();
  if (
    !task ||
    task.runId !== report.runId ||
    task.accountId !== report.result.accountId ||
    active?.tabId !== tabId ||
    active.accountId !== task.accountId
  )
    return { ok: false, error: '任务已结束' };
  if (sender.frameId !== 0 || !ownsTaskPage(task, sender.url ?? sender.tab.url))
    return { ok: false, error: '当前页面不属于该签到任务' };
  if (report.type === 'LOGOUT_RESULT') {
    if (!task.checkinResult) return { ok: false, error: '任务尚未进入退出阶段' };
    await finishCheckinWhileLocked({
      tabId,
      runId: task.runId,
      result: report.result,
      closeTab: true,
    });
    return { ok: true };
  }
  if (task.checkinResult) return { ok: false, error: '签到结果已保存，正在退出本站' };
  const completion = ['finish', 'reject-unconfirmed', 'logout'][
    checkinRules().checkin_completion(
      !!task.identityConfirmed,
      report.result.ok,
      task.unattended || task.siteAccountCount > 1,
    )
  ];
  if (completion === 'logout') {
    const steps = [...report.result.steps, '签到结果已记录，准备退出本站账号'];
    const logoutTask = await bgCheckinState.V.update(tabId, (current) => ({
      ...current,
      checkinResult: report.result,
      stage: 'logout',
      steps,
    }));
    bgPlatformState.notifyStatusChanged();
    return { ok: true, task: logoutTask };
  }
  const result =
    completion === 'reject-unconfirmed'
      ? {
          accountId: task.accountId,
          ok: false,
          message: '本轮未确认当前页面属于该账号，已拒绝记录签到成功和增加量',
          steps: [...report.result.steps, '尚未确认页面账号，已将本次签到记为失败'],
        }
      : report.result;
  await finishCheckinWhileLocked({ tabId, runId: task.runId, result, closeTab: result.ok });
  return { ok: true };
}

export async function handleCheckinMessage(e, i) {
  switch (e.type) {
    case `START_LOGIN`:
      return startCheckinBatch([e.accountId]);
    case `START_BATCH`:
      return startCheckinBatch(e.accountIds);
    case `CANCEL_CHECKIN`:
      return isExtensionPage(i)
        ? bgPlatformState.X(async () =>
            bgPlatformState.rm(async () => {
              let t = await cancelCheckinAccounts(e.accountIds);
              return (bgPlatformState.notifyStatusChanged(), { ok: !0, feature: { stopped: t } });
            }),
          )
        : { ok: !1, error: `仅扩展管理页可以停止签到` };
    case `GET_TASK`: {
      let e = i.tab?.id;
      if (e == null) return { ok: !0, task: null };
      const learningSession = await checkinLearning.getSessionForPage(i);
      if (learningSession)
        return (await checkinLearning.ownsSessionPage(learningSession, i))
          ? { ok: !0, task: null, feature: { learningSession } }
          : { ok: !0, task: null };
      if (!checkinProxies.isTopFrame(i.frameId)) return { ok: !0, task: null };
      let t = await bgPlatformState.rm(() => getTaskForLoginTarget(e, i.url ?? i.tab.url));
      if (!t?.runId)
        return { ok: !0, task: await readGithubTask(e, i.url ?? i.tab?.url, i.tab?.openerTabId) };
      if (!(await manualWaitLeaseActive(t))) {
        await finishCheckin({
          tabId: e,
          runId: t.runId,
          accountId: t.accountId,
          failure: `页面登录等待已结束，请完成验证后重新签到`,
          requireActive: !1,
        });
        return { ok: !0, task: null };
      }
      if (!ownsTaskPage(t, i.url ?? i.tab?.url)) {
        let n = i.url ?? i.tab?.url ?? ``,
          r = createGithubTask(t, n);
        return r
          ? { ok: !0, task: r }
          : (!t.unattended &&
              t.stage === `verify-oauth` &&
              !isGithubAuthorization(n) &&
              (await bgCheckinState.V.markAttention(
                e,
                t.runId,
                `OAuth 等待你在授权页面完成操作`,
                t.steps ?? [],
              )) &&
              bgPlatformState.notifyStatusChanged(),
            { ok: !0, task: null });
      }
      return (
        (await bgCheckinState.V.resumeAttention(e, t.runId)) &&
          bgPlatformState.notifyStatusChanged(),
        { ok: !0, task: t }
      );
    }
    case `RESOLVE_LOGIN_METHOD`:
      return bgPlatformState.X(async () => {
        const tabId = i.tab?.id,
          method = e.method;
        if (
          tabId == null ||
          i.id !== chrome.runtime.id ||
          i.frameId !== 0 ||
          ![`form`, `github`, `oauth`, `passkey`, `manual`].includes(method)
        )
          return { ok: !1, error: `只能由当前任务的本站顶层页面识别受支持的登录方式` };
        const task = await bgCheckinState.V.get(tabId);
        if (
          !task ||
          task.runId !== e.runId ||
          (task.loginMethodPreference ?? `auto`) !== `auto` ||
          ![
            `login`,
            `verify`,
            `verify-oauth`,
            `verify-manual`,
            `relogin`,
            `relogin-verify`,
            `relogin-verify-manual`,
          ].includes(task.stage) ||
          !isSameOrigin(task.site, i.url ?? i.tab?.url ?? ``)
        )
          return { ok: !1, error: `任务已结束或本账号不允许按当前页面识别登录方式` };
        const current = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find(
          (account) => account.id === task.accountId,
        );
        if (
          !current ||
          current.siteId !== task.siteId ||
          (current.loginMethod && current.loginMethod !== `auto`) ||
          !current.username?.trim() ||
          current.username?.trim() !== task.username?.trim()
        )
          return { ok: !1, error: `本账号的登录偏好或站点归属已改变，已拒绝旧页面的识别结果` };
        if (
          method === `form` &&
          (!task.username?.trim() || !task.password || current.password !== task.password)
        )
          return { ok: !1, error: `当前页面需要站点账号密码，请补齐本账号的站点登录凭据` };
        if (
          method === `github` &&
          (!task.githubUsername?.trim() ||
            !task.githubPassword ||
            current.githubUsername?.trim() !== task.githubUsername.trim() ||
            current.githubPassword !== task.githubPassword)
        )
          return { ok: !1, error: `当前页面需要 GitHub 登录，请补齐本账号的 GitHub 用户名和密码` };
        if (method === `passkey` && (!current.passkey || !task.passkey))
          return { ok: !1, error: `本账号尚未启用 Passkey，请在账号设置中启用后重试` };
        const entry = checkinSites.sanitizeLoginEntry(e.loginEntry);
        if (e.loginEntry != null && (!entry || entry.method !== method))
          return { ok: !1, error: `当前页面的具体登录入口与识别方式不一致` };
        const resolved = await bgCheckinState.V.resolveLoginMethod(
          tabId,
          task.runId,
          method,
          entry,
        );
        return resolved
          ? {
              ok: !0,
              feature: {
                effectiveLoginMethod: resolved.effectiveLoginMethod,
                ...(resolved.loginEntry ? { loginEntry: resolved.loginEntry } : {}),
              },
            }
          : { ok: !1, error: `任务已结束，未能保存页面识别的登录方式` };
      });
    case `FORM_CREDENTIALS_SUBMITTED`:
      return bgPlatformState.X(async () => {
        let tabId = i.tab?.id;
        if (tabId == null || i.id !== chrome.runtime.id || i.frameId !== 0)
          return { ok: !1, error: `只能由当前任务的本站顶层页面确认账密提交` };
        let task = await bgCheckinState.V.get(tabId);
        if (
          !task ||
          task.runId !== e.runId ||
          task.effectiveLoginMethod !== `form` ||
          ![`login`, `verify`, `relogin`, `relogin-verify`].includes(task.stage) ||
          !ownsTaskPage(task, i.url ?? i.tab?.url ?? ``)
        )
          return { ok: !1, error: `任务已结束或当前页面不允许确认站点账密提交` };
        let current = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find(
          (account) => account.id === task.accountId,
        );
        if (
          !current ||
          current.siteId !== task.siteId ||
          !task.username?.trim() ||
          !task.password ||
          current.username?.trim() !== task.username.trim() ||
          current.password !== task.password
        )
          return { ok: !1, error: `本轮登录凭据或账号归属已改变，已拒绝确认提交` };
        return (await bgCheckinState.V.setFormCredentialsSubmitted(tabId, task.runId, !0))
          ? { ok: !0, feature: { formCredentialsSubmitted: !0 } }
          : { ok: !1, error: `任务已结束，未能保存账密提交状态` };
      });
    case `SET_STAGE`: {
      let t = i.tab?.id;
      if (t != null && !(await manualWaitLeaseActive(await bgCheckinState.V.get(t))))
        return { ok: !1, error: `页面登录等待已结束，请重新签到` };
      return t == null
        ? { ok: !1, error: `缺少任务标签页` }
        : (await bgCheckinState.V.updateStage(
              t,
              e.runId,
              e.stage,
              e.steps,
              e.resetLoginMethod === !0,
            ))
          ? (bgPlatformState.notifyStatusChanged(), { ok: !0 })
          : { ok: !1, error: `任务已结束` };
    }
    case `GITHUB_LOGOUT_COMPLETE`: {
      let t = i.tab?.id,
        n = i.url ?? i.tab?.url;
      if (t == null || (!isGithubLogout(n) && !isGithubHomeOrLogin(n)))
        return { ok: !1, error: `仅 GitHub 官方退出流程可以完成账号切换` };
      let r = await bgCheckinState.V.get(t);
      if (
        !r ||
        r.runId !== e.runId ||
        r.stage !== `github-logout` ||
        r.effectiveLoginMethod !== `github` ||
        !r.githubUsername ||
        !r.githubPassword
      )
        return { ok: !1, error: `任务已结束或不允许切换 GitHub 账号` };
      let a = [...e.steps, `当前 GitHub 会话已退出，返回站点并登录目标账号`];
      return (
        await bgCheckinState.V.setGithubCredentialsSubmitted(t, r.runId, !1),
        (await bgCheckinState.V.updateStage(t, r.runId, `login`, a))
          ? (bgPlatformState.notifyStatusChanged(),
            await chrome.tabs.update(t, { url: r.site.loginUrl }),
            { ok: !0 })
          : { ok: !1, error: `任务已结束` }
      );
    }
    case `CONFIRM_IDENTITY`: {
      let t = i.tab?.id;
      if (t != null && !(await manualWaitLeaseActive(await bgCheckinState.V.get(t))))
        return { ok: !1, error: `页面登录等待已结束，请重新签到` };
      return t == null
        ? { ok: !1, error: `缺少任务标签页` }
        : (await bgCheckinState.V.confirmIdentity(t, e.runId))
          ? { ok: !0 }
          : { ok: !1, error: `任务已结束` };
    }
    case `SAVE_WORKFLOW_ROUTE`: {
      let t = i.tab?.id;
      if (t == null) return { ok: !1, error: `缺少任务标签页` };
      let n = await bgCheckinState.V.get(t);
      return !n ||
        !checkinProxies.isTopFrame(i.frameId) ||
        !isSameOrigin(n.site, i.url ?? i.tab?.url ?? ``)
        ? { ok: !1, error: `只能由当前任务的本站顶层页面保存学习路线` }
        : (await bgCheckinState.V.saveWorkflowRouteIndex(t, e.runId, e.index))
          ? { ok: !0 }
          : { ok: !1, error: `任务已结束或学习路线进度无效` };
    }
    case `NEEDS_USER`: {
      let t = i.tab?.id;
      if (t == null) return { ok: !1, error: `缺少任务标签页` };
      let task = await bgCheckinState.V.get(t);
      if (!task?.runId && isGithubAuthPage(i.url ?? i.tab?.url))
        task = await readOpenerTask(t, i.tab?.openerTabId);
      if (!task?.runId || task.runId !== e.runId) return { ok: false, error: `任务已结束` };
      if (task.unattended)
        return bgPlatformState.rm(() => endUnattendedCheckinWhileLocked(task, e));
      const n = task.tabId;
      return (
        isGithubLogin(i.url ?? i.tab?.url) &&
          (await bgCheckinState.V.setGithubCredentialsSubmitted(n, e.runId, !1)),
        (await bgCheckinState.V.markAttention(n, e.runId, e.message, e.steps))
          ? (await closeTaskPopups(n).catch(() => {}),
            await bgCheckinState.queue.finish(n),
            bgPlatformState.notifyStatusChanged(),
            { ok: !0 })
          : { ok: !1, error: `任务已结束` }
      );
    }
    case `MANUAL_LOGIN_WAITING`:
      return bgPlatformState.rm(async () => {
        const tabId = i.tab?.id;
        if (tabId == null || i.id !== chrome.runtime.id || i.frameId !== 0)
          return { ok: !1, error: `只能由当前任务的本站顶层页面等待页面登录` };
        const task = await bgCheckinState.V.get(tabId),
          active = await bgCheckinState.queue.active();
        if (
          !task ||
          task.runId !== e.runId ||
          task.effectiveLoginMethod !== `manual` ||
          ![`verify-manual`, `relogin-verify-manual`].includes(task.stage) ||
          !isSameOrigin(task.site, i.url ?? i.tab?.url ?? ``) ||
          !active ||
          active.tabId !== tabId ||
          active.accountId !== task.accountId ||
          !(await hasCurrentAccountBinding(task))
        )
          return { ok: !1, error: `页面登录任务已结束或不再持有当前执行队列` };
        if (typeof e.message !== `string` || !Array.isArray(e.steps))
          return { ok: !1, error: `页面登录等待提示格式无效` };
        if (task.unattended) return endUnattendedCheckinWhileLocked(task, e);
        const deadline =
          task.manualLoginWaitUntil ??
          Math.min(Date.now() + 3e5, active.startedAt + bgCheckinState.Hp);
        if (!Number.isFinite(deadline) || deadline <= Date.now())
          return { ok: !1, error: `页面登录等待已超时，请重新签到` };
        const attention = await bgCheckinState.V.markAttention(
          tabId,
          task.runId,
          e.message,
          e.steps,
        );
        if (!attention) return { ok: !1, error: `任务已结束` };
        await bgCheckinState.V.update(tabId, (current) =>
          current.runId === task.runId ? { ...current, manualLoginWaitUntil: deadline } : current,
        );
        bgPlatformState.notifyStatusChanged();
        return { ok: !0, feature: { manualLoginWaitUntil: deadline } };
      });
    case 'TASK_RESULT':
    case 'LOGOUT_RESULT':
      return bgPlatformState.rm(() => handleCheckinResult(e, i));
    case `GET_LIVE_TASKS`: {
      if (!isExtensionPage(i)) return { ok: !1, error: `仅扩展管理页可以查询实时状态` };
      let [e, t] = await Promise.all([
        chrome.storage.session.get(null),
        bgCheckinState.queue.snapshot(),
      ]);
      return {
        ok: !0,
        feature: {
          live: listStoredTasks(e),
          queue: { active: t.active, pending: t.pendingAccountIds },
        },
      };
    }
    case `SYNC_PROGRESS`: {
      let t = i.tab?.id;
      return t == null
        ? { ok: !1, error: `缺少任务标签页` }
        : (await bgCheckinState.V.updateProgress(t, e.runId, e.steps))
          ? (bgPlatformState.notifyStatusChanged(), { ok: !0 })
          : { ok: !1, error: `任务已结束` };
    }
    case `CLAIM_TEXT_USED`: {
      let t = i.tab?.id;
      if (t == null) return { ok: !1, error: `缺少任务标签页` };
      let n = await bgCheckinState.V.get(t);
      return !n || n.runId !== e.runId
        ? { ok: !1, error: `任务已结束` }
        : n.site.id === e.siteId
          ? (await rememberClaimedText(e.siteId, e.text), { ok: !0 })
          : { ok: !1, error: `站点与当前任务不一致` };
    }
  }
}

export async function handleCheckinMutation(e) {
  switch (e.action) {
    case `update-schedule`:
      return (
        await bgCheckinState.store.updateSchedule(e.schedule),
        await scheduleNextAlarm(),
        { ok: !0 }
      );
    case `set-status`:
      return (await bgCheckinState.V.setStatus(e.accountId, e.value), { ok: !0 });
    case `mark-done`:
      return (await bgCheckinState.V.markDone(e.accountId), { ok: !0 });
  }
}

export const checkinStartup = {
  initializeTaskKeys() {
    bgCheckinState.i = (e) => `task:${e}`;
  },
  initializePageSelectors() {
    bgCheckinState.o = [
      `.semi-modal-close`,
      `.semi-modal-footer button.semi-button-tertiary`,
      `[aria-label="close" i]`,
      `[aria-label*="关闭"]`,
      `.ant-modal-close`,
      `.ant-modal-close-x`,
      `.modal-close`,
      `button.close`,
      `.close-btn`,
      `[data-slot="dialog-close"]`,
      `[data-radix-dialog-close]`,
      `[data-radix-collection-item][aria-label*="Close" i]`,
      `[role="dialog"] > button:has(> svg)`,
      `[role="alertdialog"] > button:has(> svg)`,
      `[role="dialog"] header button:has(> svg)`,
    ];
    bgCheckinState.s = [
      `input[autocomplete="username"]`,
      `input[autocomplete="email"]`,
      `input[type="email"]`,
      `#username`,
      `#email`,
      `input[name="username"]`,
      `input[name="email"]`,
      `input[placeholder*="用户名"]`,
      `input[placeholder*="账号"]`,
      `input[placeholder*="邮箱"]`,
    ];
    bgCheckinState.c = [
      `input[autocomplete="current-password"]`,
      `#password`,
      `input[name="password"]`,
      `input[type="password"]`,
    ];
  },
  initializeLoginPatterns() {
    bgCheckinState.xt =
      /(?:^|\.)accounts\.google\.com$|(?:^|\.)github\.com$|(?:^|\.)login\.microsoftonline\.com$|(?:^|\.)login\.live\.com$|(?:^|\.)appleid\.apple\.com$|(?:^|\.)discord(?:app)?\.com$|(?:^|\.)linux\.do$/i;
    bgCheckinState.St =
      /(?:^|\/)(?:oauth2?|authorize|authorization|auth|sso|signin|sign-in|login|account|openid|connect|consent|identity|passkey|webauthn)(?:\/|$)/i;
    bgCheckinState.Ct =
      /(?:^|[?&])(?:client_id|redirect_uri|response_type|code_challenge|code_verifier|scope|state|oauth|openid|sso)=/i;
  },
  initializeTaskStore() {
    Object.assign(bgCheckinState.store, {
      updateSchedule(e) {
        return bgPlatformState.withAppDataLock(async () => {
          await bgPlatformState.t.set(bgPlatformState.r.schedule, normalizeSchedule(e));
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      async setStatus(e, n) {
        return bgPlatformState.withAppDataLock(async () => {
          let i = await bgPlatformState.t.get(bgPlatformState.r.status, {});
          return (
            n === `pending` ? delete i[e] : (i[e] = n),
            await bgPlatformState.t.set(bgPlatformState.r.status, i),
            { ...i }
          );
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      async clearInFlightStatus(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let n = await bgPlatformState.t.get(bgPlatformState.r.status, {});
          return n[e] !== `running` && n[e] !== `attention`
            ? !1
            : (delete n[e], await bgPlatformState.t.set(bgPlatformState.r.status, n), !0);
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      async getStatus(e) {
        return (await bgPlatformState.t.get(bgPlatformState.r.status, {}))[e];
      },
    });
    Object.assign(bgCheckinState.store, {
      markDone(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i, a] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.status, {}),
              bgPlatformState.t.get(bgPlatformState.r.results, {}),
              bgPlatformState.t.get(bgPlatformState.r.balances, {}),
            ]),
            o = checkinRecords.buildCheckinOutcome(e, a[e]);
          ((n[statusKey(e)] = `done`),
            (i[e] = { ...o, at: Date.now() }),
            await bgPlatformState.t.setMany({
              [bgPlatformState.r.status]: n,
              [bgPlatformState.r.results]: i,
            }));
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      async setStatusUnlessTerminal(e, n) {
        return bgPlatformState.withAppDataLock(async () => {
          let i = await bgPlatformState.t.get(bgPlatformState.r.status, {});
          return i[e] === `done` || i[e] === `failed`
            ? !1
            : (n === `pending` ? delete i[e] : (i[e] = n),
              await bgPlatformState.t.set(bgPlatformState.r.status, i),
              !0);
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      async setStatusIfExpected(e, n, i) {
        return bgPlatformState.withAppDataLock(async () => {
          let a = await bgPlatformState.t.get(bgPlatformState.r.status, {});
          return (
            a[e] === n &&
            (i === `pending` ? delete a[e] : (a[e] = i),
            await bgPlatformState.t.set(bgPlatformState.r.status, a),
            !0)
          );
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      setStatusAndResult(e, n, startedAt) {
        return bgPlatformState.withAppDataLock(async () => {
          let [i, a] = await Promise.all([
            bgPlatformState.t.get(bgPlatformState.r.status, {}),
            bgPlatformState.t.get(bgPlatformState.r.results, {}),
          ]);
          ((i[statusKey(n.accountId, checkinDay(startedAt))] = e),
            (a[n.accountId] = { ...n, at: Date.now() }),
            await bgPlatformState.t.setMany({
              [bgPlatformState.r.status]: i,
              [bgPlatformState.r.results]: a,
            }));
        });
      },
    });
    Object.assign(bgCheckinState.store, {
      setOutcome(e, startedAt) {
        return this.setStatusAndResult(e.ok ? `done` : `failed`, e, startedAt);
      },
    });
    bgCheckinState.To = `task:`;
    bgCheckinState.Do = new Set([`running`, `attention`]);
    bgCheckinState.Fo = Promise.resolve();
    bgCheckinState.V = {
      get(e) {
        return bgPlatformState.n.get(bgCheckinState.i(e), null);
      },
      async rebind(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          return !a || a.runId !== r
            ? null
            : (await bgPlatformState.n.set(bgCheckinState.i(t), { ...a, tabId: t }),
              await bgPlatformState.n.remove(bgCheckinState.i(e)),
              { ...a, tabId: t });
        });
      },
      put(e, t) {
        return serializeTaskChange(() => bgPlatformState.n.set(bgCheckinState.i(e), t));
      },
      update(e, t) {
        return serializeTaskChange(async () => {
          let r = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!r) return null;
          let a = t(r);
          return a === r ? r : (await bgPlatformState.n.set(bgCheckinState.i(e), a), a);
        });
      },
      start(e, t) {
        return serializeTaskChange(async () => {
          (await bgPlatformState.n.set(bgCheckinState.i(e), t),
            await bgCheckinState.store.setStatus(
              statusKey(t.accountId, checkinDay(t.createdAt)),
              `running`,
            ));
        });
      },
      remove(e) {
        return serializeTaskChange(() => bgPlatformState.n.remove(bgCheckinState.i(e)));
      },
      take(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          return !a || (t && a.runId !== t) || (r && a.accountId !== r)
            ? null
            : (await bgPlatformState.n.remove(bgCheckinState.i(e)), a);
        });
      },
      updateStage(e, t, r, a, resetLoginMethod = !1) {
        return serializeTaskChange(async () => {
          let o = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!o || o.runId !== t) return null;
          let s = { ...o, stage: r, steps: a };
          if (![`verify-manual`, `relogin-verify-manual`].includes(r))
            delete s.manualLoginWaitUntil;
          return (
            (r === `login` || r === `github-logout` || r === `relogin`) &&
              ((s.identityConfirmed = !1),
              delete s.workflowRouteIndex,
              (s.formCredentialsSubmitted = !1),
              s.loginMethodPreference === `auto` &&
                r !== `github-logout` &&
                (o.stage !== r || resetLoginMethod) &&
                ((s.effectiveLoginMethod = `auto`),
                delete s.loginEntry,
                (s.site = { ...s.site, loginEntry: void 0 }),
                (s.githubCredentialsSubmitted = !1)),
              r !== `relogin` && (s.githubCredentialsSubmitted = !1)),
            await bgPlatformState.n.set(bgCheckinState.i(e), s),
            await bgCheckinState.store.setStatusUnlessTerminal(
              statusKey(o.accountId, checkinDay(o.createdAt)),
              `running`,
            ),
            s
          );
        });
      },
      updateProgress(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!a || a.runId !== t) return null;
          if (r.length < (a.steps?.length ?? 0)) return a;
          let o = { ...a, steps: r };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), o), o);
        });
      },
      saveReloginBalanceBefore(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!a || a.runId !== t) return null;
          let o = { ...a, context: { ...a.context, balanceBefore: r } };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), o), o);
        });
      },
      saveButtonBalanceBefore(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null),
            o = a?.effectiveCheckinMethod ?? a?.site.checkin?.method;
          if (
            !a ||
            a.runId !== t ||
            a.stage !== `checkin` ||
            o !== `button` ||
            ((a.siteAccountCount ?? 0) > 1 && !a.identityConfirmed)
          )
            return null;
          let s = { ...a, context: { ...a.context, balanceBefore: r, buttonCheckinPending: !0 } };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), s), s);
        });
      },
      saveWorkflowRouteIndex(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null),
            o = a?.site.checkin?.workflow?.route;
          if (!a || a.runId !== t || !o?.length || !Number.isInteger(r) || r < 0 || r >= o.length)
            return null;
          if (a.workflowRouteIndex !== void 0 && r < a.workflowRouteIndex) return a;
          let s = { ...a, workflowRouteIndex: r };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), s), s);
        });
      },
      confirmIdentity(e, t) {
        return serializeTaskChange(async () => {
          let r = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!r || r.runId !== t) return null;
          let a = { ...r, identityConfirmed: !0 };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), a), a);
        });
      },
      setGithubCredentialsSubmitted(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!a || a.runId !== t || a.effectiveLoginMethod !== `github`) return null;
          let o = { ...a, githubCredentialsSubmitted: r, identityConfirmed: !1 };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), o), o);
        });
      },
      setFormCredentialsSubmitted(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!a || a.runId !== t || a.effectiveLoginMethod !== `form`) return null;
          let o = { ...a, formCredentialsSubmitted: r, identityConfirmed: !1 };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), o), o);
        });
      },
      resolveLoginMethod(e, t, method, entry = null) {
        return serializeTaskChange(async () => {
          const task = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!task || task.runId !== t || (task.loginMethodPreference ?? `auto`) !== `auto`)
            return null;
          const sameEntry = JSON.stringify(task.loginEntry ?? null) === JSON.stringify(entry);
          if (task.effectiveLoginMethod === method && sameEntry) return task;
          const resolved = {
            ...task,
            site: { ...task.site, loginEntry: entry || void 0 },
            effectiveLoginMethod: method,
            identityConfirmed: !1,
            formCredentialsSubmitted: !1,
            githubCredentialsSubmitted: !1,
          };
          if (entry) resolved.loginEntry = entry;
          else delete resolved.loginEntry;
          delete resolved.workflowRouteIndex;
          await bgPlatformState.n.set(bgCheckinState.i(e), resolved);
          return resolved;
        });
      },
      updateIdentity(e, t, r) {
        return serializeTaskChange(async () => {
          let a = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!a || a.runId !== t) return null;
          let o = { ...a.siteAccountUserIds };
          if (
            r.userId &&
            (o[r.userId] || (a.accountIdentityUserId && a.accountIdentityUserId !== r.userId))
          )
            return null;
          let s = {
            ...a,
            ...(r.userId ? { accountIdentityUserId: r.userId } : {}),
            ...(r.username ? { accountIdentityUsername: r.username } : {}),
            ...(r.email ? { accountIdentityEmail: r.email } : {}),
            siteAccountUserIds: o,
            ...(r.userId
              ? { site: { ...a.site, adapter: { ...a.site.adapter, userId: r.userId } } }
              : {}),
          };
          return (await bgPlatformState.n.set(bgCheckinState.i(e), s), s);
        });
      },
      resumeAttention(e, t) {
        return serializeTaskChange(async () => {
          let r = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          return !r || r.runId !== t
            ? !1
            : bgCheckinState.store.setStatusIfExpected(
                statusKey(r.accountId, checkinDay(r.createdAt)),
                `attention`,
                `running`,
              );
        });
      },
      markAttention(e, t, r, a) {
        return serializeTaskChange(async () => {
          let o = await bgPlatformState.n.get(bgCheckinState.i(e), null);
          if (!o || o.runId !== t) return null;
          let s = { ...o, steps: a };
          return (
            await bgPlatformState.n.set(bgCheckinState.i(e), s),
            await bgCheckinState.store.setStatusAndResult(
              `attention`,
              {
                accountId: o.accountId,
                ok: !1,
                message: r,
                steps: a,
              },
              o.createdAt,
            ),
            s
          );
        });
      },
      async setStatus(e, t) {
        await bgCheckinState.store.setStatus(statusKey(e), t);
      },
      async markDone(e) {
        await bgCheckinState.store.markDone(e);
      },
      async clearInFlight(e, startedAt) {
        return bgCheckinState.store.clearInFlightStatus(statusKey(e, checkinDay(startedAt)));
      },
      async statusOf(e, startedAt) {
        return bgCheckinState.store.getStatus(statusKey(e, checkinDay(startedAt)));
      },
      complete(e, startedAt) {
        return serializeTaskChange(() => bgCheckinState.store.setOutcome(e, startedAt));
      },
      fail(e, t, n = [], startedAt) {
        return serializeTaskChange(() =>
          bgCheckinState.store.setOutcome(
            { accountId: e, ok: !1, message: t, steps: n },
            startedAt,
          ),
        );
      },
      closedTab(e, t, n = [], startedAt) {
        return serializeTaskChange(
          async () =>
            (await this.statusOf(e, startedAt)) === `attention` ||
            (await bgCheckinState.store.setOutcome(
              {
                accountId: e,
                ok: !1,
                message: t,
                steps: n,
              },
              startedAt,
            ),
            !1),
        );
      },
    };
    bgCheckinState.Lo = `oauthPopupOpeners`;
    bgCheckinState.Ro = Promise.resolve();
    bgCheckinState.Bo = () => bgPlatformState.n.get(bgCheckinState.Lo, {});
    bgCheckinState.Uo = (e) =>
      chrome.tabs
        .get(e)
        .then(() => !0)
        .catch(() => !1);
    bgCheckinState.H = {
      remember(tabId, openerTabId, loginRunId) {
        return serializePopupChange(() =>
          updatePopupOpeners((popups) => {
            const popup = popups[tabId];
            if (loginRunId) popups[tabId] = { ...popup, openerTabId, loginRunId };
            else if (!popup?.loginRunId) popups[tabId] = { ...popup, openerTabId };
          }),
        );
      },
      get(e) {
        return serializePopupChange(async () => (await bgCheckinState.Bo())[String(e)]);
      },
      entries() {
        return serializePopupChange(async () =>
          Object.entries(await bgCheckinState.Bo()).map(([e, t]) => [Number(e), t]),
        );
      },
      entriesOf(e) {
        return serializePopupChange(async () =>
          Object.entries(await bgCheckinState.Bo())
            .filter(([, t]) => t.openerTabId === e)
            .map(([e, t]) => [Number(e), t]),
        );
      },
      markProxyTransferred(e, t) {
        return serializePopupChange(() =>
          updatePopupOpeners((n) => {
            let r = String(e),
              i = n[r];
            i && (n[r] = { ...i, provider: t, proxyTransferred: !0 });
          }),
        );
      },
      clearProxyTransferred(e) {
        return serializePopupChange(() =>
          updatePopupOpeners((t) => {
            let n = String(e),
              r = t[n];
            r && (t[n] = { ...r, proxyTransferred: !1, proxyRetained: !1 });
          }),
        );
      },
      markProxyRetained(e, t = !0) {
        return serializePopupChange(() =>
          updatePopupOpeners((n) => {
            let r = String(e),
              i = n[r];
            i && (n[r] = { ...i, proxyRetained: t });
          }),
        );
      },
      forget(e) {
        return serializePopupChange(() =>
          updatePopupOpeners((t) => {
            delete t[String(e)];
          }),
        );
      },
      transferredPopupsOf(e) {
        return serializePopupChange(async () =>
          Object.entries(await bgCheckinState.Bo())
            .filter(([, t]) => t.openerTabId === e && t.proxyTransferred)
            .map(([e]) => Number(e)),
        );
      },
      transferredPopups() {
        return serializePopupChange(async () =>
          Object.entries(await bgCheckinState.Bo())
            .filter(([, e]) => e.proxyTransferred)
            .map(([e]) => Number(e)),
        );
      },
      pruneDeadTabs() {
        return serializePopupChange(async () => {
          let e = await bgCheckinState.Bo(),
            t = Object.keys(e);
          if (!t.length) return [];
          let n = await Promise.all(t.map((e) => bgCheckinState.Uo(Number(e)))),
            r = {},
            i = [];
          return (
            t.forEach((t, a) => {
              n[a] ? (r[t] = e[t]) : i.push([Number(t), e[t]]);
            }),
            Object.keys(r).length !== t.length && (await savePopupOpeners(r)),
            i
          );
        });
      },
    };
  },
  initializeCheckinAdapters() {
    bgCheckinState._s = {
      簽: `签`,
      籤: `签`,
      領: `领`,
      獎: `奖`,
      勵: `励`,
      額: `额`,
      經: `经`,
      復: `复`,
      複: `复`,
      敗: `败`,
      時: `时`,
      發: `发`,
      錯: `错`,
      誤: `误`,
      務: `务`,
      暫: `暂`,
      網: `网`,
      關: `关`,
      開: `开`,
      夢: `梦`,
      數: `数`,
      盡: `尽`,
      歷: `历`,
      曆: `历`,
      記: `记`,
      錄: `录`,
      規: `规`,
      則: `则`,
      說: `说`,
      細: `细`,
      詳: `详`,
      幫: `帮`,
      預: `预`,
      覽: `览`,
      進: `进`,
      個: `个`,
      資: `资`,
      帳: `账`,
      賬: `账`,
      戶: `户`,
      號: `号`,
      臺: `台`,
      頁: `页`,
      設: `设`,
      儀: `仪`,
      盤: `盘`,
      註: `注`,
      銷: `销`,
      請: `请`,
      後: `后`,
      試: `试`,
      統: `统`,
      驗: `验`,
      證: `证`,
      機: `机`,
      碼: `码`,
      過: `过`,
      謝: `谢`,
      鳴: `鸣`,
      贊: `赞`,
      確: `确`,
      繼: `继`,
      續: `续`,
      鐘: `钟`,
    };
    bgCheckinState.vs = RegExp(`[${Object.keys(bgCheckinState._s).join(``)}]`, `g`);
    bgCheckinState.bs = new Map();
    for (let [e, t] of Object.entries(bgCheckinState._s))
      bgCheckinState.bs.set(t, `${bgCheckinState.bs.get(t) ?? ``}${e}`);
    bgCheckinState.Cs = checkinSuccessWords;
    bgCheckinState.ws = checkinAlreadyWords;
    bgCheckinState.Ts = [`抽奖成功`, `抽奖完成`, `开奖成功`, `draw successful`];
    bgCheckinState.Es = [
      `今日梦火抽签次数已耗尽`,
      `This draw is complete`,
      `You have already drawn today`,
    ];
    bgCheckinState.Ds = expandTextPattern(/抽奖|抽签|翻牌|\b(?:start\s+)?draw\b/i);
    (expandTextPattern(
      /(?:签到|打卡|领取|check[\s-]?in|sign[\s-]?in|claim|daily\s*(?:bonus|reward|credit)|每日(?:奖励|福利|额度))/i,
    ),
      expandTextPattern(
        /(?:历史|记录|规则|日历|说明|明细|详情|history|calendar|rule|record|detail)/i,
      ));
    bgCheckinState.Os = {
      checkin: [
        `/api/user/checkin`,
        `/api/user/check_in`,
        `/api/user/clock_in`,
        `/api/user/daily_checkin`,
        `/api/user/sign_in`,
      ],
      balance: [`/api/user/self`, `/api/user/info`],
      auth: `userIdHeaders`,
      method: `POST`,
    };
    bgCheckinState.ks = {
      checkin: [`/api/v1/check-in`],
      balance: [`/api/v1/check-in/status`, `/api/v1/auth/me`],
      auth: `bearer`,
      method: `POST`,
    };
    bgCheckinState.As = {
      [checkinSites.getFamilies().NEW_API]: bgCheckinState.Os,
      [checkinSites.getFamilies().SUB2API]: bgCheckinState.ks,
      [checkinSites.getFamilies().VO_API_V2]: {
        checkin: [`/api/user/checkin`],
        balance: [`/api/user/self`, `/api/user/info`],
        auth: `bearer`,
        method: `POST`,
      },
      [checkinSites.getFamilies().UNSUPPORTED]: null,
    };
    bgCheckinState.Vs = 8e3;
    bgCheckinState.Hs = 25e3;
    bgCheckinState.Us = 1200;
    bgCheckinState.qs = {
      fetch: (...e) => fetch(...e),
      now: () => Date.now(),
      sleep: (e) => new Promise((t) => setTimeout(t, e)),
    };
  },
  initializeCheckinAlarms() {
    bgCheckinState.Rp = `checkin-queue-watchdog`;
    bgCheckinState.zp = `checkin-schedule`;
  },
  initializeTaskDeadlines() {
    bgCheckinState.Vp = `checkinScheduleLastRun`;
    bgCheckinState.Hp = 6e5;
  },
  initializeCheckinQueue() {
    bgCheckinState.queue = createCheckinQueue({
      launch: launchCheckin,
      async fail(e, t, startedAt) {
        let n = await bgCheckinState.V.statusOf(e, startedAt);
        n !== `done` && n !== `failed` && (await bgCheckinState.V.fail(e, t, [], startedAt));
      },
      complete(result, startedAt) {
        return bgCheckinState.V.complete(result, startedAt);
      },
      async isAlive(e) {
        if (e.tabId <= 0) return !1;
        let [t, n] = await Promise.all([
          chrome.tabs
            .get(e.tabId)
            .then(() => !0)
            .catch(() => !1),
          bgCheckinState.V.get(e.tabId),
        ]);
        return t && !!n?.runId && n.accountId === e.accountId;
      },
      async abandon(e) {
        if (e.tabId <= 0) return;
        let t = await bgCheckinState.V.get(e.tabId);
        (t && (await resumeInLoginPopup(t))) ||
          (await releaseTaskPopups(e.tabId, t),
          await bgCheckinState.V.remove(e.tabId),
          await closeTaskTab(e.tabId).catch(() => {}),
          await closeTaskPopups(e.tabId));
      },
      changed: bgPlatformState.notifyStatusChanged,
    });
    bgCheckinState.om = Promise.resolve();
  },
  initializeCleanupDelays() {
    bgCheckinState.Km = [0, 250, 750];
  },
};

export async function handleCheckinPointerMessage(e, i) {
  switch (e.type) {
    case `TRUSTED_POINTER_CLICK`: {
      let t = i.tab?.id;
      if (t == null) return { ok: !1, error: `缺少任务标签页` };
      if (i.frameId !== 0) {
        let n = await checkinSlider.getActiveFrameContext(i, e.runId, e.frameSessionId);
        if ((e.anchor && e.anchor.kind !== `center`) || !/^p-[a-z0-9-]{8,80}$/i.test(e.targetToken))
          return { ok: !1, error: `验证码内嵌页只允许点击本轮标记的控件中心` };
        let r = await bgPlatformState.cc(t, n, e.targetToken, { kind: `center` });
        if (!r) return { ok: !1, error: `验证码控件已重绘或被遮挡，未执行点击` };
        let a = await bgPlatformState.ac(t, n);
        return {
          ok: !0,
          feature: {
            pointer: await bgPlatformState.Hc(t, {
              x: r.x,
              y: r.y,
              viewportWidth: a.viewportWidth,
              viewportHeight: a.viewportHeight,
              targetToken: e.targetToken,
              anchor: { kind: `center` },
              deadline: e.deadline,
              frameTarget: n,
            }),
          },
        };
      }
      let n = i.url ?? i.tab?.url,
        r =
          (await bgCheckinState.V.get(t)) ??
          (isGithubAuthPage(n) ? await readOpenerTask(t, i.tab?.openerTabId) : null);
      if (!r || r.runId !== e.runId) return { ok: !1, error: `任务已结束` };
      let a = r.effectiveLoginMethod === `github` && isLoginStage(r.stage) && isGithubLogin(n),
        o = a && !!r.githubUsername?.trim() && !!r.githubPassword;
      if (!ownsTaskPage(r, n) && !a) return { ok: !1, error: `当前页面不属于该签到任务` };
      let s = async () => {
        let e = await bgCheckinState.V.setGithubCredentialsSubmitted(t, r.runId, !0);
        if (!e) {
          let t = await bgCheckinState.queue.active();
          t?.accountId === r.accountId &&
            (e = await bgCheckinState.V.setGithubCredentialsSubmitted(t.tabId, r.runId, !0));
        }
        if (!e) throw Error(`登录点击已派发，但无法保存 GitHub 凭据提交状态，已停止后续身份放行`);
      };
      return {
        ok: !0,
        feature: {
          pointer: await bgPlatformState.Hc(
            t,
            {
              x: e.x,
              y: e.y,
              viewportWidth: e.viewportWidth,
              viewportHeight: e.viewportHeight,
              targetToken: e.targetToken,
              anchor: e.anchor,
              targetSeenAt: e.targetSeenAt,
              deadline: e.deadline,
              ...(o
                ? {
                    inputAssertions: [
                      {
                        selector: `#login_field, input[name="login"]`,
                        value: r.githubUsername.trim(),
                      },
                      { selector: `#password, input[type="password"]`, value: r.githubPassword },
                    ],
                  }
                : {}),
            },
            Math.random,
            { ...(o ? { afterClick: s } : {}) },
          ),
        },
      };
    }
    case `TRUSTED_POINTER_SCROLL`: {
      let t = i.tab?.id;
      if (t == null || i.frameId !== 0) return { ok: !1, error: `缺少顶层任务标签页` };
      let n = i.url ?? i.tab?.url,
        r = await bgCheckinState.V.get(t);
      if (!r || r.runId !== e.runId) return { ok: !1, error: `任务已结束` };
      if (!ownsTaskPage(r, n)) return { ok: !1, error: `当前页面不属于该签到任务` };
      let a = await bgPlatformState.Wc(t, {
        x: e.x,
        y: e.y,
        viewportWidth: e.viewportWidth,
        viewportHeight: e.viewportHeight,
        deltaY: e.deltaY,
        steps: e.steps,
      });
      return {
        ok: !0,
        feature: {
          pointer: {
            mode: a.mode,
            pathPoints: 0,
            clickObserved: null,
            scroll: { deltaY: a.deltaY, steps: a.steps },
          },
        },
      };
    }
    case `TRUSTED_POINTER_DRAG`: {
      let t = i.tab?.id;
      if (t == null || i.frameId !== 0) return { ok: !1, error: `缺少顶层任务标签页` };
      let n = i.url ?? i.tab?.url,
        r = await bgCheckinState.V.get(t);
      if (!r || r.runId !== e.runId) return { ok: !1, error: `任务已结束` };
      if (!ownsTaskPage(r, n)) return { ok: !1, error: `当前页面不属于该签到任务` };
      if (!Array.isArray(e.points) || e.points.length < 2)
        return { ok: !1, error: `拖拽轨迹至少需要 2 个点` };
      let a = await bgPlatformState.qc(t, {
        startX: e.startX,
        startY: e.startY,
        points: e.points,
        viewportWidth: e.viewportWidth,
        viewportHeight: e.viewportHeight,
        ...(e.fromTargetToken ? { targetToken: e.fromTargetToken } : {}),
        ...(e.toTargetToken ? { toTargetToken: e.toTargetToken } : {}),
        ...(e.fromAnchor ? { fromAnchor: e.fromAnchor } : {}),
        ...(e.toAnchor ? { toAnchor: e.toAnchor } : {}),
      });
      return {
        ok: !0,
        feature: {
          pointer: {
            mode: a.mode,
            pathPoints: 0,
            clickObserved: null,
            drag: { points: a.dragPoints, totalDistance: a.totalDistance },
          },
        },
      };
    }
  }
}

async function resetSubmittedCredentials(tabId, runId) {
  await bgCheckinState.V.setFormCredentialsSubmitted(tabId, runId, !1);
  await bgCheckinState.V.setGithubCredentialsSubmitted(tabId, runId, !1);
}

async function handleCreatedTaskTab(tab) {
  const tabId = tab.id;
  const openerTabId = tab.openerTabId;
  if (tabId == null || openerTabId == null) return;
  const task = await bgCheckinState.V.get(openerTabId);
  if (!task?.runId) return;
  await bgCheckinState.H.remember(tabId, openerTabId);
  if (canTransferGithubTask(task, tab.url ?? `about:blank`))
    await schedulePopupTransfer(tabId, tab.url ?? `about:blank`, openerTabId);
  else if (
    canUseLoginPopup(task) &&
    task.usesExtensionProxy &&
    tab.url &&
    isLoginPopupUrl(task, tab.url)
  )
    await transferPopupProxy(tabId, openerTabId, identifyLoginProvider(task, tab.url));
}

function handleCheckinAlarm(alarm) {
  if (alarm.name === bgCheckinState.Rp) {
    expireStalledTasks();
    clearInterruptedStatuses();
    retryScheduledCheckin();
  }
  if (alarm.name === bgCheckinState.zp) handleScheduleAlarm();
}

function handleTaskTabUpdate(tabId, changeInfo, tab) {
  const pageUrl = changeInfo.url ?? tab.url;
  (changeInfo.status === `loading` || changeInfo.url) &&
    schedulePopupTransfer(tabId, pageUrl, tab.openerTabId);
}

function removeSiteHeadlessStats(headlessStats, siteIds) {
  return Object.fromEntries(
    Object.entries(headlessStats).filter(([siteId]) => !siteIds.has(siteId)),
  );
}

export const checkinService = Object.freeze({
  getDefaultSchedule: createDefaultSchedule,
  normalizeSchedule,
  retainScheduleAccounts,
  pruneHeadlessStats: pruneHeadlessStats,
  removeSiteHeadlessStats,
  getTask: (tabId) => bgCheckinState.V.get(tabId),
  isQueueBusy: () => bgCheckinState.queue.busy(),
  getCheckinUrl: getCheckinUrl,
  findSiteTab: findSiteTab,
  getSiteOrigin: getSiteOrigin,
  resolveAccountProxy: resolveAccountProxy,
  closeTaskTab: closeTaskTab,
  navigateTaskTab: navigateTaskTab,
  expandTextPattern: expandTextPattern,
  siteConfigErrors: siteConfigErrors,
  getResultWords: () => ({
    success: bgCheckinState.Cs,
    already: bgCheckinState.ws,
    lotterySuccess: bgCheckinState.Ts,
    lotteryAlready: bgCheckinState.Es,
  }),
  getActiveTask: () => bgCheckinState.queue.active(),
  ownsTaskPage: ownsTaskPage,
  hasCurrentAccountBinding: hasCurrentAccountBinding,
  updateTaskIdentity: (...args) => bgCheckinState.V.updateIdentity(...args),
  resetSubmittedCredentials,
  saveReloginBalanceBefore: (...args) => bgCheckinState.V.saveReloginBalanceBefore(...args),
  saveButtonBalanceBefore: (...args) => bgCheckinState.V.saveButtonBalanceBefore(...args),
  getIdentitySource: getIdentitySource,
  allowsIdentityEndpoint: allowsIdentityEndpoint,
  matchResultWords: matchResultWords,
  quotaPerUnit: quotaPerUnit,
  isSameOrigin: isSameOrigin,
  workflowErrors,
  assertSiteConfig: assertSiteConfig,
  getPageSelectors: () => ({
    closeModal: bgCheckinState.o,
    username: bgCheckinState.s,
    password: bgCheckinState.c,
  }),
  createWatchdogAlarm: () => chrome.alarms.create(bgCheckinState.Rp, { periodInMinutes: 1 }),
  handleAlarm: handleCheckinAlarm,
  handleNavigationError: (event) =>
    event.frameId === 0 && handleTaskNavigationError(event.tabId, event.error),
  handleCreatedTab: handleCreatedTaskTab,
  handleUpdatedTab: handleTaskTabUpdate,
  rememberLoginTarget: (target) => bgPlatformState.rm(() => rememberLoginTarget(target)),
  handleRemovedTab: (tabId) => bgPlatformState.rm(() => handleRemovedTaskTab(tabId)),
  recover: recoverCheckinTasks,
  waitForRecovery: () => bgCheckinState.recoveryPromise,
  startBatch: (...args) => startCheckinBatch(...args),
  cancel: (...args) => cancelCheckinAccounts(...args),
  getQueue: () => bgCheckinState.queue.snapshot(),
  saveSchedule: (...args) => bgCheckinState.store.updateSchedule(...args),
  handleMessage: handleCheckinMessage,
  handlePointerMessage: handleCheckinPointerMessage,
  handleMutation: handleCheckinMutation,
});

export {
  navigateTaskTab,
  launchCheckin,
  finishCheckin,
  expireStalledTasks,
  runDirectCheckin,
  parseDirectResponse,
  getSiteResultWords,
};
