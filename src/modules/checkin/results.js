import {
  checkinMessageWithoutTotals,
  excludesCheckinMessage,
  readTodayCheckinReward,
} from '../../shared/checkin-results.js';
import { usesLearnedPageIdentity } from '../../shared/account-identity.js';
import { withSiteIdentityRecipe } from '../../shared/site-login-recipes.js';

export function registerCheckinResults(__contentScope, operations) {
  function localDateParts(e) {
    return Number.isNaN(e.getTime())
      ? null
      : { year: e.getFullYear(), month: e.getMonth() + 1, day: e.getDate() };
  }

  function parseRewardDate(e) {
    let t = e
      .replace(/[年月日]/g, `/`)
      .replace(/[.\-]/g, `/`)
      .match(/((?:19|20)\d{2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})/);
    if (!t) return null;
    let n = Number(t[1]),
      r = Number(t[2]),
      i = Number(t[3]);
    if (!Number.isInteger(r) || r < 1 || r > 12 || !Number.isInteger(i) || i < 1 || i > 31)
      return null;
    let a = new Date(n, r - 1, i);
    return a.getFullYear() !== n || a.getMonth() + 1 !== r || a.getDate() !== i
      ? null
      : { year: n, month: r, day: i };
  }

  function readDatedReward(e, t = new Date()) {
    if (!e) return null;
    let n = (0, __contentScope.la)(t);
    if (!n) return null;
    let r = [...e.matchAll(__contentScope.aa)];
    for (let t = 0; t < r.length; t += 1) {
      let i = r[t];
      if (!i) continue;
      let a = i.index ?? 0,
        o = r[t + 1]?.index ?? e.length,
        s = e.slice(a, o),
        c = s.match(/[+＋]\s*(\d[\d,]*(?:\.\d+)?)/);
      if (!c?.[1]) continue;
      let l = (0, __contentScope.wa)(c[1]);
      if (l == null || l <= 0) continue;
      let u = s.match(__contentScope.sa);
      if (!u) continue;
      let d = (0, __contentScope.ua)(u[0]);
      if (d && d.year === n.year && d.month === n.month && d.day === n.day)
        return { reward: l, symbol: `积分` };
    }
    return null;
  }

  function usesPointsBalance(e) {
    try {
      return new URL(e.loginUrl).hostname.toLowerCase() === __contentScope.ca;
    } catch {
      return false;
    }
  }

  function currentPagePath() {
    try {
      return new URL(location.href).pathname || `/`;
    } catch {
      return `/`;
    }
  }

  async function readBalanceText(e) {
    if (typeof document > `u` || typeof window > `u`) return ``;
    let t = () => document.body?.innerText ?? document.body?.textContent ?? ``,
      n = t();
    if (__contentScope.ia.test(n)) return n;
    let r = [
        ...document.querySelectorAll(
          `button, [role="button"], a, [aria-haspopup], [aria-expanded], [tabindex="0"]`,
        ),
      ].filter((e) => (0, __contentScope.O)(e)),
      i = /登录|注册|每日签到|签到|语言|主题|切换|菜单|导航|退出|logout|sign[ -]?in/i,
      a = r
        .map((e) => {
          let t = e.getBoundingClientRect(),
            n = (e.innerText || e.getAttribute(`aria-label`) || ``).replace(/\s+/g, ` `).trim(),
            r = `${e.id} ${e.className} ${e.getAttribute(`data-testid`) ?? ``} ${e.getAttribute(`aria-haspopup`) ?? ``}`,
            a = 0;
          return (
            e.getAttribute(`aria-haspopup`)?.toLowerCase() === `menu` && (a += 30),
            e.getAttribute(`aria-expanded`) === `false` && (a += 8),
            /user|account|avatar|profile|dropdown|member|用户|账户|头像/i.test(r) && (a += 12),
            t.top <= 180 && t.right >= window.innerWidth * 0.65 && (a += 10),
            n.length >= 1 && n.length <= 32 && (a += 4),
            i.test(n) && (a -= 30),
            { element: e, score: a, label: n }
          );
        })
        .filter((e) => e.score >= 10)
        .sort((e, t) => t.score - e.score || e.label.length - t.label.length)[0]?.element;
    if (!a) return n;
    let o = false;
    try {
      (await (0, __contentScope.M)(a, { mayNavigate: false }), (o = true));
    } catch {
      return n;
    }
    let s = Date.now() + 1500;
    for (; Date.now() < s && ((n = t()), !__contentScope.ia.test(n));)
      await (0, __contentScope.w)(80);
    if (
      (__contentScope.ia.test(n) && e?.push(`已展开禾维用户菜单并读取当前积分`), o && a.isConnected)
    )
      try {
        await (0, __contentScope.M)(a, { mayNavigate: false });
      } catch {}
    return n;
  }

  function hasRewardEvidence(e) {
    return __contentScope.Sa.test(e)
      ? true
      : __contentScope.ba.test(e.replace(__contentScope.xa, ``));
  }

  function parseRewardAmount(e) {
    let t = e.trim().match(/^(\d[\d,]*(?:\.\d+)?)\s*积分$/i);
    if (t?.[1]) {
      let e = (0, __contentScope.wa)(t[1]);
      return e == null ? null : { amount: e, symbol: `积分` };
    }
    let n = e.trim().match(/^(?:([$＄¥￥])|(?:usd|cny|rmb))?\s*(\d[\d,]*(?:\.\d+)?)$/i);
    if (!n?.[2]) return null;
    let r = (0, __contentScope.wa)(n[2]);
    if (r == null) return null;
    let i = (0, __contentScope.Ta)(n[1] || e.trim().match(/^(usd|cny|rmb)/i)?.[1] || ``);
    return { amount: r, ...(i ? { symbol: i } : {}) };
  }

  function readDisplayedReward(e, t) {
    if (!e) return null;
    let n = (0, __contentScope.da)(e);
    if (n) return n;
    const todayReward = readTodayCheckinReward(e, t, __contentScope.Ea);
    if (todayReward) return todayReward;
    if ((__contentScope.oa.test(e) && __contentScope.sa.test(e)) || !__contentScope.va.test(e))
      return null;
    for (let { pattern: n, requiresCheckedIn: r } of __contentScope.ha) {
      if (r && !__contentScope._a.test(e)) continue;
      let i = n.flags.includes(`g`) ? n.flags : `${n.flags}g`;
      for (let r of e.matchAll(new RegExp(n.source, i))) {
        let e = r[1];
        if (!e) continue;
        let n = (0, __contentScope.Ea)(e);
        if (!n || n.amount <= 0) continue;
        let i = n.symbol === `积分` ? 1 : t && t > 0 ? t : 1;
        return {
          reward: n.amount * i,
          ...(n.symbol ? { symbol: n.symbol } : {}),
        };
      }
    }
    return null;
  }

  function readRewardObservation(e, t, n) {
    let r = (0, __contentScope.Da)(t, n);
    if (r == null) return null;
    let i = (0, __contentScope.Da)(e, n);
    return i != null && Math.abs(r.reward - i.reward) <= __contentScope.Ua && r.symbol === i.symbol
      ? null
      : r;
  }

  function limitRewardText(e) {
    if (e != null) return e.length > __contentScope.ya ? e.slice(0, __contentScope.ya) : e;
  }

  function readRewardWithoutTotals(e, t) {
    return (0, __contentScope.Da)(
      e.replace(__contentScope.ga, (e) => e.replace(/[^\n]/g, ` `)),
      t,
    );
  }

  function applyDisplayedReward(metrics, displayedReward, source, balanceAfter) {
    return {
      ...metrics,
      reward: displayedReward.reward,
      ...(displayedReward.symbol ? { rewardSymbol: displayedReward.symbol } : {}),
      verdict: displayedReward.reward > 0 ? `rewarded` : `unchanged`,
      source,
      ...(balanceAfter ? { quotaAfter: balanceAfter.quota } : {}),
      ...(balanceAfter?.symbol ? { balanceSymbol: balanceAfter.symbol } : {}),
    };
  }

  function applyObservedReward(e, t, n) {
    if (
      e.verdict === `rewarded` ||
      (e.verdict !== `unchanged` && e.verdict !== `already-used` && e.verdict !== `unknown`)
    )
      return e;
    let r = (0, __contentScope.ka)(t.after);
    if (!r || !(0, __contentScope.Ca)(r)) return e;
    let i = (0, __contentScope.Aa)(r, n);
    if (!i) return e;
    let a = (0, __contentScope.Oa)((0, __contentScope.ka)(t.before), r, n)
      ? `visible-reward`
      : `checkin-ledger`;
    return applyDisplayedReward(e, i, a);
  }

  function parsePointsBalance(e) {
    if (!e || typeof e != `object`) return null;
    let t = (0, __contentScope.Fa)(e.points);
    return t == null ? null : { quota: t, usedQuota: 0, symbol: `积分` };
  }

  function getBalanceEndpoints(e) {
    let t = (0, __contentScope.$r)(e).family;
    return t === __contentScope.s.SUB2API
      ? __contentScope.Pa
      : t === __contentScope.s.NEW_API
        ? __contentScope.Na
        : [...__contentScope.Na, ...__contentScope.Pa];
  }

  function readPageBalanceSnapshot(site, logs, points, text) {
    const balance = (0, __contentScope.Ma)(text, site.adapter?.quotaPerUnit);
    if (!balance) return null;
    logs?.push(
      points
        ? `已读取禾维当前积分（无累计消耗，差分只看积分增减）`
        : balance.usedQuota === null
          ? `已读取页面余额（无累计消耗，差分只看余额增减）`
          : `已读取页面余额和累计消耗`,
    );
    return {
      quota: balance.quota,
      usedQuota: balance.usedQuota,
      at: Date.now(),
      ...(balance.symbol ? { symbol: balance.symbol } : {}),
      fromVisibleText: true,
      visiblePath: (0, __contentScope.pa)(),
    };
  }

  async function readBalanceSnapshot(site, logs) {
    const points = (0, __contentScope.fa)(site);
    if (!points) {
      const displayed = readPageBalanceSnapshot(site, logs, false, document.body?.innerText);
      if (displayed) return displayed;
      if (usesLearnedPageIdentity(withSiteIdentityRecipe(site))) {
        logs?.push('当前页面未显示余额，本次无法计算余额差额');
        return null;
      }
    }
    const units = {
      family: (0, __contentScope.$r)(site).family,
      quotaPerUnit: site.adapter?.quotaPerUnit,
    };
    const formatAmount = (amount, symbol) => (0, __contentScope.Kr)(amount, units, symbol);
    if (!points) {
      const headers = {
        ...(await (0, __contentScope.ui)(site, logs)),
        ...(0, __contentScope.ta)(site.adapter?.userId),
      };
      for (const path of (0, __contentScope.Ra)(site)) {
        const url = new URL(path, location.origin).href;
        if (!(0, __contentScope.W)(site, url)) continue;
        const response = await (0, __contentScope.Ha)(url, __contentScope.Va, headers);
        if (!response?.ok || !/json/i.test(response.headers.get('content-type'))) continue;
        const balance = (0, __contentScope.Ia)((0, __contentScope.Mf)(await response.text()));
        if (!balance) continue;
        const usage =
          balance.usedQuota === null
            ? '未提供累计消耗'
            : `累计已用 ${formatAmount(balance.usedQuota)}`;
        logs?.push(`已读取额度快照（剩余 ${formatAmount(balance.quota)}，${usage}）`);
        return { ...balance, at: Date.now() };
      }
    }
    const source = (0, __contentScope.Mr)(site);
    if (source?.endpoint) {
      const balance = await (0, __contentScope.Ba)(site, source);
      if (balance) {
        logs?.push(
          `已通过跨域接口读取额度快照（剩余 ${formatAmount(balance.quota, balance.symbol)}）`,
        );
        return balance;
      }
    }
    const text = points ? await (0, __contentScope.ma)(logs) : document.body?.innerText;
    const balance = readPageBalanceSnapshot(site, logs, points, text);
    if (!balance) logs?.push('接口与页面都没有可用余额，本次无法计算余额差额');
    return balance;
  }

  async function requestPointsBalance(e, t) {
    let n = await (0, __contentScope.Di)(e, t);
    let r = (0, __contentScope.La)(n?.body);
    return r
      ? {
          quota: r.quota,
          usedQuota: r.usedQuota,
          ...(r.symbol ? { symbol: r.symbol } : {}),
          at: Date.now(),
        }
      : null;
  }

  async function requestBalance(e, t, n = { Accept: `application/json` }) {
    let r = new AbortController(),
      i = setTimeout(() => r.abort(), t);
    try {
      return await fetch(e, {
        method: `GET`,
        credentials: `include`,
        headers: n,
        signal: r.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(i);
    }
  }

  function describeBalanceChange(e, t, n) {
    if (!e.verdict || e.verdict === `unknown`) return null;
    let r = t && t > 0 ? t : n === __contentScope.s.NEW_API ? 5e5 : 1,
      i = (e, t) => (0, __contentScope.Kr)(e, { quotaPerUnit: r }, t),
      a = (e, t) => (0, __contentScope.qr)(e, { quotaPerUnit: r }, t);
    if (e.verdict === `rewarded` && e.source === `checkin-ledger`) {
      let t = `今日签到记录奖励 ${a(e.reward ?? 0, e.rewardSymbol ?? e.balanceSymbol)}`;
      return e.quotaAfter == null ? t : `${t}，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`;
    }
    if (e.verdict === `rewarded` && e.source === `visible-reward`) {
      let t = `页面证据判定奖励 ${a(e.reward ?? 0, e.rewardSymbol ?? e.balanceSymbol)} 已到账`,
        n =
          e.balanceDelta == null
            ? `（未取得守恒差分基线）`
            : `（余额差分未体现增长，可能因显示精度或页面刷新滞后）`;
      return e.quotaAfter == null
        ? `${t}${n}`
        : `${t}${n}，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`;
    }
    if (e.verdict === `rewarded`) {
      let t = `签到获得 ${a(e.reward ?? 0, e.rewardSymbol ?? e.balanceSymbol)}`;
      return e.quotaAfter == null ? t : `${t}，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`;
    }
    if (e.verdict === `already-used`) {
      let t = `今日已签到（期间消耗 ${a(e.usageDelta ?? 0, e.balanceSymbol)}）`;
      return e.quotaAfter == null ? t : `${t}，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`;
    }
    return e.source === `checkin-ledger`
      ? e.quotaAfter == null
        ? `今日已签到，额度未变化`
        : `今日已签到，额度未变化，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`
      : e.quotaAfter == null
        ? `额度无变化`
        : `额度无变化，当前余额 ${i(e.quotaAfter, e.balanceSymbol)}`;
  }

  function readPageText() {
    return typeof document > `u`
      ? ``
      : (document.body?.innerText ?? document.body?.textContent ?? ``);
  }

  function readElementText(e) {
    return e.innerText ?? e.textContent ?? ``;
  }

  function classifyResultText(e) {
    if (!e) return { kind: `unknown` };
    let t = (0, __contentScope.et)(e, __contentScope.tt);
    if (t.length > 0) return { kind: `success`, words: t.slice(0, 4) };
    let n = (0, __contentScope.et)(e, __contentScope.F);
    return n.length > 0 ? { kind: `already`, words: n.slice(0, 4) } : { kind: `unknown` };
  }

  function isExcludedCheckinResult(element, text) {
    return (
      element.closest(
        `table, [role="grid"], [class*="calendar" i], [class*="legend" i], [data-slot*="calendar" i]`,
      ) || excludesCheckinMessage(text)
    );
  }

  function currentResultControl(selector) {
    for (const part of (0, __contentScope.we)(selector)) {
      const expected = /(?:^|>>)\s*text=(.+)$/i.exec(part)?.[1].trim();
      for (const element of (0, __contentScope.xe)(part)) {
        const label = (0, __contentScope.L)(element);
        const current = checkinMessageWithoutTotals(label);
        if (isExcludedCheckinResult(element, current)) continue;
        if (expected && label !== current && !(0, __contentScope.I)(current, [expected])) continue;
        return element;
      }
    }
    return null;
  }

  function readCheckinResultWords(root, words) {
    const page = root === document ? document.body : root;
    const elements = [page, ...page.querySelectorAll(`*`)];
    return words.filter((word) => {
      const alreadyWord =
        (0, __contentScope.et)(word, __contentScope.F).length > 0 ||
        /(?:签到|簽到|打卡|领取|領取).*(?:已完成|完成|已领取|已領取|已签到|已簽到)|(?:今日|今天|本日).*(?:已完成|完成)/i.test(
          word,
        );
      return elements.some((element) => {
        if (!(0, __contentScope.O)(element)) return false;
        const text = checkinMessageWithoutTotals(
          (element.innerText ?? element.textContent ?? ``).replace(/\s+/g, ` `).trim(),
        );
        if (
          text.length > 240 ||
          (0, __contentScope.et)(text, [word]).length === 0 ||
          [...element.children].some(
            (child) =>
              (0, __contentScope.O)(child) &&
              (0, __contentScope.et)(
                checkinMessageWithoutTotals(child.innerText ?? child.textContent ?? ``),
                [word],
              ).length > 0,
          ) ||
          isExcludedCheckinResult(element, text)
        )
          return false;
        if (!alreadyWord) return true;
        const region = (0, __contentScope.uf)(element);
        const pendingCheckin = (0, __contentScope.z)(region).some(
          (control) =>
            (0, __contentScope.Zu)(control) &&
            /签到|簽到|打卡|check[\s-]?in/i.test((0, __contentScope.L)(control)) &&
            !(0, __contentScope.R)(control) &&
            !(0, __contentScope.et)((0, __contentScope.L)(control), __contentScope.F).length &&
            control.getAttribute(`aria-busy`) !== `true` &&
            !__contentScope.Xu.test((0, __contentScope.L)(control)),
        );
        if (pendingCheckin) return false;
        const checkinContext = /签到|簽到|打卡|check[\s-]?in|\bchecked\s+in\b/i.test(text);
        if (!checkinContext && !/签到|簽到|打卡|check[\s-]?in/i.test(region.innerText))
          return false;
        return (
          !!element.closest(
            `button, [role="button"], input[type="button"], input[type="submit"], [role="alert"], [role="status"]`,
          ) ||
          /(?:今日|今天|本日).*(?:已签到|已簽到|已经签到|已經簽到|已打卡|已领取|已領取|已完成|完成签到|完成簽到|签到完成|簽到完成)|(?:已签到|已簽到|已打卡|已领取|已領取|签到完成|簽到完成|完成签到|完成簽到).*(?:今日|今天|本日)|\balready\s+(?:checked|signed)\b|\bchecked\s+in\s+today\b/i.test(
            text,
          )
        );
      });
    });
  }

  function readCheckinResultEvidence(root, words) {
    const matchedWords = readCheckinResultWords(root, words);
    if (!matchedWords.length) return [];
    const page = root === document ? document.body : root;
    const elements = [page, ...page.querySelectorAll(`*`)];
    return [
      ...new Set(
        elements
          .filter((element) => {
            if (!(0, __contentScope.O)(element)) return false;
            const text = checkinMessageWithoutTotals(
              (element.innerText ?? element.textContent ?? ``).replace(/\s+/g, ` `).trim(),
            );
            return (
              text.length > 0 &&
              text.length <= 240 &&
              matchedWords.some((word) => (0, __contentScope.et)(text, [word]).length > 0) &&
              ![...element.children].some(
                (child) =>
                  (0, __contentScope.O)(child) &&
                  matchedWords.some(
                    (word) =>
                      (0, __contentScope.et)(
                        checkinMessageWithoutTotals(child.innerText ?? child.textContent ?? ``),
                        [word],
                      ).length > 0,
                  ),
              ) &&
              !isExcludedCheckinResult(element, text)
            );
          })
          .map((element) =>
            checkinMessageWithoutTotals(
              (element.innerText ?? element.textContent ?? ``).replace(/\s+/g, ` `).trim(),
            ).slice(0, 240),
          ),
      ),
    ].slice(0, 4);
  }

  function detectCheckinResult(checkin, submittedReward = false, submittedCheckin = false) {
    if (checkin) {
      const alreadyWords = checkin.alreadyText?.length ? checkin.alreadyText : __contentScope.F;
      const successWords = checkin.successText?.length ? checkin.successText : __contentScope.tt;
      if (submittedReward && checkin.claimConfirmSelector) {
        const rewardWords = (0, __contentScope.readCheckinResultWords)(
          document.body,
          __contentScope.ep,
        );
        const rewardEvidence = readCheckinResultEvidence(document.body, __contentScope.ep);
        return rewardWords.length
          ? {
              kind: `success`,
              words: rewardWords.slice(0, 4),
              signature: rewardEvidence.join(`|`),
            }
          : { kind: `unknown`, words: [], signature: `` };
      }
      const foundAlreadyWords = (0, __contentScope.readCheckinResultWords)(
        document.body,
        alreadyWords,
      );
      const receiptWords = submittedReward
        ? [...new Set([...successWords, ...__contentScope.ep])]
        : successWords;
      const foundReceiptWords = (0, __contentScope.readCheckinResultWords)(
        document.body,
        receiptWords,
      );
      const alreadyEvidence = readCheckinResultEvidence(document.body, alreadyWords);
      const receiptEvidence = readCheckinResultEvidence(document.body, receiptWords);
      const foundWords = [...new Set([...foundReceiptWords, ...foundAlreadyWords])].slice(0, 4);
      const alreadyControl = checkin.alreadySelector
        ? currentResultControl(checkin.alreadySelector)
        : null;
      const successControl = checkin.successSelector
        ? currentResultControl(checkin.successSelector)
        : null;
      const pageText = document.body?.innerText ?? document.body?.textContent ?? ``;
      const hasCheckinContext = /签到|簽到|打卡|check[\s-]?in|sign[\s-]?in/i.test(pageText);
      const rewardReceiptOnly =
        !submittedReward &&
        !checkin.successText?.length &&
        foundReceiptWords.length > 0 &&
        foundReceiptWords.every((word) =>
          __contentScope.ep.some((rewardWord) => word === rewardWord),
        ) &&
        !hasCheckinContext;
      if (rewardReceiptOnly)
        return {
          kind: `already`,
          words: foundWords,
          signature: [...receiptEvidence, ...alreadyEvidence].join(`|`),
        };
      if (!submittedReward && !submittedCheckin && (alreadyControl || foundAlreadyWords.length))
        return {
          kind: `already`,
          words:
            foundWords.length > 0
              ? foundWords
              : [(0, __contentScope.L)(alreadyControl).trim().slice(0, 240)],
          signature: [...alreadyEvidence, alreadyControl && (0, __contentScope.L)(alreadyControl)]
            .filter(Boolean)
            .join(`|`),
        };
      if (successControl || foundReceiptWords.length)
        return {
          kind: `success`,
          words:
            foundReceiptWords.length > 0
              ? foundWords
              : [(0, __contentScope.L)(successControl).trim().slice(0, 240)],
          signature: [...receiptEvidence, successControl && (0, __contentScope.L)(successControl)]
            .filter(Boolean)
            .join(`|`),
        };
      const completedCheckin =
        alreadyControl ||
        foundAlreadyWords.some((word) => /签到|簽到|打卡|checked\s+in/i.test(word));
      if (
        submittedCheckin
          ? completedCheckin && !checkin.claimConfirmSelector
          : alreadyControl || foundAlreadyWords.length
      )
        return {
          kind: submittedCheckin ? 'success' : 'already',
          words:
            foundWords.length > 0
              ? foundWords
              : [(0, __contentScope.L)(alreadyControl).trim().slice(0, 240)],
          signature: [...alreadyEvidence, alreadyControl && (0, __contentScope.L)(alreadyControl)]
            .filter(Boolean)
            .join(`|`),
        };
      return { kind: `unknown`, words: [] };
    }
    return (0, __contentScope.Wu)(document.body);
  }

  function readWorkflowResult(e) {
    const successWords = (0, __contentScope.readCheckinResultWords)(e, __contentScope.tt);
    if (successWords.length > 0) return { kind: `success`, words: successWords.slice(0, 4) };
    const alreadyWords = (0, __contentScope.readCheckinResultWords)(e, __contentScope.F);
    return alreadyWords.length > 0
      ? { kind: `already`, words: alreadyWords.slice(0, 4) }
      : { kind: `unknown` };
  }

  function describeWorkflowOutcome(e, t) {
    return e.kind === `success`
      ? (t.push(`工作流结束后页面出现签到成功证据：${e.words.join(`、`)}`),
        { status: `success`, message: `工作流命中签到成功证据` })
      : e.kind === `already`
        ? (t.push(`工作流结束后页面显示今日已完成：${e.words.join(`、`)}`),
          { status: `already`, message: `工作流确认今日签到已完成` })
        : (t.push(
            `工作流步骤已执行完，但页面上没有出现签到成功或已签到的证据；结果交由余额等其它证据判定`,
          ),
          {
            status: `unknown`,
            message: `工作流步骤已执行完，未读到签到结果证据`,
          });
  }

  function normalizeWorkflowPath(e) {
    return e.replace(__contentScope.Ku, ``) || `/`;
  }

  function readWorkflowUrl(e) {
    try {
      let t = new URL(e, `https://learning.invalid`),
        n = t.hash.slice(1),
        r = (0, __contentScope.qu)(n.startsWith(`/`) ? n : t.pathname);
      return (
        !/(?:^|\/)(?:login|sign-?in|auth|oauth|register|password)(?:\/|$)/i.test(r) &&
        /^\/(?:dashboard|console|profile|personal|account|user|me|check-?in|daily|rewards?|lottery|draw|prize)(?:\/|$)/i.test(
          r,
        )
      );
    } catch {
      return false;
    }
  }

  function isCheckinControl(e) {
    let t = (0, __contentScope.L)(e);
    if (
      !__contentScope.ct.test(t) ||
      __contentScope.lt.test(t) ||
      __contentScope.Yu.test(t) ||
      e.closest(`nav, [role="navigation"], [role="menu"], [role="menubar"], [role="tablist"]`) ||
      e.matches(`[role="menuitem"], [role="tab"], [role="link"], [aria-expanded]`) ||
      (e.hasAttribute(`aria-haspopup`) && e.getAttribute(`aria-haspopup`) !== `false`) ||
      e.closest(`form`)?.querySelector(`input[type="password"]`)
    )
      return false;
    if (e.matches(`a[href]`))
      try {
        let t = new URL(e.getAttribute(`href`), location.href);
        if (
          t.origin !== location.origin ||
          t.pathname !== location.pathname ||
          t.search !== location.search ||
          (t.hash && t.hash !== location.hash)
        )
          return false;
      } catch {
        return false;
      }
    let n = `button, a[href], input[type="button"], input[type="submit"], [role="button"], [onclick]`;
    return (e.closest(n) && e.closest(n) !== e) || e.querySelector(n)
      ? false
      : e.matches(n) || getComputedStyle(e).cursor === `pointer`;
  }

  function findCheckinControl(e = document, t) {
    let n = (0, __contentScope.z)(e).filter(
        (e) =>
          (0, __contentScope.Zu)(e) &&
          (!t || (0, __contentScope.Md)({ ...t, text: void 0 }, e) === null),
      ),
      r = (e) =>
        (0, __contentScope.et)(
          checkinMessageWithoutTotals((0, __contentScope.L)(e)),
          __contentScope.F,
        ),
      i = n.filter(
        (e) =>
          !(0, __contentScope.R)(e) &&
          r(e).length === 0 &&
          e.getAttribute(`aria-busy`) !== `true` &&
          !__contentScope.Xu.test((0, __contentScope.L)(e)),
      );
    if (i.length === 1) {
      let e = i[0];
      return {
        kind: `action`,
        element: e,
        label: (0, __contentScope.L)(e).slice(0, 60),
      };
    }
    if (i.length > 1) return { kind: `ambiguous`, count: i.length };
    let a = n.filter(
      (e) =>
        (0, __contentScope.R)(e) &&
        r(e).length > 0 &&
        !isExcludedCheckinResult(e, checkinMessageWithoutTotals((0, __contentScope.L)(e))),
    );
    return a.length === 1
      ? { kind: `already`, words: r(a[0]) }
      : a.length > 1
        ? { kind: `ambiguous`, count: a.length }
        : { kind: `none` };
  }

  function isSubmissionStep(e) {
    if ((e.gesture && e.gesture !== `click`) || (e.key && ![`Enter`, `Space`].includes(e.key)))
      return false;
    let t = /text=(.+)$/i.exec(e.selector.trim())?.[1]?.trim() || e.fingerprint?.text?.trim() || ``;
    return !t || !__contentScope.ct.test(t) ? false : !__contentScope.lt.test(t);
  }
  Object.assign(operations, {
    la: localDateParts,
    ua: parseRewardDate,
    da: readDatedReward,
    fa: usesPointsBalance,
    pa: currentPagePath,
    ma: readBalanceText,
    Ca: hasRewardEvidence,
    Ea: parseRewardAmount,
    Da: readDisplayedReward,
    Oa: readRewardObservation,
    ka: limitRewardText,
    Aa: readRewardWithoutTotals,
    ja: applyObservedReward,
    La: parsePointsBalance,
    Ra: getBalanceEndpoints,
    za: readBalanceSnapshot,
    Ba: requestPointsBalance,
    Ha: requestBalance,
    Ga: describeBalanceChange,
    Bu: readPageText,
    Vu: readElementText,
    Hu: classifyResultText,
    readCheckinResultWords,
    Uu: detectCheckinResult,
    Wu: readWorkflowResult,
    Gu: describeWorkflowOutcome,
    qu: normalizeWorkflowPath,
    Ju: readWorkflowUrl,
    Zu: isCheckinControl,
    Qu: findCheckinControl,
    $u: isSubmissionStep,
  });
  return {
    applyDisplayedReward,
    isExcludedCheckinResult,
    currentResultControl,
    readCheckinResultWords,
  };
}
