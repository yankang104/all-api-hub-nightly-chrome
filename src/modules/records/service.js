import { withRustF64 } from '../../shared/rust-buffer.js';
import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';
import {
  compareBalances,
  dailyPointsRewardPattern,
  normalizeCurrencySymbol,
  parseBalanceResponse,
  parseFormattedNumber,
  parseNumericValue,
  readDisplayedBalance,
  responseObject,
  isHtmlResponse,
  readTodayCheckinReward,
} from '../../shared/checkin-results.js';

const bgRecordsState = { store: {} };

let recordAccounts;
let recordSites;
let recordTasks;
let recordProxies;

export function configureRecordServiceDependencies({ accounts, sites, tasks, proxies }) {
  recordAccounts = accounts;
  recordSites = sites;
  recordTasks = tasks;
  recordProxies = proxies;
}

function calendarDateParts(date) {
  return Number.isNaN(date.getTime())
    ? null
    : { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function parseDateText(dateText) {
  let dateMatch = dateText
    .replace(/[年月日]/g, `/`)
    .replace(/[.\-]/g, `/`)
    .match(/((?:19|20)\d{2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (!dateMatch) return null;
  let year = Number(dateMatch[1]),
    month = Number(dateMatch[2]),
    day = Number(dateMatch[3]);
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31
  )
    return null;
  let parsedDate = new Date(year, month - 1, day);
  return parsedDate.getFullYear() !== year ||
    parsedDate.getMonth() + 1 !== month ||
    parsedDate.getDate() !== day
    ? null
    : { year, month, day };
}

function parseDatedPointsReward(e, t = new Date()) {
  if (!e) return null;
  let n = calendarDateParts(t);
  if (!n) return null;
  let r = [...e.matchAll(bgRecordsState.Yr)];
  for (let t = 0; t < r.length; t += 1) {
    let i = r[t];
    if (!i) continue;
    let a = i.index ?? 0,
      o = r[t + 1]?.index ?? e.length,
      s = e.slice(a, o),
      c = s.match(/[+＋]\s*(\d[\d,]*(?:\.\d+)?)/);
    if (!c?.[1]) continue;
    let l = parseFormattedNumber(c[1]);
    if (l == null || l <= 0) continue;
    let u = s.match(bgRecordsState.Zr);
    if (!u) continue;
    let d = parseDateText(u[0]);
    if (d && d.year === n.year && d.month === n.month && d.day === n.day)
      return { reward: l, symbol: `积分` };
  }
  return null;
}

function mergeRewardObservation(e, t) {
  if (!t) return e;
  let n = e != null && Math.abs(t.reward - e.reward) <= bgRecordsState.bi,
    r = t.symbol ?? (n ? e?.symbol : void 0);
  return { reward: t.reward, ...(r ? { symbol: r } : {}) };
}

function parseDisplayedAmount(e) {
  let t = e.trim().match(/^(\d[\d,]*(?:\.\d+)?)\s*积分$/i);
  if (t?.[1]) {
    let e = parseFormattedNumber(t[1]);
    return e == null ? null : { amount: e, symbol: `积分` };
  }
  let n = e.trim().match(/^(?:([$＄¥￥])|(?:usd|cny|rmb))?\s*(\d[\d,]*(?:\.\d+)?)$/i);
  if (!n?.[2]) return null;
  let r = parseFormattedNumber(n[2]);
  if (r == null) return null;
  let i = normalizeCurrencySymbol(n[1] || e.trim().match(/^(usd|cny|rmb)/i)?.[1] || ``);
  return { amount: r, ...(i ? { symbol: i } : {}) };
}

function readRewardText(e, t) {
  if (!e) return null;
  let n = parseDatedPointsReward(e);
  if (n) return n;
  const todayReward = readTodayCheckinReward(e, t, parseDisplayedAmount);
  if (todayReward) return todayReward;
  if ((bgRecordsState.Xr.test(e) && bgRecordsState.Zr.test(e)) || !bgRecordsState.ri.test(e))
    return null;
  for (let { pattern: n, requiresCheckedIn: r } of bgRecordsState.ti) {
    if (r && !bgRecordsState.ni.test(e)) continue;
    let i = n.flags.includes(`g`) ? n.flags : `${n.flags}g`;
    for (let r of e.matchAll(new RegExp(n.source, i))) {
      let e = r[1];
      if (!e) continue;
      let n = parseDisplayedAmount(e);
      if (!n || n.amount <= 0) continue;
      let i = n.symbol === `积分` ? 1 : t && t > 0 ? t : 1;
      return { reward: n.amount * i, ...(n.symbol ? { symbol: n.symbol } : {}) };
    }
  }
  return null;
}

function parseRewardResponse(e, t) {
  if (!e || typeof e != `object`) return null;
  let n = e;
  if (n.success === !1) return null;
  let r = (e) => (e && typeof e == `object` && !Array.isArray(e) ? e : null),
    i = r(n.data),
    a = [n, i, r(i?.stats)].filter((e) => !!e);
  if (!a.some((e) => e.checked_in_today === !0 || e.checkedInToday === !0)) return null;
  for (let e of a) {
    let n = e.today_reward ?? e.todayReward,
      r =
        typeof n == `number`
          ? { amount: n }
          : typeof n == `string`
            ? parseDisplayedAmount(n)
            : null;
    if (!r || !Number.isFinite(r.amount) || r.amount <= 0) continue;
    let i = t && t > 0 ? t : 1;
    return { reward: r.amount * i, ...(r.symbol ? { symbol: r.symbol } : {}) };
  }
  return null;
}

function parsePointsResponse(e) {
  if (!e || typeof e != `object`) return null;
  let t = parseNumericValue(e.points);
  return t == null ? null : { quota: t, usedQuota: 0, symbol: `积分` };
}

function decodeBalanceResponse(e, t) {
  try {
    let n = atob(t),
      r = Uint8Array.from(n, (e) => e.charCodeAt(0));
    return e.includes(`cbor`)
      ? recordAccounts.decodeCbor(r)
      : e.includes(`json`)
        ? JSON.parse(new TextDecoder().decode(r))
        : null;
  } catch {
    return null;
  }
}

function getIdentityBalanceRequest(e) {
  let t = recordTasks.getIdentitySource(e);
  return !t?.endpoint || !t.tokenKey || !recordTasks.allowsIdentityEndpoint(e, t.endpoint)
    ? null
    : {
        url: t.endpoint,
        tokenKey: t.tokenKey,
        ...(t.tokenStorageType ? { tokenStorageType: t.tokenStorageType } : {}),
        ...(t.tokenHeader ? { tokenHeader: t.tokenHeader } : {}),
        ...(t.tokenPrefix === void 0 ? {} : { tokenPrefix: t.tokenPrefix }),
      };
}

function getBalanceEndpoints(e) {
  return getBalanceEndpointsForSite(e);
}

function getBalanceEndpointsForSite(e) {
  let t = recordSites.getAdapter(e).family;
  return t === recordSites.getFamilies().SUB2API
    ? bgRecordsState.fi
    : t === recordSites.getFamilies().NEW_API
      ? bgRecordsState.di
      : [...bgRecordsState.di, ...bgRecordsState.fi];
}

async function readPageBalance(e, t, n = !1, r = null, i = null) {
  let a = { Accept: `application/json` };
  try {
    let e = localStorage.getItem(`user`);
    if (e) {
      let n = JSON.parse(e),
        r = typeof n?.id == `number` || typeof n?.id == `string` ? String(n.id).trim() : ``;
      if (r) for (let e of t) a[e] = r;
    }
  } catch {}
  for (let e of [`auth_token`, `access_token`, `token`]) {
    let t = localStorage.getItem(e)?.trim();
    if (t && t.length > 20 && !t.startsWith(`{`)) {
      a.Authorization = `Bearer ${t}`;
      break;
    }
  }
  let o = i?.url ?? ``,
    s = (() => {
      try {
        return !!o && new URL(o, location.href).origin === location.origin;
      } catch {
        return !1;
      }
    })();
  if (i && s) {
    let e = `__aahBootstrapToken`,
      t = (() => {
        try {
          let t = window[e];
          if (!t || typeof t != `object`) return null;
          let n = t;
          return typeof n.at != `number` || Date.now() - n.at > 6e4
            ? null
            : typeof n.header == `string` && typeof n.value == `string`
              ? { header: n.header, value: n.value }
              : null;
        } catch {
          return null;
        }
      })();
    t && !a[t.header] && (a[t.header] = t.value);
    let n = new AbortController(),
      r = setTimeout(() => n.abort(), 4e3);
    try {
      if (!t) {
        let t = await fetch(i.url, {
          method: i.method,
          credentials: `include`,
          headers: { Accept: `application/json` },
          redirect: `error`,
          signal: n.signal,
        });
        if (t.ok) {
          let n = (t.headers.get(`content-type`)?.toLowerCase() ?? ``).includes(`json`)
              ? await t.json().catch(() => null)
              : null,
            r = i.tokenPath?.length
              ? [i.tokenPath]
              : [
                  [`data`, `access_token`],
                  [`access_token`],
                  [`data`, `accessToken`],
                  [`accessToken`],
                ],
            o;
          for (let e of r) {
            let t = n;
            for (let n of e) {
              if (typeof t != `object` || !t) {
                t = void 0;
                break;
              }
              t = t[n];
            }
            if (typeof t == `string` && t.trim().length > 20) {
              o = t.trim();
              break;
            }
          }
          if (typeof o == `string` && !a[i.header]) {
            let t = `${i.prefix}${o}`;
            a[i.header] = t;
            try {
              window[e] = { at: Date.now(), header: i.header, value: t };
            } catch {}
          }
        }
      }
    } catch {
    } finally {
      clearTimeout(r);
    }
  }
  let c = (async () => {
      if (!r) return null;
      let e = r.tokenStorageType ? [r.tokenStorageType] : [`localStorage`, `sessionStorage`],
        t;
      for (let n of e)
        try {
          let e = (n === `localStorage` ? localStorage : sessionStorage)
            ?.getItem(r.tokenKey)
            ?.trim();
          if (e) {
            t = e;
            break;
          }
        } catch {}
      if (!t) return null;
      let n = new AbortController(),
        i = setTimeout(() => n.abort(), 4e3);
      try {
        let e = { Accept: `application/cbor, application/json` };
        e[r.tokenHeader ?? `Authorization`] = `${r.tokenPrefix ?? `Bearer `}${t}`;
        let i = await fetch(r.url, {
          method: `GET`,
          credentials: `omit`,
          headers: e,
          signal: n.signal,
        });
        if (!i.ok) return null;
        let a = i.headers.get(`content-type`)?.toLowerCase() ?? ``;
        if (!a.includes(`cbor`) && !a.includes(`json`)) return null;
        let o = new Uint8Array(await i.arrayBuffer()),
          s = ``;
        for (let e = 0; e < o.length; e += 32768)
          s += String.fromCharCode(...o.subarray(e, e + 32768));
        return { url: r.url, contentType: a, base64: btoa(s) };
      } catch {
        return null;
      } finally {
        clearTimeout(i);
      }
    })(),
    l = await Promise.all(
      e.map(async (e) => {
        let t = new AbortController(),
          n = setTimeout(() => t.abort(), 4e3);
        try {
          let n = await fetch(new URL(e, location.origin).href, {
            method: `GET`,
            credentials: `include`,
            headers: a,
            signal: t.signal,
          });
          if (!n.ok) return null;
          let r = n.headers.get(`content-type`)?.toLowerCase() ?? ``;
          return { path: e, text: (await n.text()).slice(0, 4e3), json: r.includes(`json`) };
        } catch {
          return null;
        } finally {
          clearTimeout(n);
        }
      }),
    ),
    u = (document.body?.innerText ?? ``).slice(0, 2e4);
  if (n && !/(?:^|\n)\s*当前积分\s*[:：]?\s*-?\d/i.test(u)) {
    let e = () => document.body?.innerText ?? document.body?.textContent ?? ``,
      t = (e) => {
        let t = window.getComputedStyle(e),
          n = e.getBoundingClientRect();
        return (
          t.display !== `none` &&
          t.visibility !== `hidden` &&
          t.opacity !== `0` &&
          n.width > 0 &&
          n.height > 0
        );
      },
      n = [
        ...document.querySelectorAll(
          `button, [role="button"], a, [aria-haspopup], [aria-expanded], [tabindex="0"]`,
        ),
      ]
        .filter(t)
        .map((e) => {
          let t = e.getBoundingClientRect(),
            n = `${e.innerText ?? ``} ${e.getAttribute(`aria-label`) ?? ``}`.trim(),
            r = `${e.id} ${e.className} ${e.getAttribute(`data-testid`) ?? ``}`,
            i = 0;
          return (
            e.getAttribute(`aria-haspopup`)?.toLowerCase() === `menu` && (i += 30),
            e.getAttribute(`aria-expanded`) === `false` && (i += 8),
            /user|account|avatar|profile|dropdown|member|用户|账户|头像/i.test(r) && (i += 12),
            t.top <= 180 && t.right >= window.innerWidth * 0.65 && (i += 10),
            n.length >= 1 && n.length <= 32 && (i += 4),
            /登录|注册|签到|语言|主题|切换|导航|退出|logout|sign[ -]?in/i.test(n) && (i -= 30),
            { element: e, score: i }
          );
        })
        .filter((e) => e.score >= 10)
        .sort((e, t) => t.score - e.score)[0]?.element;
    if (n)
      try {
        (n.click(),
          await new Promise((e) => setTimeout(e, 250)),
          (u = e().slice(0, 2e4)),
          /(?:^|\n)\s*当前积分\s*[:：]?\s*-?\d/i.test(u) && n.isConnected && n.click());
      } catch {}
  }
  return { payloads: l.filter((e) => !!e), crossOrigin: await c, bodyText: u };
}

function balanceSnapshot(e) {
  return {
    quota: e.quota,
    usedQuota: e.usedQuota,
    ...(e.symbol ? { symbol: e.symbol } : {}),
    at: e.at,
    source: e.source ?? `api`,
  };
}

function balanceDay(timestamp) {
  return bgPlatformState.formatLocalDate(new Date(timestamp));
}

function recentBalanceBefore(e, t, n = bgRecordsState.Ei) {
  if (!e || !Number.isFinite(t) || !Number.isFinite(n) || n < 0) return;
  const snapshots = collectBalanceSnapshots(e);
  const selectedIndex = withRustF64(
    snapshots.flatMap((snapshot) => [
      snapshot.at,
      snapshot.quota,
      snapshot.usedQuota,
      Number(!!snapshot.symbol),
    ]),
    (rules, pointer, length) => rules.recent_balance_index(pointer, length, t, n),
  );
  if (selectedIndex < 0) return;
  const selected = snapshots[selectedIndex],
    symbol = selected.symbol ?? e.symbol;
  return {
    quota: selected.quota,
    usedQuota: selected.usedQuota,
    ...(symbol ? { symbol } : {}),
    at: selected.at,
    ...(selected.source === `visible` ? { fromVisibleText: true } : {}),
  };
}

function retainRecentDays(e, t = 90) {
  let n = Object.keys(e).sort().slice(-t);
  return Object.fromEntries(n.map((t) => [t, e[t]]));
}

function updateDailyBalances(previous, current, retentionDays = 90) {
  const daily = { ...previous?.daily };
  if (previous && !previous.error && !previous.daily && Number.isFinite(previous.at)) {
    const original = balanceSnapshot(previous);
    daily[balanceDay(original.at)] = { first: original, latest: original };
  }
  const snapshot = balanceSnapshot(current);
  const day = balanceDay(snapshot.at);
  const history = daily[day] ?? {};
  const positions = checkinRules().daily_balance_positions(
    snapshot.at,
    history.first?.at,
    history.latest?.at,
  );
  daily[day] = {
    ...history,
    first: positions & 1 ? snapshot : history.first,
    latest: positions & 2 ? snapshot : history.latest,
  };
  return retainRecentDays(daily, retentionDays);
}

function updateDailyReward(e, t, n, r, i = 90, a) {
  let o = e?.[t],
    s = a ?? (o?.checkinReward === n ? o.checkinRewardSymbol : void 0),
    c = { ...o, checkinReward: n, checkinRewardAt: r };
  return (
    s ? (c.checkinRewardSymbol = s) : delete c.checkinRewardSymbol,
    retainRecentDays({ ...e, [t]: c }, i)
  );
}

function balanceSource(isVisibleText) {
  return isVisibleText ? `visible` : `api`;
}

function unusableBalanceMessage(e) {
  return `${e}，未用作登录前基线；本次只能刷新余额，无法计算登录带来的额度增加量`;
}

function formatBalanceTime(e) {
  let t = new Date(e),
    n = (e) => String(e).padStart(2, `0`);
  return `${t.getFullYear()}-${n(t.getMonth() + 1)}-${n(t.getDate())} ${n(t.getHours())}:${n(t.getMinutes())}`;
}

function collectBalanceSnapshots(e) {
  if (!e) return [];
  let t = [];
  for (let n of Object.values(e.daily ?? {})) n.latest && t.push(n.latest);
  return (
    e.error ||
      t.push({
        quota: e.quota,
        usedQuota: e.usedQuota,
        ...(e.symbol ? { symbol: e.symbol } : {}),
        at: e.at,
        source: e.source ?? `api`,
      }),
    t
  );
}

function latestBalance(e) {
  let t;
  for (let n of e) Number.isFinite(n.at) && (!t || n.at > t.at) && (t = n);
  return t;
}

function describeBalanceBaseline(e, t) {
  if (recentBalanceBefore(e, t)) return bgRecordsState.Pi;
  if (!Number.isFinite(t)) return bgRecordsState.Ii;
  let n = latestBalance(collectBalanceSnapshots(e));
  if (!n) return bgRecordsState.Ii;
  let r = formatBalanceTime(n.at);
  return n.at > t
    ? unusableBalanceMessage(
        `最近一次成功余额读取于 ${r}，晚于本次任务开始时间，不在 ${bgRecordsState.Fi} 小时归因窗口的可用范围内`,
      )
    : t - n.at > 1296e5
      ? unusableBalanceMessage(
          `最近一次成功余额读取于 ${r}，已超过 ${bgRecordsState.Fi} 小时归因窗口`,
        )
      : unusableBalanceMessage(`最近一次成功余额读取于 ${r}，但该记录的额度数据不完整`);
}

function balanceDifference(before, after) {
  return { ...compareBalances(before, after), source: `balance-diff` };
}

function selectManualRewardBaseline(e, t = bgPlatformState.formatLocalDate()) {
  let n = e?.daily;
  if (!n) return null;
  let r = n[t];
  if (!r?.latest) return null;
  let a = Object.keys(n)
      .filter((e) => e < t && !!n[e]?.latest)
      .sort()
      .pop(),
    o = a ? n[a]?.latest : void 0;
  const withinDay =
      r.first && r.latest.at > r.first.at ? balanceDifference(r.first, r.latest) : null,
    previousDay = o ? balanceDifference(o, r.latest) : null,
    selected = checkinRules().manual_reward_baseline(
      !!withinDay,
      r.first?.at ?? 0,
      r.latest.at,
      !!previousDay,
      withinDay?.reward ?? 0,
      previousDay?.reward ?? 0,
    );
  if (selected === 1)
    return { metrics: withinDay, baselineDay: t, currentDay: t, basis: `within-day` };
  if (selected === 2)
    return { metrics: previousDay, baselineDay: a, currentDay: t, basis: `previous-day` };
  return null;
}

function buildCheckinOutcome(e, t, n = bgPlatformState.formatLocalDate()) {
  let r = selectManualRewardBaseline(t, n),
    i = r?.metrics.verdict === `rewarded`,
    a =
      r?.basis === `within-day`
        ? `今天首次与最新余额快照`
        : r
          ? `${r.baselineDay} 与今天的余额快照`
          : null;
  return {
    accountId: e,
    ok: !0,
    manual: !0,
    message: i
      ? `${bgRecordsState.pa}，已按余额差值计算增加量`
      : r
        ? `${bgRecordsState.pa}，余额差值未增加`
        : bgRecordsState.pa,
    steps: [
      `用户在管理页手动标记本次签到已完成`,
      ...(a ? [`已按${a}计算总额度差值`] : [`没有可用的历史余额基线，无法计算增加量`]),
      ...(i ? [`该增加量是余额期间差值，可能包含同期间充值或其它入账`] : []),
    ],
    ...(r ? { metrics: r.metrics } : {}),
  };
}

function hasResultWord(e, t) {
  return recordTasks.matchResultWords(e, t).length > 0;
}

function parseLedgerNumber(e) {
  if (Number.isFinite(e)) return e;
  if (typeof e == `string` && e.trim() !== ``) {
    let t = Number(e);
    if (Number.isFinite(t)) return t;
  }
  return null;
}

function parseDailyLedger(e, t, n) {
  if (e !== 200 || isHtmlResponse(t, n)) return null;
  let r = null;
  try {
    r = responseObject(JSON.parse(n));
  } catch {
    return null;
  }
  if (!r) return null;
  let i = responseObject(r.data),
    a = responseObject(i?.stats);
  if (!i || !a) return null;
  let o = [];
  if (Array.isArray(a.records))
    for (let e of a.records) {
      let t = responseObject(e);
      if (!t) continue;
      let n = t.checkin_date ?? t.date,
        r = parseLedgerNumber(t.quota_awarded ?? t.quota);
      typeof n == `string` && r != null && o.push({ date: n, quotaAwarded: r });
    }
  return { enabled: i.enabled !== !1, checkedInToday: a.checked_in_today === !0, records: o };
}

function newDailyReward(before, after, today) {
  if (!before || !after) return null;
  const reward = after.records.find((record) => record.date === today)?.quotaAwarded;
  const alreadyRecorded = before.records.some((record) => record.date === today);
  return checkinRules().new_daily_reward(alreadyRecorded, reward) ? reward : null;
}

export async function handleRecordsMessage(e, i) {
  switch (e.type) {
    case `BALANCE_SNAPSHOT`:
      return bgPlatformState.X(async () => {
        let t = i.tab?.id;
        if (t == null) return { ok: !1, error: `缺少任务标签页` };
        let n = await recordTasks.getTask(t);
        if (!n || n.runId !== e.runId) return { ok: !1, error: `任务已结束` };
        if (e.phase === `button-before`) {
          let e = i.url ?? i.tab?.url;
          if (i.frameId !== 0 || !recordTasks.ownsTaskPage(n, e))
            return { ok: !1, error: `当前页面不属于顶层签到任务` };
          let t = n.effectiveCheckinMethod ?? n.site.checkin?.method;
          if (n.stage !== `checkin` || t !== `button`)
            return { ok: !1, error: `当前任务不是有效的按钮签到阶段，已拒绝写入点击基线` };
        }
        if (!(await recordTasks.hasCurrentAccountBinding(n)))
          return { ok: !1, error: `账号归属已变更，已拒绝写入旧站余额` };
        if ((n.unattended || n.siteAccountCount > 1) && !n.identityConfirmed)
          return { ok: !1, error: `账号身份尚未确认，已拒绝写入余额快照` };
        if (e.phase === `relogin-before`) {
          if ((n.effectiveCheckinMethod ?? n.site.checkin?.method) !== `relogin`)
            return { ok: !1, error: `当前任务不是退出重登流程，已拒绝写入重登基线` };
          if (!(await recordTasks.saveReloginBalanceBefore(t, n.runId, e.snapshot)))
            return { ok: !1, error: `任务已结束` };
        }
        return e.phase === `button-before` &&
          !(await recordTasks.saveButtonBalanceBefore(t, n.runId, e.snapshot))
          ? { ok: !1, error: `按钮签到阶段或账号身份已变化，点击基线未写入` }
          : (await bgRecordsState.store.saveBalance(n.accountId, {
              quota: e.snapshot.quota,
              usedQuota: e.snapshot.usedQuota,
              ...(e.snapshot.symbol ? { symbol: e.snapshot.symbol } : {}),
              at: e.snapshot.at,
              source: balanceSource(e.snapshot.fromVisibleText),
            }),
            { ok: !0 });
      });
    case `REFRESH_BALANCE`:
      return isExtensionPage(i)
        ? recordProxies.refreshBalances(e.accountIds)
        : { ok: !1, error: `仅扩展管理页可以刷新余额` };
    case `CHECKIN_REWARD_OBSERVATION`: {
      let n = i.tab?.id;
      if (n == null) return { ok: !1, error: `缺少标签页信息` };
      let a = await recordTasks.getTask(n);
      if (!a || a.runId !== e.runId) return { ok: !1, error: `任务已结束` };
      let o = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find(
        (e) => e.id === a.accountId,
      );
      if (!o) return { ok: !1, error: `账号不存在` };
      let s = recordSites.getConfig(
        o.siteId,
        await bgPlatformState.t.get(bgPlatformState.r.sites, []),
      );
      if (!s) return { ok: !1, error: `站点配置不存在` };
      let c = readRewardText(e.bodyText, recordTasks.quotaPerUnit(s));
      if (c) {
        await bgRecordsState.store.saveCheckinReward(
          o.id,
          c.reward,
          bgPlatformState.formatLocalDate(),
          Date.now(),
          c.symbol,
        );
      }
      return { ok: !0 };
    }
  }
}

export function initializeRecordRules() {
  bgRecordsState.Yr = /每日签到奖励/g;
  bgRecordsState.Xr = dailyPointsRewardPattern;
  bgRecordsState.Zr = /((?:19|20)\d{2})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/;
  bgRecordsState.ti = [
    {
      pattern:
        /(?:今天|今日|today)[^\n]{0,24}?\+\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
    },
    {
      pattern:
        /(?:签到|check[\s-]?in)[^\n]{0,24}?\+\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
    },
    {
      pattern:
        /(?:今天|今日)\s*可得\s*[:：]?\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
      requiresCheckedIn: !0,
    },
    {
      pattern:
        /(?:恭喜(?:获取|获得)|签到成功[^\n]{0,24}?(?:已)?获得)\s*(\d[\d,]*(?:\.\d+)?\s*积分)/i,
    },
  ];
  bgRecordsState.ni = /(?:今天|今日)\s*已签到|已签到\s*(?:今天|今日)|\bchecked\s+in\s+today\b/i;
  bgRecordsState.ri = /(?:每日签到|签到|check[\s-]?in|today\s+reward|(?:今天|今日)\s*\+)/i;
  bgRecordsState.di = [`/api/user/self`, `/api/user/info`];
  bgRecordsState.fi = [`/api/v1/check-in/status`, `/api/v1/auth/me`];
  bgRecordsState.bi = 1e-9;
  bgRecordsState.Ei = 1296e5;
  bgRecordsState.Pi = `已载入该账号最近一次成功余额，登录后将按总额度差计算今日增加量`;
  bgRecordsState.Fi = Math.round(bgRecordsState.Ei / 36e5);
  bgRecordsState.Ii = `该账号还没有成功读取过余额，本次只能刷新余额，无法计算登录带来的额度增加量`;
}

export function initializeRecordLabels() {
  bgRecordsState.pa = `手动标记为已签到`;
}

export function initializeRecordStore() {
  Object.assign(bgRecordsState.store, {
    async saveBalance(accountId, balance) {
      return bgPlatformState.withAppDataLock(async () => {
        const balances = await bgPlatformState.t.get(bgPlatformState.r.balances, {});
        const previousBalance = balances[accountId];
        const symbol = balance.symbol ?? previousBalance?.symbol;
        const balanceUpdate = symbol ? { ...balance, symbol } : balance;
        const updatedBalance = {
          ...previousBalance,
          ...balanceUpdate,
          daily: updateDailyBalances(previousBalance, balanceUpdate),
        };
        delete updatedBalance.error;
        await bgPlatformState.t.set(bgPlatformState.r.balances, {
          ...balances,
          [accountId]: updatedBalance,
        });
      });
    },
    async saveCheckinReward(accountId, reward, rewardDay, rewardAt = Date.now(), rewardSymbol) {
      return bgPlatformState.withAppDataLock(async () => {
        const balances = await bgPlatformState.t.get(bgPlatformState.r.balances, {});
        const previousBalance = balances[accountId];
        const baseBalance = previousBalance ?? {
          quota: 0,
          usedQuota: 0,
          at: rewardAt,
          error: `余额尚未读取`,
        };
        const resolvedSymbol =
          rewardSymbol ??
          (previousBalance?.checkinRewardDay === rewardDay &&
          previousBalance.checkinReward === reward
            ? previousBalance.checkinRewardSymbol
            : void 0);
        const updatedBalance = {
          ...baseBalance,
          checkinReward: reward,
          checkinRewardDay: rewardDay,
          checkinRewardAt: rewardAt,
          daily: updateDailyReward(
            baseBalance.daily,
            rewardDay,
            reward,
            rewardAt,
            void 0,
            resolvedSymbol,
          ),
        };
        if (resolvedSymbol) {
          updatedBalance.checkinRewardSymbol = resolvedSymbol;
        } else {
          delete updatedBalance.checkinRewardSymbol;
        }
        await bgPlatformState.t.set(bgPlatformState.r.balances, {
          ...balances,
          [accountId]: updatedBalance,
        });
      });
    },
    async clearBalance(accountId) {
      return bgPlatformState.withAppDataLock(async () => {
        const balances = await bgPlatformState.t.get(bgPlatformState.r.balances, {});
        if (!(accountId in balances)) return;
        const remainingBalances = { ...balances };
        delete remainingBalances[accountId];
        await bgPlatformState.t.set(bgPlatformState.r.balances, remainingBalances);
      });
    },
    async saveBalanceError(accountId, error) {
      return bgPlatformState.withAppDataLock(async () => {
        const balances = await bgPlatformState.t.get(bgPlatformState.r.balances, {});
        const previousBalance = balances[accountId];
        await bgPlatformState.t.set(bgPlatformState.r.balances, {
          ...balances,
          [accountId]: {
            ...previousBalance,
            quota: previousBalance?.quota ?? 0,
            usedQuota: previousBalance?.usedQuota ?? 0,
            at: Date.now(),
            error,
          },
        });
      });
    },
  });
}

export const recordService = Object.freeze({
  hasResultWord: hasResultWord,
  parseBalanceResponse: parseBalanceResponse,
  parseDailyLedger: parseDailyLedger,
  newDailyReward,
  compareBalances,
  recentBalanceBefore: recentBalanceBefore,
  reusedBalanceMessage: () => bgRecordsState.Pi,
  describeBalanceBaseline: describeBalanceBaseline,
  buildCheckinOutcome: buildCheckinOutcome,
  getBalanceEndpoints: getBalanceEndpoints,
  getIdentityBalanceRequest: getIdentityBalanceRequest,
  readPageBalance: readPageBalance,
  decodeBalanceResponse: decodeBalanceResponse,
  clearBalance: (...args) => bgRecordsState.store.clearBalance(...args),
  readRewardText: readRewardText,
  parseRewardResponse: parseRewardResponse,
  mergeRewardObservation: mergeRewardObservation,
  parsePointsResponse: parsePointsResponse,
  readPointsText: readDisplayedBalance,
  getResults: () => bgPlatformState.t.get(bgPlatformState.r.results, {}),
  getBalances: () => bgPlatformState.t.get(bgPlatformState.r.balances, {}),
  saveBalance: (...args) => bgRecordsState.store.saveBalance(...args),
  saveReward: (...args) => bgRecordsState.store.saveCheckinReward(...args),
  saveBalanceError: (...args) => bgRecordsState.store.saveBalanceError(...args),
  handleMessage: handleRecordsMessage,
});
