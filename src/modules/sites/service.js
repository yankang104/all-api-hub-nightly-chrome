import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';
import {
  clearSiteAdapterCheckin,
  createRouterTemplates,
  importLoginUrls,
  migrateLegacyCheckin,
  newSiteWithDefaults,
  siteLoginPatch,
  siteTemplateForAddress,
} from './checkin-presets.js';

export const bgSitesState = { store: {} };

let siteAccounts;
let siteCheckinRules;
let siteProxies;

const loginPageProbePending = new Map();
const loginPageProbeTimeout = 6000;
const loginPageLoadTimeout = 30000;

function hasWorkflow(e) {
  return e.checkin?.method === `workflow`;
}

function isLearnedLoginCheckin(e) {
  return (
    checkinRules().site_checkin_flow(
      false,
      e.checkin?.method === `none`,
      e.checkin?.learnedLoginAsCheckin === true,
    ) === 2
  );
}

function hasLearnedCheckin(e) {
  return (
    checkinRules().site_checkin_flow(
      hasWorkflow(e),
      e.checkin?.method === `none`,
      e.checkin?.learnedLoginAsCheckin === true,
    ) !== 0
  );
}

function hasBuiltinWorkflowStep(e) {
  let t = e.checkin?.workflow?.steps;
  if (!hasWorkflow(e) || !Array.isArray(t)) return !1;
  let n = (e) =>
    e.some((e) => {
      if (!e || typeof e != `object`) return !1;
      let t = e;
      return typeof t.type == `string` && bgSitesState.le.has(t.type)
        ? !0
        : (Array.isArray(t.then) && n(t.then)) || (Array.isArray(t.else) && n(t.else));
    });
  return n(t);
}

function mergeBuiltinSite(builtinSite, savedSite) {
  if (!savedSite) return { ...builtinSite, builtin: !0 };
  const mergedSite = {
    ...builtinSite,
    ...savedSite,
    selectors: { ...builtinSite.selectors, ...savedSite.selectors },
    closeModalSelectors: savedSite.closeModalSelectors?.length
      ? savedSite.closeModalSelectors
      : builtinSite.closeModalSelectors,
    checkin: savedSite.checkin ?? builtinSite.checkin,
    ...(builtinSite.adapter || savedSite.adapter
      ? { adapter: { ...builtinSite.adapter, ...savedSite.adapter } }
      : {}),
    ...(builtinSite.tokenConfig || savedSite.tokenConfig
      ? { tokenConfig: { ...builtinSite.tokenConfig, ...savedSite.tokenConfig } }
      : {}),
    builtin: !0,
  };
  return mergedSite.checkinConfigured === true ? clearSiteAdapterCheckin(mergedSite) : mergedSite;
}

function isNameOnlyProxy(e) {
  return e.nameOnly === !0;
}

function buildTemplateMatch(e, t) {
  return {
    siteType: e.siteType,
    evidence: t,
    preset: e.preset,
    templateLabel: e.label,
    templateId: e.id,
  };
}

async function fetchSiteProbe(e) {
  let t = new AbortController(),
    n = setTimeout(() => t.abort(), bgSitesState.zt);
  try {
    return await fetch(e, {
      method: `GET`,
      credentials: `omit`,
      cache: `no-store`,
      headers: { Accept: `application/json, text/html` },
      signal: t.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(n);
  }
}

function matchTemplateByAddress(address) {
  const match = siteTemplateForAddress(address, bgSitesState.ie);
  return match?.template
    ? buildTemplateMatch(
        match.template,
        `域名 ${match.hostname} 是已知的${match.template.label}站点`,
      )
    : null;
}

async function matchTemplateByEndpoint(e) {
  for (let t of bgSitesState.ie) {
    let n = t.fingerprints.endpoint;
    if (!n) continue;
    let r;
    try {
      r = new URL(n.path, e).href;
    } catch {
      continue;
    }
    let i = await fetchSiteProbe(r);
    if (!i || !(i.headers.get(`content-type`)?.toLowerCase() ?? ``).includes(`json`)) continue;
    let a = await i.json().catch(() => null);
    if (a !== null && n.match(a)) {
      if (t.id === `new-api`) {
        let t = await matchNewApiNext(e);
        if (t) return t;
      }
      return buildTemplateMatch(t, `${n.path} 的响应形状符合${t.label}`);
    }
  }
  return null;
}

function hasPasswordLoginForm(e) {
  return (
    /<input[^>]+type=["']?password/i.test(e) || /<input[^>]+name=["']?(?:username|email)\b/i.test(e)
  );
}

async function matchNewApiNext(e) {
  let t = bgSitesState.ie.find((e) => e.id === `new-api-next`);
  if (!t) return null;
  let n, r;
  try {
    ((n = new URL(`/sign-in`, e).href), (r = new URL(`/login`, e).href));
  } catch {
    return null;
  }
  let [i, a] = await Promise.all([fetchSiteProbe(n), fetchSiteProbe(r)]);
  if (!i?.ok) return null;
  let o = await i.text().catch(() => ``),
    s = (e) => /\b404\b|not\s*found|页面不存在|找不到页面/i.test(e.slice(0, 2e4));
  return s(o) ||
    !(
      !a ||
      a.status === 404 ||
      (a.ok && s(await a.text().catch(() => ``)) && !hasPasswordLoginForm(o))
    )
    ? null
    : buildTemplateMatch(
        t,
        `/api/user/self 符合 new-api 系，且站点使用 /sign-in 登录、没有 /login 路由（新版界面）`,
      );
}

async function matchTemplateByTitle(e) {
  let t;
  try {
    t = new URL(`/`, e).href;
  } catch {
    return null;
  }
  let n = await fetchSiteProbe(t);
  if (!n || !n.ok) return null;
  let r = await n.text().catch(() => ``),
    i = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(r)?.[1]?.trim().toLowerCase();
  if (!i) return null;
  for (let e of bgSitesState.ie)
    for (let t of e.fingerprints.titleWords ?? [])
      if (i.includes(t.toLowerCase()))
        return buildTemplateMatch(e, `首页标题「${i.slice(0, 40)}」含「${t}」`);
  return null;
}

async function detectSiteType(e) {
  if (!e.trim()) return bgSitesState.Bt;
  try {
    let t = new URL(e.trim());
    if (
      (t.protocol === `http:` || t.protocol === `https:`) &&
      siteAccounts.isPrivateHost(t.hostname)
    )
      return { siteType: bgSitesState.u.UNKNOWN, evidence: `目标地址指向本机或内网，已拒绝` };
  } catch {}
  return (
    matchTemplateByAddress(e) ||
    (await matchTemplateByEndpoint(e)) ||
    (await matchTemplateByTitle(e)) ||
    bgSitesState.Bt
  );
}

function identityHeaders(e) {
  if (e == null || e === ``) return {};
  let t = String(e),
    n = {};
  for (let e of bgSitesState.ir) n[e] = t;
  return n;
}

function isKnownSiteFamily(e) {
  return typeof e == `string` && Object.values(bgSitesState.d).includes(e);
}

function resolveSiteFamily(e) {
  const siteTypeCode =
    e === bgSitesState.u.SUB2API
      ? 1
      : e === bgSitesState.u.VO_API_V2
        ? 2
        : bgSitesState.cr.has(e)
          ? 3
          : 0;
  const familyIndex = checkinRules().site_family_for_type(siteTypeCode);
  return [
    bgSitesState.d.UNSUPPORTED,
    bgSitesState.d.SUB2API,
    bgSitesState.d.VO_API_V2,
    bgSitesState.d.NEW_API,
  ][familyIndex];
}

function normalizeSitePath(e) {
  let t = e?.trim();
  if (t) return t.startsWith(`/`) ? t : `/${t}`;
}

function getAdapter(e) {
  let t = e.adapter,
    n = isKnownSiteFamily(t?.family) ? t.family : resolveSiteFamily(t?.siteType),
    r =
      t && Object.prototype.hasOwnProperty.call(t, `checkinPath`)
        ? normalizeSitePath(t?.checkinPath)
        : bgSitesState.sr[n].checkinPath,
    i = (t?.checkin?.pathPatterns ?? [])
      .map((e) => normalizeSitePath(e.replace(/\*$/, ``)))
      .filter((e) => !!e),
    a = (t?.checkin?.titleWords ?? []).map((e) => e.trim()).filter(Boolean);
  return {
    family: n,
    ...(t?.siteType ? { siteType: t.siteType } : {}),
    ...(r ? { checkinPath: r } : {}),
    checkinPathPatterns: i,
    checkinTitleWords: a,
  };
}

function getCheckinPath(e) {
  return getAdapter(e).checkinPath;
}

function getTokenBootstrap(e) {
  let t = e.authBootstrap,
    n = t?.endpoint?.trim();
  if (!t || !n) return null;
  let r;
  try {
    r = new URL(n, e.loginUrl).href;
  } catch {
    return null;
  }
  return siteCheckinRules.isSameOrigin(e, r)
    ? {
        url: r,
        method: `POST`,
        ...(t.tokenPath?.length ? { tokenPath: t.tokenPath } : {}),
        header: t.header?.trim() || `Authorization`,
        prefix: t.prefix ?? `Bearer `,
      }
    : null;
}

function isSharedChatSite(e) {
  try {
    return e.id === `real-sharedchat` || new URL(e.loginUrl).hostname === `new.sharedchat.cc`;
  } catch {
    return e.id === `real-sharedchat`;
  }
}

function getLoginHostname(e) {
  try {
    return new URL(e.loginUrl).hostname.toLowerCase();
  } catch {
    return ``;
  }
}

function needsLinuxSbUpgrade(e) {
  if (getLoginHostname(e) !== `linux.sb`) return !1;
  let t = e.checkin;
  return t
    ? t.method !== `auto` && t.method !== `button`
      ? !1
      : !t.url &&
        !t.apiUrl &&
        !t.entry &&
        !t.claimEntrySelector &&
        !t.claimConfirmSelector &&
        !t.logoutSelector &&
        !t.logoutApiUrl &&
        !t.workflow
    : !0;
}

function hasLinuxSbRootLogin(e) {
  if (getLoginHostname(e) !== `linux.sb`) return !1;
  try {
    return new URL(e.loginUrl).pathname.replace(/\/+$/, ``) === ``;
  } catch {
    return !1;
  }
}

function migrateLinuxSbLogin(e) {
  if (!hasLinuxSbRootLogin(e)) return e;
  try {
    let t = new URL(e.loginUrl);
    return ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), { ...e, loginUrl: t.href });
  } catch {
    return e;
  }
}

function applyLinuxSbDefaultTemplate(e) {
  let n = bgSitesState.w.adapter,
    i = (() => {
      try {
        let t = new URL(e.loginUrl);
        return ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), t.href);
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: i,
    pointerMode: e.pointerMode ?? bgSitesState.w.pointerMode,
    loginMethod: e.loginMethod || bgSitesState.w.loginMethod || `form`,
    selectors: { ...bgSitesState.w.selectors, ...e.selectors },
    closeModalSelectors: e.closeModalSelectors?.length
      ? [...e.closeModalSelectors]
      : [...bgSitesState.w.closeModalSelectors],
    successIndicator: e.successIndicator ?? bgSitesState.w.successIndicator,
    adapter: {
      ...e.adapter,
      ...n,
    },
  };
}

function matchesSitePath(e, t, n) {
  if (!t) return !1;
  try {
    let r = (e) => e.replace(/\/+$/, ``) || `/`;
    return r(new URL(t, e.loginUrl).pathname) === r(n);
  } catch {
    return !1;
  }
}

function equalStringLists(e, t) {
  return !!e && e.length === t.length && e.every((e, n) => e === t[n]);
}

function isLegacyHvoySite(e) {
  if (getLoginHostname(e) !== bgSitesState.ja) return !1;
  try {
    let t = new URL(e.loginUrl),
      n = t.pathname.replace(/\/+$/, ``) || `/`;
    if (
      t.protocol !== `https:` ||
      t.hostname.toLowerCase() !== bgSitesState.ja ||
      t.port ||
      !new Set([`/`, `/login`, `/user/login`, `/console`, `/console/personal`, `/dashboard`]).has(n)
    )
      return !1;
  } catch {
    return !1;
  }
  let t = e.checkin;
  if (
    !t ||
    t.method !== `auto` ||
    !Object.keys(t).every((e) => [`method`, `url`, `apiUrl`].includes(e)) ||
    (t.url && !matchesSitePath(e, t.url, `/`) && !matchesSitePath(e, t.url, `/console/personal`)) ||
    (t.apiUrl && !matchesSitePath(e, t.apiUrl, `/api/user/checkin`))
  )
    return !1;
  let n = e.adapter;
  return !(
    (n?.family && n.family !== bgSitesState.d.NEW_API) ||
    (n?.siteType && n.siteType !== bgSitesState.u.NEW_API) ||
    (n?.checkinPath && !matchesSitePath(e, n.checkinPath, `/console/personal`)) ||
    (n?.quotaPerUnit != null && n.quotaPerUnit !== 5e5) ||
    (n?.checkin?.pathPatterns &&
      !equalStringLists(n.checkin.pathPatterns, [`/console/personal*`, `/dashboard*`])) ||
    (n?.checkin?.titleWords &&
      !equalStringLists(n.checkin.titleWords, [`每日签到`, `daily check-in`]))
  );
}

function applyHvoyTemplate(e) {
  let t = bgSitesState.re,
    r = t.adapter,
    i = (() => {
      try {
        let t = new URL(e.loginUrl),
          n = t.pathname.replace(/\/+$/, ``) || `/`;
        return new Set([
          `/`,
          `/login`,
          `/user/login`,
          `/console`,
          `/console/personal`,
          `/dashboard`,
        ]).has(n)
          ? ((t.pathname = `/`), (t.search = ``), (t.hash = ``), t.href)
          : e.loginUrl;
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: i,
    pointerMode: e.pointerMode ?? t.pointerMode,
    preLoginClickSelector: e.preLoginClickSelector ?? t.preLoginClickSelector,
    loginMethod:
      e.loginMethod === `auto`
        ? (t.loginMethod ?? `form`)
        : e.loginMethod || t.loginMethod || `form`,
    selectors: { ...t.selectors, ...e.selectors },
    closeModalSelectors: e.closeModalSelectors?.length
      ? [...e.closeModalSelectors]
      : [...t.closeModalSelectors],
    adapter: {
      ...e.adapter,
      siteType: r.siteType,
      family: r.family,
      quotaPerUnit: r.quotaPerUnit,
    },
  };
}

function isVsllmLegacySite(e) {
  if (getLoginHostname(e) !== `vsllm.com`) return !1;
  let t = e.checkin;
  return (
    !t ||
    !(
      t.method !== `auto` ||
      !Object.keys(t).every((e) => [`method`, `url`, `apiUrl`].includes(e)) ||
      (t.url && !matchesSitePath(e, t.url, `/console/personal`)) ||
      (t.apiUrl && !matchesSitePath(e, t.apiUrl, `/api/user/checkin`))
    )
  );
}

function applyVsllmTemplate(e) {
  let t = bgSitesState.te,
    n = t.adapter,
    r = (() => {
      try {
        let t = new URL(e.loginUrl),
          n = t.pathname.replace(/\/+$/, ``);
        return new Set([``, `/login`, `/console`, `/console/personal`, `/console/topup`]).has(n)
          ? ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), t.href)
          : e.loginUrl;
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: r,
    pointerMode: e.pointerMode ?? t.pointerMode,
    loginMethod: e.loginMethod || t.loginMethod || `auto`,
    selectors: { ...t.selectors, ...e.selectors },
    closeModalSelectors: e.closeModalSelectors?.length
      ? [...e.closeModalSelectors]
      : [...t.closeModalSelectors],
    adapter: {
      ...e.adapter,
      siteType: n.siteType,
      family: n.family,
      quotaPerUnit: e.adapter?.quotaPerUnit ?? n.quotaPerUnit,
    },
  };
}

function isLegacyLeileiSite(e) {
  if (getLoginHostname(e) !== bgSitesState.La) return !1;
  try {
    let t = new URL(e.loginUrl);
    if (t.protocol !== `https:` || t.hostname.toLowerCase() !== bgSitesState.La || t.port)
      return !1;
    let n = t.pathname.replace(/\/+$/, ``) || `/`;
    if (!new Set([`/`, `/login`, `/sign-in`, `/profile`, `/console`, `/console/personal`]).has(n))
      return !1;
  } catch {
    return !1;
  }
  let t = e.checkin;
  if (
    t?.method === `workflow` ||
    (t && t.method !== `auto` && t.method !== `button`) ||
    (t?.method === `button` &&
      (!matchesSitePath(e, t.url, `/profile`) ||
        t.buttonSelector !== `button >> text=立即签到, button >> text=签到` ||
        t.alreadySelector !== `button >> text=已签到` ||
        (t.successText && !equalStringLists(t.successText, [`签到成功`, `今天 +`])) ||
        (t.alreadyText && !equalStringLists(t.alreadyText, [`已签到`, `今日已签到`])) ||
        !Object.keys(t).every((e) =>
          [
            `method`,
            `url`,
            `buttonSelector`,
            `alreadySelector`,
            `successText`,
            `alreadyText`,
          ].includes(e),
        ))) ||
    (t?.method === `auto` &&
      (!Object.keys(t).every((e) => [`method`, `url`, `apiUrl`].includes(e)) ||
        (t.url &&
          !matchesSitePath(e, t.url, `/profile`) &&
          !matchesSitePath(e, t.url, `/console/personal`)) ||
        (t.apiUrl && !matchesSitePath(e, t.apiUrl, `/api/user/checkin`))))
  )
    return !1;
  let n = e.adapter;
  return !(
    (n?.family && n.family !== bgSitesState.d.NEW_API) ||
    (n?.siteType && n.siteType !== bgSitesState.u.NEW_API) ||
    (n?.checkinPath &&
      !matchesSitePath(e, n.checkinPath, `/profile`) &&
      !matchesSitePath(e, n.checkinPath, `/console/personal`)) ||
    (n?.checkin?.pathPatterns &&
      !equalStringLists(n.checkin.pathPatterns, [`/profile*`]) &&
      !equalStringLists(n.checkin.pathPatterns, [`/profile*`, `/lottery*`]) &&
      !equalStringLists(n.checkin.pathPatterns, [`/console/personal*`])) ||
    (n?.checkin?.titleWords &&
      !equalStringLists(n.checkin.titleWords, [`每日签到`]) &&
      !equalStringLists(n.checkin.titleWords, [`每日签到`, `浮梦引光`, `抽奖`]) &&
      !equalStringLists(n.checkin.titleWords, [`每日签到`, `daily check-in`]))
  );
}

function applyLeileiTemplate(e) {
  let t = bgSitesState.A,
    n = t.adapter,
    i = (() => {
      try {
        let t = new URL(e.loginUrl);
        return ((t.pathname = `/sign-in`), (t.search = ``), (t.hash = ``), t.href);
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: i,
    pointerMode: e.pointerMode ?? t.pointerMode,
    loginMethod: e.loginMethod || t.loginMethod || `auto`,
    selectors: { ...t.selectors, ...e.selectors },
    successIndicator: e.successIndicator || t.successIndicator,
    closeModalSelectors: e.closeModalSelectors?.length
      ? [...e.closeModalSelectors]
      : [...t.closeModalSelectors],
    adapter: {
      ...e.adapter,
      siteType: n.siteType,
      family: n.family,
      quotaPerUnit: e.adapter?.quotaPerUnit ?? n.quotaPerUnit,
    },
    ...(t.authBootstrap ? { authBootstrap: { ...t.authBootstrap } } : {}),
  };
}

function needsLeileiWorkflowMigration(e) {
  if (
    getLoginHostname(e) !== bgSitesState.La ||
    e.checkin?.method !== `workflow` ||
    !(e.checkin.workflow?.steps ?? []).some((e) => e.type === `leilei-daily`)
  )
    return !1;
  let t = e.adapter?.checkinPath,
    n = e.adapter?.checkin?.pathPatterns ?? [];
  return t === `/profile` || !n.some((e) => e.startsWith(`/lottery`));
}

function needsLeileiAuthBootstrap(e) {
  return getLoginHostname(e) !== bgSitesState.La || e.checkin?.method !== `workflow`
    ? !1
    : !e.authBootstrap?.endpoint;
}

function applyLeileiAuthBootstrap(e) {
  let t = bgSitesState.A.authBootstrap;
  return t ? { ...e, authBootstrap: { ...t } } : e;
}

function applyLeileiAdapter(e) {
  let t = bgSitesState.A.adapter;
  return {
    ...e,
    adapter: {
      ...e.adapter,
      siteType: e.adapter?.siteType ?? t.siteType,
      family: e.adapter?.family ?? t.family,
      quotaPerUnit: e.adapter?.quotaPerUnit ?? t.quotaPerUnit,
    },
  };
}

function isLegacy100xLabsSite(e) {
  if (getLoginHostname(e) !== `sub.100xlabs.space`) return !1;
  let t = e.checkin;
  if (!t) return !0;
  if (isLearnedLoginCheckin(e)) return !1;
  if (t.method === `none`)
    return (
      Object.keys(t).every((e) => [`method`, `url`].includes(e)) &&
      (!t.url ||
        matchesSitePath(e, t.url, `/check-in`) ||
        matchesSitePath(e, t.url, `/console/personal`))
    );
  if (t.method !== `auto` || !Object.keys(t).every((e) => [`method`, `url`, `apiUrl`].includes(e)))
    return !1;
  let n = matchesSitePath(e, t.url, `/check-in`) && !t.apiUrl,
    r =
      matchesSitePath(e, t.url, `/console/personal`) &&
      matchesSitePath(e, t.apiUrl, `/api/user/checkin`);
  return n || r;
}

function apply100xLabsTemplate(e) {
  let t = bgSitesState.y,
    n = t.checkin,
    r = t.adapter,
    i = (() => {
      try {
        let t = new URL(e.loginUrl),
          n = t.pathname.replace(/\/+$/, ``);
        return [``, `/check-in`, `/dashboard`, `/console/personal`].includes(n)
          ? ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), t.href)
          : e.loginUrl;
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: i,
    loginMethod: e.loginMethod || t.loginMethod || `form`,
    selectors: { ...t.selectors, ...e.selectors },
    closeModalSelectors: e.closeModalSelectors?.length
      ? [...e.closeModalSelectors]
      : [...t.closeModalSelectors],
    ...(t.tokenConfig || e.tokenConfig
      ? { tokenConfig: { ...t.tokenConfig, ...e.tokenConfig } }
      : {}),
    checkin: {
      ...n,
      successText: [...(n.successText ?? [])],
      alreadyText: [...(n.alreadyText ?? [])],
    },
    adapter: {
      ...e.adapter,
      ...r,
      checkin: {
        ...r.checkin,
        pathPatterns: [...(r.checkin?.pathPatterns ?? [])],
        titleWords: [...(r.checkin?.titleWords ?? [])],
      },
    },
  };
}

function isKnownLegacyHost(e) {
  return bgSitesState.Ga.has(getLoginHostname(e));
}

function applyLegacyNewApiTemplate(e) {
  let t = bgSitesState.D,
    i = (() => {
      try {
        let t = new URL(e.loginUrl),
          n = t.pathname.replace(/\/+$/, ``);
        return new Set([
          ``,
          `/login`,
          `/profile`,
          `/console`,
          `/console/personal`,
          `/keys`,
          `/wallet`,
        ]).has(n)
          ? ((t.pathname = `/sign-in`), (t.search = ``), (t.hash = ``), t.href)
          : e.loginUrl;
      } catch {
        return e.loginUrl;
      }
    })(),
    o = t.adapter,
    s = e.selectors.submit === `button[type="submit"]`,
    c = e.successIndicator === `a[href="/console/token"], a[href="/console/topup"]`;
  return {
    ...e,
    loginUrl: i,
    pointerMode: e.pointerMode ?? t.pointerMode,
    loginMethod: e.loginMethod || t.loginMethod || `auto`,
    selectors: { ...t.selectors, ...e.selectors, ...(s ? { submit: t.selectors.submit } : {}) },
    successIndicator: !e.successIndicator || c ? t.successIndicator : e.successIndicator,
    adapter: {
      ...e.adapter,
      siteType: bgSitesState.u.NEW_API,
      family: bgSitesState.d.NEW_API,
      quotaPerUnit: e.adapter?.quotaPerUnit ?? o.quotaPerUnit,
    },
  };
}

function isLegacyShengqainbangSite(e) {
  if (getLoginHostname(e) !== `k40.shengqainbang.cn`) return !1;
  let t = e.checkin;
  if (!t) return !0;
  if (isLearnedLoginCheckin(e)) return !1;
  if (
    t.method === `none` ||
    (t.method === `button` &&
      matchesSitePath(e, t.url, `/profile`) &&
      t.buttonSelector ===
        `button >> text=立即签到, button >> text=立即簽到, button >> text=Check in now` &&
      t.alreadySelector ===
        `button >> text=已签到, button >> text=已簽到, button >> text=Checked in` &&
      equalStringLists(t.successText, [`签到成功`, `簽到成功`, `Check-in successful`]) &&
      equalStringLists(t.alreadyText, [
        `已签到`,
        `今日已签到`,
        `已簽到`,
        `今日已簽到`,
        `Checked in`,
      ]) &&
      Object.keys(t).every((e) =>
        [
          `method`,
          `url`,
          `buttonSelector`,
          `alreadySelector`,
          `successText`,
          `alreadyText`,
        ].includes(e),
      ) &&
      e.adapter?.family === bgSitesState.d.NEW_API &&
      e.adapter?.checkinPath === `/profile` &&
      e.adapter?.quotaPerUnit === 5e5)
  )
    return !0;
  if (t.method !== `auto`) return !1;
  let n =
      matchesSitePath(e, t.url, `/console/personal`) &&
      matchesSitePath(e, t.apiUrl, `/api/user/checkin`) &&
      Object.keys(t).every((e) => [`method`, `url`, `apiUrl`].includes(e)),
    r =
      matchesSitePath(e, t.url, `/check-in`) &&
      Object.keys(t).every((e) => [`method`, `url`].includes(e));
  return n || r;
}

function applyShengqainbangTemplate(e) {
  let t = bgSitesState.y.checkin,
    n = bgSitesState.y.adapter,
    r = (() => {
      try {
        let t = new URL(e.loginUrl);
        return ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), t.href);
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: r,
    selectors: { ...e.selectors, ...bgSitesState.y.selectors },
    loginMethod: bgSitesState.y.loginMethod || `form`,
    ...(bgSitesState.y.tokenConfig || e.tokenConfig
      ? { tokenConfig: { ...e.tokenConfig, ...bgSitesState.y.tokenConfig } }
      : {}),
    checkin: {
      ...t,
      successText: [...(t.successText ?? [])],
      alreadyText: [...(t.alreadyText ?? [])],
    },
    adapter: {
      ...e.adapter,
      ...n,
      checkin: {
        ...e.adapter?.checkin,
        ...n.checkin,
        pathPatterns: [...(n.checkin?.pathPatterns ?? [])],
        titleWords: [...(n.checkin?.titleWords ?? [])],
      },
    },
  };
}

function isLegacyDenxioSite(e) {
  if (getLoginHostname(e) !== `api.denxio.top`) return !1;
  let t = e.checkin;
  return isLearnedLoginCheckin(e)
    ? !1
    : !t || t.method === `none`
      ? !0
      : t.method !== `auto` ||
          t.buttonSelector ||
          t.alreadySelector ||
          t.successSelector ||
          t.claimConfirmSelector ||
          t.workflow ||
          t.claimEntrySelector ||
          t.logoutSelector ||
          (t.apiUrl && !matchesSitePath(e, t.apiUrl, `/api/user/checkin`))
        ? !1
        : !t.url ||
          matchesSitePath(e, t.url, `/check-in`) ||
          matchesSitePath(e, t.url, `/console/personal`) ||
          matchesSitePath(e, t.url, `/checkin`);
}

function applyDenxioTemplate(e) {
  let n = bgSitesState.S.adapter,
    r = (() => {
      try {
        let t = new URL(e.loginUrl);
        return ((t.pathname = `/login`), (t.search = ``), (t.hash = ``), t.href);
      } catch {
        return e.loginUrl;
      }
    })();
  return {
    ...e,
    loginUrl: r,
    selectors: { ...bgSitesState.S.selectors, ...e.selectors },
    loginMethod: e.loginMethod || bgSitesState.S.loginMethod || `form`,
    ...(bgSitesState.S.tokenConfig || e.tokenConfig
      ? { tokenConfig: { ...bgSitesState.S.tokenConfig, ...e.tokenConfig } }
      : {}),
    adapter: {
      ...e.adapter,
      ...n,
    },
  };
}

function isLegacyTabitokenSite(e) {
  if (getLoginHostname(e) !== `tabitoken.com`) return !1;
  let t = e.checkin,
    n =
      !t ||
      (t.method === `auto` &&
        (!t.url || t.url === `/console/personal`) &&
        !t.buttonSelector &&
        !t.alreadySelector &&
        !t.successSelector &&
        Object.keys(t).every((e) => [`method`, `url`].includes(e))),
    r =
      t?.method === `button` &&
      matchesSitePath(e, t.url, `/profile`) &&
      t.buttonSelector === `button >> text=立即签到, button >> text=签到` &&
      t.alreadySelector === `button >> text=已签到` &&
      !t.entry;
  return n || r;
}

function selectChangedSite(e, t) {
  return JSON.stringify(e) === JSON.stringify(t) ? e : t;
}

function enableLearnedWorkflowReplay(e) {
  let t = e.checkin,
    n = t?.workflow;
  return !t ||
    t.method !== `auto` ||
    t.workflowReplayDisabled === !0 ||
    !n ||
    typeof n.identityPath != `string` ||
    !n.identityPath.trim() ||
    siteCheckinRules.workflowErrors(e, n).length > 0
    ? e
    : { ...e, checkin: { ...t, method: `workflow` } };
}

function migrateSuccessIndicator(e) {
  return e.successIndicator === bgSitesState.io ? { ...e, successIndicator: bgSitesState.ao } : e;
}

function removeStaleCheckinWorkflow(e) {
  let t = e.checkin;
  if (
    !t ||
    t.method === `workflow` ||
    (t.method === `none` &&
      t.learnedLoginAsCheckin === !0 &&
      t.workflowReplayDisabled !== !0 &&
      Array.isArray(t.workflow?.steps) &&
      t.workflow.steps.length === 0)
  )
    return e;
  if (t.workflow === void 0 && t.workflowReplayDisabled === void 0) return e;
  let { workflow, workflowReplayDisabled, ...n } = t;
  return { ...e, checkin: n };
}

function normalizeConfig(site) {
  let migratedSite = enableLearnedWorkflowReplay(
    migrateSuccessIndicator(migrateLinuxSbLogin(site)),
  );
  const currentCheckin = migratedSite.checkin;
  if (needsLeileiWorkflowMigration(migratedSite)) migratedSite = applyLeileiAdapter(migratedSite);
  if (needsLeileiAuthBootstrap(migratedSite)) migratedSite = applyLeileiAuthBootstrap(migratedSite);
  if (isLegacyHvoySite(migratedSite)) migratedSite = applyHvoyTemplate(migratedSite);
  else if (isVsllmLegacySite(migratedSite)) migratedSite = applyVsllmTemplate(migratedSite);
  else if (isLegacyLeileiSite(migratedSite)) migratedSite = applyLeileiTemplate(migratedSite);
  else if (isLegacy100xLabsSite(migratedSite)) migratedSite = apply100xLabsTemplate(migratedSite);
  else if (isKnownLegacyHost(migratedSite)) migratedSite = applyLegacyNewApiTemplate(migratedSite);
  else if (needsLinuxSbUpgrade(migratedSite))
    migratedSite = applyLinuxSbDefaultTemplate(migratedSite);
  else if (isLegacyDenxioSite(migratedSite)) migratedSite = applyDenxioTemplate(migratedSite);
  else if (isLegacyShengqainbangSite(migratedSite))
    migratedSite = applyShengqainbangTemplate(migratedSite);
  else if (isLegacyTabitokenSite(migratedSite)) migratedSite = applyTabitokenTemplate(migratedSite);
  else
    migratedSite = migrateLegacyCheckin(
      migratedSite,
      getLoginHostname(migratedSite),
      bgSitesState.routerTemplates,
    );
  if (site.checkinConfigured === true)
    migratedSite = clearSiteAdapterCheckin({ ...migratedSite, checkin: currentCheckin });
  return selectChangedSite(site, removeStaleCheckinWorkflow(migratedSite));
}

function normalizeSiteList(e) {
  return e.map(normalizeConfig);
}

function applyTabitokenTemplate(e) {
  let a = (() => {
    try {
      let t = new URL(e.loginUrl);
      return t.pathname.replace(/\/+$/, ``) === `/login`
        ? ((t.pathname = `/sign-in`), (t.search = ``), (t.hash = ``), t.href)
        : e.loginUrl;
    } catch {
      return e.loginUrl;
    }
  })();
  return {
    ...e,
    loginUrl: a,
    loginMethod: e.loginMethod || `auto`,
    pointerMode: e.pointerMode ?? `trusted`,
    successIndicator: e.successIndicator ?? bgSitesState.O.successIndicator,
    adapter: {
      ...e.adapter,
      siteType: bgSitesState.u.NEW_API,
      family: bgSitesState.d.NEW_API,
      quotaPerUnit: e.adapter?.quotaPerUnit ?? 5e5,
    },
  };
}

function siteListsDiffer(e, t) {
  return e.length !== t.length || e.some((e, n) => e !== t[n]);
}

function filterRemovedBuiltinSites(e, t) {
  let n = new Set(t.map((e) => e.siteId));
  return e.filter((e) => !n.has(e));
}

async function migrateSharedChatSites(e, n) {
  let i = e.filter(isSharedChatSite);
  if (!(i.length > 0 || n.some((e) => e.siteId === `real-sharedchat`)))
    return { userSites: e, accounts: n };
  let a = bgSitesState.j.find((e) => e.id === bgSitesState.va);
  if (!a) return { userSites: e, accounts: n };
  let o = e.find((e) => e.id === bgSitesState.va),
    s = new Set([
      ...(a.checkin?.claimUsedTexts ?? []),
      ...(o?.checkin?.claimUsedTexts ?? []),
      ...i.flatMap((e) => e.checkin?.claimUsedTexts ?? []),
    ]),
    c = {
      ...(o ?? a),
      id: bgSitesState.va,
      builtin: !0,
      checkin: { method: `claim`, ...(o ?? a).checkin, claimUsedTexts: [...s] },
    },
    l = e.filter((e) => !isSharedChatSite(e) && e.id !== bgSitesState.va).concat(c),
    u = new Set(i.map((e) => e.id).concat(`real-sharedchat`)),
    d = n.map((e) => (u.has(e.siteId) ? { ...e, siteId: bgSitesState.va } : e));
  return (
    await bgPlatformState.t.setMany({
      [bgPlatformState.r.sites]: l,
      [bgPlatformState.r.accounts]: d,
    }),
    { userSites: l, accounts: d }
  );
}

async function migrateRetiredBuiltinSites(e, n) {
  let i = new Set(bgSitesState.j.map((e) => e.id)),
    a = e.filter((e) => e.id.startsWith(`builtin-`) && e.builtin !== !1 && !i.has(e.id));
  if (a.length === 0) return { userSites: e, accounts: n };
  let o = new Set(a.map((e) => e.id)),
    s = new Set(n.map((e) => e.siteId)),
    c = e.flatMap((e) => (o.has(e.id) ? (s.has(e.id) ? [{ ...e, builtin: !1 }] : []) : [e]));
  return (await bgPlatformState.t.set(bgPlatformState.r.sites, c), { userSites: c, accounts: n });
}

function getConfig(e, t) {
  let n = bgSitesState.j.find((t) => t.id === e),
    r = t.find((t) => t.id === e),
    i = n ? mergeBuiltinSite(n, r) : r;
  return i ? normalizeConfig(i) : void 0;
}

function loginProbeUrl(value) {
  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      (url.protocol !== `https:` &&
        !(url.protocol === `http:` && [`localhost`, `127.0.0.1`, `[::1]`].includes(url.hostname)))
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

function loginProbePageUrl(value) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return ``;
  }
}

export function sanitizeLoginEntry(value) {
  if (!value || typeof value !== `object` || Array.isArray(value)) return null;
  const methods = [`form`, `github`, `oauth`, `passkey`, `manual`];
  if (!methods.includes(value.method)) return null;
  function text(field, maxLength) {
    const item = value[field];
    return typeof item === `string` &&
      item.trim() &&
      item.trim().length <= maxLength &&
      !/[\u0000-\u001f\u007f]/.test(item)
      ? item.trim()
      : ``;
  }
  const key = text(`key`, 160),
    label = text(`label`, 120),
    provider = text(`provider`, 80),
    matchText = text(`matchText`, 240);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(key) || !label) return null;
  const entry = { key, method: value.method, label };
  if (provider) entry.provider = provider;
  if (matchText) entry.matchText = matchText;
  if (typeof value.hrefPath === `string`) {
    const path = value.hrefPath.trim().split(/[?#]/, 1)[0];
    if (
      path.startsWith(`/`) &&
      !path.startsWith(`//`) &&
      path.length <= 1024 &&
      !/[\\\u0000-\u0020\u007f]/.test(path)
    )
      entry.hrefPath = path;
  }
  return entry;
}

function loginProbeEntries(value) {
  const keys = new Set();
  return (Array.isArray(value) ? value : [])
    .slice(0, 64)
    .map(sanitizeLoginEntry)
    .filter((entry) => entry && !keys.has(entry.key) && keys.add(entry.key));
}

function loginProbeResult(siteId, status, methods = [], evidence = [], pageUrl = ``, entries = []) {
  return {
    siteId,
    status,
    methods,
    entries,
    evidence,
    pageUrl: loginProbePageUrl(pageUrl),
    checkedAt: Date.now(),
  };
}

async function loginDiscoveryUrlKey(loginUrl) {
  const digest = await crypto.subtle.digest(`SHA-256`, new TextEncoder().encode(loginUrl));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, `0`)).join(``);
}

function readSavedLoginDiscovery(site, urlKey) {
  const saved = site.loginDiscovery;
  if (
    !saved ||
    saved.version !== 1 ||
    saved.result?.siteId !== site.id ||
    !/^[a-f0-9]{64}$/.test(saved.urlKey) ||
    !Number.isFinite(saved.result.checkedAt) ||
    saved.result.checkedAt <= 0
  )
    return null;
  if (saved.urlKey !== urlKey)
    return {
      ...loginProbeResult(
        site.id,
        `outdated`,
        [],
        [`本站登录地址已修改，请点击「更新登录方式」重新读取；不会自动打开网页`],
      ),
      checkedAt: saved.result.checkedAt,
      source: `saved`,
      persisted: !0,
    };
  const statuses = [`detected`, `multiple`, `unknown`, `already-logged-in`, `unavailable`];
  if (!statuses.includes(saved.result.status)) return null;
  const entries = loginProbeEntries(saved.result.entries),
    methods = [
      ...new Set([
        ...(Array.isArray(saved.result.methods) ? saved.result.methods : []),
        ...entries.map((entry) => entry.method),
      ]),
    ].filter((method) => [`form`, `github`, `oauth`, `passkey`, `manual`].includes(method)),
    evidence = (Array.isArray(saved.result.evidence) ? saved.result.evidence : [])
      .filter((line) => typeof line === `string`)
      .slice(0, 8)
      .map((line) => line.slice(0, 240)),
    status = methods.length
      ? methods.length > 1 || entries.length > 1
        ? `multiple`
        : `detected`
      : [`detected`, `multiple`].includes(saved.result.status)
        ? `unknown`
        : saved.result.status;
  return {
    ...loginProbeResult(site.id, status, methods, evidence, saved.result.pageUrl, entries),
    checkedAt: saved.result.checkedAt,
    source: `saved`,
    persisted: !0,
    ...(typeof saved.lastUpdateError === `string` && saved.lastUpdateError
      ? { updateError: saved.lastUpdateError.slice(0, 240) }
      : {}),
  };
}

async function saveLoginDiscovery(siteId, loginUrl, urlKey, result) {
  return bgPlatformState.withAppDataLock(async () => {
    const sites = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
      removed = await bgPlatformState.t.get(bgPlatformState.r.removedBuiltinSiteIds, []),
      latest = getConfig(siteId, sites);
    if (!latest || removed.includes(siteId))
      return {
        ...loginProbeResult(siteId, `unavailable`, [], [`本站已删除，未保存旧页面结果`]),
        persisted: !1,
      };
    if (loginProbeUrl(latest.loginUrl)?.href !== loginUrl)
      return {
        ...loginProbeResult(
          siteId,
          `outdated`,
          [],
          [`本站登录地址已变更，请点击「更新登录方式」重新读取`],
        ),
        persisted: !1,
      };
    const previous = readSavedLoginDiscovery(latest, urlKey),
      keepPrevious = previous?.methods.length && !result.methods.length,
      updateError = keepPrevious
        ? `更新未成功，继续使用已保存的登录方式：${result.evidence[0] || `本次未识别出可用入口`}`
        : void 0,
      savedResult = keepPrevious ? previous : result,
      loginDiscovery = {
        version: 1,
        urlKey,
        result: {
          siteId,
          status: savedResult.status,
          methods: [...savedResult.methods],
          entries: loginProbeEntries(savedResult.entries),
          evidence: [...savedResult.evidence],
          pageUrl: loginProbePageUrl(savedResult.pageUrl),
          checkedAt: savedResult.checkedAt,
        },
        ...(updateError ? { lastUpdateError: updateError, lastUpdateAttemptAt: Date.now() } : {}),
      },
      index = sites.findIndex((site) => site.id === siteId),
      updatedSites = [...sites];
    if (index >= 0) updatedSites[index] = { ...sites[index], loginDiscovery };
    else updatedSites.push({ ...latest, loginDiscovery });
    await bgPlatformState.t.set(bgPlatformState.r.sites, updatedSites);
    bgPlatformState.notifyStatusChanged();
    return {
      ...readSavedLoginDiscovery({ ...latest, loginDiscovery }, urlKey),
      source: keepPrevious ? `saved` : `page`,
    };
  });
}

function loginProbeGithubPage(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === `https:` &&
      url.hostname === `github.com` &&
      !url.port &&
      /^\/(?:login|sessions)(?:\/|$)/i.test(url.pathname)
    );
  } catch {
    return !1;
  }
}

async function loginProbeBounded(operation, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw Error(`登录页识别已超时`);
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error(`登录页识别已超时`)), remaining);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function runLoginPageProbe(site, loginUrl, deadline) {
  let ownedTabId,
    finished = !1,
    waitingForPage = false,
    lastMethodsSignature,
    last = loginProbeResult(
      site.id,
      `unknown`,
      [],
      [`登录页尚未显示可识别的登录入口`],
      loginUrl.href,
    );
  async function bounded(operation) {
    return loginProbeBounded(operation, deadline);
  }
  function startReadingControls() {
    waitingForPage = false;
    deadline = Date.now() + loginPageProbeTimeout;
  }
  function loadingTimeout() {
    return loginProbeResult(
      site.id,
      `unavailable`,
      [],
      [`登录页加载超时，未能读取登录入口`],
      loginUrl.href,
    );
  }
  async function closeOwnedTab() {
    if (ownedTabId == null) return;
    const tabId = ownedTabId;
    ownedTabId = void 0;
    const closing = Promise.resolve()
      .then(() => chrome.tabs.remove(tabId))
      .catch(() => {});
    if (Date.now() < deadline) await bounded(() => closing).catch(() => {});
  }
  try {
    const tabs = await bounded(() => chrome.tabs.query({})),
      existing = tabs.find((tab) => {
        const url = loginProbeUrl(tab.url);
        return tab.id != null && url?.href === loginUrl.href;
      });
    let tabId = existing?.id;
    if (tabId == null) {
      const created = await bounded(() =>
        chrome.tabs.create({ url: loginUrl.href, active: !1 }).then((tab) => {
          ownedTabId = tab?.id;
          if (finished) void closeOwnedTab();
          return tab;
        }),
      );
      tabId = created?.id;
    }
    if (tabId == null)
      return loginProbeResult(site.id, `unavailable`, [], [`无法打开本站登录页`], loginUrl.href);
    waitingForPage = true;
    deadline = Date.now() + loginPageLoadTimeout;
    for (; Date.now() < deadline;) {
      let nextPollMs = 120;
      const tab = await bounded(() => chrome.tabs.get(tabId)),
        observedUrl = tab.url || tab.pendingUrl || ``;
      if (waitingForPage && tab.status === `complete`) startReadingControls();
      if (loginProbeGithubPage(observedUrl))
        return loginProbeResult(
          site.id,
          `detected`,
          [`github`],
          [`本站登录页进入了 GitHub 官方登录或授权页面`],
          observedUrl,
          [{ key: `github`, method: `github`, provider: `github`, label: `GitHub` }],
        );
      let observed;
      try {
        observed = new URL(observedUrl);
      } catch {}
      if (
        observed &&
        [`https:`, `http:`].includes(observed.protocol) &&
        observed.origin !== loginUrl.origin
      )
        return loginProbeResult(
          site.id,
          `unknown`,
          [],
          [`本站登录页跳转到了其他站点，尚未确认登录方式`],
          observedUrl,
        );
      if (observed?.origin === loginUrl.origin) {
        try {
          const response = await bounded(() =>
            chrome.tabs.sendMessage(
              tabId,
              {
                type: `READ_LOGIN_OPTIONS`,
                site: {
                  id: site.id,
                  loginUrl: loginUrl.href,
                  selectors: Object.fromEntries(
                    [`username`, `password`, `submit`]
                      .filter(
                        (key) =>
                          typeof site.selectors?.[key] === `string` &&
                          site.selectors[key].length <= 2048,
                      )
                      .map((key) => [key, site.selectors[key]]),
                  ),
                  ...(typeof site.successIndicator === `string` &&
                  site.successIndicator.length <= 2048
                    ? { successIndicator: site.successIndicator }
                    : {}),
                },
              },
              { frameId: 0 },
            ),
          );
          const options = response?.feature?.loginOptions;
          if (response?.ok && options && options.siteId === site.id) {
            if (waitingForPage) startReadingControls();
            const responseUrl = options.pageUrl || observedUrl;
            if (loginProbePageUrl(responseUrl) !== loginProbePageUrl(observedUrl)) {
              lastMethodsSignature = void 0;
              last = loginProbeResult(
                site.id,
                `unknown`,
                [],
                [`页面正在跳转，等待登录入口稳定后重新识别`],
                observedUrl,
              );
            } else {
              const entries = loginProbeEntries(options.entries),
                methods = [
                  ...new Set([
                    ...(Array.isArray(options.methods) ? options.methods : []),
                    ...entries.map((entry) => entry.method),
                  ]),
                ].filter((method) =>
                  [`form`, `github`, `oauth`, `passkey`, `manual`].includes(method),
                ),
                evidence = (Array.isArray(options.evidence) ? options.evidence : [])
                  .filter((line) => typeof line === `string`)
                  .slice(0, 8)
                  .map((line) => line.slice(0, 240));
              if (methods.length) {
                const signature = JSON.stringify([
                  loginProbePageUrl(responseUrl),
                  [...methods].sort(),
                  [...entries].sort((left, right) => left.key.localeCompare(right.key)),
                ]);
                if (signature === lastMethodsSignature)
                  return loginProbeResult(
                    site.id,
                    methods.length > 1 || entries.length > 1 ? `multiple` : `detected`,
                    methods,
                    evidence,
                    responseUrl,
                    entries,
                  );
                lastMethodsSignature = signature;
                nextPollMs = 200;
                last = loginProbeResult(
                  site.id,
                  `unknown`,
                  [],
                  [`登录入口正在加载，等待页面稳定后确认可用方式`],
                  responseUrl,
                );
              } else {
                lastMethodsSignature = void 0;
                if (options.status === `already-logged-in`)
                  return loginProbeResult(
                    site.id,
                    `already-logged-in`,
                    [],
                    evidence.length ? evidence : [`当前页面已经登录，未显示新的登录入口`],
                    responseUrl,
                  );
                if (options.status === `unavailable`)
                  return loginProbeResult(
                    site.id,
                    `unavailable`,
                    [],
                    evidence.length ? evidence : [`当前登录页无法读取`],
                    responseUrl,
                  );
                last = loginProbeResult(
                  site.id,
                  `unknown`,
                  [],
                  evidence.length ? evidence : [`登录页尚未显示可识别的登录入口`],
                  responseUrl,
                );
              }
            }
          } else lastMethodsSignature = void 0;
        } catch (error) {
          lastMethodsSignature = void 0;
          if (Date.now() >= deadline) throw error;
        }
      }
      const remaining = deadline - Date.now();
      if (remaining > 0)
        await new Promise((resolve) => setTimeout(resolve, Math.min(nextPollMs, remaining)));
    }
    return waitingForPage ? loadingTimeout() : last;
  } catch (error) {
    const timedOut = /超时/.test(error instanceof Error ? error.message : String(error));
    if (waitingForPage && timedOut) return loadingTimeout();
    return loginProbeResult(
      site.id,
      `unavailable`,
      [],
      [
        timedOut
          ? `登录页未能在 6 秒内完成识别，请确认页面可正常打开后重试`
          : `登录页已关闭或无法读取，请重新打开后重试`,
      ],
      last.pageUrl || loginUrl.href,
    );
  } finally {
    finished = !0;
    await closeOwnedTab();
  }
}

async function probeSiteLoginPage(siteId, force = !1, savedOnly = !1) {
  const deadline = Date.now() + loginPageProbeTimeout;
  let sites;
  try {
    sites = await loginProbeBounded(
      () => bgPlatformState.t.get(bgPlatformState.r.sites, []),
      deadline,
    );
  } catch {
    return loginProbeResult(siteId, `unavailable`, [], [`本站配置暂时无法读取，请重试`]);
  }
  const removed = await bgPlatformState.t.get(bgPlatformState.r.removedBuiltinSiteIds, []),
    site = removed.includes(siteId) ? null : getConfig(siteId, sites),
    loginUrl = loginProbeUrl(site?.loginUrl);
  if (!site || !loginUrl)
    return loginProbeResult(
      siteId,
      `unavailable`,
      [],
      [`站点不存在或登录页地址无效，请先检查本站地址`],
    );
  const urlKey = await loginDiscoveryUrlKey(loginUrl.href),
    saved = readSavedLoginDiscovery(site, urlKey);
  if (!force && saved) return structuredClone(saved);
  if (savedOnly && !force)
    return {
      ...loginProbeResult(
        siteId,
        `not-detected`,
        [],
        [`本站尚未保存登录方式，点击「更新登录方式」读取一次`],
      ),
      source: `none`,
      persisted: !1,
    };
  const key = JSON.stringify([site.id, urlKey]),
    pending = loginPageProbePending.get(key);
  if (pending) return structuredClone(await pending);
  const operation = runLoginPageProbe(site, loginUrl, deadline)
    .then(async (result) => {
      try {
        return await saveLoginDiscovery(siteId, loginUrl.href, urlKey, result);
      } catch {
        return {
          ...result,
          source: `page`,
          persisted: !1,
          updateError: `本次登录方式未能保存，请点击「更新登录方式」重试`,
        };
      }
    })
    .finally(() => {
      loginPageProbePending.delete(key);
    });
  loginPageProbePending.set(key, operation);
  return structuredClone(await operation);
}

export async function handleSitesMessage(e, i) {
  switch (e.type) {
    case `PROBE_LOGIN_PAGE`:
      return isExtensionPage(i)
        ? {
            ok: !0,
            feature: {
              loginOptions: await probeSiteLoginPage(
                String(e.siteId ?? ``),
                e.force === !0,
                e.savedOnly === !0,
              ),
            },
          }
        : { ok: !1, error: `仅扩展管理页可以识别本站登录方式` };
    case `PROBE_SITE`:
      return isExtensionPage(i)
        ? { ok: !0, feature: { probe: await detectSiteType(e.url) } }
        : { ok: !1, error: `仅扩展管理页可以探测站点` };
  }
}

export async function handleSitesMutation(e) {
  switch (e.action) {
    case `add-site`:
      return (await bgSitesState.store.addSite(e.input), { ok: !0 });
    case `add-sites`: {
      let n = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
        i = new Set([...n, ...bgSitesState.j].map((e) => e.loginUrl.trim()));
      return {
        ok: !0,
        added: await bgSitesState.store.addSites(e.inputs, i, e.preserveDuplicates),
      };
    }
    case `update-site`:
      return (await bgSitesState.store.updateSite(e.siteId, e.patch), { ok: !0 });
    case `move-site`:
      return (await bgSitesState.store.moveSite(e.siteId, e.direction, e.orderedIds), { ok: !0 });
  }
}

export const sitesStartup = {
  initializeSiteTemplates() {
    bgSitesState.u = {
      NEW_API: `new-api`,
      ONE_API: `one-api`,
      VELOERA: `veloera`,
      ONE_HUB: `one-hub`,
      DONE_HUB: `done-hub`,
      V_API: `v-api`,
      VO_API: `voapi`,
      VO_API_V2: `voapi-v2`,
      SUPER_API: `super-api`,
      RIX_API: `rix-api`,
      NEO_API: `neo-api`,
      SUB2API: `sub2api`,
      ANYROUTER: `anyrouter`,
      UNKNOWN: `unknown`,
    };
    bgSitesState.d = {
      NEW_API: `new-api`,
      SUB2API: `sub2api`,
      VO_API_V2: `voapi-v2`,
      UNSUPPORTED: `unsupported`,
    };
    bgSitesState.routerTemplates = createRouterTemplates({
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      username: siteCheckinRules.getPageSelectors().username,
      password: siteCheckinRules.getPageSelectors().password,
    });
    bgSitesState.m = {
      id: `kid1412`,
      label: `1412's API`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`napi.kid1412.qzz.io`], titleWords: [`1412's api`, `kid1412`] },
      preset: {
        pointerMode: `trusted`,
        loginMethod: `github`,
        oauthButtonSelector: `text=GitHub`,
        selectors: {
          username: `input[name="username"]`,
          password: `input[name="password"]`,
          submit: `button[type="submit"]`,
        },
        closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
        successIndicator: `a[href="/keys"], a[href="/wallet"]`,
        checkin: {
          method: `button`,
          url: `/profile`,
          buttonSelector: `button >> text=立即签到, button >> text=签到`,
          alreadySelector: `button >> text=已签到`,
          successText: [`签到成功`, `今天 +`],
          alreadyText: [`已签到`, `今日已签到`],
        },
        adapter: {
          siteType: bgSitesState.u.NEW_API,
          family: bgSitesState.d.NEW_API,
          checkinPath: `/profile`,
          checkin: { pathPatterns: [`/profile*`], titleWords: [`每日签到`] },
          quotaPerUnit: 5e5,
        },
      },
    };
    bgSitesState.h = {
      id: `sharedchat`,
      label: `SharedChat 权益领取`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`new.sharedchat.cc`], titleWords: [`sharedchat`, `chatai`] },
      preset: {
        pointerMode: `trusted`,
        loginMethod: `auto`,
        selectors: {
          username: `input[placeholder*="用户名"], input[placeholder*="邮箱"]`,
          password: `input[type="password"]`,
          submit: `button.submit-btn, button >> text=用户登录`,
        },
        closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
        successIndicator: `button.refresh-btn, button.invite-entry-button`,
        adapter: {
          siteType: bgSitesState.u.NEW_API,
          family: bgSitesState.d.NEW_API,
        },
      },
    };
    bgSitesState.g = {
      id: `monkeycode`,
      label: `MonkeyCode`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`monkeycode-ai.com`] },
      preset: {
        selectors: {
          username: siteCheckinRules.getPageSelectors().username.join(`, `),
          password: siteCheckinRules.getPageSelectors().password.join(`, `),
          submit: `button[type="submit"]`,
        },
        loginMethod: `auto`,
        closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
        adapter: {
          siteType: bgSitesState.u.NEW_API,
          family: bgSitesState.d.NEW_API,
          quotaPerUnit: 5e5,
        },
      },
    };
    bgSitesState._ = {
      id: `futurehub`,
      label: `Future Hub`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`api.futureppo.top`] },
      preset: {
        selectors: {
          username: siteCheckinRules.getPageSelectors().username.join(`, `),
          password: siteCheckinRules.getPageSelectors().password.join(`, `),
          submit: `button[type="submit"], button.semi-button-primary`,
        },
        loginMethod: `auto`,
        closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
        adapter: {
          siteType: bgSitesState.u.NEW_API,
          family: bgSitesState.d.NEW_API,
          quotaPerUnit: 5e5,
        },
      },
    };
    bgSitesState.y = {
      selectors: {
        username: `#email`,
        password: `#password`,
        submit: `button[type="submit"], .btn.btn-primary`,
      },
      loginMethod: `form`,
      tokenConfig: {
        storageKey: `auth_token`,
        headerName: `Authorization`,
        headerPrefix: `Bearer `,
        identityEndpoint: `/api/v1/auth/me`,
      },
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      checkin: {
        method: `button`,
        url: `/check-in`,
        buttonSelector: `button >> text=立即签到, button >> text=Check in`,
        alreadySelector: `button >> text=今日已签到, button >> text=Already checked in today`,
        successText: [`签到成功`, `Checked in — got`],
        alreadyText: [`今日已签到`, `今天已经签过了`, `Already checked in today`],
      },
      adapter: {
        siteType: bgSitesState.u.SUB2API,
        family: bgSitesState.d.SUB2API,
        checkinPath: `/check-in`,
        checkin: { pathPatterns: [`/check-in*`], titleWords: [`每日签到`, `daily check-in`] },
        quotaPerUnit: 1,
      },
    };
    bgSitesState.b = {
      id: `linxi`,
      label: `林夕`,
      siteType: bgSitesState.u.SUB2API,
      fingerprints: { hostnames: [`k40.shengqainbang.cn`], titleWords: [`林夕`] },
      preset: bgSitesState.y,
    };
    bgSitesState.x = {
      id: `baibei`,
      label: `百倍`,
      siteType: bgSitesState.u.SUB2API,
      fingerprints: { hostnames: [`sub.100xlabs.space`] },
      preset: bgSitesState.y,
    };
    bgSitesState.S = {
      selectors: {
        username: `input[type="email"], #email, input[name="email"]`,
        password: `#password, input[type="password"]`,
        submit: `button[type="submit"]`,
      },
      loginMethod: `form`,
      tokenConfig: {
        storageKey: `auth_token`,
        headerName: `Authorization`,
        headerPrefix: `Bearer `,
        identityEndpoint: `/api/v1/auth/me`,
      },
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      adapter: {
        siteType: bgSitesState.u.SUB2API,
        family: bgSitesState.d.SUB2API,
        quotaPerUnit: 1,
      },
    };
    bgSitesState.C = {
      id: `denxio`,
      label: `登仙公益站`,
      siteType: bgSitesState.u.SUB2API,
      fingerprints: {
        hostnames: [`api.denxio.top`],
        titleWords: [`登仙公益站`, `登仙`, `denxio`],
      },
      preset: bgSitesState.S,
    };
    bgSitesState.w = {
      pointerMode: `trusted`,
      loginMethod: `form`,
      selectors: {
        username: [
          `input[name="username"]`,
          `input[name="email"]`,
          `input[autocomplete="username"]`,
          `input[autocomplete="email"]`,
          `input[type="email"]`,
          `input[type="text"]`,
        ].join(`, `),
        password: `input[name="password"], input[autocomplete="current-password"], input[type="password"]`,
        submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
      },
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      adapter: {
        siteType: bgSitesState.u.UNKNOWN,
        family: bgSitesState.d.UNSUPPORTED,
      },
    };
    bgSitesState.T = {
      id: `linux-sb`,
      label: `Linux.SB`,
      siteType: bgSitesState.u.UNKNOWN,
      fingerprints: { hostnames: [`linux.sb`] },
      preset: bgSitesState.w,
    };
    bgSitesState.E = {
      id: `new-api-next`,
      label: `已识别 new-api 中转站（新版界面）`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: {
        hostnames: [
          `gy.leyanshi.me`,
          `kapibala.asia`,
          `nova.vcrauo.com`,
          `api.gemai.cc`,
          `seekai.cc`,
          `htai91.com`,
        ],
      },
      preset: {
        pointerMode: `trusted`,
        loginMethod: `auto`,
        selectors: {
          username: `input[name="username"]`,
          password: `input[name="password"]`,
          submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
        },
        closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
        successIndicator: `a[href="/keys"], a[href="/wallet"]`,
        adapter: {
          siteType: bgSitesState.u.NEW_API,
          family: bgSitesState.d.NEW_API,
          quotaPerUnit: 5e5,
        },
      },
    };
    bgSitesState.D = bgSitesState.E.preset;
    bgSitesState.O = {
      ...bgSitesState.E.preset,
      selectors: { ...bgSitesState.E.preset.selectors },
      closeModalSelectors: [...bgSitesState.E.preset.closeModalSelectors],
      oauthButtonSelector: `text=GitHub`,
      adapter: { ...bgSitesState.E.preset.adapter },
    };
    bgSitesState.k = {
      id: `tabiai`,
      label: `TaBiAI`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`tabitoken.com`], titleWords: [`tabiai`, `tabitoken`] },
      preset: bgSitesState.O,
    };
    bgSitesState.A = {
      pointerMode: `trusted`,
      loginMethod: `auto`,
      selectors: {
        username: `input[name="username"]`,
        password: `input[name="password"]`,
        submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
      },
      successIndicator: `a[href="/keys"], a[href="/wallet"], text=浮梦引光, a[href="/lottery"]`,
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      adapter: {
        siteType: bgSitesState.u.NEW_API,
        family: bgSitesState.d.NEW_API,
        quotaPerUnit: 5e5,
      },
      authBootstrap: { endpoint: `/api/user/auth/refresh` },
    };
    bgSitesState.ee = {
      id: `leilei`,
      label: `一梦五千年`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`fapi.leileihog.top`] },
      preset: bgSitesState.A,
    };
    bgSitesState.te = {
      selectors: {
        username: siteCheckinRules.getPageSelectors().username.join(`, `),
        password: siteCheckinRules.getPageSelectors().password.join(`, `),
        submit: `button[type="submit"], button.semi-button-primary`,
      },
      pointerMode: `trusted`,
      loginMethod: `auto`,
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      adapter: {
        siteType: bgSitesState.u.NEW_API,
        family: bgSitesState.d.NEW_API,
        quotaPerUnit: 5e5,
      },
    };
    bgSitesState.ne = {
      id: `vsllm`,
      label: `VSLLM`,
      siteType: bgSitesState.u.NEW_API,
      fingerprints: { hostnames: [`vsllm.com`] },
      preset: bgSitesState.te,
    };
    bgSitesState.re = {
      pointerMode: `trusted`,
      loginMethod: `form`,
      selectors: {
        username: `input[type="email"], input[name="email"], input[id="email"], input[autocomplete="email"], input[autocomplete="username"]`,
        password: `input[type="password"], input[name="password"], input[autocomplete="current-password"], #password`,
        submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
      },
      preLoginClickSelector: [
        `header a[href="/login"]`,
        `nav a[href="/login"]`,
        `a[href="/login"]`,
        `header button >> text=登录`,
        `nav button >> text=登录`,
        `header a >> text=登录`,
        `nav a >> text=登录`,
      ].join(`, `),
      closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
      adapter: {
        siteType: bgSitesState.u.UNKNOWN,
        family: bgSitesState.d.UNSUPPORTED,
        quotaPerUnit: 1,
      },
    };
    bgSitesState.ie = [
      bgSitesState.routerTemplates.agentRouter,
      bgSitesState.m,
      bgSitesState.h,
      bgSitesState.g,
      bgSitesState._,
      bgSitesState.routerTemplates.anyRouter,
      bgSitesState.b,
      bgSitesState.x,
      bgSitesState.C,
      bgSitesState.T,
      bgSitesState.k,
      bgSitesState.ee,
      bgSitesState.E,
      bgSitesState.ne,
      {
        id: `hvoy`,
        label: `Hvoy AI`,
        siteType: bgSitesState.u.UNKNOWN,
        fingerprints: { hostnames: [`www.hvoy.ai`] },
        preset: bgSitesState.re,
      },
      {
        id: `sub2api`,
        label: `Sub2API 系`,
        siteType: bgSitesState.u.SUB2API,
        fingerprints: {
          titleWords: [`sub2api`],
          selectors: [`#email + *, input#email`],
          endpoint: {
            path: `/api/v1/auth/me`,
            match: (e) => bgPlatformState.isObjectRecord(e) && typeof e.code == `string`,
          },
        },
        preset: {
          selectors: {
            username: `#email`,
            password: `#password`,
            submit: `button[type="submit"], .btn.btn-primary`,
          },
          loginMethod: `token`,
          tokenConfig: {
            storageKey: `auth_token`,
            headerName: `Authorization`,
            headerPrefix: `Bearer `,
            identityEndpoint: `/api/v1/auth/me`,
          },
          closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
          adapter: {
            siteType: bgSitesState.u.SUB2API,
            family: bgSitesState.d.SUB2API,
            quotaPerUnit: 1,
          },
        },
      },
      {
        id: `new-api`,
        label: `new-api / one-api 系`,
        siteType: bgSitesState.u.NEW_API,
        fingerprints: {
          titleWords: [`new-api`, `one-api`, `veloera`, `voapi`],
          selectors: [`.semi-modal-close`, `.semi-button`, `#username`],
          endpoint: {
            path: `/api/user/self`,
            match: (e) => bgPlatformState.isObjectRecord(e) && e.success === !1,
          },
        },
        preset: {
          selectors: {
            username: `#username`,
            password: `#password`,
            submit: `button[type="submit"]`,
          },
          loginMethod: `auto`,
          closeModalSelectors: siteCheckinRules.getPageSelectors().closeModal,
          successIndicator: `a[href="/console/token"], a[href="/console/topup"]`,
          adapter: {
            siteType: bgSitesState.u.NEW_API,
            family: bgSitesState.d.NEW_API,
            quotaPerUnit: 5e5,
          },
        },
      },
    ];
    bgSitesState.j = [];
    bgSitesState.le = new Set([`leilei-daily`]);
  },
  initializeSiteDefaults() {
    bgSitesState.zt = 6e3;
    bgSitesState.Bt = {
      siteType: bgSitesState.u.UNKNOWN,
      evidence: `未能识别站点系统，请手动确认选择器`,
    };
  },
  initializeSiteAdapters() {
    bgSitesState.rr = {
      'New-API-User': bgSitesState.u.NEW_API,
      'Veloera-User': bgSitesState.u.VELOERA,
      'X-Api-User': bgSitesState.u.V_API,
      'voapi-user': bgSitesState.u.VO_API,
      'User-id': bgSitesState.u.SUPER_API,
      'Rix-Api-User': bgSitesState.u.RIX_API,
      'neo-api-user': bgSitesState.u.NEO_API,
    };
    bgSitesState.ir = Object.keys(bgSitesState.rr);
    bgSitesState.ar = bgSitesState.ir;
    bgSitesState.sr = {
      [bgSitesState.d.NEW_API]: { checkinPath: `/console/personal` },
      [bgSitesState.d.SUB2API]: { checkinPath: `/check-in` },
      [bgSitesState.d.VO_API_V2]: {},
      [bgSitesState.d.UNSUPPORTED]: {},
    };
    bgSitesState.cr = new Set([
      bgSitesState.u.NEW_API,
      bgSitesState.u.ONE_API,
      bgSitesState.u.VELOERA,
      bgSitesState.u.ONE_HUB,
      bgSitesState.u.DONE_HUB,
      bgSitesState.u.V_API,
      bgSitesState.u.VO_API,
      bgSitesState.u.SUPER_API,
      bgSitesState.u.RIX_API,
      bgSitesState.u.NEO_API,
      bgSitesState.u.ANYROUTER,
    ]);
  },
  initializeSiteMigrations() {
    bgSitesState.va = `builtin-chatai-codex`;
    bgSitesState.ja = `www.hvoy.ai`;
    bgSitesState.La = `fapi.leileihog.top`;
    bgSitesState.Ga = new Set(
      (bgSitesState.E.fingerprints.hostnames ?? []).map((e) => e.toLowerCase()),
    );
    bgSitesState.io = `button.refresh-btn, button.invite-entry-button, button.el-button--primary.el-button--large`;
    bgSitesState.ao = `button.refresh-btn, button.invite-entry-button`;
  },
};

export function configureSiteServiceDependencies({ accounts, checkinRules, proxies }) {
  siteAccounts = accounts;
  siteCheckinRules = checkinRules;
  siteProxies = proxies;
}

export function initializeSiteStore({ loadSiteData, removeSites }) {
  Object.assign(bgSitesState.store, {
    loadSiteData,
    removeSites,
    async moveSite(e, n, i) {
      return bgPlatformState.withAppDataLock(async () => {
        let a = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
          o = bgSitesState.j.filter((e) => !a.some((t) => t.id === e.id)),
          s = [...a, ...o],
          c;
        if (i?.length) {
          let e = new Map();
          for (let [t, n] of i.entries()) e.has(n) || e.set(n, t);
          c = s
            .map((t, n) => ({ site: t, key: e.get(t.id) ?? i.length + n }))
            .sort((e, t) => e.key - t.key)
            .map(({ site: e }) => e);
        } else {
          c = s
            .map((e, t) => ({ ...e, sortOrder: e.sortOrder ?? t }))
            .sort((e, t) => e.sortOrder - t.sortOrder || e.name.localeCompare(t.name));
          let t = c.findIndex((t) => t.id === e),
            r = n === `up` ? t - 1 : t + 1;
          if (t < 0 || r < 0 || r >= c.length) return;
          [c[t], c[r]] = [c[r], c[t]];
        }
        await bgPlatformState.t.set(
          bgPlatformState.r.sites,
          c.map((e, t) => ({ ...e, sortOrder: t })),
        );
      });
    },
    addSite(input) {
      return bgPlatformState.withAppDataLock(async () => {
        const site = newSiteWithDefaults(input, bgSitesState.routerTemplates);
        siteCheckinRules.assertSiteConfig(site);
        let [n, i] = await Promise.all([
          bgPlatformState.t.get(bgPlatformState.r.sites, []),
          bgPlatformState.t.get(bgPlatformState.r.proxies, []),
        ]);
        (siteProxies.assertAssignableProxy(site.proxyId, siteProxies.assignableProxyIds(i)),
          await bgPlatformState.t.set(
            bgPlatformState.r.sites,
            n.concat({ ...site, id: bgPlatformState.createPrefixedId(`site`) }),
          ));
      });
    },
    addSites(inputs, n, i = !1) {
      return bgPlatformState.withAppDataLock(async () => {
        const sites = inputs.map((input) =>
          newSiteWithDefaults(input, bgSitesState.routerTemplates),
        );
        sites.forEach(siteCheckinRules.assertSiteConfig);
        let [a, o] = await Promise.all([
            bgPlatformState.t.get(bgPlatformState.r.sites, []),
            bgPlatformState.t.get(bgPlatformState.r.proxies, []),
          ]),
          s = siteProxies.assignableProxyIds(o),
          c = importLoginUrls(n, a);
        let l = [];
        for (let t of sites) {
          let e = t.loginUrl.trim();
          !e ||
            (!i && c.has(e)) ||
            (t.proxyId && !s.has(t.proxyId)) ||
            (c.add(e), l.push({ ...t, id: bgPlatformState.createPrefixedId(`site`) }));
        }
        return (
          l.length && (await bgPlatformState.t.set(bgPlatformState.r.sites, a.concat(l))),
          l.length
        );
      });
    },
    updateSite(siteId, patch) {
      return bgPlatformState.withAppDataLock(async () => {
        const normalizedPatch = siteLoginPatch(patch);
        const [savedSites, proxies] = await Promise.all([
          bgPlatformState.t.get(bgPlatformState.r.sites, []),
          bgPlatformState.t.get(bgPlatformState.r.proxies, []),
        ]);
        const builtinSite = bgSitesState.j.find((site) => site.id === siteId);
        const currentSite = savedSites.find((site) => site.id === siteId) ?? builtinSite;
        if (`proxyId` in normalizedPatch && normalizedPatch.proxyId !== currentSite?.proxyId)
          siteProxies.assertAssignableProxy(
            normalizedPatch.proxyId,
            siteProxies.assignableProxyIds(proxies),
          );
        const replaceCheckin = `checkin` in normalizedPatch;
        const applyPatch = (site) => {
          let updatedSite = {
            ...site,
            ...normalizedPatch,
            ...(builtinSite ? { builtin: true } : {}),
            ...(replaceCheckin ? { checkinConfigured: true } : {}),
          };
          if (replaceCheckin) updatedSite = clearSiteAdapterCheckin(updatedSite);
          siteCheckinRules.assertSiteConfig(updatedSite);
          return updatedSite;
        };
        let updatedExisting = false;
        const updatedSites = savedSites.map((site) => {
          if (site.id !== siteId) return site;
          updatedExisting = true;
          return applyPatch(site);
        });
        if (!updatedExisting && builtinSite) updatedSites.push(applyPatch(builtinSite));
        await bgPlatformState.t.set(bgPlatformState.r.sites, updatedSites);
      });
    },
  });
}

async function normalizeStoredData(userSites, accounts) {
  const migratedOwnership = await migrateSharedChatSites(userSites, accounts);
  const migratedBuiltinSites = await migrateRetiredBuiltinSites(
    migratedOwnership.userSites,
    migratedOwnership.accounts,
  );
  const normalizedSites = normalizeSiteList(migratedBuiltinSites.userSites);
  return {
    userSites: normalizedSites,
    accounts: migratedBuiltinSites.accounts,
    sitesChanged: siteListsDiffer(migratedBuiltinSites.userSites, normalizedSites),
  };
}

function reconcileRemovedBuiltinSites(removedSiteIds, accounts) {
  const removedBuiltinSiteIds = filterRemovedBuiltinSites(removedSiteIds, accounts);
  return {
    removedBuiltinSiteIds,
    removedSitesChanged: siteListsDiffer(removedSiteIds, removedBuiltinSiteIds),
  };
}

export const siteService = Object.freeze({
  normalizeStoredData,
  reconcileRemovedBuiltinSites,
  getBuiltinSites: () => bgSitesState.j,
  getSiteTypes: () => bgSitesState.u,
  getFamilies: () => bgSitesState.d,
  sanitizeLoginEntry,
  getAdapter: getAdapter,
  hasWorkflow: hasWorkflow,
  isLearnedLoginCheckin: isLearnedLoginCheckin,
  hasLearnedCheckin: hasLearnedCheckin,
  hasBuiltinWorkflowStep: hasBuiltinWorkflowStep,
  identityHeaders: identityHeaders,
  normalizeConfig: normalizeConfig,
  getCheckinPath: getCheckinPath,
  isNameOnlyProxy: isNameOnlyProxy,
  getIdentityHeaderNames: () => bgSitesState.ar,
  getTokenBootstrap: getTokenBootstrap,
  list: async () => {
    const { userSites, removedBuiltinSiteIds } = await bgSitesState.store.loadSiteData();
    const removed = new Set(removedBuiltinSiteIds);
    const ids = new Set([
      ...userSites.map((site) => site.id),
      ...bgSitesState.j.filter((site) => !removed.has(site.id)).map((site) => site.id),
    ]);
    return [...ids].map((id) => getConfig(id, userSites)).filter(Boolean);
  },
  getConfig: (...args) => getConfig(...args),
  add: (...args) => bgSitesState.store.addSite(...args),
  addMany: (...args) => bgSitesState.store.addSites(...args),
  update: (...args) => bgSitesState.store.updateSite(...args),
  reorder: (...args) => bgSitesState.store.moveSite(...args),
  remove: (siteId) => bgSitesState.store.removeSites([siteId]),
  removeMany: (siteIds) => bgSitesState.store.removeSites([...siteIds]),
  handleMessage: handleSitesMessage,
  handleMutation: handleSitesMutation,
});
