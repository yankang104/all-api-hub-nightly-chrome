import { findLatestLearningLogin, summarizeLearningProgress } from './progress.js';
import { readSavedWorkflowPages } from '../sites/workflow-pages.js';
import { compareLearningIdentity } from './identity-learning.js';
import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';
import {
  conflictingIdentitySamples,
  findIdentityOwner,
  readIdentitySource,
  selectAccountIdentity,
} from '../../shared/account-identity.js';
import {
  isLearnedLotteryAction,
  isLotteryPagePath,
  lotteryAlreadyWords,
  lotteryCompletedWords,
  lotteryResultAssertionSelector,
  mentionsLotteryAction,
} from './lottery-learning.js';

export const bgLearningState = { store: {} };

let learningAccounts;
let learningSites;
let learningTasks;
let learningSlider;
let learningProxies;

export function configureLearningServiceDependencies({ accounts, sites, tasks, slider, proxies }) {
  learningAccounts = accounts;
  learningSites = sites;
  learningTasks = tasks;
  learningSlider = slider;
  learningProxies = proxies;
}

function formatSelectorText(e) {
  let t = e.trim(),
    n = t.startsWith(`text=`) ? t.slice(5).trim() : t;
  return Array.from(n).slice(0, bgLearningState.Zn).join(``);
}

function isDragEvent(e) {
  let t = e;
  return (
    !!t &&
    t.type === `drag` &&
    typeof t.selector == `string` &&
    typeof t.toSelector == `string` &&
    typeof t.path == `string` &&
    typeof t.at == `number` &&
    Number.isFinite(t.at)
  );
}

function describeClickAction(e) {
  if (e.dragToSelector)
    return `把「${formatSelectorText(e.selector)}」拖到「${formatSelectorText(e.dragToSelector)}」`;
  let t =
      e.gesture === `double`
        ? `双击`
        : e.gesture === `right`
          ? `右键`
          : e.gesture === `long-press`
            ? `长按`
            : e.key
              ? `按 ${e.key} 键`
              : `点击`,
    n = e.anchor
      ? `（落点 ${Math.round(e.anchor.rx * 100)}%, ${Math.round(e.anchor.ry * 100)}%）`
      : ``;
  return `${t}「${formatSelectorText(e.selector)}」${n}`;
}

function describeLearningAction(e) {
  let t = e,
    n = isDragEvent(t) ? t : void 0;
  if (n)
    return {
      kind: `drag`,
      text: `把「${formatSelectorText(n.selector)}」拖到「${formatSelectorText(n.toSelector)}」`,
      path: n.path,
      at: n.at,
    };
  switch (e.type) {
    case `login-state`:
      return {
        kind: `login-state`,
        text: e.status === 'authenticated' ? '页面已确认登录' : '页面尚未完成登录',
        path: e.path,
        at: e.at,
      };
    case `navigation`:
      return { kind: `navigation`, text: `进入页面 ${e.path}`, path: e.path, at: e.at };
    case `click`:
      return {
        kind: e.dragToSelector ? `drag` : `click`,
        text: describeClickAction(e),
        path: e.path,
        at: e.at,
      };
    case `fill`: {
      let t = formatSelectorText(e.selector);
      return {
        kind: `fill`,
        text:
          e.control === `select`
            ? `在「${t}」选择第 ${(e.choice ?? 0) + 1} 项`
            : e.control === `checkbox` || e.control === `radio`
              ? `${e.checked ? `勾选` : `取消勾选`}「${t}」`
              : `在「${t}」填写内容`,
        path: e.path,
        at: e.at,
      };
    }
    case `drag`:
      return {
        kind: `drag`,
        text: `把「${formatSelectorText(e.selector)}」拖到「${formatSelectorText(e.toSelector)}」`,
        path: e.path,
        at: e.at,
      };
    case `scroll`: {
      let t = Math.round(e.ratio * 100);
      return {
        kind: `scroll`,
        text: e.container
          ? `滚动「${formatSelectorText(e.container)}」到 ${t}%`
          : `滚动页面到 ${t}%`,
        path: e.path,
        at: e.at,
      };
    }
    default:
      return null;
  }
}

function summarizeRecentActions(e) {
  return e
    .map(describeLearningAction)
    .filter((e) => e !== null)
    .slice(-20);
}

function cookieMatchesDomain(e, t) {
  let n = e.domain.replace(/^\./, ``).toLowerCase();
  return t === n || t.endsWith(`.${n}`);
}

function cookieIdentityKey(e) {
  return [e.storeId, e.domain, e.path, e.name, JSON.stringify(e.partitionKey ?? null)].join(`\0`);
}

function cookieUrl(e, t) {
  return `${e.secure ? `https:` : t.protocol}//${e.domain.replace(/^\./, ``)}${(e.path.startsWith(`/`) ? e.path : `/${e.path}`) || `/`}`;
}

async function readMatchingCookies(e, t) {
  let n = new Map();
  for (let r of learningSlider.getCookieDomainCandidates(e)) {
    let i = await chrome.cookies.getAll({ domain: r, ...(t ? { storeId: t } : {}) });
    for (let t of i) cookieMatchesDomain(t, e) && n.set(cookieIdentityKey(t), t);
  }
  return n;
}

async function clearSiteCookies(e, t) {
  let n = new URL(t),
    r = n.hostname.toLowerCase();
  if (n.protocol !== `https:` && n.protocol !== `http:`)
    throw Error(`站点地址不是 HTTP(S)，不能清理 Cookie`);
  let i = (await chrome.cookies.getAllCookieStores()).find((t) => t.tabIds.includes(e))?.id,
    a = await readMatchingCookies(r, i);
  for (let e of a.values())
    try {
      await chrome.cookies.remove({
        url: cookieUrl(e, n),
        name: e.name,
        storeId: e.storeId,
        ...(e.partitionKey ? { partitionKey: e.partitionKey } : {}),
      });
    } catch {}
  let o = await readMatchingCookies(r, i),
    s = [...a.keys()].filter((e) => o.has(e)).length;
  return { matched: a.size, removed: a.size - s, failed: o.size };
}

function normalizeRecordedPath(e) {
  return e.replace(bgLearningState.Tu, ``) || `/`;
}

function isAccountPath(e) {
  try {
    let t = new URL(e, `https://learning.invalid`),
      n = t.hash.slice(1),
      r = normalizeRecordedPath(n.startsWith(`/`) ? n : t.pathname);
    return (
      !/(?:^|\/)(?:login|sign-?in|auth|oauth|register|password)(?:\/|$)/i.test(r) &&
      /^\/(?:dashboard|console|profile|personal|account|user|me|check-?in|daily|rewards?|lottery|draw|prize)(?:\/|$)/i.test(
        r,
      )
    );
  } catch {
    return !1;
  }
}

function includesCheckin(e) {
  return e !== `login`;
}

function readHashRoute(e) {
  let t = e.indexOf(`#`);
  if (t < 0) return ``;
  let n = e.slice(t + 1);
  return n.startsWith(`/`) ? n : ``;
}

function isCheckinPath(e) {
  return (
    bgLearningState.Fu.test(e.split(/[?#]/)[0] ?? ``) ||
    bgLearningState.Fu.test(readHashRoute(e).split(`?`)[0] ?? ``)
  );
}

function eventPath(e) {
  let t = e.path;
  return typeof t == `string` && t.trim() ? t : void 0;
}

function isLoginPath(e) {
  let t = readHashRoute(e);
  return bgLearningState.ju.test(e) || (!!t && bgLearningState.ju.test(t));
}

function isLogoutPath(e) {
  let t = readHashRoute(e);
  return bgLearningState.Mu.test(e) || (!!t && bgLearningState.Mu.test(t));
}

function isSignedInPath(e) {
  let t = (e) =>
      bgLearningState.Nu.test(e) || (bgLearningState.Fu.test(e) && !bgLearningState.Pu.test(e)),
    n = readHashRoute(e);
  return t(e) || (!!n && t(n));
}

function isLogoutEvent(e) {
  if (isLogoutPath(eventPath(e) ?? ``)) return !0;
  if (e.type === `navigation` || (e.type !== `click` && e.type !== `fill`)) return !1;
  if (bgLearningState.Lu.test((e.label ?? ``).trim())) return !0;
  if (e.type !== `click`) return !1;
  let t = e.href;
  if (typeof t != `string` || !t.trim()) return !1;
  try {
    return isLogoutPath(new URL(t, `https://learning.invalid`).pathname);
  } catch {
    return !1;
  }
}

function isExternalNavigation(e) {
  let t = (e.label ?? ``).trim();
  if (t && bgLearningState.zu.test(t)) return !0;
  let n = e.href,
    r = eventPath(e);
  if (typeof n != `string` || !n.trim() || !r) return !1;
  try {
    return new URL(n, `https://learning.invalid`).pathname !== r;
  } catch {
    return !1;
  }
}

function isAccountNavigationLabel(e) {
  let t = (e.label ?? ``).trim();
  return !!t && bgLearningState.zu.test(t);
}

const checkinEvidenceNames = [`none`, `action`, `confirmed`, `already`];

function checkinEvidence(e) {
  if (e.type === `click`) {
    const path = eventPath(e),
      lotteryAction = isLearnedLotteryAction(e),
      submitNonCheckin =
        e.loginAction === `submit` && (bgLearningState.Ru.test(e.label ?? ``) || lotteryAction),
      checkinLabel =
        !!e.label && !e.href && !mentionsLotteryAction(e.label) && bgLearningState.Ru.test(e.label);
    return checkinEvidenceNames[
      checkinRules().classify_click_evidence(
        !!path && isLoginPath(path),
        !!e.loginAction,
        submitNonCheckin,
        isLogoutEvent(e),
        isAccountNavigationLabel(e),
        e.evidence?.kind === `already`,
        e.evidence?.kind === `success`,
        isExternalNavigation(e),
        lotteryAction,
        checkinLabel,
      )
    ];
  }
  if (e.type === `fill` || e.type === `drag`) {
    const afterText = e.afterText ?? [];
    return checkinEvidenceNames[
      checkinRules().classify_after_text_evidence(
        afterText.some((text) => bgLearningState.Bu.test(text)),
        afterText.some((text) => bgLearningState.Vu.test(text)),
      )
    ];
  }
  return `none`;
}

function learningPaths(e) {
  let t = [];
  for (let n of e) {
    let e = eventPath(n);
    e && e !== t[t.length - 1] && t.push(e);
  }
  return t;
}

function summarizeLearning(events, kind) {
  return summarizeLearningProgress(events, kind, {
    eventPath,
    isLoginPath,
    isCheckinPath,
    isLogoutEvent,
    checkinEvidence,
  });
}

function canLearnLoginAsCheckin(e, t) {
  return summarizeLearning(e, t).loginAsCheckinAvailable;
}

function describeLearningStage(e, t) {
  return includesCheckin(e)
    ? t === `login`
      ? `请登录`
      : t === `profile`
        ? `已检测到登录成功，请打开当前账号的个人资料页确认身份`
        : t === `checkin`
          ? `请完成一次签到`
          : `已录到签到动作`
    : t === `done`
      ? `已录到登录动作`
      : `请登录`;
}

function buildLearningGuide(e, checkinMethod) {
  let loginAsCheckinLearning = checkinMethod === `none`,
    t = e.kind === `login` || loginAsCheckinLearning,
    n = t ? 2 : 4,
    r = t
      ? (loginAsCheckinLearning ? e.login && e.signedIn : e.stage === `done`)
        ? 2
        : 1
      : e.stage === `login`
        ? 1
        : e.stage === `profile`
          ? 2
          : e.stage === `checkin`
            ? 3
            : 4,
    i = bgLearningState.td[r - 1] ?? ``,
    a = e.stage === `done`,
    o = t ? bgLearningState.sd[e.stage] : bgLearningState.ad[e.stage],
    profileConfirmationTitle =
      e.stage === `profile` && e.path && isSignedInPath(e.path)
        ? `请在个人资料页确认当前账号并选择身份信息，再前往签到页`
        : null,
    s = (t ? bgLearningState.rd : bgLearningState.nd).map((e, t) => ({
      label: e,
      state: t + 1 < r ? `done` : t + 1 === r ? `current` : `todo`,
    }));
  return {
    step: r,
    total: n,
    title: loginAsCheckinLearning
      ? `登录即签到：登录并确认账号后，先核对今天是否已签到，再点「结束学习」`
      : `${i} ${profileConfirmationTitle ?? describeLearningStage(e.kind, e.stage)}${a ? `，可以点「结束学习」了` : ``}`,
    hint:
      checkinMethod === `relogin`
        ? `已登录时先退出，再用本账号登录。登录成功后打开个人资料页确认身份，并点「测试账号」，再点「结束学习」。不用找签到按钮。`
        : loginAsCheckinLearning
          ? `手动登录后，打开个人资料页确认身份并核对当前账号，再点「测试账号」。先核对今天是否已签到，再点「结束学习」。本站已设为「登录即签到」，不用找签到按钮。`
          : o,
    steps: s,
    ...(e.logout && checkinMethod !== `relogin` ? { warning: bgLearningState.id } : {}),
  };
}

function sanitizeHashPath(e) {
  return bgLearningState.Fd.test(e) ? `` : e;
}

function resolveSameOriginPath(e, t) {
  if (t.trim())
    try {
      let n = new URL(t, e.loginUrl),
        r = new URL(e.loginUrl).origin;
      return n.origin === r ? `${n.pathname}${sanitizeHashPath(n.hash)}` : void 0;
    } catch {
      return;
    }
}

function readEventAfterText(e) {
  let t = e.afterText;
  return Array.isArray(t)
    ? t
        .filter((e) => typeof e == `string`)
        .map((e) => e.replace(/\s+/g, ` `).trim())
        .filter(isSafeVisibleText)
        .slice(0, 6)
    : [];
}

function readEvidenceWords(e) {
  if (!e || (e.kind !== `success` && e.kind !== `already`) || !Array.isArray(e.words)) return;
  let t = e.words.filter((e) => typeof e == `string` && isSafeVisibleText(e)).slice(0, 4);
  let selector = sanitizeSelector(e.selector);
  return t.length ? { kind: e.kind, words: t, ...(selector ? { selector } : {}) } : void 0;
}

function readHrefFromSelector(e) {
  return /\[href\s*[*^$|~]?=\s*["']?([^"'\]]+)["']?\]/i.exec(e)?.[1];
}

function hasScrolledAfterAction(e) {
  if (!e) return !1;
  let t = e.scrollBeforeY;
  return typeof t == `number`
    ? Number.isFinite(t) && t > 0
    : e.scrollPageTop === !0 && t === void 0;
}

function sanitizeContainerSelector(e) {
  if (typeof e != `string`) return;
  let t = e.trim();
  return t && t.length <= 300 && !t.includes(`text=`) && !containsUnreplayableSelector(t)
    ? t
    : void 0;
}

function readScrollRestoreTarget(e) {
  let t = e.scrollBeforeY,
    n = sanitizeContainerSelector(e.scrollContainer),
    r = n ? { scrollContainer: n } : {};
  return Number.isFinite(t) && t > 0
    ? { scrollBeforeY: Math.min(Math.round(t), bgLearningState._d), ...r }
    : e.scrollPageTop === !0
      ? { scrollPageTop: !0, ...r }
      : {};
}

function normalizeLearnedAction(action) {
  let label = sanitizeContainerSelector(action.label);
  return {
    path: normalizeActionPath(action.path),
    ...(label ? { label } : {}),
    ...(hasScrollTarget(action)
      ? {
          [bgLearningState.vd]: !0,
          ...(action.scrollContainer ? { scrollContainer: action.scrollContainer } : {}),
        }
      : {}),
  };
}

function readActionTargetUrl(e) {
  let t = e.href ?? readHrefFromSelector(e.selector ?? ``);
  if (t)
    try {
      let e = new URL(t, `https://placeholder.invalid`);
      if (bgLearningState.Md.test(`${e.pathname}${e.search}`)) return !0;
    } catch {}
  return e.kind === `fill` && bgLearningState.Nd.test(`${e.selector ?? ``} ${e.label ?? ``}`)
    ? !0
    : bgLearningState.Pd.test((e.label ?? ``).trim());
}

function isLoginRelevantAction(e) {
  return e.fieldRole === `username` || e.fieldRole === `password`
    ? !0
    : e.kind === `click`
      ? e.loginAction === `oauth` ||
        !(
          e.loginAction !== `submit` ||
          isLearnedLotteryAction(e) ||
          bgLearningState.Sd.test(e.label ?? ``) ||
          (e.href && !bgLearningState.Md.test(e.href))
        )
      : !1;
}

function actionIdentityKey(e) {
  return `${e.type}|${e.selector}|${e.path}|${e.at}`;
}

function mergeLearningEvents(e) {
  let t = [],
    n = new Map();
  for (let r of e) {
    if (r.type === `navigation` || r.type === 'login-state') continue;
    if (r.type === `scroll`) {
      let e = r.ratio;
      if (!Number.isFinite(e) || e <= 0 || e > 1) continue;
      let n = t.at(-1);
      if (
        n?.kind === `scroll` &&
        normalizeActionPath(n.path) === normalizeActionPath(r.path) &&
        (n.scrollContainer ?? ``) === (r.container ?? ``) &&
        Math.abs((n.ratio ?? 0) - e) <= 0.02
      )
        continue;
      t.push({
        kind: `scroll`,
        path: r.path,
        ratio: e,
        ...(r.container ? { scrollContainer: r.container } : {}),
        at: r.at,
      });
      continue;
    }
    if (r.type === `drag`) {
      let e = r.selector.trim(),
        n = r.toSelector.trim();
      if (!e || !n) continue;
      let i = t[t.length - 1];
      if (
        i?.kind === `drag` &&
        i.selector === e &&
        i.toSelector === n &&
        i.path === r.path &&
        i.at === r.at
      ) {
        let e = readEventAfterText(r),
          t = readEvidenceWords(r.evidence);
        (e.length && (i.afterText = e),
          t && (i.evidence = t),
          hasScrolledAfterAction(r) && Object.assign(i, readScrollRestoreTarget(r)));
        continue;
      }
      let a = readEventAfterText(r),
        o = readEvidenceWords(r.evidence);
      t.push({
        kind: `drag`,
        selector: e,
        toSelector: n,
        label: r.label ?? ``,
        path: r.path,
        ...(r.anchor ? { anchor: r.anchor } : {}),
        ...(r.toAnchor ? { toAnchor: r.toAnchor } : {}),
        ...(a.length ? { afterText: a } : {}),
        ...(o ? { evidence: o } : {}),
        ...(hasScrolledAfterAction(r) ? readScrollRestoreTarget(r) : {}),
        at: r.at,
      });
      continue;
    }
    let e = r.selector?.trim();
    if (!e) continue;
    let i = r.type === `click` ? readEvidenceWords(r.evidence) : void 0,
      a = n.get(actionIdentityKey(r));
    if (a !== void 0) {
      let e = t[a],
        n = readEventAfterText(r);
      (n.length && (e.afterText = n),
        i && (e.evidence = i),
        isLearnedLotteryAction(r) && (e.checkinAction = `lottery`),
        r.type === `fill` && (e.hasValue = r.hasValue),
        hasScrolledAfterAction(r) && Object.assign(e, readScrollRestoreTarget(r)));
      continue;
    }
    let o = readEventAfterText(r),
      s = {
        kind: r.type,
        selector: e,
        label: r.label ?? ``,
        path: r.path,
        ...(isLearnedLotteryAction(r) ? { checkinAction: `lottery` } : {}),
        ...(r.type === `click` && r.href ? { href: r.href } : {}),
        ...(r.type === `fill` ? { hasValue: r.hasValue } : {}),
        ...(r.type === `fill` && r.fieldRole ? { fieldRole: r.fieldRole } : {}),
        ...(r.type === `click` && r.anchor ? { anchor: r.anchor } : {}),
        ...(r.type === `click` && r.gesture ? { gesture: r.gesture } : {}),
        ...(r.type === `click` && r.key ? { key: r.key } : {}),
        ...(r.type === `click` && typeof r.holdMs == `number` ? { holdMs: r.holdMs } : {}),
        ...(r.type === `click` && r.dragToSelector ? { dragToSelector: r.dragToSelector } : {}),
        ...(r.type === `click` && r.dragToAnchor ? { dragToAnchor: r.dragToAnchor } : {}),
        ...(r.type === `click` && r.loginAction ? { loginAction: r.loginAction } : {}),
        ...(r.fingerprint ? { fingerprint: r.fingerprint } : {}),
        ...(r.type === `fill` && r.control ? { control: r.control } : {}),
        ...(r.type === `fill` && typeof r.choice == `number` ? { choice: r.choice } : {}),
        ...(r.type === `fill` && typeof r.checked == `boolean` ? { checked: r.checked } : {}),
        ...(o.length ? { afterText: o } : {}),
        ...(i ? { evidence: i } : {}),
        ...(hasScrolledAfterAction(r) ? readScrollRestoreTarget(r) : {}),
        at: r.at,
      };
    if (s.kind !== `scroll` && (readActionTargetUrl(s) || isLoginRelevantAction(s))) continue;
    let c = t.at(-1);
    c &&
    c.selector === s.selector &&
    c.kind === s.kind &&
    c.path === s.path &&
    Math.abs(s.at - c.at) <= bgLearningState.gd &&
    !s.gesture &&
    !s.key &&
    !c.gesture &&
    !c.key
      ? (s.evidence && (c.evidence = s.evidence),
        s.afterText && (c.afterText = s.afterText),
        s.scrollBeforeY !== void 0 && (c.scrollBeforeY = s.scrollBeforeY),
        s.scrollPageTop && (c.scrollPageTop = !0),
        s.scrollContainer && (c.scrollContainer = s.scrollContainer),
        n.set(actionIdentityKey(r), t.length - 1))
      : (n.set(actionIdentityKey(r), t.length), t.push(s));
  }
  return t.filter((e) => e.kind !== `fill` || e.hasValue !== !1);
}

function stripHash(e) {
  let t = e.indexOf(`#`);
  return (t >= 0 ? e.slice(0, t) : e) || `/`;
}

function normalizeActionPath(e) {
  try {
    let t = new URL(e, `https://placeholder.invalid`);
    return `${t.pathname || `/`}${sanitizeHashPath(t.hash)}`;
  } catch {
    return e.trim() || `/`;
  }
}

function getSiteLoginPath(e) {
  if (!isAccountPath(e.loginUrl))
    try {
      let t = new URL(e.loginUrl);
      return t.hash
        ? `${t.pathname}${t.hash}`
        : t.pathname && t.pathname !== `/`
          ? t.pathname
          : void 0;
    } catch {
      return;
    }
}

function isSameLearningPage(e, t) {
  let n = getSiteLoginPath(e);
  if (n && (n.includes(`#`) ? t === n : stripHash(t) === n)) return !0;
  let r = t.includes(`#`) ? t.slice(t.indexOf(`#`) + 1) : ``;
  return bgLearningState.Xd.test(stripHash(t)) || (r.startsWith(`/`) && bgLearningState.Xd.test(r));
}

function resolveActionPath(e, t) {
  return resolveSameOriginPath(e, t.path) ?? resolveSameOriginPath(e, t.href ?? ``);
}

function hasScrollTarget(e) {
  return typeof e.scrollBeforeY == `number`
    ? Number.isFinite(e.scrollBeforeY) && e.scrollBeforeY > 0
    : e.scrollPageTop === !0;
}

function isCheckinNavigationClick(site, action) {
  if (action.kind !== 'click') return false;
  if (bgLearningState.Dd.test(action.label)) return true;
  if (
    /记录|記錄|历史|歷史|规则|規則|明细|明細|\b(?:history|records?|rules?|details?)\b/i.test(
      action.label,
    )
  )
    return true;
  const target = action.href && resolveSameOriginPath(site, action.href);
  return !!target && normalizeActionPath(target) !== normalizeActionPath(action.path);
}

function interruptsLearningLogin(event) {
  return isLogoutEvent(event) || (event.type === 'login-state' && event.status !== 'authenticated');
}

function currentCheckinEvents(events) {
  const ordered = events.toSorted((first, second) => first.at - second.at);
  const login = latestLearningLogin(ordered);
  const boundary = ordered.findLastIndex(
    (event) => event === login || interruptsLearningLogin(event),
  );
  const current = ordered.slice(boundary + 1);
  if (!ordered.some((event) => event.type === 'login-state')) return current;
  const confirmation = current.findIndex((event) => event.type === 'login-state');
  return confirmation < 0 ? [] : current.slice(confirmation);
}

function recordedCheckinAction(site, actions) {
  const controls = actions.filter(
    (action) =>
      (action.kind === 'click' || action.kind === 'drag') &&
      !isCheckinNavigationClick(site, action),
  );
  const lottery = controls.findLast(isLearnedLotteryAction);
  if (lottery) return lottery;
  const confirmed = controls.findLast((action) => action.evidence);
  if (confirmed) return confirmed;
  const punched = controls.findLast((action) =>
    /签到|簽到|打卡|check[\s-]?in|attendance/i.test(action.label),
  );
  const submission = controls.findLast(
    (action) => (!punched || action.path === punched.path) && bgLearningState.Ru.test(action.label),
  );
  return submission ?? punched;
}

function collectVisitedPaths(site, events, actions, destination) {
  const visits = events
    .filter(
      (event) =>
        (event.type === 'navigation' || event.type === 'login-state') && event.at <= destination.at,
    )
    .map((event) => ({ at: event.at, path: resolveSameOriginPath(site, event.path) }));
  for (const action of actions)
    visits.push({ at: action.at, path: resolveActionPath(site, action) });
  visits.sort((first, second) => first.at - second.at);
  const paths = [];
  for (const { path } of visits)
    if (path && !isSameLearningPage(site, path) && paths.at(-1) !== path) paths.push(path);
  return trimWorkflowSteps(paths);
}

function isUrlPathMatching(e, t) {
  try {
    let n = new URL(e, `https://placeholder.invalid`),
      r = n.hash.startsWith(`#`) ? n.hash.slice(1) : n.hash;
    return t(n.pathname) || (r.startsWith(`/`) && t(r));
  } catch {
    return t(e);
  }
}

function isAccountSettingsPath(e) {
  return bgLearningState.Ed.test(e) && !bgLearningState.af.test(e);
}

function isProfilePath(e) {
  return isUrlPathMatching(e, (e) => bgLearningState.Td.test(e) && !isAccountSettingsPath(e));
}

function isAccountSettingsUrl(e) {
  return isUrlPathMatching(e, isAccountSettingsPath);
}

function chooseReturnNavigationPath(e, t, n) {
  let r = n.at(-1);
  if (!r) return;
  let i = t
    .filter((e) => e.kind === `click` && bgLearningState.wd.test(e.label ?? ``) && !!e.href)
    .map((t) => ({ action: t, path: resolveSameOriginPath(e, t.href ?? ``) }))
    .find(
      ({ action: t, path: n }) =>
        !!n &&
        n !== r &&
        n !== resolveActionPath(e, t) &&
        !isSameLearningPage(e, n) &&
        !isAccountSettingsUrl(n),
    )?.path;
  if (i) return i;
  let a = n.slice(0, -1).filter((t) => isProfilePath(t) && !isSameLearningPage(e, t));
  return (
    (a.find((e) => isUrlPathMatching(e, (e) => bgLearningState.af.test(e))) ?? a[0]) ||
    (isSameLearningPage(e, r) ? void 0 : r)
  );
}

function insertReturnNavigation(e, t) {
  if (!t || e.length === 0 || e.includes(t)) return e;
  let n = e.at(-1),
    r = [...e.slice(0, -1), t, n];
  return r.length <= bgLearningState.yd ? r : [...r.slice(-12, -2), t, n];
}

function trimWorkflowSteps(e) {
  return e.length <= bgLearningState.yd ? e : [...e.slice(0, 11), e[e.length - 1]];
}

function groupActionsByPath(e) {
  let t = [];
  for (let n of e) {
    let e = t.at(-1);
    e && normalizeActionPath(e[0].path) === normalizeActionPath(n.path) ? e.push(n) : t.push([n]);
  }
  return t;
}

function buildWorkflowSteps(e, t, n = bgLearningState.xd) {
  let r = normalizeActionPath(t.at(-1) ?? e.at(-1)?.path ?? ``),
    i = (e) =>
      e.length
        ? groupActionsByPath(e).filter((e) => normalizeActionPath(e[0].path) !== r).length
        : 0,
    a = e;
  for (; a.length > 0 && a.length + i(a) > bgLearningState.bd - n;) a = a.slice(1);
  let o = groupActionsByPath(a),
    s = bgLearningState.bd - n - a.length - i(a),
    c = new Set();
  for (let e = a.length - 1; e >= 0 && c.size < s; --e) a[e].afterText?.length && c.add(e);
  let l = [],
    u = 0;
  const routePages = t;
  const finalGroupIndex = o.findLastIndex((group) => normalizeActionPath(group[0].path) === r);
  let groupRouteIndex = -1;
  for (const [groupIndex, group] of o.entries()) {
    const sourcePath = normalizeActionPath(group[0].path);
    groupRouteIndex =
      groupIndex === finalGroupIndex
        ? routePages.length - 1
        : routePages.findIndex(
            (path, index) => index > groupRouteIndex && normalizeActionPath(path) === sourcePath,
          );
    const pagePosition = groupRouteIndex >= 0 ? { routeIndex: groupRouteIndex } : {};
    let t = [];
    for (let n of group) {
      let e = { ...normalizeLearnedAction(n), ...pagePosition };
      if (n.kind === `scroll`)
        (t.push({
          type: `scroll`,
          path: sourcePath,
          ...pagePosition,
          ratio: n.ratio ?? 0,
          ...(n.scrollContainer ? { container: n.scrollContainer } : {}),
        }),
          (u += 1));
      else if (n.selector) {
        if (n.kind === `drag`) {
          if (!n.toSelector) continue;
          let e = { ...normalizeLearnedAction(n), ...pagePosition };
          (t.push({
            type: `drag`,
            selector: n.selector,
            toSelector: n.toSelector,
            ...(n.anchor ? { anchor: n.anchor } : {}),
            ...(n.toAnchor ? { toAnchor: n.toAnchor } : {}),
            ...e,
          }),
            (u += 1));
        } else
          n.kind === `click` && n.dragToSelector
            ? (t.push({
                type: `drag`,
                selector: n.selector,
                ...e,
                ...(n.anchor ? { anchor: n.anchor } : {}),
                toSelector: n.dragToSelector,
                ...(n.dragToAnchor ? { toAnchor: n.dragToAnchor } : {}),
                ...(n.scrollContainer ? { scrollContainer: n.scrollContainer } : {}),
                ...(n.scrollBeforeY !== void 0 || n.scrollPageTop ? { scrollIntoView: !0 } : {}),
              }),
              (u += 1))
            : (t.push(
                n.kind === `fill`
                  ? {
                      type: `fill`,
                      selector: n.selector,
                      value: `{{claimText}}`,
                      ...e,
                      ...(n.control ? { control: n.control } : {}),
                      ...(n.choice === void 0 ? {} : { choice: n.choice }),
                      ...(n.checked === void 0 ? {} : { checked: n.checked }),
                      ...(n.fingerprint ? { fingerprint: n.fingerprint } : {}),
                    }
                  : {
                      type: `click`,
                      selector: n.selector,
                      ...e,
                      ...(n.anchor ? { anchor: n.anchor } : {}),
                      ...(n.gesture ? { gesture: n.gesture } : {}),
                      ...(n.key ? { key: n.key } : {}),
                      ...(n.holdMs === void 0 ? {} : { holdMs: n.holdMs }),
                      ...(n.fingerprint ? { fingerprint: n.fingerprint } : {}),
                    },
              ),
              c.has(u) &&
                n.afterText &&
                t.push({
                  type: `assert`,
                  path: sourcePath,
                  ...pagePosition,
                  text: n.afterText,
                  optional: !0,
                  timeoutMs: 5e3,
                }),
              (u += 1));
      }
    }
    sourcePath !== r
      ? l.push({
          type: `if`,
          ...pagePosition,
          condition: { type: `path`, pattern: sourcePath },
          then: t,
        })
      : l.push(...t);
  }
  return l;
}

function createPersonalTextMatcher(e) {
  let t = new Set();
  for (let n of e ?? []) {
    let e = n?.trim().toLowerCase();
    if (!e) continue;
    e.length >= bgLearningState.mf && t.add(e);
    let r = e.indexOf(`@`);
    r >= bgLearningState.mf && t.add(e.slice(0, r));
  }
  if (t.size === 0) return () => !1;
  let n = /[\p{L}\p{N}._+@-]/u;
  return (e) => {
    let r = e?.toLowerCase();
    if (!r) return !1;
    for (let e of t)
      for (let t = r.indexOf(e); t >= 0; t = r.indexOf(e, t + 1)) {
        let i = r[t - 1],
          a = r[t + e.length];
        if ((!i || !n.test(i)) && (!a || !n.test(a))) return !0;
      }
    return !1;
  };
}

function normalizeRecordedAction(e, t) {
  if (e.kind === `scroll` || e.evidence || bgLearningState.Sd.test(e.label ?? ``)) return e;
  let n = { ...e };
  if (n.afterText) {
    let e = n.afterText.filter((e) => !t(e));
    e.length ? (n.afterText = e) : delete n.afterText;
  }
  if (n.fingerprint) {
    let e = { ...n.fingerprint };
    (t(e.text) && delete e.text,
      t(e.aria) && delete e.aria,
      Object.keys(e).some((e) => e !== `tag`) ? (n.fingerprint = e) : delete n.fingerprint);
  }
  return n;
}

function readCheckinRecording(site, events, profilePage) {
  const current = currentCheckinEvents(events);
  const actions = mergeLearningEvents(current).filter((action) => {
    const path = resolveActionPath(site, action);
    return path && (profilePage || !isSameLearningPage(site, path));
  });
  return { current, actions, checkinAction: recordedCheckinAction(site, actions) };
}

function buildLearnedWorkflow(site, events, options = {}) {
  const profilePage = options.identityPath && resolveSameOriginPath(site, options.identityPath);
  const { current, actions, checkinAction } = readCheckinRecording(site, events, profilePage);
  const matchesPersonalText = createPersonalTextMatcher(options.personalTexts);
  if (profilePage && !checkinAction) return null;
  const destination = checkinAction ?? actions.at(-1);
  if (!destination || isCheckinNavigationClick(site, destination)) return null;
  const checkinPath = resolveActionPath(site, destination);
  let replay = actions
    .slice(0, actions.indexOf(destination) + 1)
    .map((action) => normalizeRecordedAction(action, matchesPersonalText));
  let route;
  let identityPath;
  if (profilePage) {
    identityPath = profilePage;
    route = identityPath === checkinPath ? [checkinPath] : [identityPath, checkinPath];
    const entry = current.findLast(
      (event) =>
        event.type === 'navigation' &&
        event.at <= destination.at &&
        resolveSameOriginPath(site, event.path) === checkinPath,
    );
    replay = replay.filter(
      (action) =>
        (!entry || action.at >= entry.at) &&
        resolveActionPath(site, action) === checkinPath &&
        !isCheckinNavigationClick(site, action),
    );
  } else {
    const paths = collectVisitedPaths(site, current, replay, destination);
    identityPath = chooseReturnNavigationPath(site, replay, paths);
    route = insertReturnNavigation(paths, identityPath);
  }
  const lottery = isLearnedLotteryAction(destination);
  const lotteryOutcome = lottery ? destination.evidence : undefined;
  const lotteryScopes = lotteryOutcome?.selector ? [lotteryOutcome.selector] : [];
  const steps = buildWorkflowSteps(replay, route, bgLearningState.xd + (lottery ? 3 : 0)),
    proof = destination.evidence,
    successWords = lottery
      ? [
          ...new Set([
            ...learningTasks.getResultWords().lotterySuccess,
            ...(lotteryScopes.length ? lotteryCompletedWords : []),
            ...(proof?.kind === `success` ? proof.words : []),
          ]),
        ]
      : proof?.kind === `success`
        ? proof.words
        : [...learningTasks.getResultWords().success],
    alreadyWords = lottery
      ? [
          ...new Set([
            ...learningTasks.getResultWords().lotteryAlready,
            ...lotteryAlreadyWords,
            ...(proof?.kind === `already` ? proof.words : []),
          ]),
        ]
      : proof?.kind === `already`
        ? proof.words
        : [],
    resultSelector = lottery ? lotteryResultAssertionSelector(lotteryScopes, successWords) : ``;
  if (lottery) {
    steps.push({
      type: `assert`,
      ...(resultSelector
        ? { selector: resultSelector, text: alreadyWords }
        : { text: [...successWords, ...alreadyWords] }),
      timeoutMs: 15e3,
    });
    steps.unshift({
      type: `if`,
      condition: { type: `text`, words: alreadyWords },
      then: [{ type: `assert`, text: alreadyWords, result: `already` }],
    });
  }
  const success = {
    type: `assert`,
    ...(resultSelector ? { selector: resultSelector } : { text: successWords }),
    result: `success`,
    timeoutMs: 5e3,
  };
  steps.push(
    lottery || alreadyWords.length
      ? {
          type: `if`,
          condition: resultSelector
            ? { type: `selector`, selector: resultSelector }
            : { type: `text`, words: successWords },
          then: [success],
          else: [
            {
              type: `assert`,
              text: alreadyWords,
              result: lottery ? `success` : `already`,
              timeoutMs: 5e3,
            },
          ],
        }
      : success,
  );
  return { workflow: { steps, route, checkinPath, identityPath }, eventCount: events.length };
}

function buildLearningArtifacts(e, t, n = `both`, r = {}) {
  let i = t.length,
    a = buildLearnedLogin(e, t),
    o = n !== `login` && r.loginAsCheckin === !0,
    s = o && canLearnLoginAsCheckin(t, n === `checkin` ? `checkin` : `both`),
    c = n !== `login` && canLearnLoginAsCheckin(t, n === `checkin` ? `checkin` : `both`),
    l = null;
  if (n !== `login`) {
    if (s) l = { kind: `login-as-checkin` };
    else {
      let n =
        buildLearnedWorkflow(e, t, { personalTexts: r.personalTexts, identityPath: r.identityPath })
          ?.workflow ?? null;
      n?.identityPath && (l = { kind: `workflow`, workflow: n });
    }
  }
  let u = [],
    lotteryPageOnly =
      t.some((event) => isLotteryPagePath(eventPath(event))) &&
      !t.some(isLearnedLotteryAction) &&
      summarizeLearning(t, n).checkin === `none`,
    lotteryNotice = `只打开了抽奖页面，还没有录到实际抽奖。请在原页面点击礼盒或抽奖按钮，等开奖结果出现后，再点「结束学习」。本次学习还在继续，不需要重新开始`;
  return (
    n === `login`
      ? a || u.push(`还没有录到完整的登录动作；请手动完成登录后再结束学习`)
      : !a && !l
        ? u.push(
            lotteryPageOnly
              ? lotteryNotice
              : c
                ? `这次演示还没有录到任何登录或签到动作。若本站是「登录即签到」，请先结束或放弃本次学习，在账号行把签到类型选为「登录即签到」，再重新学习；否则请继续在原页面演示：完成一遍登录并点到签到按钮，再点「结束学习」；本次学习还在继续，不需要重新开始`
                : `这次演示还没有录到任何登录或签到动作。请先在打开的站点页面里完成一遍登录、并点到签到按钮，再点「结束学习」；本次学习还在继续，不需要重新开始`,
          )
        : a
          ? l ||
            u.push(
              lotteryPageOnly
                ? lotteryNotice
                : c
                  ? `没有录到签到动作：若本站是「登录即签到」，请先结束或放弃本次学习，在账号行把签到类型选为「登录即签到」，再重新学习；否则请在签到按钮可点时重新演示一次`
                  : `没有录到登录之后的签到动作，这次只保存登录配置；请在按钮可点时重新演示一次签到`,
            )
          : u.push(`没有录到完整的登录动作（账号/密码字段或第三方登录入口），这次只保存签到流程`),
    o &&
      !s &&
      u.push(
        `这次演示还不满足「登录即签到」的保存条件（需要先登录成功进入站内页面，且没有点到签到按钮），已按普通签到流程处理`,
      ),
    { login: a, checkin: l, eventCount: i, notices: u }
  );
}

function learningCompletionPrompt(intent, requested, artifacts, loginPossible, prompted, evidence) {
  const prompt = checkinRules().learning_completion_prompt(
    intent !== 'login',
    prompted,
    requested,
    !!artifacts.login,
    loginPossible,
    !!artifacts.checkin,
    artifacts.checkin?.kind === 'workflow',
    evidence !== 'none',
  );
  return [null, bgLearningState.xf, bgLearningState.Cf][prompt];
}

function buildLearnedLogin(e, t) {
  let n = (e) => {
      let t = e.trim();
      if (!(t.length === 0 || t.length > 300) && !containsUnreplayableSelector(t)) return t;
    },
    r = (t) => !!resolveSameOriginPath(e, t.path),
    i = (e) => [...t].reverse().find((t) => t.type === `fill` && t.fieldRole === e && r(t)),
    a = i(`username`),
    o = i(`password`),
    s = {},
    c = (t) => {
      let n = resolveSameOriginPath(e, t);
      if (!n) return;
      let r = new URL(n, e.loginUrl).href;
      r === new URL(e.loginUrl).href ? delete s.loginUrl : (s.loginUrl = r);
    },
    l = (i, a) => {
      let o = [],
        s = new Map();
      for (let e of t) {
        if (e.type !== `click` && e.type !== `fill`) continue;
        let t = JSON.stringify([e.type, e.at, e.path, e.selector]),
          n = s.get(t);
        s.set(t, { ...n, ...e });
      }
      for (let t of [...s.values()].sort((e, t) => e.at - t.at)) {
        if (t.at >= i) break;
        if (
          normalizeActionPath(t.path) !== normalizeActionPath(a) ||
          !r(t) ||
          t.type !== `click` ||
          t.loginAction !== `entry`
        ) {
          o.length = 0;
          continue;
        }
        let s = n(t.selector);
        s && (!t.href || resolveSameOriginPath(e, t.href)) && o.push(s);
      }
      return o;
    },
    u = (n, i) => {
      let a = t.filter(
        (t) =>
          t.type === `click` &&
          t.loginAction === `entry` &&
          t.at < n &&
          r(t) &&
          (!t.href || !!resolveSameOriginPath(e, t.href)),
      );
      if (i !== void 0) {
        let e = [...a].reverse().find((e) => normalizeActionPath(e.path) === i);
        if (e) return e;
      }
      return a[0];
    };
  if (a?.type === `fill` && o?.type === `fill` && a.hasValue && o.hasValue) {
    let i = n(a.selector),
      d = n(o.selector);
    if (i && d) {
      ((s.loginMethod = `form`), c(a.path));
      let f = [...t]
          .reverse()
          .find(
            (t) =>
              t.type === `click` &&
              t.loginAction === `submit` &&
              t.at >= o.at &&
              r(t) &&
              (!t.href || !!resolveSameOriginPath(e, t.href)),
          ),
        p = f?.type === `click` ? n(f.selector) : void 0;
      s.selectors = { username: i, password: d, ...(p ? { submit: p } : {}) };
      let m = Math.min(a.at, o.at),
        h = u(m, normalizeActionPath(a.path));
      if (h?.type === `click`) {
        let e = n(h.selector);
        e && (s.preLoginClickSelector = e);
      }
      let g = l(m, a.path);
      g.length > 1 && (s.preLoginClickSelectors = g);
    }
  }
  let d = [...t].reverse().find((e) => e.type === `click` && e.loginAction === `oauth` && r(e));
  if (d?.type === `click`) {
    let i = n(d.selector);
    if (i) {
      ((s.loginMethod = `oauth`),
        c(d.path),
        (s.oauthButtonSelector = i),
        delete s.preLoginClickSelectors);
      if (/github/i.test(`${d.label ?? ``} ${d.selector} ${d.href ?? ``}`))
        s.oauthProvider = `github`;
      let a = [...t]
          .reverse()
          .find(
            (n) =>
              n.type === `click` &&
              n.loginAction === `entry` &&
              n.at < d.at &&
              r(n) &&
              normalizeActionPath(n.path) === normalizeActionPath(d.path) &&
              (!n.href || !!resolveSameOriginPath(e, n.href)) &&
              !t.some((e) => e.type === `fill` && e.at > n.at && e.at < d.at),
          ),
        o = a?.type === `click` ? n(a.selector) : void 0;
      o ? (s.preLoginClickSelector = o) : delete s.preLoginClickSelector;
      let u = l(d.at, d.path);
      u.length > 1 && (s.preLoginClickSelectors = u);
    }
  }
  return Object.keys(s).length ? s : null;
}

function getLearningSessionStatus(session, now = Date.now()) {
  return checkinRules().learning_session_status(
    session.createdAt,
    now,
    session.events ? session.events.length : 0,
  );
}

function isLearningExpired(e, t = Date.now()) {
  return getLearningSessionStatus(e, t) === 1;
}

function findConflictingLearningSession(e, t) {
  return e.find((e) => e.accountId !== t.accountId && e.siteId === t.siteId) ?? null;
}

function canStartLearningSession(e, t) {
  let n = findConflictingLearningSession(e, t);
  return n ? { allowed: !1, conflict: n } : { allowed: !0 };
}

function classifySessions(e, t = Date.now()) {
  let n = [],
    r = [];
  for (let [i, a] of e) {
    if (!i.startsWith(`learn:`) || !a || typeof a != `object`) continue;
    let e = a;
    if (
      typeof e.runId != `string` ||
      typeof e.accountId != `string` ||
      !Number.isFinite(e.createdAt)
    )
      continue;
    let o = typeof e.tabId == `number` ? e.tabId : Number(i.slice(6)),
      s = { ...e, tabId: o };
    (isLearningExpired(s, t) ? r : n).push(s);
  }
  return { active: n, expired: r };
}

function canonicalJson(e) {
  return JSON.stringify(e, (e, t) =>
    !t || typeof t != `object` || Array.isArray(t)
      ? t
      : Object.fromEntries(Object.entries(t).sort(([e], [t]) => e.localeCompare(t))),
  );
}

function validateLearnedLoginCheckin(e) {
  if (e?.method !== `none`)
    return {
      ok: !1,
      error: `学到的「登录即签到」没有写入站点配置（签到方式未生效），旧配置未改动，请重试`,
    };
  let t = e?.workflow;
  return t && Array.isArray(t.steps) && t.steps.length > 0
    ? {
        ok: !1,
        error: `学到的「登录即签到」仍保留旧签到步骤，自动签到可能跳错页面；旧配置未改动，请重试`,
      }
    : [
          `entry`,
          `url`,
          `buttonSelector`,
          `alreadySelector`,
          `successSelector`,
          `claimConfirmSelector`,
          `apiUrl`,
          `logoutApiUrl`,
          `claimEntrySelector`,
          `claimInputSelector`,
          `claimSubmitSelector`,
        ].some((t) => e?.[t] !== void 0)
      ? {
          ok: !1,
          error: `学到的「登录即签到」仍保留旧签到入口配置，自动签到可能跳错页面；旧配置未改动，请重试`,
        }
      : { ok: !0 };
}

function validateSavedWorkflow(e, t) {
  let n = t?.method;
  if (!t || n !== `workflow`)
    return { ok: !1, error: `学到的流程未启用回放（当前是自动识别或其它签到方式），请重试` };
  let r = t.workflow;
  if (r?.steps?.length !== e.steps.length)
    return {
      ok: !1,
      error: `学到的流程未完整写入站点配置（步骤数不一致），旧配置未改动，请重试`,
    };
  if (canonicalJson(r.steps) !== canonicalJson(e.steps))
    return { ok: !1, error: `学到的动作或滚动配置未完整写入站点配置，请重试` };
  let i = e.route;
  if (i?.length) {
    let e = r.route;
    if (!Array.isArray(e) || e.length !== i.length || e.some((e, t) => e !== i[t]))
      return {
        ok: !1,
        error: `学到的页面路线未写入站点配置（自动签到将找不到签到页），旧配置未改动，请重试`,
      };
  }
  if (r.checkinPath !== e.checkinPath)
    return { ok: !1, error: `学到的签到页面未写入站点配置，旧配置未改动，请重试` };
  return r.identityPath === e.identityPath
    ? { ok: !0 }
    : { ok: !1, error: `学到的个人资料身份核验路径未写入站点配置，旧配置未改动，请重试` };
}

function appendLearningEvent(session, event, now = Date.now()) {
  const status = getLearningSessionStatus(session, now);
  if (status === 1) return { ok: !1, error: `学习会话已过期，请重新开始学习`, expired: !0 };
  if (status === 2) return { ok: !1, error: `学习事件已达到上限`, expired: !1 };
  const learning = { ...session, events: [...session.events, event] };
  if (interruptsLearningLogin(event) && Object.keys(session.learnedIdentities ?? {}).length) {
    learning.identityInterrupted = true;
    delete learning.learnedIdentities;
    delete learning.identitySourcePath;
    delete learning.recordedProfilePath;
    delete learning.identitySourceLoginAt;
    delete learning.identitySourceSelected;
    delete learning.identityPageAttempt;
    delete learning.pendingIdentityPick;
  }
  return { ok: true, learning };
}

function readPersonalTexts(e) {
  if (!Array.isArray(e)) return;
  let t = e
    .filter((e) => typeof e == `string`)
    .map((e) => e.replace(/\s+/g, ` `).trim())
    .filter((e) => !!e && e.length <= 60 && isSafeVisibleText(e))
    .slice(0, 6);
  return t.length ? t : void 0;
}

function readScrollMetadata(e) {
  let t = {},
    n = e.scrollBeforeY;
  (Number.isFinite(n) && n >= 0 && n <= 1e6 && (t.scrollBeforeY = Math.round(n)),
    e.scrollPageTop === !0 && (t.scrollPageTop = !0));
  let r = sanitizeContainerSelector(e.scrollContainer);
  return (r && (t.scrollPageTop || (t.scrollBeforeY ?? 0) > 0) && (t.scrollContainer = r), t);
}

function normalizeRecordedEventPath(e) {
  try {
    let t = new URL(e, `https://learning.invalid`);
    return `${t.pathname || `/`}${sanitizeHashPath(t.hash)}`.slice(0, 500);
  } catch {
    return (e.split(/[?#]/, 1)[0] ?? ``).slice(0, 500) || `/`;
  }
}

function normalizeRecordedUrl(e) {
  if (!(typeof e != `string` || e.length > 1e3))
    try {
      let t = new URL(e, `https://learning.invalid`);
      return t.protocol !== `http:` && t.protocol !== `https:`
        ? void 0
        : ((t.username = ``),
          (t.password = ``),
          (t.search = ``),
          (t.hash = ``),
          `${t.origin}${t.pathname}`.slice(0, 1e3));
    } catch {
      return;
    }
}

function readAnchor(e) {
  if (!e || typeof e != `object`) return;
  let { rx: t, ry: n } = e;
  if (!Number.isFinite(t) || !Number.isFinite(n)) return;
  let r = (e) => Math.min(1, Math.max(0, e));
  return { rx: r(t), ry: r(n) };
}

function readPointerMetadata(e) {
  if (!e || typeof e != `object`) return;
  let t = e,
    n = (e) => {
      let n = t[e];
      return typeof n == `string` && n.trim() && n.length <= 200 ? n.trim() : void 0;
    },
    r = {},
    i = n(`tag`);
  i && (r.tag = i);
  let a = n(`aria`);
  a && (r.aria = a);
  let o = n(`name`);
  o && (r.name = o);
  let s = n(`testId`);
  s && (r.testId = s);
  let c = n(`inputType`);
  c && (r.inputType = c);
  let l = n(`text`);
  l && (r.text = l);
  let u = n(`role`);
  return (u && (r.role = u), Object.keys(r).length ? r : void 0);
}

function normalizePointerGesture(e) {
  return e === `click` || e === `double` || e === `right` || e === `long-press` ? e : void 0;
}

function normalizeControlType(e) {
  return typeof e == `string` && bgLearningState.zf.has(e) ? e : void 0;
}

function sanitizeSelector(e) {
  if (typeof e != `string`) return;
  let t = e.trim();
  if (!(!t || t.length > 300) && !containsUnreplayableSelector(t)) return t;
}

function normalizeLearningEvent(e) {
  if (!e || typeof e != `object` || !Number.isFinite(e.at)) return null;
  if (e.type === 'login-state')
    return typeof e.path === 'string' &&
      e.path.length <= 500 &&
      ['pending', 'authenticated', 'blocked', 'failed'].includes(e.status)
      ? {
          type: 'login-state',
          path: normalizeRecordedEventPath(e.path),
          status: e.status,
          at: e.at,
        }
      : null;
  if (e.type === `navigation`)
    return typeof e.path == `string` && e.path.length <= 500
      ? { type: `navigation`, path: normalizeRecordedEventPath(e.path), at: e.at }
      : null;
  if (e.type === `scroll`) {
    let t = e.ratio;
    if (typeof e.path != `string` || e.path.length > 500 || !Number.isFinite(t) || t <= 0 || t > 1)
      return null;
    let n = sanitizeContainerSelector(e.container);
    return {
      type: `scroll`,
      path: normalizeRecordedEventPath(e.path),
      ratio: t,
      ...(n ? { container: n } : {}),
      at: e.at,
    };
  }
  if (e.type === `drag`) {
    let t = e,
      n = sanitizeSelector(t.selector),
      r = sanitizeSelector(t.toSelector);
    if (
      !n ||
      !r ||
      typeof t.label != `string` ||
      t.label.length > 100 ||
      typeof t.path != `string` ||
      t.path.length > 500
    )
      return null;
    let i = readAnchor(e.anchor),
      a = readAnchor(e.toAnchor),
      o = readScrollMetadata(e),
      s = readPersonalTexts(e.afterText),
      c = e.evidence,
      l = c && typeof c == `object` ? readEvidenceWords(c) : void 0;
    return {
      type: `drag`,
      selector: n,
      toSelector: r,
      label: t.label.trim().slice(0, 100),
      path: normalizeRecordedEventPath(t.path),
      ...o,
      ...(i ? { anchor: i } : {}),
      ...(a ? { toAnchor: a } : {}),
      ...(s ? { afterText: s } : {}),
      ...(l ? { evidence: l } : {}),
      at: e.at,
    };
  }
  if (
    (e.type !== `click` && e.type !== `fill`) ||
    typeof e.selector != `string` ||
    !e.selector.trim() ||
    e.selector.length > 300 ||
    typeof e.label != `string` ||
    e.label.length > 100 ||
    typeof e.path != `string` ||
    e.path.length > 500
  )
    return null;
  let t = readPersonalTexts(e.afterText),
    n = readScrollMetadata(e),
    r = e.label.trim().slice(0, 100),
    i = normalizeRecordedEventPath(e.path),
    a = e.selector.trim();
  if (e.type === `fill`) {
    let o = readPointerMetadata(e.fingerprint),
      s = normalizeControlType(e.key);
    return {
      type: `fill`,
      selector: a,
      label: r,
      path: i,
      hasValue: e.hasValue === !0,
      ...(e.fieldRole === `username` || e.fieldRole === `password`
        ? { fieldRole: e.fieldRole }
        : {}),
      ...(e.fieldRole === `password` && e.loginAction === `submit`
        ? { loginAction: `submit` }
        : {}),
      ...(t ? { afterText: t } : {}),
      ...n,
      ...(o ? { fingerprint: o } : {}),
      ...(s ? { key: s } : {}),
      at: e.at,
    };
  }
  let o = readEvidenceWords(e.evidence),
    s = readAnchor(e.anchor),
    c = normalizePointerGesture(e.gesture),
    l = normalizeControlType(e.key),
    u = e.holdMs,
    d = Number.isFinite(u) && u > 0 && u <= 6e4 ? Math.round(u) : void 0,
    f = readAnchor(e.dragToAnchor),
    p = readPointerMetadata(e.fingerprint),
    m = e.dragToSelector,
    h =
      typeof m == `string` &&
      m.trim() &&
      m.length <= 300 &&
      !m.includes(`text=`) &&
      !containsUnreplayableSelector(m.trim())
        ? m.trim()
        : void 0;
  return {
    type: `click`,
    selector: a,
    label: r,
    path: i,
    ...(isLearnedLotteryAction(e) ? { checkinAction: `lottery` } : {}),
    ...(normalizeRecordedUrl(e.href) ? { href: normalizeRecordedUrl(e.href) } : {}),
    ...(e.loginAction === `entry` || e.loginAction === `submit` || e.loginAction === `oauth`
      ? { loginAction: e.loginAction }
      : {}),
    ...(o ? { evidence: o } : {}),
    ...(t ? { afterText: t } : {}),
    ...n,
    ...(s ? { anchor: s } : {}),
    ...(c ? { gesture: c } : {}),
    ...(l ? { key: l } : {}),
    ...(d === void 0 ? {} : { holdMs: d }),
    ...(h ? { dragToSelector: h } : {}),
    ...(f ? { dragToAnchor: f } : {}),
    ...(p ? { fingerprint: p } : {}),
    at: e.at,
  };
}

function isSafeVisibleText(e) {
  return !(
    !e ||
    e.length > 60 ||
    /@[\w-]+\.[\w-]+/.test(e) ||
    /\d{6,}/.test(e) ||
    /eyJ[\w-]{6,}|bearer\s|password|token|secret|密码/i.test(e) ||
    /\b(?:sk|pk|ghp|gho|ghu|ghs|glpat|xox[baprs])[-_][A-Za-z0-9]/i.test(e) ||
    e.match(/[A-Za-z0-9]{20,}/g)?.some((e) => /[A-Za-z]/.test(e) && /\d/.test(e))
  );
}

function isHexIdentifier(e) {
  return e.length < bgLearningState.Xf || !/^[0-9a-f]+$/i.test(e)
    ? !1
    : /\d/.test(e) && /[a-f]/i.test(e);
}

function looksLikeOpaqueSelectorToken(e) {
  let t = e.trim();
  return !bgLearningState.Gf.test(t) ||
    bgLearningState.Kf.test(t) ||
    bgLearningState.qf.test(t) ||
    bgLearningState.Jf.test(t) ||
    bgLearningState.Yf.test(t)
    ? !0
    : t.split(/[-_]/).some(isHexIdentifier);
}

function containsUnreplayableSelector(e) {
  let t = e.trim();
  if (!t) return !1;
  if (bgLearningState.ep.test(t)) return !0;
  for (let e of t.split(`>>`))
    if (!e.trim().startsWith(`text=`)) {
      for (let t of e.matchAll(bgLearningState.$f))
        if (looksLikeOpaqueSelectorToken(t[1])) return !0;
    }
  return !1;
}

function getLoginOrigin(e) {
  if (!e) return null;
  try {
    let t = new URL(e.loginUrl).origin;
    return t && t !== `null` ? t : null;
  } catch {
    return null;
  }
}

function isUrlOrigin(e, t) {
  if (!t || !e) return !1;
  try {
    return new URL(e).origin === t;
  } catch {
    return !1;
  }
}

function buildLearnedLoginPatch(e, t) {
  let n = {};
  return (
    e.loginMethod && (n.loginMethod = e.loginMethod),
    e.loginUrl && (n.loginUrl = e.loginUrl),
    e.selectors && (n.selectors = { ...t.selectors, ...e.selectors }),
    (e.loginMethod === `form` || e.loginMethod === `oauth`) &&
      (n.preLoginClickSelectors = e.preLoginClickSelectors ?? []),
    e.loginMethod === `oauth`
      ? (e.oauthButtonSelector && (n.oauthButtonSelector = e.oauthButtonSelector),
        (n.preLoginClickSelector = e.preLoginClickSelector?.trim() || ``))
      : e.loginMethod === `form`
        ? ((n.preLoginClickSelector = e.preLoginClickSelector?.trim() || ``),
          (n.oauthButtonSelector = ``))
        : (e.preLoginClickSelector && (n.preLoginClickSelector = e.preLoginClickSelector),
          e.oauthButtonSelector && (n.oauthButtonSelector = e.oauthButtonSelector)),
    n
  );
}

function validateLearnedLoginPatch(e, t) {
  if (!t) return { ok: !1, error: `学习登录配置写入后无法读回站点` };
  if (e.loginMethod !== `form` && e.loginMethod !== `oauth`)
    return { ok: !1, error: `学习登录配置缺少可回放的登录方式` };
  if (e.loginMethod === `form` && (!e.selectors?.username || !e.selectors?.password))
    return { ok: !1, error: `学习登录配置不完整（缺少账号或密码字段）` };
  if (e.loginMethod === `oauth` && !e.oauthButtonSelector)
    return { ok: !1, error: `学习登录配置不完整（缺少 OAuth 按钮）` };
  if (e.loginUrl && t.loginUrl !== e.loginUrl)
    return { ok: !1, error: `学习登录配置写入后登录页面不一致` };
  if (
    JSON.stringify(t.preLoginClickSelectors ?? []) !==
    JSON.stringify(e.preLoginClickSelectors ?? [])
  )
    return { ok: !1, error: `学习登录配置写入后前置点击顺序不一致` };
  for (let t of [
    ...(e.preLoginClickSelectors ?? []),
    e.preLoginClickSelector,
    e.oauthButtonSelector,
  ])
    if (t && containsUnreplayableSelector(t))
      return { ok: !1, error: `学习登录配置包含不可回放的选择器` };
  for (let [n, r] of Object.entries(e.selectors ?? {})) {
    if (typeof r != `string` || !r.trim() || containsUnreplayableSelector(r))
      return { ok: !1, error: `学习登录配置包含不可回放的选择器：${n}` };
    if (t.selectors?.[n] !== r)
      return { ok: !1, error: `学习登录配置写入后字段选择器不一致：${n}` };
  }
  return t.loginMethod === e.loginMethod
    ? e.loginMethod === `oauth`
      ? t.oauthButtonSelector === e.oauthButtonSelector
        ? (t.preLoginClickSelector ?? ``) === (e.preLoginClickSelector?.trim() || ``)
          ? { ok: !0 }
          : { ok: !1, error: `学习登录配置写入后 OAuth 入口不一致（不允许旧表单入口残留）` }
        : { ok: !1, error: `学习登录配置写入后 OAuth 按钮不一致` }
      : (t.preLoginClickSelector ?? ``) === (e.preLoginClickSelector?.trim() || ``)
        ? (t.oauthButtonSelector ?? ``) === ``
          ? { ok: !0 }
          : { ok: !1, error: `学习登录配置写入后仍残留旧 OAuth 入口` }
        : { ok: !1, error: `学习登录配置写入后登录入口不一致` }
    : { ok: !1, error: `学习登录配置写入后登录方式不一致` };
}

function describeMissingSelector(e) {
  switch (e) {
    case `缺少用户名输入框选择器`:
      return `站点还没配置登录表单：缺少账号（用户名）输入框选择器`;
    case `缺少密码输入框选择器`:
      return `站点还没配置登录表单：缺少密码输入框选择器`;
    case `缺少登录按钮选择器`:
      return `站点还没配置登录表单：缺少登录按钮选择器`;
    default:
      return e;
  }
}

function describeSiteConfigBlocker(e) {
  return `这次学到的内容没有写入站点：站点自己的配置还不完整（${describeMissingSelector(e)}）。请先在该站点的设置里补齐登录方式与字段选择器，再回到这个页面点「结束学习」；本次学习还在继续，不需要重新开始`;
}

function summarizeLearningSaveResult(e) {
  let { saved: t, notices: n, failures: r, siteConfigBlockers: i } = e;
  if (t.length === 0)
    return i.length > 0
      ? { ok: !1, error: describeSiteConfigBlocker(i[0]) }
      : { ok: !1, error: r[0] ?? n[0] ?? `这次演示没有录到可保存的内容` };
  let a = [...n];
  return (
    i.length > 0 &&
      a.push(`有内容没能保存：站点自己的配置还不完整（${describeMissingSelector(i[0])}）`),
    r.length > 0 &&
      a.push(
        `这次没有保存完整：另一半保存失败（原因：${r[0]}）。已保存的部分不受影响、会继续生效；本次学习已结束，失败的那半需要重新学习才能补上`,
      ),
    { ok: !0, notices: a }
  );
}

function filterLearningKinds(e, t) {
  return Array.isArray(e) ? e.filter((e) => typeof e == `string` && t.includes(e)) : [];
}

function readEvidenceMessages(e, t) {
  let n = t === `success` ? bgLearningState.fp : bgLearningState.pp,
    r = new Set();
  for (let i of e) {
    let e = i.type === `click` ? i.evidence : void 0;
    if (e?.kind === t) for (let t of filterLearningKinds(e.words, n)) r.add(t);
  }
  return [...r];
}

function hasConfirmedCheckinEvidence(e) {
  return e.some((e) => {
    let t = checkinEvidence(e);
    return t === `confirmed` || t === `already`;
  });
}

function readCredentialEvidence(e) {
  return {
    username: e.some((e) => e.type === `fill` && e.fieldRole === `username`),
    password: e.some((e) => e.type === `fill` && e.fieldRole === `password`),
  };
}

function buildLogoutNotice() {
  return { status: `warn`, text: `⚠️ 这次演示点了「退出登录」：会话已经断开，建议重新演示一遍` };
}

function buildLoginNotices(e) {
  let t = readCredentialEvidence(e),
    n = e.some((e) => e.type === `click` && e.loginAction === `oauth`);
  return t.username && t.password
    ? [{ status: `ok`, text: `✅ 登录配置已学会（表单：用户名/密码已识别）` }]
    : n
      ? [{ status: `ok`, text: `✅ 登录配置已学会（第三方登录入口已识别）` }]
      : t.username || t.password
        ? [
            {
              status: `warn`,
              text: `⚠️ 只录到其中一个字段：账号或密码字段没被识别，自动登录可能填不全`,
            },
          ]
        : [{ status: `missing`, text: `⚠️ 没有录到登录动作（账号/密码字段或第三方登录入口）` }];
}

function buildLoginVerdictNotice(e, t) {
  return t.credentials && t.signedIn
    ? {
        status: `ok`,
        text: `✅ 已录到登录表单，页面已确认登录成功`,
      }
    : t.credentials
      ? {
          status: `warn`,
          text: `⚠️ 已录到表单输入，但还没有确认登录成功`,
        }
      : {
          status: `ok`,
          text: `ℹ️ 本次没有录到登录步骤（开始学习时可能已经是登录状态），只更新签到流程`,
        };
}

function buildCheckinEvidenceNotice(e, t) {
  if (t.checkin === `none`) return null;
  let n = readEvidenceMessages(e, `success`);
  return n.length > 0
    ? { status: `ok`, text: `✅ 已录到「签到成功」证据（词：${n.join(`、`)}）` }
    : readEvidenceMessages(e, `already`).length > 0 || t.checkin === `already`
      ? { status: `warn`, text: `⚠️ 页面显示今天已经签到：这遍录到的流程按「已完成」处理` }
      : hasConfirmedCheckinEvidence(e)
        ? { status: `ok`, text: `✅ 已录到页面的签到结果提示` }
        : {
            status: `warn`,
            text: `⚠️ 没有录到「签到成功」证据 —— 可能是当天已签到，或你没点到真正的签到按钮`,
          };
}

function isCustomLoginFormConfig(e, t) {
  return (t && t !== `form` && t !== `auto`) || (e.loginMethod ?? `form`) !== `form`
    ? !0
    : !!(
        e.selectors?.username?.trim() &&
        e.selectors?.password?.trim() &&
        e.selectors?.submit?.trim()
      );
}

function buildLoginCoverageNotice(e, t) {
  return !e.credentials && !e.login && !t
    ? { status: `missing`, text: bgLearningState.Cp }
    : e.signedIn
      ? !e.login && !e.credentials
        ? { status: `warn`, text: bgLearningState.Tp }
        : { status: `ok`, text: bgLearningState.Sp }
      : { status: `warn`, text: bgLearningState.wp };
}

function buildLearningNotices(e, t, n = {}) {
  let r = summarizeLearning(e, t),
    i = [],
    a = e.some((e) => isCheckinPath(e.path));
  if (t === `login`) i.push(...buildLoginNotices(e));
  else if ((i.push(buildLoginVerdictNotice(e, r)), n.loginAsCheckin))
    i.push(buildLoginCoverageNotice(r, n.hasStoredLoginConfig === !0));
  else if (n.siteCheckinMethod === `none` && r.checkin === `none` && !a)
    i.push({ status: `ok`, text: bgLearningState.kp });
  else if (r.checkin === `none`)
    (i.push({
      status: `missing`,
      text: a
        ? `❌ 没有录到签到动作（抽奖站需要演示实际抽奖，只有进入页面不算学会）`
        : `❌ 没有录到签到动作（没有点到签到/领取按钮）`,
    }),
      r.loginAsCheckinAvailable && i.push({ status: `warn`, text: bgLearningState.Op }));
  else {
    let t = learningPaths(e).length;
    i.push({ status: `ok`, text: `✅ 签到流程已学会（经过 ${t} 个页面、${r.actions} 个动作）` });
    let n = buildCheckinEvidenceNotice(e, r);
    n && i.push(n);
  }
  return (r.logout && i.push(buildLogoutNotice()), buildLearningArtifactSummary(i, t, n));
}

function getLearningVerdict(e) {
  return e.some((e) => e.status === `missing`)
    ? `incomplete`
    : e.some((e) => e.status === `warn`)
      ? `partial`
      : `complete`;
}

function buildLearningArtifactSummary(e, t, n = {}) {
  n.saveFailed === !0 &&
    e.push({ status: `missing`, text: `❌ 有内容没能保存成功，本次结论按「还差内容」处理` });
  let r = getLearningVerdict(e);
  return {
    verdict: r,
    lines: e,
    summary:
      r === `complete`
        ? n.loginAsCheckin
          ? `已按「登录即签到」学会：运行时先核对今天是否已签到，以签到成功提示或总额度增加记录成功`
          : t === `login`
            ? `登录配置已学会，可以放心使用`
            : `登录配置与签到流程都已学会`
        : r === `partial`
          ? `已学会的内容可用，但有需要留意的地方`
          : `这次演示还不够，先别指望它自动签到`,
    warnings: e.filter((e) => e.status !== `ok`).map((e) => e.text.replace(bgLearningState.dp, ``)),
  };
}

function accountsForSite(e, t, n) {
  return e.filter((account) => account.siteId === n.id);
}

function personalAccountTexts(e) {
  return [
    e.username,
    e.githubUsername,
    e.identity?.username,
    e.identity?.displayName,
    e.identity?.email,
  ].filter((e) => typeof e == `string` && e.trim().length > 0);
}

function learningKindLabel(e) {
  return e === `login` ? `登录` : `登录与签到`;
}

async function getLearningSite(session) {
  const accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []);
  const account = accounts.find((item) => item.id === session.accountId);
  if (!account || account.siteId !== session.siteId) return null;
  const sites = await bgPlatformState.t.get(bgPlatformState.r.sites, []);
  return learningSites.getConfig(session.siteId, sites);
}

async function getLearningAccountSession(session) {
  return getLoginOrigin(await getLearningSite(session));
}

async function ownsSessionPage(e, t) {
  return isUrlOrigin(t.url ?? t.tab?.url, await getLearningAccountSession(e));
}

function sanitizeLearnedIdentitySource(value, site, currentPath, kind, profilePageTested) {
  const source = readIdentitySource({ identitySource: value }) ?? {};
  const result = {};
  const safeUrl = (path, page = false) => {
    try {
      const url = new URL(path, site.loginUrl);
      if (
        url.origin !== new URL(site.loginUrl).origin ||
        !/^https?:$/.test(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        (!page && url.hash) ||
        /(?:access_token|refresh_token|id_token|code|state|token|secret|password)=/i.test(url.hash)
      )
        return null;
      return url.pathname + url.hash;
    } catch {
      return null;
    }
  };
  if (kind === 'api' && source.endpoint && source.responseFields) {
    const endpoint = safeUrl(source.endpoint);
    const responseFields = {};
    for (const [field, path] of Object.entries(source.responseFields))
      if (/^[\w-]+(?:\.[\w-]+)*$/.test(path)) responseFields[field] = path;
    if (endpoint && Object.keys(responseFields).length)
      Object.assign(result, { endpoint, responseFields });
  }
  if (source.pagePath && source.pageFields) {
    const pagePath = safeUrl(source.pagePath, true);
    if (pagePath === currentPath)
      Object.assign(result, {
        pagePath,
        pageFields: source.pageFields,
        ...(source.pageFieldRules ? { pageFieldRules: source.pageFieldRules } : {}),
      });
  }
  if (profilePageTested && !result.pagePath && safeUrl(currentPath, true) === currentPath)
    result.pagePath = currentPath;
  return Object.keys(result).length ? result : null;
}

function sameLearningPath(first, second) {
  const normalize = (value) => value.replace(/\/+$/, '') || '/';
  return normalize(first) === normalize(second);
}

function latestLearningLogin(events = []) {
  return findLatestLearningLogin(events, checkinEvidence);
}

function learnedIdentityValues(identity) {
  const values = {
    ...(identity.userId ? { userId: identity.userId } : {}),
    source: identity.source,
    verifiedByLearning: true,
  };
  for (const field of ['username', 'email']) {
    const value = identity[field];
    if (typeof value === 'string' && value.trim() && value.length <= 160)
      values[field] = value.trim();
  }
  return values;
}

function chooseLearnedIdentity(preferred, other) {
  if (!other) return preferred;
  const selected =
    other.source === 'api' && preferred.source !== 'api'
      ? selectAccountIdentity(other, preferred)
      : selectAccountIdentity(preferred, other);
  return learnedIdentityValues(selected);
}

function mergeLearnedSource(preferred, other) {
  if (!preferred || !other) return preferred ?? other;
  const combined = { ...other, ...preferred };
  for (const property of ['pageFields', 'pageFieldRules']) {
    if (other[property] && preferred[property])
      combined[property] = { ...other[property], ...preferred[property] };
  }
  return combined;
}

function readLearningProfile(session, site) {
  const sample = session.learnedIdentities?.[session.identitySourcePath];
  if (!sample || sample.conflict) return {};
  const recordedPath = sample.sourceDescriptor?.pagePath;
  const saved = readIdentitySource(site);
  if (
    !session.identitySourceSelected &&
    saved?.pagePath &&
    (!recordedPath || !sameLearningPath(recordedPath, saved.pagePath))
  )
    return { retainedProfile: saved, identityPath: saved.pagePath };
  return { identityPath: recordedPath };
}

async function saveLearningProgress(tabId, session) {
  await bgPlatformState.n.set(bgLearningState.a(tabId), session);
  return {
    ok: true,
    recordedProfilePath: session.recordedProfilePath,
    recordedCheckinPath: session.recordedCheckinPath,
  };
}

async function recordLearningIdentity(observation, sender, runId) {
  const tabId = sender.tab?.id;
  if (tabId == null || !learningProxies.isTopFrame(sender.frameId))
    return { ok: false, error: '只能从学习标签页的顶层页面读取账号身份' };
  const session = await bgPlatformState.n.get(bgLearningState.a(tabId), null);
  if (!session || session.runId !== runId) return { ok: false, error: '学习会话已结束' };
  if (!(await ownsSessionPage(session, sender)))
    return { ok: false, error: '账号身份来自本站之外的页面，已忽略' };
  if (
    session.events.some((event) => event.type === 'login-state' || isLogoutEvent(event)) &&
    !summarizeLearning(session.events, session.kind).signedIn
  )
    return { ok: true, ignored: true, reason: '尚未确认当前登录，请登录后再测试账号' };
  const account = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find(
    (item) => item.id === session.accountId,
  );
  if (!account || account.siteId !== session.siteId)
    return { ok: false, error: '学习目标账号归属已改变' };
  const identity = observation?.identity;
  if (
    !['visible', 'api'].includes(identity?.source) ||
    observation.stable !== true ||
    identity.identityConflict ||
    !(
      (typeof identity.userId === 'string' && /^[\w.:-]{1,128}$/.test(identity.userId)) ||
      ['username', 'email'].some(
        (field) =>
          typeof identity[field] === 'string' &&
          identity[field].trim() &&
          identity[field].length <= 128,
      )
    )
  )
    return { ok: true, ignored: true };
  let currentPath;
  try {
    const url = new URL(sender.url ?? sender.tab.url);
    currentPath = url.pathname + url.hash;
  } catch {
    return { ok: true, ignored: true };
  }
  if (observation.path !== currentPath || currentPath.length > 500)
    return { ok: true, ignored: true };
  const site = learningSites.getConfig(
    session.siteId,
    await bgPlatformState.t.get(bgPlatformState.r.sites, []),
  );
  if (!site) return { ok: false, error: '学习站点已不存在' };
  const profilePageTested = observation.profilePageTested === true;
  const sourceDescriptor = sanitizeLearnedIdentitySource(
    observation.identitySource ?? identity.identitySource,
    site,
    currentPath,
    identity.source,
    profilePageTested,
  );
  if (profilePageTested && !sourceDescriptor?.pagePath)
    return {
      ok: true,
      ignored: true,
      reason: '当前个人资料页地址不能保存，请打开本站的个人资料页后重新测试',
    };
  if (identity.source === 'api' && !sourceDescriptor?.endpoint)
    return { ok: true, ignored: true, reason: '尚未取得可重读的当前用户接口与字段路径' };
  const login = latestLearningLogin(session.events);
  const lastSample = session.learnedIdentities?.[currentPath];
  const previous = lastSample?.loginAt === login?.at ? lastSample : null;
  const clean = learnedIdentityValues(identity);
  const selectedFields = (
    Array.isArray(observation.selectedFields) ? observation.selectedFields : []
  ).filter(
    (field) =>
      ['userId', 'username', 'email'].includes(field) && sourceDescriptor?.pageFields?.[field],
  );
  const explicitlySelected = profilePageTested || selectedFields.length > 0;
  const keepSelection =
    previous &&
    session.identitySourcePath === currentPath &&
    session.identitySourceSelected &&
    !explicitlySelected;
  const observed = { identity: clean, sourceDescriptor, selectedFields };
  const preferred = keepSelection ? previous : observed;
  const alternate = keepSelection ? observed : previous;
  const unrelated =
    alternate &&
    (keepSelection || explicitlySelected) &&
    !findIdentityOwner(preferred.identity, [alternate.identity]);
  const supplement = unrelated ? null : alternate;
  const descriptor = mergeLearnedSource(preferred.sourceDescriptor, supplement?.sourceDescriptor);
  const conflict =
    previous?.conflict === true ||
    (unrelated &&
      !preferred.identity.userId &&
      conflictingIdentitySamples(alternate.identity, account.identity)) ||
    Object.values(session.learnedIdentities ?? {}).some(
      (sample) =>
        sample.loginAt === login?.at && conflictingIdentitySamples(sample.identity, clean),
    );
  const value = {
    identity: conflict
      ? preferred.identity
      : chooseLearnedIdentity(preferred.identity, supplement?.identity),
    loginAt: login?.at,
    ...(descriptor ? { sourceDescriptor: descriptor } : {}),
    selectedFields: [
      ...new Set([...(preferred.selectedFields ?? []), ...(supplement?.selectedFields ?? [])]),
    ],
    conflict,
  };
  const pendingPick = session.pendingIdentityPick;
  if (pendingPick && selectedFields.length && !sameLearningPath(currentPath, pendingPick.path))
    return { ok: true, ignored: true, reason: '所选身份字段不在目标个人资料页' };
  const nextSession = {
    ...session,
    learnedIdentities: { ...session.learnedIdentities, [currentPath]: value },
    ...(sourceDescriptor &&
    (session.identitySourceLoginAt !== login?.at ||
      explicitlySelected ||
      !session.identitySourcePath ||
      (sourceDescriptor.pageFields && !session.identitySourceSelected))
      ? {
          identitySourcePath: currentPath,
          identitySourceLoginAt: login?.at,
          identitySourceSelected: explicitlySelected,
        }
      : {}),
  };
  if (sourceDescriptor) delete nextSession.identityInterrupted;
  if (
    pendingPick &&
    sameLearningPath(pendingPick.path, currentPath) &&
    selectedFields.includes(pendingPick.field)
  )
    delete nextSession.pendingIdentityPick;
  const { identityPath, retainedProfile } = readLearningProfile(nextSession, site);
  nextSession.recordedProfilePath = retainedProfile ? undefined : identityPath;
  return saveLearningProgress(tabId, nextSession);
}

async function requestLearningIdentityPage(request, sender, runId) {
  const tabId = sender.tab?.id;
  if (tabId == null || !learningProxies.isTopFrame(sender.frameId))
    return { ok: false, error: '只能从学习标签页的顶层页面打开个人资料页' };
  const session = await bgPlatformState.n.get(bgLearningState.a(tabId), null);
  if (!session || session.runId !== runId) return { ok: false, error: '学习会话已结束' };
  if (!(await ownsSessionPage(session, sender)))
    return { ok: false, error: '个人资料页地址来自本站之外的页面，已忽略' };
  const accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
    account = accounts.find((item) => item.id === session.accountId);
  if (!account || account.siteId !== session.siteId)
    return { ok: false, error: '学习目标账号归属已改变' };
  const site = learningSites.getConfig(
    session.siteId,
    await bgPlatformState.t.get(bgPlatformState.r.sites, []),
  );
  if (!site) return { ok: false, error: '学习站点已不存在' };
  if (typeof request.url !== 'string' || !request.url.trim())
    return { ok: false, error: '个人资料页地址无效' };
  let target;
  try {
    target = new URL(request.url, site.loginUrl);
  } catch {
    return { ok: false, error: '个人资料页地址无效' };
  }
  if (
    !learningTasks.isSameOrigin(site, target.href) ||
    target.username ||
    target.password ||
    target.search ||
    target.pathname.length > 500 ||
    /(?:access_token|refresh_token|id_token|code|state|token|secret|password)=/i.test(target.hash)
  )
    return { ok: false, error: '个人资料页地址必须与登录站点同源且不能包含查询参数或凭据' };
  const field = request.field ?? null;
  if (field != null && !['userId', 'username', 'email'].includes(field))
    return { ok: false, error: '身份选择项无效' };
  const path = target.pathname + target.hash;
  const loginAt = latestLearningLogin(session.events)?.at ?? null;
  const attempt = session.identityPageAttempt;
  if (
    field == null &&
    attempt &&
    attempt.loginAt === loginAt &&
    sameLearningPath(attempt.path, path)
  )
    return {
      ok: false,
      error: `已尝试进入个人资料页 ${path}，但当前仍在其他页面；请手动打开后重新选择身份字段`,
    };
  const nextSession = {
    ...session,
    identityPageAttempt: { loginAt, path },
  };
  if (field) nextSession.pendingIdentityPick = { field, path };
  else delete nextSession.pendingIdentityPick;
  await bgPlatformState.n.set(bgLearningState.a(tabId), nextSession);
  await chrome.tabs.update(tabId, { url: target.href });
  return { ok: true, navigated: true, path };
}

async function clearLearningIdentity(runId, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null || !learningProxies.isTopFrame(sender.frameId))
    return { ok: false, error: '只能从学习标签页的顶层页面清除身份识别结果' };
  const session = await bgPlatformState.n.get(bgLearningState.a(tabId), null);
  if (!session || session.runId !== runId) return { ok: false, error: '学习会话已结束' };
  if (!(await ownsSessionPage(session, sender)))
    return { ok: false, error: '身份识别结果来自本站之外的页面，已忽略' };
  let currentPath;
  try {
    const url = new URL(sender.url ?? sender.tab.url);
    currentPath = url.pathname + url.hash;
  } catch {
    return { ok: true };
  }
  const learnedIdentities = { ...session.learnedIdentities };
  for (const path of Object.keys(learnedIdentities))
    if (sameLearningPath(path, currentPath)) delete learnedIdentities[path];
  const nextSession = { ...session, learnedIdentities };
  if (
    nextSession.identitySourcePath &&
    sameLearningPath(nextSession.identitySourcePath, currentPath)
  ) {
    delete nextSession.identitySourcePath;
    delete nextSession.recordedProfilePath;
    delete nextSession.identitySourceLoginAt;
    delete nextSession.identitySourceSelected;
  }
  if (
    nextSession.pendingIdentityPick &&
    sameLearningPath(nextSession.pendingIdentityPick.path, currentPath)
  )
    delete nextSession.pendingIdentityPick;
  return saveLearningProgress(tabId, nextSession);
}

async function clearLearningPendingIdentityPick(runId, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null || !learningProxies.isTopFrame(sender.frameId))
    return { ok: false, error: '只能从学习标签页的顶层页面更新身份选择状态' };
  const session = await bgPlatformState.n.get(bgLearningState.a(tabId), null);
  if (!session || session.runId !== runId) return { ok: false, error: '学习会话已结束' };
  if (!session.pendingIdentityPick) return { ok: true };
  const nextSession = { ...session };
  delete nextSession.pendingIdentityPick;
  await bgPlatformState.n.set(bgLearningState.a(tabId), nextSession);
  return { ok: true };
}

function learningIdentityTarget(account) {
  return {
    username: account.username,
    effectiveLoginMethod: account.loginMethod || 'auto',
    ...(account.loginMethod === 'github' && account.githubUsername
      ? { githubUsername: account.githubUsername }
      : {}),
    ...(account.identity?.userId ? { accountIdentityUserId: account.identity.userId } : {}),
    ...(account.identity?.username ? { accountIdentityUsername: account.identity.username } : {}),
    ...(account.identity?.email ? { accountIdentityEmail: account.identity.email } : {}),
  };
}

async function prepareLearnedAccountIdentity(session, account, site, workflow) {
  if (session.identityInterrupted)
    throw Error('学习期间登录已中断，请重新登录后在个人资料页点击「测试账号」');
  const identityPath = session.identitySourcePath ?? workflow?.identityPath;
  if (!identityPath) return null;
  const url = new URL(identityPath, site.loginUrl);
  if (!learningTasks.isSameOrigin(site, url.href)) throw Error('学习的身份核验页不在本站');
  const sample = session.learnedIdentities?.[url.pathname + url.hash];
  if (!sample) return null;
  if (sample.loginAt !== latestLearningLogin(session.events)?.at)
    throw Error('身份字段来自上一次登录，请在本次登录后重新打开个人资料页核验');
  if (sample.conflict)
    throw Error('学习期间个人资料页出现过不同账号身份，请确认目标账号后重新学习');
  const samples = Object.values(session.learnedIdentities).filter(
    (other) => other.loginAt === sample.loginAt,
  );
  if (
    samples.some(
      (other) => other.conflict || conflictingIdentitySamples(other.identity, sample.identity),
    )
  )
    throw Error('本次登录的不同页面出现过不同账号身份，请确认目标账号后重新学习');
  const matchingApi =
    sample.identity.source === 'visible'
      ? findIdentityOwner(
          sample.identity,
          samples.map((other) => other.identity).filter((identity) => identity.source === 'api'),
        )
      : null;
  const identity = chooseLearnedIdentity(sample.identity, matchingApi);
  const accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
    sites = await bgPlatformState.t.get(bgPlatformState.r.sites, []);
  const current = accounts.find((item) => item.id === account.id);
  if (!current || current.siteId !== site.id) throw Error('学习目标账号归属已改变');
  const comparison = compareLearningIdentity(identity, learningIdentityTarget(current));
  if (comparison.match !== 'confirmed')
    throw Error(
      current.identity
        ? '学习页身份与本账号原有绑定不符，已保留原绑定，请确认当前登录账号'
        : '学习页登录名或邮箱未能精确核对到本账号，请确认当前登录账号',
    );
  const otherIdentities = accountsForSite(accounts, sites, site)
    .filter((item) => item.id !== account.id && item.identity)
    .map((item) => item.identity);
  if (findIdentityOwner(identity, otherIdentities))
    throw Error('学习页身份已绑定给本站其他账号，已保留原有账号数据');
  return identity;
}

function prepareLearnedIdentitySource(session, site, identity, retainedProfile) {
  if (!identity) return null;
  const preferred = session.learnedIdentities?.[session.identitySourcePath];
  const samples = Object.values(session.learnedIdentities ?? {}).filter(
    (sample) =>
      sample.loginAt === preferred?.loginAt &&
      sample.sourceDescriptor &&
      !sample.conflict &&
      !conflictingIdentitySamples(sample.identity, identity),
  );
  if (!samples.length) return null;
  const profile = retainedProfile ?? preferred?.sourceDescriptor;
  const page = profile?.pagePath
    ? profile
    : (samples.find((sample) => sample.selectedFields?.length)?.sourceDescriptor ??
      samples.find((sample) => sample.sourceDescriptor.pageFields)?.sourceDescriptor);
  const api = preferred?.sourceDescriptor?.endpoint
    ? preferred.sourceDescriptor
    : samples.findLast((sample) => sample.sourceDescriptor.endpoint)?.sourceDescriptor;
  const saved = readIdentitySource(site);
  const pageSource =
    page && !page.pageFields && saved?.pagePath && sameLearningPath(saved.pagePath, page.pagePath)
      ? saved
      : page;
  return {
    ...saved,
    ...(api ? { endpoint: api.endpoint, responseFields: api.responseFields } : {}),
    ...(page
      ? {
          pagePath: page.pagePath,
          pageFields: pageSource.pageFields,
          pageFieldRules: pageSource.pageFieldRules,
        }
      : {}),
  };
}

async function toggleLearning(e, i, o = {}) {
  let s = await learningProxies.findLearningSession(e);
  if (!s) {
    let n = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
      a = n.find((t) => t.id === e);
    if (!a) return { ok: !1, error: `账号不存在` };
    let o = classifySessions(Object.entries(await chrome.storage.session.get(null))).active,
      s = canStartLearningSession(o, { accountId: e, siteId: a.siteId, kind: i });
    if (!s.allowed) {
      let e = n.find((e) => e.id === s.conflict.accountId);
      return {
        ok: !1,
        error: `本站账号「${e?.label || e?.username || s.conflict.accountId}」正在学习${learningKindLabel(s.conflict.kind ?? `checkin`)}流程；同站点只能有一条录制，请先结束或放弃那条学习`,
      };
    }
  }
  if (s) {
    let c = s.kind ?? `checkin`,
      l = c === `login` ? `login` : `both`;
    if (i && i !== c && (i !== `both` || c !== `checkin`))
      return {
        ok: !1,
        error: `该账号正在进行${c === `login` ? `登录` : `登录与签到`}学习，请先结束或放弃当前学习`,
      };
    let u = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
      d = u.find((t) => t.id === e),
      f = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
      p = d ? learningSites.getConfig(s.siteId, f) : void 0;
    if (!d || !p) return { ok: !1, error: `学习目标账号或站点不存在` };
    if (d.siteId !== s.siteId)
      return { ok: !1, error: `学习账号已移到其他站点，本次录制不能写入其他站点的流程` };
    let m = await flushLearningEvents(s.tabId, s.runId);
    if (!m.ok) return { ok: !1, error: m.error ?? `学习动作尚未保存，请返回学习标签页后重试` };
    let h = s.challengeSeen || m.challengeSeen === !0,
      _ = s.tabId,
      v = s.runId,
      y = await bgLearningState.qp.run(async () => {
        let e = await bgPlatformState.n.get(bgLearningState.a(_), null);
        if (!e || e.runId !== v) return null;
        let t = { ...e, challengeSeen: h };
        return (await bgPlatformState.n.set(bgLearningState.a(_), t), t);
      });
    if (!y) return { ok: !1, error: `学习会话已结束，请重新开始` };
    s = y;
    let b = o.loginAsCheckin === !0,
      configuredLoginAsCheckin = p.checkin?.method === `none`,
      S = b || configuredLoginAsCheckin;
    if (b && l === `login`)
      return {
        ok: !1,
        error: `本次只学登录，不产出签到流程；「登录即签到」请用「学习本站流程」完成`,
      };
    if (b && !canLearnLoginAsCheckin(s.events, c))
      return {
        ok: !1,
        error: `还不能按「登录即签到」保存：需要先登录成功并进入站内页面，且本次演示没有点到过签到按钮。请继续演示（或点「结束学习」按现有内容保存）`,
      };
    const { identityPath, retainedProfile } = readLearningProfile(s, p);
    let C = personalAccountTexts(d),
      w = buildLearningArtifacts(p, s.events, l, {
        loginAsCheckin: S,
        personalTexts: C,
        identityPath,
      }),
      T =
        w.checkin?.kind === `login-as-checkin` &&
        s.identitySourceLoginAt === latestLearningLogin(s.events)?.at &&
        identityPath
          ? {
              route: [identityPath],
              identityPath,
            }
          : null,
      D = learningCompletionPrompt(
        l,
        b,
        w,
        canLearnLoginAsCheckin(s.events, c),
        s.endLearningPrompted === true,
        summarizeLearning(s.events, c).checkin,
      );
    if (D)
      return (await bgLearningState.qp.run(async () => {
        let e = await bgPlatformState.n.get(bgLearningState.a(_), null);
        return !e || e.runId !== v
          ? !1
          : (await bgPlatformState.n.set(bgLearningState.a(_), { ...e, endLearningPrompted: !0 }),
            !0);
      }))
        ? { ok: !1, error: D }
        : { ok: !1, error: `学习会话已结束，请重新开始` };
    let learnedIdentity;
    try {
      learnedIdentity = await prepareLearnedAccountIdentity(s, d, p, w.checkin?.workflow ?? T);
    } catch (error) {
      return { ok: !1, error: error instanceof Error ? error.message : String(error) };
    }
    let O,
      k = [],
      A = [],
      ee = [...w.notices];
    let te = [],
      ne = (e) => {
        let [t] = learningTasks.siteConfigErrors(e);
        return t !== void 0 && (te.push(t), !0);
      },
      re = p;
    for (const note of mergeLearningNotes(s, m).slice(0, 4)) ee.push(note);
    if (w.login) {
      let e = w.login,
        n = buildLearnedLoginPatch(e, p);
      if (!ne({ ...p, ...n })) {
        try {
          await learningSites.update(p.id, n);
        } catch (e) {
          A.push(e instanceof Error ? e.message : String(e));
        }
        if (A.length === 0) {
          let n = learningSites.getConfig(
              p.id,
              await bgPlatformState.t.get(bgPlatformState.r.sites, []),
            ),
            i = validateLearnedLoginPatch(e, n);
          i.ok ? (k.push(`login`), n && (re = n)) : A.push(i.error);
        }
      }
    }
    if (w.checkin?.kind === `login-as-checkin` && A.length === 0) {
      const existing = configuredLoginAsCheckin ? p.checkin : {};
      const source = b ? `explicit` : existing.learnedLoginAsCheckinSource;
      let e = {
        checkin: {
          method: `none`,
          learnedLoginAsCheckin: !0,
          ...(source ? { learnedLoginAsCheckinSource: source } : {}),
          ...(T
            ? {
                workflow: {
                  steps: [],
                  route: T.route,
                  ...(T.identityPath ? { identityPath: T.identityPath } : {}),
                },
              }
            : {}),
        },
      };
      if (!ne({ ...re, ...e })) {
        try {
          await learningSites.update(p.id, e);
        } catch (e) {
          A.push(e instanceof Error ? e.message : String(e));
        }
        if (A.length === 0) {
          let e = learningSites.getConfig(
              p.id,
              await bgPlatformState.t.get(bgPlatformState.r.sites, []),
            ),
            n = validateLearnedLoginCheckin(e?.checkin);
          n.ok
            ? !e || !learningSites.isLearnedLoginCheckin(e)
              ? A.push(`学到的「登录即签到」写入后被站点默认配置覆盖，请重试`)
              : (k.push(`checkin`), (O = `login-as-checkin`), (re = e))
            : A.push(n.error);
        }
      }
    } else if (
      w.checkin?.kind === `workflow` &&
      A.length === 0 &&
      learningSites.hasBuiltinWorkflowStep(p) &&
      summarizeLearning(s.events, c).checkin === `none`
    )
      ee.push(`本次未录到签到或抽奖动作，保留原有专用流程；已录到的登录配置照常更新`);
    else if (w.checkin?.kind === `workflow` && A.length === 0) {
      let e = { workflow: w.checkin.workflow };
      if (!e.workflow.identityPath)
        A.push(
          `这次演示里没有点到真正的签到按钮（当天已签到、按钮已变成「已签到」时也会这样）。请在按钮可点时重新演示：先登录 → 进入能看到当前账号的页面 → 点击「立即签到」→ 再点「结束学习」；已经签到的当天无法学习签到流程`,
        );
      else {
        let n = learningTasks.workflowErrors(p, e.workflow);
        if (n.length > 0) A.push(`学到的流程未通过校验：${n[0]}`);
        else {
          let c = {
            checkin: {
              method: `workflow`,
              workflow: e.workflow,
            },
          };
          if (!ne({ ...re, ...c })) {
            try {
              await learningSites.update(p.id, c);
            } catch (e) {
              A.push(e instanceof Error ? e.message : String(e));
            }
            if (A.length === 0) {
              let n = learningSites.getConfig(
                  p.id,
                  await bgPlatformState.t.get(bgPlatformState.r.sites, []),
                ),
                i = validateSavedWorkflow(e.workflow, n?.checkin);
              i.ok ? (k.push(`checkin`), (O = `workflow`), n && (re = n)) : A.push(i.error);
            }
          }
        }
      }
    }
    if (k.includes(`checkin`))
      ee.push(
        `已更新本站共用签到流程：本站现有和以后新增的账号都使用这一版；每个账号用自己的凭据登录并确认身份，无需逐个重新学习，其他站点保持各自的流程`,
      );
    if (k.length && A.length === 0 && learnedIdentity)
      try {
        const learnedSource = prepareLearnedIdentitySource(s, re, learnedIdentity, retainedProfile);
        if (learnedSource) {
          await learningSites.update(p.id, {
            identitySource: { ...learnedSource, learnedAt: Date.now() },
          });
          ee.push(
            `已学会本站身份读取位置${learnedSource.endpoint ? `（接口 ${learnedSource.endpoint}）` : `（页面 ${learnedSource.pagePath}）`}，本站现有和新增账号统一复用；各账号单独保存自己的身份值`,
          );
        }
        await learningAccounts.saveIdentity(d.id, learnedIdentity, {
          preserveBinding: !0,
        });
        ee.push(
          learnedIdentity.userId
            ? `已将本账号绑定到本站用户 ID ${learnedIdentity.userId}，以后按 ID 核验，备注仅用于显示`
            : `已将本账号绑定到本站登录标识 ${learnedIdentity.username ?? learnedIdentity.email}，以后按完整登录标识核验`,
        );
      } catch (error) {
        A.push(error instanceof Error ? error.message : String(error));
      }
    let ie = summarizeLearningSaveResult({
      saved: k,
      notices: ee,
      failures: A,
      siteConfigBlockers: te,
    });
    if (!ie.ok) return { ok: !1, error: ie.error };
    let ae = ie.notices;
    (await endLearningSession(s), bgPlatformState.notifyStatusChanged());
    let j = [...ae, ...(h ? [bgLearningState.Xp] : [])];
    return {
      ok: !0,
      feature: {
        learning: {
          active: !1,
          eventCount: s.events.length,
          tabId: s.tabId,
          saved: !0,
          kind: k.includes(`checkin`) ? `checkin` : `login`,
          savedKinds: k,
          intent: l === `login` ? `login` : `both`,
          ...(O ? { checkinSavedAs: O } : {}),
          ...(j.length ? { warnings: j } : {}),
          report: (() => {
            let e = buildLearningNotices(s.events, c, {
              loginAsCheckin: O === `login-as-checkin`,
              hasStoredLoginConfig: isCustomLoginFormConfig(re, d.loginMethod),
              siteCheckinMethod: re.checkin?.method,
              saveFailed: A.length > 0,
            });
            return { verdict: e.verdict, lines: e.lines };
          })(),
        },
      },
    };
  }
  let c = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find((t) => t.id === e);
  if (!c) return { ok: !1, error: `账号不存在` };
  let l = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
    u = learningSites.getConfig(c.siteId, l);
  if (!u) return { ok: !1, error: `站点配置不存在` };
  if ((await learningTasks.getActiveTask())?.accountId === e)
    return { ok: !1, error: `该账号正在签到，请先停止任务` };
  let d = learningTasks.getCheckinUrl(u),
    f = await learningTasks.findSiteTab(u);
  if (f != null) {
    let e = await learningTasks.resolveAccountProxy(c, u);
    (e.ok &&
      learningProxies.matchesControlledProxy(
        e.proxy,
        await learningProxies.getControlledProxy(),
      )) ||
      (f = void 0);
  }
  let p = await learningTasks.resolveAccountProxy(c, u);
  if (!p.ok) return { ok: !1, error: p.error };
  if (await learningTasks.isQueueBusy())
    return {
      ok: !1,
      error: `有签到任务正在执行或排队，请等它完成后再开始学习（学习与签到不能同时使用代理）`,
    };
  if (p.proxy) {
    let { active: e } = classifySessions(Object.entries(await chrome.storage.session.get(null)));
    if (e.length > 0)
      return { ok: !1, error: `已有账号正在学习流程；学习会话之间不能互相打断，请先结束那一条` };
  }
  let m = f;
  if (m == null) {
    let e = await chrome.tabs.create({ url: `about:blank`, active: !0 }).catch(() => null);
    if (!e || e.id == null) return { ok: !1, error: `无法打开学习标签页` };
    m = e.id;
  }
  let h = !1;
  if (p.proxy) {
    if (!(await learningProxies.acquire(m, p.proxy).catch(() => !1)))
      return (
        f ?? (await learningTasks.closeTaskTab(m).catch(() => {})),
        { ok: !1, error: `代理正被其他任务占用，请等它完成后再开始学习` }
      );
    h = !0;
  }
  let g = learningProxies.describeProxyMismatch(
    p.proxy,
    await learningProxies.getControlledProxy(),
  );
  if (g)
    return (
      await bgPlatformState.n.remove(bgLearningState.a(m)).catch(() => {}),
      h && (await learningProxies.release(m).catch(() => {})),
      f ?? (await learningTasks.closeTaskTab(m).catch(() => {})),
      { ok: !1, error: g }
    );
  if (f == null)
    try {
      await learningTasks.navigateTaskTab(m, d);
    } catch (e) {
      return (
        await bgPlatformState.n.remove(bgLearningState.a(m)).catch(() => {}),
        await learningProxies.release(m).catch(() => {}),
        await learningTasks.closeTaskTab(m).catch(() => {}),
        { ok: !1, error: `学习页面加载失败：${e instanceof Error ? e.message : String(e)}` }
      );
    }
  const checkinMethod = u.checkin?.method ?? `auto`,
    learningKind = checkinMethod === `relogin` ? `login` : (i ?? `checkin`);
  let _ = {
    runId: bgPlatformState.createPrefixedId(`learn`),
    accountId: e,
    siteId: u.id,
    kind: learningKind,
    checkinMethod,
    tabId: m,
    createdAt: Date.now(),
    events: [],
    personalTexts: personalAccountTexts(c),
    savedPages: readSavedWorkflowPages(u),
    identitySite: {
      id: u.id,
      loginUrl: u.loginUrl,
      ...learningIdentityTarget(c),
      selectors: u.selectors,
      successIndicator: u.successIndicator,
      ...(checkinMethod === 'button'
        ? {
            checkin: {
              method: checkinMethod,
              buttonSelector: u.checkin.buttonSelector,
              alreadySelector: u.checkin.alreadySelector,
            },
          }
        : {}),
      adapter: { family: u.adapter?.family },
      identitySource: readIdentitySource(u),
      ...(u.tokenConfig ? { tokenConfig: u.tokenConfig } : {}),
      ...(u.authBootstrap ? { authBootstrap: u.authBootstrap } : {}),
    },
  };
  (await bgPlatformState.n.set(bgLearningState.a(m), _),
    await chrome.tabs.update(m, { active: !0 }).catch(() => {}));
  let v = getLoginOrigin(u),
    y = !1;
  for (let e = 0; e < 50 && !y; e += 1) {
    try {
      isUrlOrigin((await chrome.tabs.get(m)).url, v) &&
        (y =
          (await chrome.tabs.sendMessage(m, { type: `LEARN_MODE`, learning: _ }, { frameId: 0 }))
            ?.ok === !0);
    } catch {}
    y || (await new Promise((e) => setTimeout(e, 150)));
  }
  return (
    y && (await navigateLearningTab(m, _, v)),
    y
      ? {
          ok: !0,
          feature: {
            learning: { active: !0, eventCount: 0, tabId: m, kind: learningKind, checkinMethod },
          },
        }
      : (await endLearningSession(_),
        { ok: !1, error: `学习页面尚未准备好，未开始录制；请等待页面加载完成后重试` })
  );
}

async function findSameOriginFrames(e, t) {
  try {
    let n = await chrome.webNavigation.getAllFrames({ tabId: e });
    if (!n) return;
    let r = new Set([0]);
    for (let e of n) e.frameId != null && (t == null || isUrlOrigin(e.url, t)) && r.add(e.frameId);
    return [...r];
  } catch {
    return;
  }
}

async function navigateLearningTab(e, t, n) {
  let r = await findSameOriginFrames(e, n);
  if (!r)
    return (
      (await chrome.tabs.sendMessage(e, { type: `LEARN_MODE`, learning: t }).catch(() => void 0))
        ?.ok === !0
    );
  let i = !1;
  for (let n of r)
    (
      await chrome.tabs
        .sendMessage(e, { type: `LEARN_MODE`, learning: t }, { frameId: n })
        .catch(() => void 0)
    )?.ok === !0 && (i = !0);
  return i;
}

function getSessionForTab(tabId) {
  return bgPlatformState.n.get(bgLearningState.a(tabId), null);
}

function getLearningTargets() {
  return bgPlatformState.n.get('learningTargets', {});
}

async function rememberNavigationTarget({ sourceTabId, tabId, sourceFrameId }) {
  const session = await getSessionForTab(sourceTabId);
  if (!session || isLearningExpired(session)) return;
  if (sourceFrameId !== 0) {
    const frames = await findSameOriginFrames(
      sourceTabId,
      await getLearningAccountSession(session),
    );
    if (!frames?.includes(sourceFrameId)) return;
  }
  const targets = await getLearningTargets();
  targets[tabId] = { sourceTabId, runId: session.runId };
  await bgPlatformState.n.set('learningTargets', targets);
}

async function forgetLearningTargets(runId) {
  const targets = await getLearningTargets();
  const remaining = Object.entries(targets).filter(([, target]) => target.runId !== runId);
  if (remaining.length !== Object.keys(targets).length)
    await bgPlatformState.n.set('learningTargets', Object.fromEntries(remaining));
}

function mergeLearningNotes(session, flushed) {
  return [...new Set([...(session.unlearnedNotes ?? []), ...flushed.unlearnedNotes])].slice(0, 8);
}

async function moveLearningSession(source, tabId, flushed) {
  return bgLearningState.qp.run(async () => {
    const session = await getSessionForTab(source.tabId);
    if (session?.runId !== source.runId) return null;
    if (
      (await learningProxies.getLeaseHolder()) === source.tabId &&
      !(await learningProxies.transfer(source.tabId, tabId))
    ) {
      console.warn('未能将学习使用的代理转到新标签页');
      return null;
    }
    const moved = { ...session, tabId };
    if (flushed?.challengeSeen) moved.challengeSeen = true;
    if (flushed?.unlearnedNotes.length) moved.unlearnedNotes = mergeLearningNotes(session, flushed);
    await bgPlatformState.n.set(bgLearningState.a(tabId), moved);
    await bgPlatformState.n.remove(bgLearningState.a(source.tabId));
    await forgetLearningTargets(source.runId);
    return moved;
  });
}

async function resolveLearningNavigation(tabId, url) {
  const session = await getSessionForTab(tabId);
  if (session) return session;
  const target = (await getLearningTargets())[tabId];
  if (!target) return null;
  const source = await getSessionForTab(target.sourceTabId);
  if (source?.runId !== target.runId || isLearningExpired(source)) return null;
  const origin = await getLearningAccountSession(source);
  if (!isUrlOrigin(url, origin)) return null;
  const flushed = await flushLearningEvents(source.tabId, source.runId);
  if (!flushed.ok) console.warn('学习未切换到新标签页', flushed.error);
  const moved = flushed.ok ? await moveLearningSession(source, tabId, flushed) : null;
  if (!moved) {
    const sourceTab = await chrome.tabs.get(source.tabId);
    if (isUrlOrigin(sourceTab.url, origin))
      await navigateLearningTab(source.tabId, await getSessionForTab(source.tabId), origin);
    return null;
  }
  await stopLearningNavigation(source.tabId);
  bgPlatformState.notifyStatusChanged();
  return moved;
}

async function handleRemovedLearningTab(tabId) {
  const targets = await getLearningTargets();
  if (targets[tabId]) {
    delete targets[tabId];
    await bgPlatformState.n.set('learningTargets', targets);
  }
  const session = await getSessionForTab(tabId);
  if (!session) return;
  const pending = Object.keys(targets).find((id) => targets[id].runId === session.runId);
  if (!pending || !(await moveLearningSession(session, Number(pending))))
    await endLearningSession(session);
  bgPlatformState.notifyStatusChanged();
}

async function resumeLearningNavigation(tabId, url) {
  const learningSession = await resolveLearningNavigation(tabId, url);
  if (!learningSession) return !1;
  const siteOrigin = await getLearningAccountSession(learningSession);
  if (!isUrlOrigin(url, siteOrigin)) return !1;
  return navigateLearningTab(tabId, learningSession, siteOrigin);
}

async function flushLearningEvents(e, t) {
  let n = await chrome.tabs
    .sendMessage(e, { type: `FLUSH_LEARNING`, runId: t }, { frameId: 0 })
    .catch(() => ({
      ok: !1,
      error: `无法确认学习页面的末尾动作已保存，请保持学习标签页打开后重试`,
    }));
  if (n?.ok !== !0)
    return {
      ok: !1,
      error: n?.error ?? `无法确认学习页面的末尾动作已保存，请保持学习标签页打开后重试`,
      checkinControlSeen: void 0,
    };
  let r = new Set(
      Array.isArray(n.unlearnedNotes) ? n.unlearnedNotes.filter((e) => typeof e == `string`) : [],
    ),
    i = await chrome.webNavigation.getAllFrames({ tabId: e }).catch(() => null),
    a = typeof n.checkinControlSeen == `boolean` ? n.checkinControlSeen : void 0,
    o = (() => {
      let e = i?.find((e) => e.frameId === 0)?.url;
      if (!e) return null;
      try {
        return new URL(e).origin;
      } catch {
        return null;
      }
    })();
  if (i)
    for (let n of i) {
      if (n.frameId == null || n.frameId === 0) continue;
      let i = await chrome.tabs
        .sendMessage(e, { type: `FLUSH_LEARNING`, runId: t }, { frameId: n.frameId })
        .catch(() => void 0);
      if (Array.isArray(i?.unlearnedNotes))
        for (let e of i.unlearnedNotes) typeof e == `string` && r.add(e);
      if (i?.inactive === !0) continue;
      let s = typeof i?.checkinControlSeen == `boolean` ? i.checkinControlSeen : void 0;
      s === !0
        ? (a = !0)
        : s === void 0 &&
          a !== !0 &&
          (o == null ||
            (() => {
              try {
                return new URL(n.url).origin === o;
              } catch {
                return !0;
              }
            })()) &&
          (a = void 0);
    }
  return {
    ok: !0,
    challengeSeen: n.challengeSeen === !0,
    checkinControlSeen: a,
    unlearnedNotes: [...r].slice(0, 8),
  };
}

async function stopLearningNavigation(e) {
  await navigateLearningTab(e, null, null);
}

async function endLearningSession(e) {
  (await stopLearningNavigation(e.tabId),
    await bgLearningState.qp.run(async () => {
      if ((await getSessionForTab(e.tabId))?.runId !== e.runId) return;
      await bgPlatformState.n.remove(bgLearningState.a(e.tabId));
      await forgetLearningTargets(e.runId);
    }),
    await learningProxies.release(e.tabId).catch(() => {}));
}

async function getLearningState() {
  let { active: e, expired: t } = classifySessions(
    Object.entries(await chrome.storage.session.get(null)),
  );
  for (let e of t) await endLearningSession(e);
  return {
    ok: !0,
    feature: {
      learningSessions: e.map((e) => ({
        accountId: e.accountId,
        tabId: e.tabId,
        eventCount: e.events.length,
        kind: e.kind ?? `checkin`,
        checkinMethod: e.checkinMethod,
        active: !0,
        guide: buildLearningGuide(
          summarizeLearning(e.events, e.kind ?? `checkin`),
          e.checkinMethod,
        ),
        ...(e.preview ? { preview: e.preview } : {}),
      })),
    },
  };
}

async function cancelLearning(e) {
  let t = await learningProxies.findLearningSession(e);
  return t
    ? (await endLearningSession(t),
      bgPlatformState.notifyStatusChanged(),
      { ok: !0, feature: { learning: { active: !1, eventCount: 0, tabId: t.tabId } } })
    : { ok: !1, error: `该账号当前没有在进行的签到学习` };
}

async function recordLearningEvent(event, sender, runId) {
  const tabId = sender.tab?.id;
  if (tabId == null) return { ok: false, error: '学习事件缺少顶层标签页' };
  const session = await bgPlatformState.n.get(bgLearningState.a(tabId), null);
  if (!session || session.runId !== runId) return { ok: false, error: '学习会话已结束' };
  const site = await getLearningSite(session);
  if (!isUrlOrigin(sender.url ?? sender.tab.url, getLoginOrigin(site)))
    return { ok: false, error: '学习事件来自本站之外的页面，已忽略' };
  const recorded = normalizeLearningEvent(event);
  if (!recorded) return { ok: false, error: '学习事件格式无效' };
  const result = appendLearningEvent(session, recorded);
  if (!result.ok) {
    if (result.expired) await endLearningSession(session);
    return { ok: false, error: result.error };
  }
  const { learning } = result;
  learning.preview = summarizeRecentActions(learning.events);
  if (learning.kind !== 'login' && learning.checkinMethod !== 'none') {
    const { identityPath } = readLearningProfile(learning, site);
    const { checkinAction } = readCheckinRecording(site, learning.events, identityPath);
    learning.recordedCheckinPath = checkinAction && resolveActionPath(site, checkinAction);
  }
  const progress = await saveLearningProgress(tabId, learning);
  return {
    ...progress,
    feature: {
      learning: {
        active: true,
        eventCount: learning.events.length,
        tabId,
        preview: learning.preview,
      },
    },
  };
}

export async function handleLearningMessage(e, i) {
  switch (e.type) {
    case `TOGGLE_LEARNING`:
      return isExtensionPage(i)
        ? bgPlatformState.X(async () => {
            try {
              return await toggleLearning(e.accountId, e.kind, {
                loginAsCheckin: e.loginAsCheckin === !0,
              });
            } finally {
              let t = await learningProxies.findLearningSession(e.accountId);
              t && (await navigateLearningTab(t.tabId, t, await getLearningAccountSession(t)));
            }
          })
        : { ok: !1, error: `仅扩展管理页可以操作学习流程` };
    case `LEARN_EVENT`:
      return bgLearningState.qp.run(() => recordLearningEvent(e.event, i, e.runId));
    case `LEARN_IDENTITY`:
      return bgLearningState.qp.run(() => recordLearningIdentity(e.observation, i, e.runId));
    case `LEARN_IDENTITY_NAVIGATE`:
      return bgLearningState.qp.run(() => requestLearningIdentityPage(e, i, e.runId));
    case `LEARN_IDENTITY_PICK_CONSUMED`:
      return bgLearningState.qp.run(() => clearLearningPendingIdentityPick(e.runId, i));
    case `LEARN_IDENTITY_CLEAR`:
      return bgLearningState.qp.run(() => clearLearningIdentity(e.runId, i));
    case `GET_LEARNING`:
      return isExtensionPage(i)
        ? getLearningState()
        : { ok: !1, error: `仅扩展管理页可以查看学习状态` };
    case `CANCEL_LEARNING`:
      return isExtensionPage(i)
        ? bgPlatformState.X(() => cancelLearning(e.accountId))
        : { ok: !1, error: `仅扩展管理页可以取消学习` };
  }
}

export const learningStartup = {
  initializeSessionKeys() {
    bgLearningState.a = (e) => `learn:${e}`;
  },
  initializeLearningLimits() {
    bgLearningState.Zn = 20;
  },
  initializeLearningStages() {
    bgLearningState.Tu = /^\/[a-z]{2}(?:[-_][a-z]{2})?(?=\/)/i;
    bgLearningState.ju =
      /(?:^|\/)(?:login|log-in|signin|sign-in|signup|sign-up|register|oauth|authorize|auth|password|reset|forgot)(?:\/|$)/i;
    bgLearningState.Mu = /(?:^|\/)(?:logout|log-out|signout|sign-out)(?:\/|$)/i;
    bgLearningState.Nu = /(?:^|\/)(?:profile|personal|account|user|me)\/?$/i;
    bgLearningState.Pu =
      /(?:^|\/)(?:settings?|preferences?|config|billing|payments?|invoices?|subscription|plans?|pricing|orders?|usage|logs?|tokens?|keys?|api-?keys?|security|passwords?|passkeys?|2fa|mfa|notifications?|invites?|affiliate|referrals?)(?:\/|$)/i;
    bgLearningState.Fu =
      /(?:^|\/)(?:check-?in|daily|rewards?|claim|points|lottery|draw|prize)(?:\/|$)/i;
    bgLearningState.Lu = learningTasks.expandTextPattern(
      /^(?:退出登录|退出账号|退出|登出|注销|log\s?out|sign\s?out|logout)$/i,
    );
    bgLearningState.Ru = learningTasks.expandTextPattern(
      /(?:签到|打卡|领取|抽奖|抽签|翻牌|check[\s-]?in|daily|claim|redeem|\b(?:start\s+)?draw\b)/i,
    );
    bgLearningState.zu = learningTasks.expandTextPattern(
      /个人(?:资料|信息|中心)|账户信息|账号信息|我的(?:账户|账号|资料|信息)|控制台|首页|设置|偏好|仪表盘|退出|登出|profile|personal|account|dashboard|console|preferences?|logout|log\s?out/i,
    );
    bgLearningState.Bu = learningTasks.expandTextPattern(/已签到|今日已|已经签到/);
    bgLearningState.Vu = learningTasks.expandTextPattern(/签到成功|打卡成功|领取成功/);
    bgLearningState.Xu = { none: 0, action: 1, confirmed: 2, already: 3 };
    bgLearningState.td = [`①`, `②`, `③`, `④`];
    bgLearningState.nd = [`登录`, `账号页`, `签到`, `结束`];
    bgLearningState.rd = [`登录`, `结束`];
    bgLearningState.id = `检测到这次演示点了「退出登录」：会话已经断开，请重新登录后再继续演示（这段演示不建议保存）`;
    bgLearningState.ad = {
      login: `在打开的站点上手动登录；全程不要点「退出登录」`,
      profile: `在个人资料页点「测试账号」。测试通过后会记住此页。再去签到页完成签到。`,
      checkin: `按平时的方式滚动并点击签到或领取。扩展会记住签到页和操作步骤。`,
      done: `回到扩展里点「结束学习」保存`,
    };
    bgLearningState.sd = {
      login: `手动完成一次登录（填好账号密码并提交，或点第三方登录），全程不要点「退出登录」`,
      profile: bgLearningState.ad.profile,
      checkin: bgLearningState.ad.checkin,
      done: `回到扩展里点「结束学习」保存`,
    };
  },
  initializeRecordingRules() {
    bgLearningState.gd = 250;
    bgLearningState._d = 1e6;
    bgLearningState.vd = `scrollIntoView`;
    bgLearningState.yd = 12;
    bgLearningState.bd = 30;
    bgLearningState.xd = 3;
    bgLearningState.Sd = learningTasks.expandTextPattern(
      /签到|打卡|领取|奖励|福利|抽奖|抽签|翻牌|check[\s-]?in|claim|attendance|daily|\b(?:start\s+)?draw\b/i,
    );
    bgLearningState.Cd =
      /(?:^|\/)(?:check-?in|daily-check-?in|sign-?in|attendance|rewards?|benefit|lottery|draw|prize)(?:\/|$)/i;
    bgLearningState.wd = learningTasks.expandTextPattern(
      /个人资料|个人信息|账户信息|账号信息|我的(?:账户|账号|资料)|profile|my\s+account|account\s+(?:settings|info|details)|user\s+center/i,
    );
    bgLearningState.Td = /(?:^|\/)(?:profile|personal|account|user|me)(?:\/|$)/i;
    bgLearningState.Ed =
      /(?:^|\/)(?:settings?|preferences?|config|billing|payments?|invoices?|subscription|plans?|pricing|orders?|usage|logs?|tokens?|keys?|api-?keys?|security|passwords?|passkeys?|2fa|mfa|notifications?|invites?|affiliate|referrals?)(?:\/|$)/i;
    bgLearningState.Dd = learningTasks.expandTextPattern(
      /个人(?:资料|信息|中心)|個人(?:資料|信息|中心)|账户信息|賬戶信息|账号信息|賬號信息|我的(?:账户|账号|资料|信息)|控制台|首页|首頁|设置|設置|偏好|仪表盘|儀表盤|退出|登出|profile|personal|account|dashboard|console|preferences?|logout|log\s?out/i,
    );
    bgLearningState.Od = [
      ...learningTasks.getResultWords().success,
      ...learningTasks.getResultWords().lotterySuccess,
    ];
    bgLearningState.kd = [
      ...learningTasks.getResultWords().already,
      ...learningTasks.getResultWords().lotteryAlready,
    ];
    bgLearningState.Ad = [
      `领取失败`,
      `签到失败`,
      `操作失败`,
      `请稍后重试`,
      `系统繁忙`,
      `check-in failed`,
    ];
    bgLearningState.jd = [
      `请完成验证`,
      `人机验证`,
      `验证码`,
      `请先登录`,
      `登录已过期`,
      `verify you are human`,
    ];
    [...bgLearningState.kd, ...bgLearningState.Od, ...bgLearningState.Ad, ...bgLearningState.jd];
    bgLearningState.Md =
      /(?:^|\/)(?:login|log-in|signin|sign-in|signup|sign-up|register|oauth|authorize|auth|logout)(?:\/|$|\?)/i;
    bgLearningState.Nd = /password|passwd|pwd|token|secret|captcha|otp|验证码|密码/i;
    bgLearningState.Pd =
      /^(?:登录|登出|退出|退出登录|注销|注册|立即登录|去登录|免费注册|sign\s?in|sign\s?up|log\s?in|log\s?out|logout|oauth|github|google|passkey)$/i;
    bgLearningState.Fd =
      /(?:^#|[?&])(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|code|state|secret|password|credential|session|auth)=/i;
    bgLearningState.Xd =
      /(?:^|\/)(?:sign-?in|sign-?up|log-?in|log-?out|logout|register|auth|oauth|authorize|password|reset|forgot)(?:\/|$)/i;
    bgLearningState.af = /(?:^|\/)(?:profile|personal|account|user|me)\/?$/i;
    bgLearningState.mf = 3;
    bgLearningState.xf = `这次演示登录成功了，但没有录到签到动作。若本站没有签到按钮，请先结束或放弃本次学习，在账号行把签到类型选为「登录即签到」，再重新学习；实际运行时先核对今天是否已签到，并以本轮登录后的签到成功提示或总额度增加作为成功依据。若本站有签到按钮，请在原页面点一次签到后再点「结束学习」。本次学习还在继续；确认只保存登录配置的话，再点一次「结束学习」`;
    bgLearningState.Cf = `这次演示没有录到签到动作（没有点到签到/领取按钮），保存后自动签到会回放刚才的点击，可能并不会签到。若本站没有签到按钮：请先放弃本次学习，在站点上退出登录后重新开始学习并完成一次登录，再核对今天的签到状态；运行时只有出现签到成功提示或总额度增加才记录成功。若刚才点的就是签到按钮（文案比较特别），再点一次「结束学习」即按回放流程保存`;
    bgLearningState.zf = new Set([
      `Enter`,
      `Space`,
      `Escape`,
      `Tab`,
      `ArrowUp`,
      `ArrowDown`,
      `ArrowLeft`,
      `ArrowRight`,
    ]);
    bgLearningState.Gf = /^[A-Za-z][A-Za-z0-9_-]{0,80}$/;
    bgLearningState.Kf = /(?:^|[-_])_r_[0-9a-z]{1,4}_(?:$|[-_])/i;
    bgLearningState.qf = /^(?:radix|base-?ui)-/i;
    bgLearningState.Jf = /(?:^|[-_])(?:react-select|downshift)-\d+(?:[-_]|$)/i;
    bgLearningState.Yf = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    bgLearningState.Xf = 8;
    bgLearningState.$f = /(?:^|[\s>+~,(])#([^\s>+~,[\]]+)/g;
    bgLearningState.ep = /^[#.]?:r[0-9a-z]+:$/i;
    bgLearningState.dp = /^(?:\u26A0\uFE0F|\u2139\uFE0F|\u274C|\u26A0|\u2139)\s*/u;
    bgLearningState.fp = [
      ...learningTasks.getResultWords().success,
      ...learningTasks.getResultWords().lotterySuccess,
    ];
    bgLearningState.pp = [
      ...learningTasks.getResultWords().already,
      ...learningTasks.getResultWords().lotteryAlready,
    ];
    bgLearningState.Sp = `✅ 已按「登录即签到」学会：先核对今天是否已签到，本轮登录后出现签到成功提示或总额度增加才记录成功，不需要点签到按钮`;
    bgLearningState.Cp = `❌ 「登录即签到」未保存：没有录到登录配置`;
    bgLearningState.wp = `⚠️ 「登录即签到」未保存：已录到登录配置，但没有确认成功进入站内页面`;
    bgLearningState.Tp = `⚠️ 已按「登录即签到」保存：本次没录到登录动作（可能打开时已登录）；运行时若已登录，无法证明本轮登录拿到奖励，本次不记成功，队列继续处理下一个账号；要每轮强制退出重登，请把本站签到方式改成「退出再登录」`;
    bgLearningState.Op = `ℹ️ 若本站是「登录即签到」（先核对今天是否已签到，本轮登录后以签到成功提示或总额度增加为成功依据，页面上没有签到按钮）：请先结束或放弃本次学习，在账号行把签到类型选为「登录即签到」，再重新学习`;
    bgLearningState.kp = `✅ 本站签到方式为「登录即签到」：先核对今天是否已签到，本轮登录后出现签到成功提示或总额度增加才记录成功；页面上没有签到按钮属于正常情况`;
  },
  initializeLearningCoordinator() {
    bgLearningState.qp = learningProxies.createOperationQueue();
    bgLearningState.Xp = `学习过程中出现了验证码/二次验证（OTP）字段。按隐私设计，这类字段不会被学习，也不会采集任何内容；自动回放时需要你在页面上人工完成这一步。`;
  },
  initializeLearningSessions() {
    bgLearningState.Nm = new Map();
  },
};

export const learningService = Object.freeze({
  clearSiteCookies: clearSiteCookies,
  getSessionForTab,
  getSessionForPage: (sender) =>
    learningProxies.isTopFrame(sender.frameId)
      ? bgPlatformState.X(() =>
          resolveLearningNavigation(sender.tab.id, sender.url ?? sender.tab.url),
        )
      : getSessionForTab(sender.tab.id),
  rememberNavigationTarget: (target) => bgPlatformState.X(() => rememberNavigationTarget(target)),
  handleRemovedTab: (tabId) => bgPlatformState.X(() => handleRemovedLearningTab(tabId)),
  endSession: endLearningSession,
  classifySessions: classifySessions,
  ownsSessionPage: ownsSessionPage,
  accountsForSite: accountsForSite,
  toggle: (...args) => toggleLearning(...args),
  cancel: (...args) => cancelLearning(...args),
  resumeNavigation: (tabId, url) => bgPlatformState.X(() => resumeLearningNavigation(tabId, url)),
  getState: (...args) => getLearningState(...args),
  recordEvent: (...args) => recordLearningEvent(...args),
  recordIdentity: (...args) => recordLearningIdentity(...args),
  handleMessage: handleLearningMessage,
});

export {
  checkinEvidence,
  summarizeLearning,
  mergeLearningEvents,
  buildLearnedWorkflow,
  buildLearnedLogin,
  normalizeLearningEvent,
  latestLearningLogin,
};
