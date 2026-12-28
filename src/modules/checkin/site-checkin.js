import { checkinRules } from '../../../output/rust/checkin-rules.js';
import {
  checkinMessageWithoutTotals,
  checkinRequestHeaders,
  loginCheckinConfirmed,
  readCheckinResponse,
} from '../../shared/checkin-results.js';

export function registerSiteCheckin(
  __contentScope,
  operations,
  {
    applyDisplayedReward,
    isExcludedCheckinResult,
    currentResultControl,
    readCheckinResultWords,
    findVisibleLogoutControl,
  },
) {
  function normalizeLotteryPath(e) {
    return e.replace(/\/+$/, ``) || `/`;
  }

  function readLotteryPageText() {
    return document.body?.innerText ?? document.body?.textContent ?? ``;
  }

  function matchesLotteryPage(e) {
    return e.test((0, __contentScope.no)());
  }

  function readLotteryLabel(e) {
    return (0, __contentScope.L)(e).replace(/\s+/g, ` `).trim();
  }

  function findDailyReceipt() {
    return (
      (0, __contentScope.z)().find((e) => {
        let t = (0, __contentScope.io)(e);
        return /(?:今日|今天)?(?:已签到|已经签到|已签)/.test(t);
      }) ?? ((0, __contentScope.ro)(/(?:今日|今天)已签到|已经签到|签到成功/) ? document.body : null)
    );
  }

  function findDailyButton() {
    return (
      (0, __contentScope.z)()
        .filter((e) => !(0, __contentScope.R)(e))
        .filter((e) => {
          let t = (0, __contentScope.io)(e);
          return (
            /^(?:立即签到|签到|check[ -]?in now|sign[ -]?in)$/i.test(t) ||
            (/立即签到/.test(t) && t.length <= 24) ||
            (/签到/.test(t) && !/(?:已|今日|今天|历史|记录)/.test(t) && t.length <= 20)
          );
        })
        .sort((e, t) => (0, __contentScope.io)(e).length - (0, __contentScope.io)(t).length)[0] ??
      null
    );
  }

  function findLotteryLink() {
    let e = [...document.querySelectorAll(`a[href]`)]
      .filter((e) => (0, __contentScope.O)(e))
      .filter((e) => {
        try {
          let t = new URL(e.href, location.href);
          return (
            t.origin === location.origin && (0, __contentScope.to)(t.pathname) === __contentScope.Ja
          );
        } catch {
          return false;
        }
      });
    return (
      (e.find((e) => /浮梦引光/.test((0, __contentScope.io)(e))) ?? e[0]) ||
      ([
        ...document.querySelectorAll(
          `a, button, [role="button"], [role="menuitem"], [role="link"], [onclick], [class*="cursor-pointer" i], li, span, div`,
        ),
      ]
        .filter((e) => {
          let t = (e.textContent ?? ``).replace(/\s+/g, ` `).trim();
          return /浮梦引光/.test(t) && t.length <= 24;
        })
        .filter((e) => (0, __contentScope.O)(e))
        .filter((e) => !(0, __contentScope.R)(e))
        .map((e) => {
          let t = (0, __contentScope.io)(e),
            n = e.getBoundingClientRect(),
            r = t === `浮梦引光` ? 100 : 40;
          return (
            e.matches(`a, button, [role="button"], [role="menuitem"], [role="link"]`) && (r += 25),
            e.matches(`[onclick], [class*="cursor-pointer" i]`) && (r += 12),
            n.width <= 240 && n.height <= 80 && (r += 15),
            {
              element: e,
              score: r,
              area: Math.max(1, n.width * n.height),
              length: t.length,
            }
          );
        })
        .sort((e, t) => t.score - e.score || e.area - t.area || e.length - t.length)[0]?.element ??
        null)
    );
  }

  function findLotteryPanel() {
    return [...document.querySelectorAll(`.lottery-page`)].find(__contentScope.O) ?? null;
  }

  function findLotteryButton() {
    return (
      [...document.querySelectorAll(`button.lottery-board-center`)].find(__contentScope.O) ?? null
    );
  }

  function readDrawLabel(e) {
    return (0, __contentScope.io)(e.querySelector(`:scope > span`) ?? e);
  }

  function hasDrawReceipt() {
    let e = (0, __contentScope.co)(),
      t = (0, __contentScope.lo)();
    if (!e && !t) return (0, __contentScope.ro)(__contentScope.eo);
    let n = e ?? document,
      r = n.querySelector(`.lottery-notice`);
    if (
      r &&
      (0, __contentScope.O)(r) &&
      /今日梦火抽签次数已耗尽|\bThis draw is complete\b|\bYou have already drawn today\b/i.test(
        (0, __contentScope.io)(r),
      )
    )
      return true;
    if (!t || !(0, __contentScope.R)(t) || !__contentScope.eo.test((0, __contentScope.uo)(t)))
      return false;
    let i = n.querySelector(`.lottery-page-heading`);
    return (
      !!i &&
      (0, __contentScope.O)(i) &&
      /(?:\bWon\s+|抽中\s*[:：]\s*)\S/i.test((0, __contentScope.io)(i))
    );
  }

  function matchesDrawLabel(e) {
    return (
      e.length <= 80 &&
      /抽奖|\b(?:start\s+)?draw\b/i.test(e) &&
      !__contentScope.eo.test(e) &&
      !/已抽奖|次数已用完|历史|记录|说明|规则|\b(?:drawing|history|records?|rules?)\b/i.test(e)
    );
  }

  function findDrawAction() {
    let e = (0, __contentScope.lo)();
    if (e || (0, __contentScope.co)())
      return (
        (__contentScope.ho = null),
        e && !(0, __contentScope.R)(e) && (0, __contentScope.po)((0, __contentScope.uo)(e))
          ? e
          : null
      );
    let t = Date.now();
    if (
      t - __contentScope.mo < __contentScope.Qa &&
      __contentScope.ho?.isConnected &&
      (0, __contentScope.O)(__contentScope.ho) &&
      !(0, __contentScope.R)(__contentScope.ho) &&
      (0, __contentScope.po)((0, __contentScope.io)(__contentScope.ho))
    )
      return __contentScope.ho;
    __contentScope.mo = t;
    let n = (0, __contentScope.z)(),
      r = [
        ...document.querySelectorAll(
          `button, [role="button"], a, [onclick], [class*="cursor-pointer" i], [class*="card" i], div, span`,
        ),
      ]
        .filter((e) => (0, __contentScope.po)((e.textContent ?? ``).replace(/\s+/g, ` `).trim()))
        .slice(0, __contentScope.$a)
        .filter((e) => (0, __contentScope.O)(e));
    return (
      (__contentScope.ho =
        [...new Set([...n, ...r])]
          .filter((e) => !(0, __contentScope.R)(e))
          .map((e) => ({ element: e, text: (0, __contentScope.io)(e) }))
          .filter(({ element: e, text: t }) => {
            if (!(0, __contentScope.po)(t)) return false;
            let n = e.getBoundingClientRect();
            return n.width >= 42 && n.height >= 42 && n.width <= 520 && n.height <= 520;
          })
          .map(({ element: e, text: t }) => {
            let n = e.getBoundingClientRect(),
              r = Math.max(1, n.width),
              i = Math.max(1, n.height),
              a = r / i,
              o = n.left + r / 2,
              s = n.top + i / 2,
              c = window.innerWidth / 2,
              l = window.innerHeight / 2,
              u = t === `抽奖` ? 140 : 70;
            return (
              a >= 0.72 && a <= 1.4 ? (u += 30) : (a < 0.45 || a > 2.2) && (u -= 35),
              e.matches(`button, [role="button"], [onclick], [class*="cursor-pointer" i]`) &&
                (u += 18),
              (u -= Math.hypot(o - c, s - l) / 80),
              { element: e, text: t, score: u, area: r * i }
            );
          })
          .sort((e, t) => t.score - e.score || e.area - t.area || e.text.length - t.text.length)[0]
          ?.element ?? null),
      __contentScope.ho
    );
  }

  async function waitForLotteryState(e, t, n = 150) {
    let r = Date.now() + t;
    for (; Date.now() <= r;) {
      if (e()) return true;
      await (0, __contentScope.w)(Math.min(n, Math.max(1, r - Date.now())));
    }
    return false;
  }

  async function clickLotteryControl(e, t, n, r, i, a = false) {
    if (!r()) throw new __contentScope.K(`一梦五千年未找到${n}`);
    if (i.beforeAction && !(await i.beforeAction()))
      throw new __contentScope.K(`一梦五千年点击${n}前的人机验证未完成`);
    let o = r();
    if (!o) throw new __contentScope.K(`一梦五千年完成人机验证后未找到${n}`);
    for (let i = 0; i < 3; i += 1) {
      let a = await (0, __contentScope.B)(o, e, t, `一梦五千年 ${n}`),
        s = r();
      if (o.isConnected && s === o) {
        if (a) throw new __contentScope.K(`一梦五千年${n}仍被弹窗遮挡`);
        break;
      }
      if (i === 2) throw new __contentScope.K(`一梦五千年页面持续重绘，无法稳定定位${n}，未点击`);
      if (
        (t.push(`一梦五千年公告处理后重新定位${n}`),
        await (0, __contentScope._o)(() => !!r(), 1e3),
        (o = r()),
        !o)
      )
        throw new __contentScope.K(`一梦五千年页面重绘后未找到可用的${n}，未点击`);
    }
    a && t.push(`一梦五千年即将点击${n}`);
    try {
      if (i.beforeDispatch && !(await i.beforeDispatch()))
        throw new __contentScope.K(`一梦五千年当前会话已变化，停止后续点击`);
      await (0, __contentScope.M)(o, { mayNavigate: a });
    } catch (e) {
      throw new __contentScope.K(
        `一梦五千年点击${n}失败: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!a && (t.push(`一梦五千年已点击${n}`), i.afterAction && !(await i.afterAction())))
      throw new __contentScope.K(`一梦五千年点击${n}后的人机验证未完成`);
  }

  function readDrawResult() {
    let e = [
        ...new Set(
          (0, __contentScope.z)()
            .map((e) => (0, __contentScope.io)(e))
            .filter((e) => e && e.length <= 20),
        ),
      ].slice(0, 10),
      t = [
        ...new Set(
          [...document.querySelectorAll(`a[href]`)]
            .filter((e) => (0, __contentScope.O)(e))
            .map((e) => {
              try {
                let t = new URL(e.href, location.href);
                return t.origin === location.origin ? (0, __contentScope.to)(t.pathname) : ``;
              } catch {
                return ``;
              }
            })
            .filter(Boolean),
        ),
      ].slice(0, 10),
      n = [];
    return (
      e.length && n.push(`可点元素：${e.join(` / `)}`),
      t.length && n.push(`同源链接：${t.join(` / `)}`),
      n.join(`；`) || `页面上没有可见的可点元素或同源链接`
    );
  }

  async function completeDailyCheckin(e, t, n) {
    (0, __contentScope.ao)()
      ? t.push(`一梦五千年页面显示今日已签到，继续进入浮梦引光`)
      : (await (0, __contentScope._o)(() => !!(0, __contentScope.oo)(), __contentScope.Za))
        ? (await (0, __contentScope.vo)(e, t, `每日签到`, __contentScope.oo, n),
          (await (0, __contentScope._o)(() => !!(0, __contentScope.ao)(), __contentScope.Xa))
            ? t.push(`一梦五千年每日签到已确认完成`)
            : t.push(`一梦五千年点击每日签到后未出现已签到状态，继续进入浮梦引光`))
        : t.push(`一梦五千年个人页没有签到入口（站点已改为只有抽奖），直接进入浮梦引光`);
    let r = new URL(__contentScope.Ja, location.href).href;
    return (0, __contentScope.so)()
      ? (await (0, __contentScope.vo)(e, t, `浮梦引光`, __contentScope.so, n, true),
        (await (0, __contentScope._o)(
          () => (0, __contentScope.to)(location.pathname) === __contentScope.Ja,
          1200,
        ))
          ? await (0, __contentScope.xo)(e, t, n)
          : (t.push(`一梦五千年点击「浮梦引光」后路径未变，改为直接进入 ${__contentScope.Ja}`),
            { status: `navigate`, url: r }))
      : (t.push(
          `一梦五千年未在页面上找到「浮梦引光」入口，直接进入 ${__contentScope.Ja}（${(0, __contentScope.yo)()}）`,
        ),
        { status: `navigate`, url: r });
  }

  async function completeLotteryDraw(e, t, n) {
    if ((0, __contentScope.fo)())
      return (
        t.push(`一梦五千年页面显示今日已抽，本次不重复抽奖`),
        { status: `already`, message: `一梦五千年今日已抽` }
      );
    t.push(`一梦五千年等待本账号抽奖状态和中央按钮就绪`);
    let r = await (0, __contentScope._o)(
      () => (0, __contentScope.fo)() || !!(0, __contentScope.go)(),
      __contentScope.Ya,
    );
    if ((0, __contentScope.fo)())
      return (
        t.push(`一梦五千年已确认本账号今日已抽，本次不重复抽奖`),
        { status: `already`, message: `一梦五千年今日已抽` }
      );
    if (!r) {
      if ((0, __contentScope.co)() || (0, __contentScope.lo)()) {
        let e = (0, __contentScope.lo)();
        throw new __contentScope.K(
          `一梦五千年抽奖状态尚未就绪：中央按钮「${e ? (0, __contentScope.io)(e) : `尚未出现`}」，没有本账号今日已抽的确认，未点击也未标记已抽`,
        );
      }
      throw new __contentScope.K(
        `一梦五千年抽奖页未找到中央抽奖方块（${(0, __contentScope.yo)()}）`,
      );
    }
    if (
      (await (0, __contentScope.vo)(e, t, `中央抽奖方块`, __contentScope.go, n),
      !(await (0, __contentScope._o)(__contentScope.fo, __contentScope.Xa)))
    )
      throw new __contentScope.K(`一梦五千年抽奖后未出现“今日已抽”状态`);
    return (
      t.push(`一梦五千年抽奖已确认完成`),
      { status: `success`, message: `一梦五千年抽奖已完成` }
    );
  }

  async function executeLeileiDaily(e, t, n = {}) {
    let r;
    try {
      r = new URL(e.loginUrl);
    } catch {
      return { status: `failed`, message: `一梦五千年专用流程的登录地址无效` };
    }
    if (
      r.protocol !== `https:` ||
      r.hostname.toLowerCase() !== __contentScope.Ka ||
      r.port !== `` ||
      location.hostname.toLowerCase() !== __contentScope.Ka ||
      location.origin !== r.origin
    )
      return {
        status: `failed`,
        message: `leilei-daily 仅允许在 fapi.leileihog.top 同源页面执行`,
      };
    try {
      let r = (0, __contentScope.to)(location.pathname);
      if (r === __contentScope.qa) return await (0, __contentScope.bo)(e, t, n);
      if (r === __contentScope.Ja) return await (0, __contentScope.xo)(e, t, n);
      let i = new URL(__contentScope.Ja, location.href).href;
      return (t.push(`一梦五千年流程直接进入浮梦引光抽奖页`), { status: `navigate`, url: i });
    } catch (e) {
      return {
        status: `failed`,
        message:
          e instanceof __contentScope.K
            ? e.message
            : `一梦五千年流程异常: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }

  function isCaptchaProviderUrl(e) {
    try {
      let t = new URL(e);
      return (
        t.protocol === `https:` &&
        [
          `turing.captcha.qcloud.com`,
          `ca.turing.captcha.qcloud.com`,
          `turing.captcha.gtimg.com`,
          `global.turing.captcha.gtimg.com`,
        ].includes(t.hostname)
      );
    } catch {
      return false;
    }
  }

  function parseCheckinResponse(status, contentType, body, words) {
    return readCheckinResponse(status, contentType, body, words, __contentScope.yf);
  }

  function matchesResultWords(e, t) {
    return (0, __contentScope.et)(e, t).length > 0;
  }

  function normalizeCheckinPath(e) {
    return e.length > 1 ? e.replace(/\/+$/, ``) : e;
  }

  function isCheckinPage(e, t, n = location.href) {
    if (!t.url || !(0, __contentScope.W)(e, t.url)) return !t.url;
    try {
      let e = new URL(t.url, n),
        r = new URL(n);
      return (
        r.origin === e.origin &&
        (0, __contentScope.Of)(r.pathname) === (0, __contentScope.Of)(e.pathname) &&
        (!e.search || r.search === e.search) &&
        (!e.hash || r.hash === e.hash)
      );
    } catch {
      return false;
    }
  }

  function asResponseObject(e) {
    return typeof e == `object` && e && !Array.isArray(e) ? e : null;
  }

  function readResponseMessage(e) {
    let t = (0, __contentScope.Af)(e.data),
      n = e.message ?? e.msg ?? t?.message ?? t?.msg;
    return typeof n == `string` ? n : ``;
  }

  function parseResponseBody(e) {
    try {
      return (0, __contentScope.Af)(JSON.parse(e));
    } catch {
      return null;
    }
  }

  function readLoginCheckinReceipt(checkin, options) {
    const result = (0, __contentScope.Uu)(checkin);
    if (!loginCheckinConfirmed(result.kind, options.loginHappenedThisRun, false))
      return {
        status: `unverified`,
        message: `页面没有显示今天的签到结果，无法确认「登录即签到」已完成`,
      };
    return result.kind === `already`
      ? { status: `already`, message: `页面显示今日已签到` }
      : { status: `success`, message: `本轮登录后页面显示签到成功` };
  }

  function unconfirmedCheckinClick(steps, reason, previousResult, submittedReward = false) {
    steps.push(`浏览器未确认点击（${reason}）。只核对页面和余额，不重复点击`);
    return {
      status: 'click-unconfirmed',
      message: '浏览器未确认点击，未能确认本次签到结果，未重复点击',
      previousResult,
      submittedReward,
    };
  }

  function readUnconfirmedClick(settings, outcome, steps) {
    if (settings?.claimConfirmSelector && !outcome.submittedReward) return outcome;
    const receipt = (0, __contentScope.Uu)(settings, outcome.submittedReward);
    if (receipt.kind === 'unknown' || receipt.kind === outcome.previousResult) return outcome;
    const message = '点击后页面新出现签到完成提示';
    steps.push(message);
    return { status: 'success', message };
  }

  async function executeSiteCheckin(site, steps, actions = {}) {
    let settings = site.checkin,
      method = settings?.method ?? `auto`;
    const source = ['current', 'button', 'login', 'relogin'][
      checkinRules().checkin_balance_source(
        method === 'relogin',
        method === 'button' && !!actions.buttonBalanceBefore,
        method === 'none' && !!actions.loginCheckinBalanceBefore,
      )
    ];
    const compareAfterAction = source !== 'relogin',
      resumedButton = source === 'button',
      loginBaseline = source === 'login' ? actions.loginCheckinBalanceBefore : undefined,
      hasSavedBaseline = resumedButton || !!loginBaseline,
      pageBalance = source === 'current' ? await (0, __contentScope.za)(site, steps) : null,
      balanceBefore = resumedButton ? actions.buttonBalanceBefore : (loginBaseline ?? pageBalance);
    (resumedButton && steps.push(`已恢复签到按钮点击前的余额基线，继续核对页面终态`),
      loginBaseline && steps.push(`已恢复本轮登录前的账号余额基线，开始核对今日总额度增加量`));
    let textBefore = compareAfterAction ? (document.body?.innerText ?? ``) : ``,
      submission = await (0, __contentScope.executeCheckinMethod)(
        site,
        settings,
        method,
        steps,
        actions,
        balanceBefore,
      ),
      outcome =
        resumedButton && submission.status === `already`
          ? { status: `success`, message: `签到按钮提交后页面显示已完成` }
          : submission;
    resumedButton &&
      submission.status === `already` &&
      steps.push(`签到按钮提交后的新页面已显示完成状态`);
    let actionFinished =
      outcome.status !== `navigate` &&
      outcome.status !== `relogin` &&
      outcome.status !== `interrupted`;
    if (compareAfterAction && actionFinished) {
      const sampleLimit = checkinRules().balance_sample_limit(
        outcome.status === 'already' && !hasSavedBaseline,
        method !== 'api' && outcome.status === 'success',
        !!balanceBefore,
        !!balanceBefore?.fromVisibleText,
        outcome.status === 'failed',
        outcome.status === 'click-unconfirmed',
      );
      let balanceAfter = null,
        metrics = { verdict: `unknown` },
        visibleReward = null,
        quotaPerUnit =
          site.adapter?.quotaPerUnit ??
          ((0, __contentScope.$r)(site).family === __contentScope.s.NEW_API ? 5e5 : 1);
      const waitingForReceipt = ['unverified', 'click-unconfirmed'].includes(outcome.status);
      if (outcome.status === 'click-unconfirmed')
        outcome = readUnconfirmedClick(settings, outcome, steps);
      for (let attempt = 0; attempt < sampleLimit; attempt += 1) {
        await (0, __contentScope.w)(attempt === 0 ? 800 : 1e3);
        const snapshot = await (0, __contentScope.za)(site);
        if (snapshot) balanceAfter = snapshot;
        if (outcome.status === 'click-unconfirmed') {
          outcome = readUnconfirmedClick(settings, outcome, steps);
        } else if (method === `none` && outcome.status === `unverified`) {
          outcome = readLoginCheckinReceipt(site.checkin, actions);
          if (outcome.status !== `unverified`) steps.push(outcome.message);
        }
        if (balanceBefore) metrics = (0, __contentScope.Wa)(balanceBefore, balanceAfter ?? void 0);
        if (
          outcome.status === 'success' ||
          (['failed', 'click-unconfirmed'].includes(outcome.status) &&
            !settings?.claimConfirmSelector)
        )
          visibleReward = (0, __contentScope.Oa)(
            textBefore,
            document.body?.innerText ?? '',
            quotaPerUnit,
          );
        if (visibleReward || metrics.verdict === 'rewarded') break;
        if (waitingForReceipt && ['success', 'already'].includes(outcome.status)) break;
        if (!balanceBefore && balanceAfter && !waitingForReceipt) break;
      }
      if (outcome.status === 'already' && !hasSavedBaseline) {
        let ledgerReward = (0, __contentScope.Da)(document.body?.innerText ?? ``, quotaPerUnit);
        if (ledgerReward != null)
          ((metrics = applyDisplayedReward(metrics, ledgerReward, `checkin-ledger`, balanceAfter)),
            steps.push(
              `页面记录今日签到奖励 ${(0, __contentScope.Kr)(ledgerReward.reward, { quotaPerUnit }, ledgerReward.symbol)}（本轮未重复点击）`,
            ));
        else {
          metrics = { ...metrics, verdict: `unknown`, source: `checkin-ledger` };
          delete metrics.reward;
        }
      }
      if (visibleReward) {
        metrics = applyDisplayedReward(metrics, visibleReward, 'visible-reward', balanceAfter);
        steps.push(
          `页面显示本次签到奖励 ${(0, __contentScope.Kr)(visibleReward.reward, { quotaPerUnit }, visibleReward.symbol)}`,
        );
      } else if (outcome.status === 'success') {
        metrics = (0, __contentScope.ja)(
          metrics,
          { before: textBefore, after: document.body?.innerText ?? '' },
          quotaPerUnit,
        );
      }
      if (outcome.status === 'click-unconfirmed')
        outcome = { status: 'failed', message: outcome.message };
      let balanceDescription = (0, __contentScope.Ga)(
        metrics,
        site.adapter?.quotaPerUnit,
        (0, __contentScope.$r)(site).family,
      );
      if (
        (balanceDescription && steps.push(balanceDescription),
        balanceAfter
          ? await actions.saveBalance?.(balanceAfter)
          : steps.push(`未能读到余额，界面上这个账号的余额会显示为未获取`),
        outcome.status === `failed` && metrics.verdict === `rewarded`)
      ) {
        let fromMessage = metrics.source === `visible-reward`;
        return (
          steps.push(
            fromMessage
              ? `页面结果提示未及时出现，但签到卡奖励文案确认已到账`
              : `页面结果提示未及时出现，但额度守恒差分确认奖励已到账`,
          ),
          {
            status: `success`,
            message: fromMessage ? `页面奖励文案确认签到奖励已到账` : `额度差分确认签到奖励已到账`,
            metrics,
          }
        );
      }
      return outcome.status === `unverified` &&
        method === `none` &&
        loginCheckinConfirmed(
          outcome.status,
          actions.loginHappenedThisRun,
          !!loginBaseline && metrics.verdict === `rewarded`,
        )
        ? (steps.push(`页面没有签到控件也没有完成文案，但登录前余额差分确认奖励已到账`),
          {
            status: `success`,
            message: `额度差分确认登录即签到已到账`,
            metrics,
          })
        : balanceBefore || visibleReward != null || metrics.source === `checkin-ledger`
          ? { ...outcome, metrics }
          : outcome;
    }
    return outcome;
  }

  const checkinMethods = new Map([
    ['auto', executeAutoCheckin],
    ['none', (site, settings, steps, actions) => readLoginCheckinReceipt(settings, actions)],
    ['api', executeApiCheckin],
    ['button', executeButtonCheckin],
    ['claim', executeClaimCheckin],
    ['workflow', executeWorkflowCheckin],
    ['relogin', beginReloginCheckin],
  ]);

  async function executeCheckinMethod(site, settings, method, steps, actions, balanceBefore) {
    const execute = checkinMethods.get(method);
    if (!execute) {
      const message = '未知签到方式: ' + method;
      steps.push(message);
      return { status: 'failed', message };
    }
    return execute(site, settings, steps, actions, balanceBefore);
  }

  function executeAutoCheckin(site, settings, steps, actions) {
    steps.push(
      settings?.workflow === undefined
        ? '当前为自动识别签到：按本站适配与当前页面寻找签到入口'
        : '当前为自动识别签到：不回放旧学习记录，按本站适配与当前页面寻找签到入口',
    );
    return findAndSubmitCheckin(site, settings, steps, actions);
  }

  async function executeWorkflowCheckin(site, settings, steps, actions) {
    steps.push(`当前为学习流程回放：执行本站明确启用的已保存步骤`);
    let outcome = await (0, __contentScope.mf)(site, settings?.workflow, steps, {
      checkpoint: actions.workflowCheckpoint,
      beforeAction: actions.beforeCheckinClick,
      beforeCheckinSubmit: actions.beforeCheckinSubmit,
      afterAction: actions.afterCheckinClick,
      beforeNavigate: actions.beforeWorkflowNavigate,
      whileWaitingForResult: actions.whileWaitingForCheckinResult,
      get workflowRouteIndex() {
        return actions.workflowRouteIndex;
      },
      saveWorkflowRouteIndex: actions.saveWorkflowRouteIndex,
    });
    return outcome.status === `unknown` ? { status: `failed`, message: outcome.message } : outcome;
  }

  async function zf(e, t) {
    if (!e.beforeCheckinClick) return true;
    let n = await e.beforeCheckinClick();
    return (n || t.push(__contentScope.Rf), n);
  }

  async function waitForCheckinResult(e) {
    if (!e.whileWaitingForCheckinResult) return { resolved: true, pauseMs: 0 };
    let t = Date.now(),
      n = await e.whileWaitingForCheckinResult();
    return { resolved: n.resolved, pauseMs: n.detected ? Date.now() - t : 0 };
  }

  function findSubmitControl(e, t) {
    let n = t?.buttonSelector ? (0, __contentScope.D)(t.buttonSelector) : null,
      r = (0, __contentScope.z)()
        .filter((t) => {
          let n = (0, __contentScope.L)(t);
          return (
            !(0, __contentScope.R)(t) &&
            (0, __contentScope.Wf)(t) &&
            !(0, __contentScope.Gf)(t) &&
            __contentScope.ct.test(n) &&
            !__contentScope.lt.test(n) &&
            !(0, __contentScope.I)(n, e)
          );
        })
        .sort(
          (e, t) =>
            +!(0, __contentScope.vt)(e) - !(0, __contentScope.vt)(t) ||
            (0, __contentScope.Kf)(e) - (0, __contentScope.Kf)(t) ||
            (0, __contentScope.L)(e).length - (0, __contentScope.L)(t).length,
        ),
      i =
        n && !(0, __contentScope.R)(n) && !(0, __contentScope.I)((0, __contentScope.L)(n), e)
          ? [n]
          : [];
    return [...new Set([...i, ...r])];
  }

  function findAlreadyCheckedControl(alreadyWords) {
    return (
      (0, __contentScope.z)().find((control) => {
        if (!(0, __contentScope.R)(control)) return false;
        const label = checkinMessageWithoutTotals((0, __contentScope.L)(control));
        return (
          (0, __contentScope.I)(label, alreadyWords) && !isExcludedCheckinResult(control, label)
        );
      }) ?? null
    );
  }

  function readAlreadyCheckedState(e, t) {
    return (
      (e?.alreadySelector ? currentResultControl(e.alreadySelector) : null) ??
      (0, __contentScope.Hf)(t)
    );
  }

  function isNavigationControl(e) {
    return (0, __contentScope.vt)(e)
      ? true
      : e.closest(
            [
              `nav`,
              `aside`,
              `[role="navigation"]`,
              `[role="menu"]`,
              `[role="menubar"]`,
              `[class*="sidebar" i]`,
              `[class*="side-bar" i]`,
              `[class*="sider" i]`,
              `[class*="menu" i]`,
            ].join(`, `),
          )
        ? false
        : e.matches(`button, input[type="button"], input[type="submit"], [role="button"]`) ||
            e instanceof HTMLAnchorElement
          ? true
          : !e.querySelector(
              [
                `button`,
                `[role="button"]`,
                `input[type="button"]`,
                `input[type="submit"]`,
                `a[href]`,
                `[onclick]`,
              ].join(`, `),
            ) &&
            e.children.length <= 2 &&
            (0, __contentScope.L)(e).replace(/\s+/g, ` `).length <= 40;
  }

  function isNavigationLink(e) {
    if (!(e instanceof HTMLAnchorElement) || e.getAttribute(`role`)?.toLowerCase() === `button`)
      return false;
    let t = e.getAttribute(`href`)?.trim() ?? ``;
    if (!t || t === `#` || /^javascript:/i.test(t)) return false;
    try {
      let e = new URL(t, location.href);
      return e.protocol === `http:` || e.protocol === `https:`;
    } catch {
      return false;
    }
  }

  function isButtonControl(e) {
    return e.matches(`button, input[type="button"], input[type="submit"], [role="button"]`)
      ? 0
      : e instanceof HTMLAnchorElement
        ? 1
        : 2;
  }

  function matchesPageAddress(e, t) {
    try {
      let n = new URL(e, location.href),
        r = new URL(t, location.href);
      return (
        n.origin === r.origin &&
        n.pathname === r.pathname &&
        n.search === r.search &&
        n.hash === r.hash
      );
    } catch {
      return false;
    }
  }

  function getPageAddress(e) {
    let t = new URL(e, location.href);
    return `${t.pathname}${t.search}${t.hash}`;
  }

  async function expandCheckinMenu(e, t) {
    let n = [...document.querySelectorAll(`[aria-expanded="false"]`)]
      .filter((e) => (0, __contentScope.O)(e))
      .filter((e) => {
        let t = (0, __contentScope.L)(e).replace(/\s+/g, ` `).trim();
        if (!t || t.length > 40) return false;
        let n = t.toLowerCase();
        return __contentScope.Cf.some((e) => n.includes(e.toLowerCase()));
      });
    if (!n.length) return false;
    let r = new Set(),
      i = n.filter((e) => {
        let t = (0, __contentScope.L)(e).replace(/\s+/g, ` `).trim();
        return !r.has(t) && (r.add(t), true);
      }),
      a = 0;
    for (let n of i.slice(0, __contentScope.wf)) {
      if (n.getAttribute(`aria-expanded`) !== `false`) continue;
      let r = (0, __contentScope.L)(n).replace(/\s+/g, ` `).trim();
      if (!(await (0, __contentScope.B)(n, e, t, `折叠面板「${r}」`))) {
        try {
          await (0, __contentScope.M)(n);
        } catch {
          continue;
        }
        (t.push(`已展开折叠的签到面板「${r}」`), (a += 1), await (0, __contentScope.w)(400));
      }
    }
    return a > 0;
  }

  async function waitForCheckinControl(e, t, n) {
    let r = Date.now() + n,
      i = !!t?.claimConfirmSelector?.trim();
    for (;;) {
      if (i && (0, __contentScope.sp)(t)) return { claim: true };
      let n = (0, __contentScope.Uf)(t, e);
      if (n && (!i || Date.now() >= r)) return { already: true };
      let a = (0, __contentScope.Vf)(e, t);
      if (t?.buttonSelector) {
        let n = (0, __contentScope.D)(t.buttonSelector);
        if (n && !(0, __contentScope.R)(n) && !(0, __contentScope.I)((0, __contentScope.L)(n), e))
          return { buttons: [n] };
      } else if (a.length) return { buttons: a };
      if (Date.now() >= r) return n ? { already: true } : null;
      await (0, __contentScope.w)(__contentScope.Tf);
    }
  }

  function findCheckinLink(e) {
    return (
      [...document.querySelectorAll(`a[href]`)]
        .filter((e) => (0, __contentScope.dt)(e))
        .map((e) => {
          try {
            return { anchor: e, target: new URL(e.href, location.href) };
          } catch {
            return null;
          }
        })
        .filter((e) => !!e)
        .filter(
          ({ anchor: t, target: n }) =>
            (0, __contentScope.W)(e, n.href) &&
            (__contentScope.st.test(n.pathname) || __contentScope.ct.test(t.innerText.trim())),
        )
        .sort(
          (e, t) =>
            +!__contentScope.st.test(e.target.pathname) -
              !__contentScope.st.test(t.target.pathname) ||
            e.anchor.innerText.length - t.anchor.innerText.length,
        )[0]?.anchor ?? null
    );
  }

  async function clickCheckinEntry(e, t, n, r) {
    if (!(await (0, __contentScope.zf)(r, n)))
      return { status: `failed`, message: __contentScope.Rf };
    let i = t?.alreadyText?.length ? t.alreadyText : __contentScope.F;
    if ((0, __contentScope.Uf)(t, i)) {
      if (t?.claimConfirmSelector) {
        let a = await (0, __contentScope.Xf)(i, t, __contentScope.rp);
        if (a && `claim` in a) return (0, __contentScope.lp)(null, e, t, n, r, true);
      }
      return { status: `already`, message: `完成人机验证后页面显示今日已签到` };
    }
    let a = t?.buttonSelector ? await (0, __contentScope.Xf)(i, t, __contentScope.xf) : null;
    if (a && `claim` in a) return (0, __contentScope.lp)(null, e, t, n, r, true);
    if (a && `already` in a)
      return { status: `already`, message: `完成人机验证后页面显示今日已签到` };
    let o = a && `buttons` in a ? a.buttons : t?.buttonSelector ? [] : (0, __contentScope.Vf)(i, t);
    if (o.length === 0)
      return {
        status: `failed`,
        message: t?.buttonSelector
          ? `完成人机验证后未找到配置的签到按钮: ${t.buttonSelector}`
          : `完成人机验证后未找到可点击的签到按钮`,
      };
    let s = null;
    for (let i of o.slice(0, 3)) {
      let a = await (0, __contentScope.lp)(i, e, t, n, r);
      if (a.status !== `blocked`) return a;
      s = a.message;
    }
    return {
      status: `failed`,
      message: s ?? `签到按钮被遮挡，可能有未关闭的公告弹窗`,
    };
  }

  function isDisabledControl(e) {
    let t = e.getAttribute(`data-disabled`),
      n = e.getAttribute(`data-state`);
    return (
      (0, __contentScope.R)(e) ||
      (t != null && t !== `false`) ||
      n === `disabled` ||
      e.getAttribute(`aria-busy`) === `true` ||
      window.getComputedStyle(e).pointerEvents === `none`
    );
  }

  function matchesClaimLabel(e) {
    let t = (0, __contentScope.L)(e).replace(/\s+/g, ``);
    if ((0, __contentScope.I)(t, __contentScope.$f)) return true;
    let n = (0, __contentScope.vt)(e),
      r = n?.innerText ?? n?.textContent ?? ``;
    return !!n && __contentScope.tp.test(r) && __contentScope.np.test(t);
  }

  function findClaimButton(e, t) {
    let n = e?.claimConfirmSelector ? (0, __contentScope.D)(e.claimConfirmSelector) : null,
      r = e?.claimConfirmSelector ? (n ? [n] : []) : (0, __contentScope.z)();
    for (let e of r)
      if (
        (0, __contentScope.dt)(e) &&
        (e === n || (0, __contentScope.op)(e)) &&
        !(
          e !== n &&
          t &&
          (0, __contentScope.L)(e) === t.text &&
          (0, __contentScope.vt)(e) === t.modal
        )
      )
        return { control: e, pending: (0, __contentScope.ap)(e) };
    return null;
  }

  async function waitForSubmissionResult(e, t, n, r, i, a = false) {
    let o = n?.alreadyText?.length ? n.alreadyText : __contentScope.F,
      previousResult = (0, __contentScope.Uu)(n ?? {}).kind,
      needsReward = !!n?.claimConfirmSelector?.trim(),
      p = !a && e ? { text: (0, __contentScope.L)(e), modal: (0, __contentScope.vt)(e) } : void 0;
    if (a) r.push(`主签到已提交，继续查找领取奖励按钮`);
    else {
      if (!e) return { status: `failed`, message: `未找到可点击的主签到按钮` };
      const obstruction = await (0, __contentScope.B)(e, t, r);
      if (obstruction)
        return {
          status: `blocked`,
          message: `签到按钮被${(0, __contentScope.N)(obstruction)}遮挡，可能有未关闭的公告弹窗`,
        };
      let a = (0, __contentScope.L)(e).slice(0, 30);
      if (needsReward) await i.beforeRewardPage?.();
      else await i.beforeCheckinSubmit?.();
      const click = await (0, __contentScope.M)(e, {
        mayNavigate: true,
        reconcileAfterLostResponse: true,
      });
      if (click?.unconfirmed) return unconfirmedCheckinClick(r, click.unconfirmed, previousResult);
      r.push(`已点击自动识别的签到按钮「${a}」`);
      if (i.afterCheckinClick && !(await i.afterCheckinClick()))
        return { status: `failed`, message: `签到点击后的人机验证未完成` };
    }
    let m = 0,
      h = Date.now(),
      g = h + 22e3,
      _ = h + __contentScope.rp,
      y = new WeakSet(),
      rewardButtonSeen = false,
      x = false,
      S = null,
      rewardAlreadyVisible = false,
      ee = false,
      te = false,
      ne = null;
    for (; Date.now() < g;) {
      await (0, __contentScope.w)(400);
      let a = await (0, __contentScope.Bf)(i);
      if (!a.resolved) return { status: `failed`, message: `签到点击后的人机验证未完成` };
      ((g += a.pauseMs), (_ += a.pauseMs));
      let c = document.body?.innerText ?? ``;
      S = (0, __contentScope.ot)(c) ?? S;
      let h = (0, __contentScope.sp)(n, p);
      if (h) rewardButtonSeen = true;
      if (h && !y.has(h.control) && m < 5 && (!needsReward || m === 0)) {
        if (h.pending) {
          x ||= (r.push(`已出现二次确认按钮，等待「领取奖励」解锁`), true);
          continue;
        }
        if (!(await (0, __contentScope.zf)(i, r)))
          return { status: `failed`, message: __contentScope.Rf };
        let e = (0, __contentScope.sp)(n, p);
        if (!e || e.pending || y.has(e.control) || (needsReward && m > 0)) continue;
        let a = (0, __contentScope.L)(e.control).slice(0, 20);
        ((rewardAlreadyVisible =
          readCheckinResultWords(document.body, __contentScope.ep).length > 0),
          (ee = !!(0, __contentScope.Hf)(o)),
          (te = !!(n?.alreadySelector && currentResultControl(n.alreadySelector))));
        let s = await (0, __contentScope.B)(e.control, t, r, `二次确认按钮`);
        if (s) {
          r.push(`二次确认按钮被${(0, __contentScope.N)(s)}遮挡，稍后重新定位`);
          continue;
        }
        const previousRewardResult = (0, __contentScope.Uu)(n, true).kind;
        await i.beforeCheckinSubmit?.();
        try {
          const click = await (0, __contentScope.M)(e.control, {
            mayNavigate: true,
            reconcileAfterLostResponse: true,
          });
          if (click?.unconfirmed)
            return unconfirmedCheckinClick(r, click.unconfirmed, previousRewardResult, true);
        } catch (e) {
          r.push(
            `二次确认按钮点击未获浏览器确认，将重新定位后重试：${e instanceof Error ? e.message : String(e)}`,
          );
          continue;
        }
        (y.add(e.control), (m += 1), r.push(`已点击二次确认按钮「${a}」（第 ${m} 次）`));
        let c = Date.now();
        if (i.afterCheckinClick && !(await i.afterCheckinClick()))
          return {
            status: `failed`,
            message: `领取奖励点击后的人机验证未完成`,
          };
        let l = Date.now() - c;
        ((g += l), (_ += l), await (0, __contentScope.w)(3200));
        continue;
      }
      if (m > 0) {
        if (
          !rewardAlreadyVisible &&
          readCheckinResultWords(document.body, __contentScope.ep).length
        )
          return { status: `success`, message: `页面出现领取奖励成功提示` };
        if (
          (!ee && (0, __contentScope.Hf)(o)) ||
          (!te && n?.alreadySelector && currentResultControl(n.alreadySelector))
        )
          return {
            status: `success`,
            message: `领取后页面新出现今日已签到状态`,
          };
        continue;
      }
      if (rewardButtonSeen || needsReward) continue;
      const result = (0, __contentScope.Uu)(n ?? {}).kind;
      if (result !== previousResult && result !== `unknown`)
        ne = {
          status: `success`,
          message: result === `already` ? `点击后页面显示今日已签到` : `页面出现签到成功提示`,
        };
      if (ne && Date.now() >= _) return ne;
    }
    return m > 0
      ? {
          status: `failed`,
          message: `已点击 ${m} 次「领取奖励」，待余额差分确认结果`,
        }
      : rewardButtonSeen
        ? {
            status: `failed`,
            message: `已发现「领取奖励」，但等待期内始终未完成有效点击`,
          }
        : needsReward
          ? {
              status: `failed`,
              message: `未等到站点必需的「领取奖励」二次确认`,
            }
          : ne ||
            (S
              ? { status: `failed`, message: `站点确认签到失败：${S}` }
              : {
                  status: `failed`,
                  message: `点击自动识别的签到按钮后缺少明确结果`,
                });
  }

  async function findAndSubmitCheckin(site, settings, steps, actions) {
    if (actions.rewardPending)
      return (0, __contentScope.lp)(null, site, settings, steps, actions, true);
    let alreadyPhrases = settings?.alreadyText?.length ? settings.alreadyText : __contentScope.F,
      completedControl = (0, __contentScope.Uf)(settings, alreadyPhrases);
    if (completedControl) {
      if (settings?.claimConfirmSelector) {
        steps.push(`页面已显示主签到完成，短暂检查是否还有待领取奖励`);
        let r = await (0, __contentScope.Xf)(alreadyPhrases, settings, __contentScope.rp);
        if (r && `claim` in r)
          return (0, __contentScope.lp)(null, site, settings, steps, actions, true);
      }
      return (
        steps.push(
          `自动识别到已签到状态「${(0, __contentScope.L)(completedControl).slice(0, 30)}」`,
        ),
        { status: `already`, message: `页面显示今日已签到` }
      );
    }
    let pagePath = location.pathname,
      matchesSiteRoute = (0, __contentScope.ti)(site, pagePath, document.title),
      onCheckinPage =
        __contentScope.st.test(pagePath) ||
        __contentScope.ip.test(document.title) ||
        matchesSiteRoute;
    if (
      (onCheckinPage &&
        steps.push(
          `已在签到页 ${pagePath}，等待签到组件渲染（最多 ${__contentScope.bf / 1e3} 秒）…`,
        ),
      !(await (0, __contentScope.zf)(actions, steps)))
    )
      return { status: `failed`, message: __contentScope.Rf };
    let f = await (0, __contentScope.Xf)(
      alreadyPhrases,
      settings,
      onCheckinPage ? __contentScope.bf : __contentScope.xf,
    );
    if (
      (!f &&
        (await (0, __contentScope.Yf)(site, steps)) &&
        (f = await (0, __contentScope.Xf)(alreadyPhrases, settings, __contentScope.Sf)),
      f && `already` in f)
    )
      return (
        steps.push(`等待期间出现已签到状态`),
        { status: `already`, message: `页面显示今日已签到` }
      );
    if (f && `claim` in f)
      return (0, __contentScope.lp)(null, site, settings, steps, actions, true);
    if (f) return (0, __contentScope.Qf)(site, settings, steps, actions);
    if (onCheckinPage && (0, __contentScope.Uu)(settings ?? {}).kind === `already`)
      return (
        steps.push(`未找到可点签到控件，页面正文显示今日已签到`),
        { status: `already`, message: `页面显示今日已签到` }
      );
    let p = (0, __contentScope.Zf)(site);
    if (p) {
      let e = new URL(p.href, location.href).href;
      if (!(0, __contentScope.qf)(e, location.href))
        return (
          steps.push(`自动发现签到页 ${(0, __contentScope.Jf)(e)}，准备跳转`),
          { status: `navigate`, url: e }
        );
    }
    if (settings?.url && (0, __contentScope.W)(site, settings.url)) {
      let e = new URL(settings.url, location.href).href;
      if (!(0, __contentScope.qf)(e, location.href))
        return (
          steps.push(`按站点配置的签到页 ${(0, __contentScope.Jf)(e)} 跳转`),
          { status: `navigate`, url: e }
        );
    }
    let m = (0, __contentScope.ei)(site);
    if (m && !onCheckinPage && (0, __contentScope.W)(site, m)) {
      let e = new URL(m, location.href).href;
      if (new URL(e).pathname !== pagePath)
        return (
          steps.push(`按站点适配器进入默认签到页 ${(0, __contentScope.Jf)(e)}`),
          { status: `navigate`, url: e }
        );
    }
    let h = (0, __contentScope.z)()
        .map((e) => (0, __contentScope.L)(e).replace(/\s+/g, ` `).trim())
        .filter((e) => e && e.length <= 20),
      g = [...new Set(h)].slice(0, 8);
    return (
      g.length
        ? steps.push(`页面可点元素：${g.join(` / `)}`)
        : steps.push(`页面上没有可点元素，可能仍在加载或需要先展开某个面板`),
      {
        status: `failed`,
        message: onCheckinPage ? `签到页未找到明确按钮或已签到状态` : `未自动发现同源签到入口`,
      }
    );
  }

  async function beginReloginCheckin(site, settings, steps, actions) {
    const balance = await (0, __contentScope.za)(site, steps);
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: 'failed', message: __contentScope.Rf };
    if (balance) {
      if (actions.saveReloginBalanceBefore) await actions.saveReloginBalanceBefore(balance);
      else await actions.saveBalance?.(balance);
      steps.push('已记录退出前余额，第二次登录后将按差额核对奖励');
    } else steps.push('退出前未能读取余额，第二次登录仍会刷新余额，但无法计算本次差额');
    const failure = await performSiteLogout(site, settings, steps, actions);
    if (failure) return { status: 'failed', message: failure };
    return { status: 'relogin', url: site.loginUrl, message: '已退出，准备重新登录' };
  }

  async function performSiteLogout(site, settings, steps, actions) {
    if (settings.logoutApiUrl) {
      if (!(0, __contentScope.W)(site, settings.logoutApiUrl))
        return '退出接口不是本站地址，已拒绝请求';
      const endpoint = new URL(settings.logoutApiUrl, site.loginUrl);
      steps.push('请求退出接口 ' + endpoint.pathname);
      const headers = settings.localStorageToken
        ? (0, __contentScope.pp)(settings.localStorageToken)
        : {};
      const response = await fetch(endpoint.href, {
        method: 'GET',
        credentials: 'include',
        headers,
        redirect: 'error',
      });
      if (!response.ok) return '退出接口返回 HTTP ' + response.status;
      const payload = (0, __contentScope.Mf)((await response.text()).slice(0, 2000));
      if (payload?.success === false || payload?.data?.success === false)
        return (0, __contentScope.jf)(payload) || '退出接口明确返回失败';
      steps.push('退出接口调用成功');
    } else {
      if (settings.logoutMenuSelector) {
        const menu = await (0, __contentScope.k)(settings.logoutMenuSelector, 8000);
        if (menu) {
          if (!(await (0, __contentScope.zf)(actions, steps))) return __contentScope.Rf;
          const blocker = await (0, __contentScope.B)(menu, site, steps, '用户菜单');
          if (blocker) return '用户菜单被' + (0, __contentScope.N)(blocker) + '遮挡，无法退出';
          await (0, __contentScope.M)(menu);
          steps.push('已展开用户菜单');
          await (0, __contentScope.w)(600);
        } else steps.push('未找到用户菜单');
      }
      if (!settings.logoutSelector) return '需要配置退出按钮或退出接口';
      if (!(await (0, __contentScope.k)(settings.logoutSelector, 8000))) return '找不到退出按钮';
      if (!(await (0, __contentScope.zf)(actions, steps))) return __contentScope.Rf;
      const button = await (0, __contentScope.k)(settings.logoutSelector, 8000);
      if (!button) return '完成人机验证后找不到退出按钮';
      const failure = await clickLogoutButton(site, button, steps, actions.beforeLogoutClick);
      if (failure) return failure;
    }
    (0, __contentScope.clearConfiguredLoginStorage)(settings, steps);
  }

  async function clickLogoutButton(site, button, steps, markStage) {
    const blocker = await (0, __contentScope.B)(button, site, steps, '退出登录按钮');
    if (blocker) return '退出登录按钮被' + (0, __contentScope.N)(blocker) + '遮挡，无法退出';
    steps.push('准备点击退出登录（站点可能立即跳转）');
    await markStage();
    await (0, __contentScope.M)(button, { mayNavigate: true });
    steps.push('已点击退出登录');
    await (0, __contentScope.w)(1200);
  }

  async function endBrowserSession(site, settings, steps, clearCookies, markStage) {
    const button = findVisibleLogoutControl(site, true);
    if (button) {
      const failure = await clickLogoutButton(site, button, steps, markStage);
      if (failure) return failure;
    } else {
      await markStage();
      const cookies = await clearCookies();
      if (cookies.failed) return '本站仍有 ' + cookies.failed + ' 项 Cookie 未清除';
      for (const area of [localStorage, sessionStorage])
        for (const key of [
          'user',
          'auth_token',
          'access_token',
          'token',
          'auth-token',
          'auth-session-id',
          'auth-user',
          'refresh_token',
        ])
          area.removeItem(key);
      steps.push('已清除本站浏览器登录信息');
    }
    (0, __contentScope.clearConfiguredLoginStorage)(settings, steps);
  }

  function clearConfiguredLoginStorage(settings, steps) {
    let storageKeys = new Set(settings.logoutStorageKeys ?? []);
    if (settings.localStorageToken) {
      let t = settings.localStorageToken.indexOf(`=`),
        r = t >= 0 ? settings.localStorageToken.slice(t + 1).trim() : ``,
        i = r.search(/\s/);
      i > 0 && (r = r.slice(i + 1).trim());
      let a = r.split(`.`)[0]?.trim();
      a && storageKeys.add(a);
    }
    let removedCount = 0;
    for (let e of storageKeys)
      localStorage.getItem(e) != null && (localStorage.removeItem(e), removedCount++);
    removedCount && steps.push(`已清除 ${removedCount} 项本地登录态`);
  }

  function parseCookieHeader(e) {
    try {
      let t = e.indexOf(`=`);
      if (t <= 0) return {};
      let n = e.slice(0, t).trim(),
        r = e.slice(t + 1).trim();
      if (!n || !r) return {};
      let i = ``,
        a = r.search(/\s/);
      if (a > 0) {
        if (((i = `${r.slice(0, a).trim()} `), (r = r.slice(a + 1).trim()), !r)) return {};
      } else if (/\s$/.test(e)) return {};
      let o = r.indexOf(`.`),
        s = o === -1 ? r : r.slice(0, o),
        c = o === -1 ? `` : r.slice(o + 1),
        l = localStorage.getItem(s);
      if (!l) return {};
      let u = c ? JSON.parse(l)[c] : l;
      return u == null || u === `` ? {} : { [n]: `${i}${String(u)}` };
    } catch {
      return {};
    }
  }

  async function executeApiCheckin(site, settings, steps, actions) {
    if (!settings.apiUrl) return { status: `failed`, message: `签到方式为 api 但未填接口地址` };
    if (!(0, __contentScope.W)(site, settings.apiUrl))
      return { status: `failed`, message: `签到接口不是本站地址，已拒绝请求` };
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: `failed`, message: __contentScope.Rf };
    let endpoint = new URL(settings.apiUrl, location.href).href,
      httpMethod = settings.apiMethod ?? `POST`;
    steps.push(`请求签到接口 ${httpMethod} ${endpoint}`);
    const requestBody = httpMethod === `GET` ? undefined : (settings.apiBody ?? undefined);
    const headers = settings.localStorageToken
      ? (0, __contentScope.pp)(settings.localStorageToken)
      : {};
    if (settings.localStorageToken) {
      let r = Object.keys(headers);
      steps.push(
        r.length
          ? `已附加请求头 ${r.join(`, `)}`
          : `未能从 localStorage 读到 token（${settings.localStorageToken}）`,
      );
    }
    const requestHeaders = checkinRequestHeaders(httpMethod, requestBody, headers);
    await actions.beforeCheckinSubmit?.();
    try {
      let e = await fetch(endpoint, {
          method: httpMethod,
          credentials: `include`,
          headers: requestHeaders,
          body: requestBody,
          redirect: `error`,
        }),
        o = (await e.text()).slice(0, 2e3);
      steps.push(`签到接口返回 HTTP ${e.status}`);
      let s = (0, __contentScope.vf)(e.status, e.headers.get(`content-type`) ?? ``, o, {
        success: settings.successText?.length ? settings.successText : __contentScope.tt,
        already: settings.alreadyText?.length ? settings.alreadyText : __contentScope.F,
      });
      return s.verdict === `claims-success`
        ? { status: `success`, message: s.message }
        : s.verdict === `claims-already`
          ? { status: `already`, message: s.message }
          : { status: `failed`, message: `${s.message}。扩展未重复提交` };
    } catch (e) {
      return {
        status: `failed`,
        message: `签到请求未收到可核对的结果，扩展未重复提交。${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }

  async function waitForButtonResult(e, t, n) {
    let r = Date.now() + __contentScope.bf,
      i = null,
      a = false;
    for (;;) {
      let o = (0, __contentScope.D)(e);
      if (o) {
        if (
          ((i = o),
          !(0, __contentScope.R)(o) ||
            (0, __contentScope.I)((o.innerText || o.textContent || ``).trim(), t))
        )
          return { button: o };
        a ||= (n.push(`签到按钮当前不可点，等待站点加载签到状态…`), true);
      }
      if (Date.now() >= r) return { button: i };
      await (0, __contentScope.w)(__contentScope.Tf);
    }
  }

  async function executeButtonCheckin(site, settings, steps, actions, balanceBefore) {
    if (!settings.buttonSelector)
      return {
        status: `failed`,
        message: `签到方式为 button 但未填按钮选择器`,
      };
    if (settings.url) {
      if (!(0, __contentScope.W)(site, settings.url))
        return {
          status: `failed`,
          message: `签到页面不是本站地址，已停止跳转`,
        };
      let r = new URL(settings.url, location.href).href;
      if (
        !(settings.entry?.readySelector && (0, __contentScope.D)(settings.entry.readySelector)) &&
        !(0, __contentScope.kf)(site, settings)
      )
        return (steps.push(`签到页在 ${r}，准备跳转`), { status: `navigate`, url: r });
    }
    let completedSelector = settings.alreadySelector;
    if (completedSelector && currentResultControl(completedSelector))
      return (
        steps.push(`命中「已签到」标志，本次不重复点击`),
        { status: `already`, message: `页面显示今日已签到` }
      );
    let alreadyPhrases = settings.alreadyText?.length ? settings.alreadyText : __contentScope.F;
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: `failed`, message: __contentScope.Rf };
    let initialButton = await (0, __contentScope.hp)(
      settings.buttonSelector,
      alreadyPhrases,
      steps,
    );
    if (!initialButton.button)
      return (0, __contentScope.Uu)(settings).kind === `already`
        ? (steps.push(`未找到签到按钮，但页面文本显示已签到`),
          { status: `already`, message: `页面文本显示今日已签到` })
        : { status: `failed`, message: `找不到签到按钮: ${settings.buttonSelector}` };
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: `failed`, message: __contentScope.Rf };
    let currentButton = actions.beforeCheckinClick
      ? await (0, __contentScope.hp)(settings.buttonSelector, alreadyPhrases, steps)
      : initialButton;
    if (!currentButton.button)
      return (0, __contentScope.Uu)(settings).kind === `already`
        ? { status: `already`, message: `完成人机验证后页面显示今日已签到` }
        : {
            status: `failed`,
            message: `完成人机验证后找不到签到按钮: ${settings.buttonSelector}`,
          };
    const checkinButton = currentButton.button,
      previousResult = (0, __contentScope.Uu)(settings).kind;
    if ((0, __contentScope.R)(checkinButton))
      return previousResult === `already`
        ? (steps.push(`签到按钮处于禁用态，且页面有明确已签到文案`),
          { status: `already`, message: `页面显示今日已签到` })
        : {
            status: `failed`,
            message: `签到按钮已禁用，但没有明确的已签到标志`,
          };
    const blocker = await (0, __contentScope.B)(checkinButton, site, steps);
    if (blocker)
      return {
        status: `failed`,
        message: `签到按钮被${(0, __contentScope.N)(blocker)}遮挡，可能有未关闭的公告弹窗`,
      };
    if (balanceBefore && actions.saveButtonBalanceBefore) {
      await actions.saveButtonBalanceBefore(balanceBefore);
      steps.push(`已保存签到按钮点击前的余额基线`);
    }
    await actions.beforeCheckinSubmit?.();
    const click = await (0, __contentScope.M)(checkinButton, {
      mayNavigate: true,
      reconcileAfterLostResponse: true,
    });
    if (click?.unconfirmed)
      return unconfirmedCheckinClick(steps, click.unconfirmed, previousResult);
    steps.push(`已点击签到按钮`);
    if (actions.afterCheckinClick && !(await actions.afterCheckinClick()))
      return { status: `failed`, message: `签到点击后的安全验证未完成` };
    let waitForSuccessSelector = !!settings.successSelector && previousResult !== `success`,
      deadline = Date.now() + (waitForSuccessSelector ? 18e3 : 8e3),
      failureMessage = null;
    for (; Date.now() < deadline;) {
      await (0, __contentScope.w)(400);
      let e = await (0, __contentScope.Bf)(actions);
      if (!e.resolved) return { status: `failed`, message: `签到点击后的安全验证未完成` };
      deadline += e.pauseMs;
      failureMessage = (0, __contentScope.ot)(document.body?.innerText ?? ``) ?? failureMessage;
      const result = (0, __contentScope.Uu)(settings).kind;
      if (result !== previousResult && result !== `unknown`)
        return {
          status: `success`,
          message: result === `already` ? `点击后页面显示今日已签到` : `页面出现签到成功提示`,
        };
    }
    return failureMessage
      ? { status: `failed`, message: `站点确认签到失败：${failureMessage}` }
      : { status: `failed`, message: `提交后未能确认今日签到结果，未重复提交` };
  }

  async function executeClaimCheckin(site, settings, steps, actions) {
    if (!settings.claimEntrySelector)
      return {
        status: `failed`,
        message: `签到方式为 claim 但未填领取入口选择器`,
      };
    if (!settings.claimInputSelector)
      return {
        status: `failed`,
        message: `签到方式为 claim 但未填输入框选择器`,
      };
    if (!settings.claimSubmitSelector)
      return {
        status: `failed`,
        message: `签到方式为 claim 但未填提交按钮选择器`,
      };
    if (settings.url) {
      if (!(0, __contentScope.W)(site, settings.url))
        return {
          status: `failed`,
          message: `领取页面不是本站地址，已停止跳转`,
        };
      let r = new URL(settings.url, location.href).href,
        i = new URL(location.href),
        a = new URL(r);
      if (
        !(a.hash
          ? i.origin === a.origin &&
            i.pathname === a.pathname &&
            i.search === a.search &&
            i.hash === a.hash
          : i.href.replace(/#.*$/, ``).startsWith(a.href.replace(/#.*$/, ``)))
      )
        return (steps.push(`领取入口在 ${r}，准备跳转`), { status: `navigate`, url: r });
    }
    let alreadyPhrases = settings.alreadyText?.length ? settings.alreadyText : __contentScope.F,
      successPhrases = settings.successText?.length
        ? settings.successText
        : [...__contentScope.tt, `已生效`],
      isExpired = (e) => /已过期|expired/i.test(e);
    if (settings.alreadySelector && (0, __contentScope.D)(settings.alreadySelector))
      return (
        steps.push(`命中「已领取」标志`),
        { status: `already`, message: `页面显示权益已领取` }
      );
    let pageText = document.body?.innerText ?? ``;
    if ((0, __contentScope.I)(pageText, alreadyPhrases))
      return (
        steps.push(`页面正文显示权益已领取`),
        { status: `already`, message: `页面显示权益已领取` }
      );
    if (!isExpired(pageText) && (0, __contentScope.I)(pageText, successPhrases))
      return (
        steps.push(`页面正文显示权益已生效，无需重复领取`),
        { status: `already`, message: `页面显示权益已生效` }
      );
    isExpired(pageText) && steps.push(`套餐仍显示已过期，不能按“已领取”文案判定成功`);
    let c = (0, __contentScope.D)(settings.claimInputSelector);
    if (c) steps.push(`领取弹窗已经打开，跳过点击入口`);
    else {
      if (!(await (0, __contentScope.k)(settings.claimEntrySelector, 12e3)))
        return {
          status: `failed`,
          message: `找不到领取入口: ${settings.claimEntrySelector}`,
        };
      if (!(await (0, __contentScope.zf)(actions, steps)))
        return { status: `failed`, message: __contentScope.Rf };
      let i = await (0, __contentScope.k)(settings.claimEntrySelector, 12e3);
      if (!i)
        return {
          status: `failed`,
          message: `完成人机验证后找不到领取入口: ${settings.claimEntrySelector}`,
        };
      let a = await (0, __contentScope.B)(i, site, steps);
      if (a)
        return {
          status: `failed`,
          message: `领取入口被${(0, __contentScope.N)(a)}遮挡，可能有未关闭的公告弹窗`,
        };
      if (
        (await (0, __contentScope.M)(i),
        steps.push(`已点击领取入口，等待弹窗`),
        (c = await (0, __contentScope.k)(settings.claimInputSelector, 1e4)),
        !c)
      )
        return {
          status: `failed`,
          message: `领取弹窗未出现输入框: ${settings.claimInputSelector}`,
        };
    }
    let l = settings.claimMinLength ?? 10,
      u;
    if (settings.claimUniqueText && !settings.claimText?.trim()) {
      let e = (0, __contentScope.Er)(settings.claimUsedTexts, l);
      ((u = e.text),
        e.exhausted &&
          steps.push(
            `预置领取理由已全部用过（${settings.claimUsedTexts?.length ?? 0} 条），本次可能因重复被拒`,
          ));
    } else u = settings.claimText?.trim() || __contentScope._p;
    if (u.length < l)
      return {
        status: `failed`,
        message: `领取文本太短：站点要求至少 ${l} 字，当前 ${u.length} 字`,
      };
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: `failed`, message: __contentScope.Rf };
    if (((c = await (0, __contentScope.k)(settings.claimInputSelector, 8e3)), !c))
      return {
        status: `failed`,
        message: `完成人机验证后找不到领取输入框: ${settings.claimInputSelector}`,
      };
    ((0, __contentScope.A)(c, u),
      steps.push(`已填入领取文本（${u.length} 字）`),
      await (0, __contentScope.w)(300));
    let d = await (0, __contentScope.k)(settings.claimSubmitSelector, 8e3);
    if (!d)
      return {
        status: `failed`,
        message: `找不到领取提交按钮: ${settings.claimSubmitSelector}`,
      };
    if (!(await (0, __contentScope.zf)(actions, steps)))
      return { status: `failed`, message: __contentScope.Rf };
    let f = actions.beforeCheckinClick
      ? await (0, __contentScope.k)(settings.claimSubmitSelector, 8e3)
      : d;
    if (!f)
      return {
        status: `failed`,
        message: `完成人机验证后找不到领取提交按钮: ${settings.claimSubmitSelector}`,
      };
    if ((0, __contentScope.R)(f))
      return {
        status: `failed`,
        message: `完成人机验证后领取提交按钮仍不可点击`,
      };
    let p = document.body?.innerText ?? ``,
      m = (0, __contentScope.I)(p, successPhrases),
      h = (0, __contentScope.I)(p, alreadyPhrases),
      g = settings.successSelector ? !!(0, __contentScope.D)(settings.successSelector) : false,
      _ = await (0, __contentScope.B)(f, site, steps);
    if (_)
      return {
        status: `failed`,
        message: `领取按钮被${(0, __contentScope.N)(_)}遮挡，可能有未关闭的公告弹窗`,
      };
    await actions.beforeCheckinSubmit?.();
    const previousResult = (0, __contentScope.Uu)(settings, true).kind;
    const click = await (0, __contentScope.M)(f, {
      mayNavigate: true,
      reconcileAfterLostResponse: true,
    });
    if (click?.unconfirmed)
      return unconfirmedCheckinClick(steps, click.unconfirmed, previousResult, true);
    steps.push(`已点击领取按钮`);
    let v = settings.claimUniqueText && !settings.claimText?.trim() ? u : void 0,
      y = Date.now() + (settings.successSelector && !g ? 2e4 : 1e4),
      b = null;
    for (; Date.now() < y;) {
      await (0, __contentScope.w)(400);
      let e = document.body?.innerText ?? ``;
      if (
        (e !== p && (b = (0, __contentScope.ot)(e) ?? b),
        !isExpired(e) &&
          !g &&
          settings.successSelector &&
          (0, __contentScope.D)(settings.successSelector))
      )
        return {
          status: `success`,
          message: `命中领取成功标志`,
          claimTextUsed: v,
        };
      if (!isExpired(e) && !m && (0, __contentScope.I)(e, successPhrases))
        return {
          status: `success`,
          message: `页面出现领取成功提示`,
          claimTextUsed: v,
        };
      if (!isExpired(e) && !h && (0, __contentScope.I)(e, alreadyPhrases))
        return {
          status: `already`,
          message: `页面提示权益已领取或已生效`,
          claimTextUsed: v,
        };
      if (/重复|已使用过|不能和之前/.test(e) && e !== p)
        return {
          status: `failed`,
          message: `站点提示领取理由与历史重复，已记录该理由避免重用`,
          claimTextUsed: v,
        };
    }
    return {
      status: `failed`,
      message: b ? `站点确认领取失败：${b}` : `提交后未能确认领取结果，未重复提交`,
    };
  }
  Object.assign(operations, {
    to: normalizeLotteryPath,
    no: readLotteryPageText,
    ro: matchesLotteryPage,
    io: readLotteryLabel,
    ao: findDailyReceipt,
    oo: findDailyButton,
    so: findLotteryLink,
    co: findLotteryPanel,
    lo: findLotteryButton,
    uo: readDrawLabel,
    fo: hasDrawReceipt,
    po: matchesDrawLabel,
    go: findDrawAction,
    _o: waitForLotteryState,
    vo: clickLotteryControl,
    yo: readDrawResult,
    bo: completeDailyCheckin,
    xo: completeLotteryDraw,
    So: executeLeileiDaily,
    Co: isCaptchaProviderUrl,
    vf: parseCheckinResponse,
    yf: matchesResultWords,
    Of: normalizeCheckinPath,
    kf: isCheckinPage,
    Af: asResponseObject,
    jf: readResponseMessage,
    Mf: parseResponseBody,
    executeSiteCheckin,
    unconfirmedCheckinClick,
    executeCheckinMethod,
    executeWorkflowCheckin,
    zf,
    Bf: waitForCheckinResult,
    Vf: findSubmitControl,
    Hf: findAlreadyCheckedControl,
    Uf: readAlreadyCheckedState,
    Wf: isNavigationControl,
    Gf: isNavigationLink,
    Kf: isButtonControl,
    qf: matchesPageAddress,
    Jf: getPageAddress,
    Yf: expandCheckinMenu,
    Xf: waitForCheckinControl,
    Zf: findCheckinLink,
    Qf: clickCheckinEntry,
    ap: isDisabledControl,
    op: matchesClaimLabel,
    sp: findClaimButton,
    lp: waitForSubmissionResult,
    clearConfiguredLoginStorage,
    pp: parseCookieHeader,
    hp: waitForButtonResult,
  });
  return { performSiteLogout, endBrowserSession };
}
