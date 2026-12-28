import { readSavedWorkflowPaths } from '../sites/workflow-pages.js';
import {
  resolveWorkflowRoute,
  workflowStepTarget,
  assignWorkflowStepRoutes,
} from './workflow-rules.js';
import { resolveIdentityPage } from '../../shared/account-identity.js';

export function registerWorkflowReplay(__contentScope, operations) {
  function readPageScroll() {
    return Math.max(
      Math.round(window.scrollY || 0),
      Math.round(document.documentElement?.scrollTop || 0),
      Math.round(document.body?.scrollTop || 0),
    );
  }

  function ensureControlInViewport(control) {
    const bounds = control.getBoundingClientRect();
    if (
      bounds.top < 0 ||
      bounds.bottom > window.innerHeight ||
      bounds.left < 0 ||
      bounds.right > window.innerWidth
    )
      control.scrollIntoView({ block: `center`, inline: `center`, behavior: `instant` });
  }

  async function waitWithCheckpoints(e, t, n) {
    if (!n) return e(t);
    let r = Date.now() + t,
      i = Math.max(1, Math.ceil(t / __contentScope.sd) + 1);
    for (let t = 0; t < i; t += 1) {
      let t = Date.now();
      (await n(), (r += Math.max(0, Date.now() - t)));
      let i = Math.max(0, r - Date.now()),
        a = await e(Math.min(i, __contentScope.sd));
      if (a !== null) return a;
      if (i === 0 || Date.now() >= r) return null;
    }
    return null;
  }

  async function waitForWorkflowTarget(selector, timeoutMs, logs, fingerprint, checkpoint) {
    const locate = (finalAttempt) => {
      const saved = (0, __contentScope.Id)(selector, fingerprint);
      if (saved || !fingerprint) return saved;
      const matched = (0, __contentScope.qd)(selector, fingerprint, logs, finalAttempt);
      if (matched)
        __contentScope.pd.set(matched, {
          fingerprint,
          textMatch: (0, __contentScope.Hd)(fingerprint).strong.length ? 'tolerant' : 'exact',
        });
      return matched;
    };
    const control = await (0, __contentScope.vd)(
      async (delay) => {
        const current = locate(false);
        if (current || delay <= 0) return current;
        await (0, __contentScope.w)(delay);
        return null;
      },
      timeoutMs,
      checkpoint,
    );
    return control ?? locate(true);
  }

  function readStepObject(e) {
    return typeof e == `object` && e && !Array.isArray(e) ? e : null;
  }

  function isWorkflowStep(e) {
    let t = (0, __contentScope.Cd)(e);
    return !!t && typeof t.type == `string`;
  }

  function expandClaimText(e, t) {
    return e.replace(/\{\{\s*claimText\s*\}\}/gi, t.checkin?.claimText ?? ``);
  }

  function readWorkflowText() {
    return document.body?.innerText ?? document.body?.textContent ?? ``;
  }

  function learnedResultWords(words) {
    return words.filter((word) => word !== '今日已' && word !== '已生效');
  }

  function matchesWorkflowText(e, t = `any`) {
    if (!e?.length) return false;
    let words = e.filter((word) => word.trim()).map((word) => word.trim()),
      resultWords = [
        ...__contentScope.tt,
        ...__contentScope.F,
        ...__contentScope.nt,
        ...__contentScope.rt,
      ],
      resultCondition = words.some((word) => (0, __contentScope.et)(word, resultWords).length > 0),
      n = resultCondition
        ? (0, __contentScope.readCheckinResultWords)(document, learnedResultWords(words))
        : (0, __contentScope.et)((0, __contentScope.Ed)(), words),
      r = words.map((word) => n.includes(word));
    return t === `all` ? r.length > 0 && r.every(Boolean) : r.some(Boolean);
  }

  function matchesWorkflowCondition(e) {
    switch (e.type) {
      case `text`:
        return (0, __contentScope.Dd)(e.words, e.match ?? `any`);
      case `selector`:
        return !!(0, __contentScope.D)(e.selector);
      case `path`: {
        let t = e.pattern.trim(),
          n = `${location.pathname}${location.hash}`;
        return t.endsWith(`*`) ? n.startsWith(t.slice(0, -1)) : n === t;
      }
    }
  }

  function resolveStepDuration(e, t) {
    return Number.isFinite(e) ? Math.min(__contentScope.nd, Math.max(0, Math.round(e))) : t;
  }

  function readControlFingerprint(e) {
    let t = { tag: e.tagName.toLowerCase() },
      n = e.getAttribute(`aria-label`);
    n && (t.aria = n);
    let r = e.getAttribute(`name`);
    r && (t.name = r);
    let i = e.getAttribute(`data-testid`);
    (i && (t.testId = i),
      e instanceof HTMLInputElement
        ? (t.inputType = e.type)
        : e instanceof HTMLTextAreaElement && (t.inputType = `textarea`));
    let a = e.getAttribute(`role`);
    a && (t.role = a);
    let o = (0, __contentScope.me)(e);
    return (o && (t.text = o), t);
  }

  function describeFingerprint(fingerprint) {
    let t = [];
    return (
      fingerprint.tag && t.push(`tag=${fingerprint.tag}`),
      fingerprint.aria && t.push(`aria="${fingerprint.aria}"`),
      fingerprint.name && t.push(`name="${fingerprint.name}"`),
      fingerprint.testId && t.push(`testId="${fingerprint.testId}"`),
      fingerprint.inputType && t.push(`type=${fingerprint.inputType}`),
      fingerprint.role && t.push(`role=${fingerprint.role}`),
      fingerprint.text &&
        t.push(
          `text="${fingerprint.text.length > 24 ? `${fingerprint.text.slice(0, 24)}…` : fingerprint.text}"`,
        ),
      t.length ? t.join(` `) : `(空指纹)`
    );
  }

  function compareFingerprint(e, t, n = `exact`) {
    let r = (0, __contentScope.Ad)(t);
    if (e.tag && r.tag !== e.tag.toLowerCase()) return `tag 期望 ${e.tag} 实际 ${r.tag}`;
    if (e.aria !== void 0 && r.aria !== e.aria)
      return `aria 期望 "${e.aria}" 实际 "${r.aria ?? ``}"`;
    if (e.name !== void 0 && r.name !== e.name)
      return `name 期望 "${e.name}" 实际 "${r.name ?? ``}"`;
    if (e.testId !== void 0 && r.testId !== e.testId)
      return `testId 期望 "${e.testId}" 实际 "${r.testId ?? ``}"`;
    if (e.inputType !== void 0 && r.inputType !== e.inputType)
      return `type 期望 ${e.inputType} 实际 ${r.inputType ?? ``}`;
    if (e.role !== void 0 && r.role !== e.role) return `role 期望 ${e.role} 实际 ${r.role ?? ``}`;
    if (e.text !== void 0) {
      let i = e.text.replace(/\s+/g, ` `).trim(),
        a = (r.text ?? ``).replace(/\s+/g, ` `).trim();
      if (
        !(n === `checkin`
          ? (0, __contentScope.Zu)(t)
          : n === `tolerant`
            ? (0, __contentScope.Nd)(a, i)
            : a === i)
      )
        return `text 期望 "${i}" 实际 "${a}"`;
    }
    return null;
  }

  function matchesPartialText(e, t) {
    return !e || !t ? e === t : e.includes(t) || t.includes(e);
  }

  function verifyFingerprint(e, t, n, r, i = `exact`) {
    if (!t) return e;
    let a = (0, __contentScope.Md)(t, e, i);
    return a
      ? (r?.push(
          `工作流指纹失配: ${n} 命中的元素不符（${a}）；期望 ${(0, __contentScope.jd)(t)}，实际 ${(0, __contentScope.jd)((0, __contentScope.Ad)(e))}`,
        ),
        null)
      : e;
  }

  function verifyWorkflowTarget(e, t, n, r) {
    let i = __contentScope.pd.get(e);
    return (0, __contentScope.Pd)(e, t, n, r, i && i.fingerprint === t ? i.textMatch : `exact`);
  }

  function findRecordedControl(selector, fingerprint) {
    const selected = (0, __contentScope.xe)(selector);
    const matches = fingerprint
      ? selected.filter((candidate) => (0, __contentScope.Md)(fingerprint, candidate) === null)
      : selected;
    if (matches.length > 1)
      throw new __contentScope._d({
        status: `failed`,
        message: `工作流选择器 ${selector} 命中 ${matches.length} 个控件，无法确定唯一目标，已停止`,
      });
    return matches[0] ?? null;
  }

  function findMatchingControl(e, t, n) {
    if (!t) return null;
    let r = (0, __contentScope.xe)(e);
    if (r.length === 0) return null;
    let i = r[0],
      a = (0, __contentScope.Md)(t, i);
    return a
      ? `工作流${n}选择器命中了错误的元素: ${e}（${a}；期望 ${(0, __contentScope.jd)(t)}，实际 ${(0, __contentScope.jd)((0, __contentScope.Ad)(i))}）`
      : null;
  }

  function hasFingerprintField(e, t) {
    let n = e[t];
    return typeof n == `string` && n.trim().length > 0;
  }

  function groupFingerprintFields(e) {
    return {
      strong: __contentScope.zd.filter((t) => (0, __contentScope.Vd)(e, t)),
      weak: __contentScope.Bd.filter((t) => (0, __contentScope.Vd)(e, t)),
    };
  }

  function resolveFingerprintSelector(e) {
    let t = new Set(__contentScope.Rd.split(`, `)),
      n = e.tag?.trim().toLowerCase();
    return (n && /^[a-z][a-z0-9-]*$/.test(n) && t.add(n), [...t].join(`, `));
  }

  function buildFingerprintSelector(e) {
    let t = (0, __contentScope.Hd)(e);
    if (t.strong.length === 0 && t.weak.length === 0) return [];
    let n;
    try {
      n = [...document.querySelectorAll((0, __contentScope.Ud)(e))];
    } catch {
      return [];
    }
    return n.filter(
      (n) =>
        (0, __contentScope.O)(n) &&
        (t.strong.length > 0 || (0, __contentScope.Gd)(n)) &&
        (0, __contentScope.Md)(e, n, t.strong.length > 0 ? `tolerant` : `exact`) === null,
    );
  }

  function isActionableControl(e) {
    return (0, __contentScope.R)(e)
      ? false
      : e.matches(
          `button, a[href], input:not([type="hidden"]), textarea, select, summary, [role="button"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="radio"], [contenteditable=""], [contenteditable="true"], [onclick], [tabindex]:not([tabindex="-1"])`,
        ) || getComputedStyle(e).cursor === `pointer`;
  }

  function describeWorkflowControl(e) {
    let t = [e.tagName.toLowerCase()],
      n = e.getAttribute(`id`);
    n && t.push(`#${n}`);
    let r = e.getAttribute(`data-testid`);
    return (r && t.push(`[data-testid="${r}"]`), t.join(``));
  }

  function findFingerprintTarget(e, t, n, r = true) {
    let i = (0, __contentScope.Hd)(t);
    if (i.strong.length === 0 && i.weak.length === 0)
      return (
        r &&
          n?.push(
            `工作流原选择器失效（${e}），指纹只有${i.weak.length > 0 ? `文案` : `控件种类`}（${(0, __contentScope.jd)(t)}），无法确认是同一个控件，不做跨选择器回退`,
          ),
        null
      );
    let a = (0, __contentScope.Wd)(t);
    if (a.length === 1) {
      let r = a[0];
      return (
        n?.push(
          `原选择器失效，已按指纹回退到 ${(0, __contentScope.Kd)(r)}：${e}（${(0, __contentScope.jd)(t)}）`,
        ),
        r
      );
    }
    return (
      r &&
        n?.push(
          a.length > 1
            ? `工作流原选择器失效（${e}），按指纹回退搜索命中 ${a.length} 个候选、无法确定唯一目标，已放弃`
            : `工作流原选择器失效（${e}），按指纹回退搜索没有找到匹配元素`,
        ),
      null
    );
  }

  async function waitForRecordedControl(e, t, logs, readCompletion) {
    let n = (0, __contentScope.kd)(e.timeoutMs, __contentScope.td),
      r = Date.now() + n,
      i = typeof e.selector == `string` && e.selector.trim().length > 0,
      a = Array.isArray(e.text) && e.text.some((e) => typeof e == `string` && e.trim()),
      o = Math.ceil(n / 150) + 1;
    for (let n = 0; n < o && Date.now() <= r; n += 1) {
      let n = Date.now();
      (await t?.(), (r += Math.max(0, Date.now() - n)));
      const selected = i ? (0, __contentScope.D)(e.selector) : null;
      const words = a
        ? e.text
        : e.result === `already`
          ? __contentScope.F
          : e.result === `success`
            ? [...__contentScope.tt, ...__contentScope.nt, ...__contentScope.rt]
            : [];
      const selectorText = i ? /(?:^|>>)\s*text=(.+)$/i.exec(e.selector) : null;
      const resultWords = selectorText && !a ? [...words, selectorText[1].trim()] : words;
      const matched = resultWords.length
        ? e.result
          ? (0, __contentScope.readCheckinResultWords)(
              selected ?? document,
              learnedResultWords(resultWords),
            )
          : selected
            ? (0, __contentScope.et)((0, __contentScope.Vu)(selected), resultWords)
            : resultWords.filter((word) => (0, __contentScope.Dd)([word]))
        : [];
      const selectorMatched = !i || !!selected;
      const textMatched = a || e.result ? matched.length > 0 : true;
      if (selectorMatched && textMatched) {
        logs?.push(
          `工作流断言命中：${i ? `选择器 ${e.selector}` : `当前可见页面`}；${matched.length ? `结果词「${matched.join(`、`)}」` : `控件已出现`}`,
        );
        return true;
      }
      const completion = readCompletion?.();
      if (completion) {
        logs.push(`点击后页面显示本次签到已完成，命中「${completion.words.join('、')}」`);
        return true;
      }
      await (0, __contentScope.w)(150);
    }
    return false;
  }

  function isCurrentPage(e) {
    try {
      let t = new URL(location.href);
      return (
        t.origin === e.origin &&
        t.pathname === e.pathname &&
        t.search === e.search &&
        t.hash === e.hash
      );
    } catch {
      return false;
    }
  }

  function describeRouteMiss(e, t) {
    return `${__contentScope.Xd}当前页 ${e} 不在学习路线上，尝试进入 ${t}`;
  }

  function describeRouteEntry(e, t) {
    return `${__contentScope.Zd}从当前业务页 ${e} 进入 ${t}`;
  }

  function ef(e, t) {
    if ((0, __contentScope.W)(e, t))
      try {
        return new URL(t, e.loginUrl);
      } catch {
        return;
      }
  }

  function resolveLoginPath(e) {
    if ((0, __contentScope.Ju)(e.loginUrl)) return null;
    try {
      let t = new URL(e.loginUrl);
      return t.pathname === `/` && !t.hash ? null : `${t.pathname}${t.hash}`;
    } catch {
      return null;
    }
  }

  function nf(e) {
    let t =
      e.checkin?.method === `none` &&
      Array.isArray(e.checkin.workflow?.steps) &&
      e.checkin.workflow.steps.length === 0 &&
      !!e.checkin.workflow.identityPath;
    if (!(0, __contentScope.p)(e) && !t) return null;
    let n = e.checkin?.workflow?.route;
    if (!Array.isArray(n) || n.length === 0) return null;
    let r = n.filter((e) => typeof e == `string` && e.trim().length > 0).map((e) => e.trim());
    if (r.length === 0) return null;
    let i = r.map((t) => (0, __contentScope.ef)(e, t));
    return i.some((e) => !e) ? null : i;
  }

  function rf(e) {
    return (0, __contentScope.nf)(e) !== null;
  }

  function af(e) {
    let t = (0, __contentScope.nf)(e),
      n = `${location.pathname}${location.hash}`;
    return t?.some((e) => e.origin === location.origin && `${e.pathname}${e.hash}` === n) ?? false;
  }

  function of(site) {
    if (!(0, __contentScope.rf)(site)) return false;
    const path = readSavedWorkflowPaths(site).checkin;
    if (!path) return false;
    const target = (0, __contentScope.ef)(site, path);
    return (
      target &&
      target.origin === location.origin &&
      target.pathname === location.pathname &&
      target.hash === location.hash
    );
  }

  function sf(site) {
    if (!(0, __contentScope.rf)(site)) return null;
    const path = readSavedWorkflowPaths(site).profile;
    return path ? resolveIdentityPage(site, document, location, path) : null;
  }

  function cf(e) {
    let t = (0, __contentScope.sf)(e);
    if (!t) return false;
    let n = new URL(t);
    return `${n.pathname}${n.hash}` == `${location.pathname}${location.hash}`;
  }

  function resolveRoutePosition(site, route, logs, routeIndex = 0) {
    if (!Array.isArray(route) || route.length === 0) return null;
    const paths = route.filter((path) => typeof path == `string` && path.trim().length > 0);
    const pages = paths.map((path) => (0, __contentScope.ef)(site, path.trim()));
    if (pages.some((page) => !page))
      return { status: `failed`, message: `工作流学习路线必须与站点同源` };
    const currentPath = `${location.pathname}${location.hash}`;
    const position = resolveWorkflowRoute(
      pages.map((page) => `${page.pathname}${page.hash}`),
      currentPath,
      (0, __contentScope.tf)(site),
      routeIndex,
    );
    const { currentIndex, nextIndex } = position;
    if (position.status === 1) return { status: `ready`, routeIndex: currentIndex };
    if (position.status === 2) {
      const nextPage = pages[nextIndex];
      logs.push(
        `工作流沿学习路线进入 ${nextPage.pathname}${nextPage.hash}（第 ${nextIndex + 1}/${pages.length} 页）`,
      );
      return { status: `navigate`, url: nextPage.href, routeIndex: currentIndex };
    }
    if (position.status === 4) return { status: `failed`, message: `学习路线没有可进入的业务页面` };
    const entryIndex = nextIndex;
    const entryPage = pages[entryIndex];
    const entryPath = `${entryPage.pathname}${entryPage.hash}`;
    logs.push(
      (0, __contentScope.Ju)(currentPath)
        ? (0, __contentScope.$d)(currentPath, entryPath)
        : (0, __contentScope.Qd)(currentPath, entryPath),
    );
    logs.push(`工作流沿学习路线进入 ${entryPath}（第 ${entryIndex + 1}/${pages.length} 页）`);
    return { status: `navigate`, url: entryPage.href };
  }

  function readControlState(e) {
    if (!e || (typeof e.isConnected == `boolean` && !e.isConnected)) return null;
    let t = e.closest(`form, [role="dialog"], [role="menu"], li, article, section`);
    if (t) return t;
    let n = e.parentElement;
    return !n || n === document.body || n === document.documentElement ? e : n;
  }

  function describeControlFailure(e, t, n) {
    let r = (0, __contentScope.uf)(n);
    if (!r) return { status: `failed`, message: e };
    let i =
      /(?:^|\/)(?:lottery|draw|prize)(?:\/|$)/i.test(location.pathname) ||
      __contentScope.it.test(n?.textContent ?? ``)
        ? {
            kind: `already`,
            words: (0, __contentScope.et)(r.textContent ?? ``, __contentScope.rt),
          }
        : (0, __contentScope.Wu)(r);
    return i.kind === `already` && i.words.length > 0
      ? (t.push(`${e}；目标控件附近页面显示今日已完成：${i.words.join(`、`)}，按已完成处理`),
        {
          status: `already`,
          message: `工作流未能完成点击，但目标控件附近证据显示今日签到已完成`,
        })
      : { status: `failed`, message: e };
  }

  async function runWorkflowStep(
    site,
    step,
    logs,
    callbacks,
    progress,
    depth = 0,
    remainingSteps = [],
  ) {
    if (progress.checkinPage && step.type === 'navigate') return null;
    const stepTarget = workflowStepTarget(
      step,
      progress.routeIndex,
      `${location.pathname}${location.hash}`,
    );
    if (stepTarget === 0) return null;
    if (stepTarget === 2) {
      const actionPage = (0, __contentScope.ef)(site, step.path);
      if (!actionPage) return { status: `failed`, message: `学到的操作页面必须与站点同源` };
      if (actionPage.pathname !== location.pathname || actionPage.hash !== location.hash) {
        if (progress.checkinPage) return null;
        logs.push(`工作流进入已学操作页面 ${step.path}`);
        await callbacks.beforeNavigate?.();
        return { status: `navigate`, url: actionPage.href };
      }
    }
    if (((progress.steps += 1), progress.steps > __contentScope.rd))
      return {
        status: `failed`,
        message: `工作流最多执行 ${__contentScope.rd} 个步骤`,
      };
    if (depth > __contentScope.id)
      return {
        status: `failed`,
        message: `工作流条件嵌套超过 ${__contentScope.id} 层`,
      };
    let s = await callbacks.checkpoint?.({ phase: `before`, step });
    if (s) return s;
    if (
      ![`click`, `if`, `leilei-daily`].includes(step.type) &&
      callbacks.beforeAction &&
      !(await callbacks.beforeAction())
    )
      return {
        status: `failed`,
        message: `工作流 ${step.type} 步骤前的人机验证未完成`,
      };
    let c;
    try {
      c = await (0, __contentScope.pf)(
        site,
        step,
        logs,
        callbacks,
        progress,
        depth,
        remainingSteps,
      );
    } catch (e) {
      if (e instanceof __contentScope._d) return e.result;
      throw e;
    }
    return c?.status === `navigate` || c?.status === `interrupted`
      ? c
      : !c &&
          (step.type === `fill` || step.type === `drag`) &&
          callbacks.afterAction &&
          !(await callbacks.afterAction())
        ? {
            status: `failed`,
            message: `工作流 ${step.type} 步骤后的人机验证未完成`,
          }
        : ((await callbacks.checkpoint?.({ phase: `after`, step })) ?? c);
  }

  function isLearnedDismissClick(step) {
    if (
      (step.gesture && step.gesture !== `click`) ||
      (step.key && ![`Enter`, `Space`].includes(step.key))
    )
      return false;
    const selectorText = /(?:^|>>)\s*text=(.+)$/i.exec(step.selector);
    const labels = [selectorText?.[1], step.fingerprint?.text, step.fingerprint?.aria];
    return (
      labels.some(
        (label) =>
          typeof label === `string` &&
          ((0, __contentScope.ht)(label.trim()) ||
            __contentScope.gt.has(label.replace(/\s+/g, ``).toLowerCase())),
      ) || __contentScope.r.includes(step.selector)
    );
  }

  async function replayLearnedNoticeDismissal(site, step, logs) {
    const selected = (0, __contentScope.D)(step.selector);
    const alreadyWords = site.checkin?.alreadyText?.length
      ? site.checkin.alreadyText
      : __contentScope.F;
    if (selected && (0, __contentScope.wt)(selected, alreadyWords).verdict === `keep`)
      return undefined;
    const notice = await (0, __contentScope.Qt)(site, logs, { waitForAppear: false });
    if (notice.keptFunctional) return undefined;
    if (notice.blocked)
      return { status: `failed`, message: `工作流关闭公告后页面仍被遮挡，无法继续签到` };
    if ((0, __contentScope.D)(step.selector)) return undefined;
    logs.push(
      notice.closed > 0
        ? `工作流已完成公告关闭步骤，继续后续操作：${step.selector}`
        : `当前没有待关闭的公告，跳过已保存的关闭步骤：${step.selector}`,
    );
    return null;
  }

  function linksToCurrentPage(control) {
    if (
      control.tagName !== 'A' ||
      !control.closest('nav, aside, [role="navigation"], [role="menu"]')
    )
      return false;
    const href = control.getAttribute('href');
    return !!href && href !== '#' && (0, __contentScope.Yd)(new URL(href, location.href));
  }

  function workflowPageChange(step, control, nextStep) {
    const selector = step.waitFor || nextStep?.selector;
    if (selector && !(0, __contentScope.D)(selector))
      return () => !!(0, __contentScope.D)(selector);
    if (isLearnedDismissClick(step))
      return () => !control.isConnected || !(0, __contentScope.O)(control);
  }

  function workflowClickLabel(step) {
    return (/(?:^|>>)\s*text=(.+)$/i.exec(step.selector)?.[1] || step.fingerprint?.text)?.trim();
  }

  function acceptsCheckinReceipt(step) {
    return (
      step.result === 'success' &&
      !step.selector &&
      step.text?.some((word) => __contentScope.tt.includes(word) && /签到|打卡|check/i.test(word))
    );
  }

  function isWorkflowCleanup(step, receipt) {
    if (step.type === 'scroll') return true;
    if (step.type === 'assert')
      return (
        step.optional ||
        acceptsCheckinReceipt(step) ||
        (step.result && !step.selector && step.text?.some((word) => receipt.words.includes(word)))
      );
    if (step.type === 'if') {
      const outcomes = step.then.concat(step.else ?? []);
      if (!outcomes.every((outcome) => outcome.type === 'assert' && outcome.result)) return false;
      const branch = (0, __contentScope.Od)(step.condition) ? step.then : step.else;
      return !branch || branch.every((branchStep) => isWorkflowCleanup(branchStep, receipt));
    }
    if (step.type !== 'click') return false;
    return /^(?:知道了|我知道了|关闭|个人资料|个人信息|返回个人资料|close|profile|got it)$/i.test(
      workflowClickLabel(step),
    );
  }

  function readNewWorkflowReceipt(checkin, progress) {
    const submittedReward = !!progress.submittedReward;
    const receipt = (0, __contentScope.Uu)(checkin, submittedReward, !submittedReward);
    if (receipt.kind !== 'success' || JSON.stringify(receipt) === progress.resultBeforeSubmission)
      return null;
    return receipt;
  }

  async function finishWorkflowBeforeCleanup(remaining, progress, callbacks, logs, checkin) {
    if (!remaining.some((step) => step.type === 'click')) return null;
    const receipt = readNewWorkflowReceipt(checkin, progress);
    if (!receipt) return null;
    if (!remaining.every((step) => isWorkflowCleanup(step, receipt))) return null;
    const interruption = await callbacks.checkpoint?.({ phase: 'result' });
    if (interruption) return interruption;
    logs.push('已确认本次签到结果，跳过关闭提示和返回资料页等操作');
    return (0, __contentScope.Gu)(receipt, logs);
  }

  async function executeWorkflowAction(
    site,
    step,
    logs,
    callbacks,
    progress,
    depth,
    remainingSteps,
  ) {
    let checkWhileWaiting = async () => {
      const interruption = await callbacks.checkpoint?.({ phase: `waiting`, step });
      if (interruption) throw new __contentScope._d(interruption);
      if (
        !callbacks.checkpoint &&
        callbacks.beforeAction &&
        (0, __contentScope.Pu)() &&
        !(await callbacks.beforeAction())
      )
        throw new __contentScope._d({
          status: `failed`,
          message: `工作流等待期间的人机验证未完成`,
        });
      if (step.type === `click` && !progress.routeNext && (0, __contentScope.$u)(step)) {
        if (
          progress.resultBeforeSubmission &&
          /^(?:领取奖励|立即领取|确认领取|claim reward)$/i.test(workflowClickLabel(step))
        )
          return;
        const completion = await readWorkflowCompletion(site, logs, callbacks);
        if (completion) throw new __contentScope._d(completion);
      }
    };
    switch (step.type) {
      case `if`: {
        let o = (0, __contentScope.Od)(step.condition) ? step.then : (step.else ?? []);
        if (o.length === 0) return null;
        for (let [t, s] of o.entries()) {
          if (!(0, __contentScope.wd)(s))
            return { status: `failed`, message: `工作流条件分支包含无效步骤` };
          if (s.type === `navigate`)
            return {
              status: `failed`,
              message: `条件分支不能包含 navigate，请把跳转放在工作流第一步`,
            };
          let c = await (0, __contentScope.ff)(
            site,
            s,
            logs,
            callbacks,
            progress,
            depth + 1,
            o.slice(t + 1),
          );
          if (c) return c;
        }
        return null;
      }
      case `navigate`: {
        if (!step.url?.trim()) return { status: `failed`, message: `工作流跳转步骤缺少 url` };
        let r;
        try {
          r = new URL(step.url, location.href);
        } catch {
          return { status: `failed`, message: `工作流跳转地址无效: ${step.url}` };
        }
        return (0, __contentScope.W)(site, r.href)
          ? (0, __contentScope.Yd)(r)
            ? null
            : (logs.push(`工作流进入 ${r.pathname}${r.search}${r.hash}`),
              { status: `navigate`, url: r.href })
          : { status: `failed`, message: `工作流跳转地址必须与站点同源` };
      }
      case `click`: {
        if (!step.selector?.trim())
          return { status: `failed`, message: `工作流点击步骤缺少 selector` };
        if (isLearnedDismissClick(step)) {
          const dismissal = await replayLearnedNoticeDismissal(site, step, logs);
          if (dismissal !== undefined) return dismissal;
        }
        const timeoutMs = (0, __contentScope.kd)(step.timeoutMs, __contentScope.ed);
        const locateControl = () =>
          (0, __contentScope.yd)(
            step.selector,
            timeoutMs,
            logs,
            step.fingerprint,
            checkWhileWaiting,
          );
        let control = await locateControl();
        if (callbacks.beforeAction && (control || (0, __contentScope.Pu)())) {
          if (!(await callbacks.beforeAction()))
            return {
              status: `failed`,
              message: `工作流点击前的人机验证未完成，已停止点击`,
            };
          if (!control || !control.isConnected || !(0, __contentScope.O)(control))
            control = await locateControl();
        }
        if (!control)
          return (0, __contentScope.df)(
            (0, __contentScope.Ld)(step.selector, step.fingerprint, `点击`) ??
              `工作流找不到可点击元素: ${step.selector}`,
            logs,
            null,
          );
        if (
          step.fingerprint &&
          !(0, __contentScope.Fd)(control, step.fingerprint, step.selector, logs)
        )
          return {
            status: `failed`,
            message: `工作流点击选择器命中了错误的元素: ${step.selector}（期望 ${(0, __contentScope.jd)(step.fingerprint)}，实际 ${(0, __contentScope.jd)((0, __contentScope.Ad)(control))}）`,
          };
        if (!progress.routeNext && linksToCurrentPage(control)) {
          logs.push('已在目标页面，跳过重复的菜单跳转');
          return null;
        }
        ensureControlInViewport(control);
        if (await (0, __contentScope.B)(control, site, logs, `工作流控件`))
          return {
            status: `failed`,
            message: `工作流点击目标仍被遮挡，可能有未关闭的公告弹窗`,
          };
        if (!control.isConnected) {
          control = await locateControl();
          if (
            !control ||
            (step.fingerprint &&
              !(0, __contentScope.Fd)(control, step.fingerprint, step.selector, logs))
          )
            return {
              status: `failed`,
              message: `公告处理后无法重新确认工作流控件: ${step.selector}`,
            };
          ensureControlInViewport(control);
          if (
            (await (0, __contentScope.B)(control, site, logs, `工作流控件`)) ||
            !control.isConnected
          )
            return {
              status: `failed`,
              message: `公告处理后工作流控件仍不稳定，已停止点击`,
            };
        }
        progress.routeNext &&
          (logs.push(`工作流回放中间页点击 ${step.selector}`), await callbacks.beforeNavigate?.());
        const interrupted = await callbacks.checkpoint?.({ phase: `action`, step });
        if (interrupted) return interrupted;
        if (!control.isConnected)
          return {
            status: `failed`,
            message: `会话核验期间工作流控件已变化，已停止点击`,
          };
        const checkinAction =
          !progress.routeNext && ((0, __contentScope.$u)(step) || (0, __contentScope.Zu)(control));
        const pageReady = checkinAction
          ? undefined
          : workflowPageChange(step, control, remainingSteps[0]);
        let previousResult;
        if (checkinAction) {
          const submissionLabel = workflowClickLabel(step) || control.innerText;
          if (
            progress.submittedSelector === step.selector &&
            progress.submittedLabel === submissionLabel
          ) {
            logs.push('本轮已提交该操作，跳过重复点击');
            return null;
          }
          const submittedReward =
            !!site.checkin?.claimConfirmSelector &&
            /^(?:领取奖励|立即领取|确认领取|claim reward)$/i.test(submissionLabel);
          progress.submittedSelector = step.selector;
          progress.submittedLabel = submissionLabel;
          progress.submittedReward = submittedReward;
          const receipt = (0, __contentScope.Uu)(site.checkin, submittedReward, !submittedReward);
          previousResult = receipt.kind;
          progress.resultBeforeSubmission = JSON.stringify(receipt);
          await callbacks.beforeCheckinSubmit?.();
        }
        try {
          const click = await (0, __contentScope.M)(control, {
            mayNavigate: !!progress.routeNext || checkinAction,
            reconcileAfterLostResponse: checkinAction,
            targetInView: true,
            ...(step.anchor ? { anchor: step.anchor } : {}),
            ...(step.gesture ? { gesture: step.gesture } : {}),
            ...(step.key ? { key: step.key } : {}),
            ...(step.holdMs == null ? {} : { holdMs: step.holdMs }),
          });
          if (click?.unconfirmed)
            return __contentScope.unconfirmedCheckinClick(
              logs,
              click.unconfirmed,
              previousResult,
              progress.submittedReward,
            );
          const gestureLabel = step.key
              ? `用键盘 ${step.key} 触发`
              : step.gesture === `double`
                ? `双击`
                : step.gesture === `right`
                  ? `右键点击`
                  : step.gesture === `long-press`
                    ? `长按`
                    : `点击`,
            pointerNote = click === `dom` ? `（DOM 合成点击，未使用浏览器可信指针）` : ``;
          logs.push(`工作流已${gestureLabel} ${step.selector}${pointerNote}`);
        } catch (e) {
          return (0, __contentScope.df)(
            `工作流点击失败: ${e instanceof Error ? e.message : String(e)}`,
            logs,
            control,
          );
        }
        if (progress.routeNext && `${location.pathname}${location.hash}` !== progress.sourcePath) {
          let e = new URL(progress.routeNext);
          return location.origin !== e.origin ||
            `${location.pathname}${location.hash}` != `${e.pathname}${e.hash}`
            ? {
                status: `failed`,
                message: `学习流程点击后离开了预期页面，已停止后续操作`,
              }
            : { status: `navigate`, url: e.href };
        }
        return callbacks.afterAction && !(await callbacks.afterAction({ checkinAction, pageReady }))
          ? {
              status: `failed`,
              message: progress.routeNext
                ? `中间页点击后的人机验证未完成，已停止后续操作`
                : `工作流点击后的人机验证未完成，已停止后续步骤`,
            }
          : step.waitFor?.trim() &&
              !(await (0, __contentScope.vd)(
                (e) => (0, __contentScope.k)(step.waitFor, e),
                timeoutMs,
                checkWhileWaiting,
              ))
            ? { status: `failed`, message: `点击后未出现 ${step.waitFor}` }
            : null;
      }
      case `fill`: {
        if (!step.selector?.trim())
          return { status: `failed`, message: `工作流填充步骤缺少 selector` };
        if (typeof step.value != `string`)
          return { status: `failed`, message: `工作流填充步骤缺少 value` };
        const timeoutMs = (0, __contentScope.kd)(step.timeoutMs, __contentScope.ed);
        const locateInput = () =>
          (0, __contentScope.yd)(
            step.selector,
            timeoutMs,
            logs,
            step.fingerprint,
            checkWhileWaiting,
          );
        let l = await locateInput();
        if (!l)
          return {
            status: `failed`,
            message:
              (0, __contentScope.Ld)(step.selector, step.fingerprint, `填充`) ??
              `工作流找不到可输入元素: ${step.selector}`,
          };
        ensureControlInViewport(l);
        if (await (0, __contentScope.B)(l, site, logs, '工作流输入控件'))
          return {
            status: 'failed',
            message: '工作流输入目标仍被公告遮挡，已停止输入',
          };
        if (!l.isConnected) {
          l = await locateInput();
          if (l) ensureControlInViewport(l);
          if (
            !l ||
            (await (0, __contentScope.B)(l, site, logs, '工作流输入控件')) ||
            !l.isConnected
          )
            return {
              status: 'failed',
              message: '公告处理后无法重新确认工作流输入控件: ' + step.selector,
            };
        }
        if (step.fingerprint && !(0, __contentScope.Fd)(l, step.fingerprint, step.selector, logs))
          return {
            status: `failed`,
            message: `工作流填充选择器命中了错误的元素: ${step.selector}（期望 ${(0, __contentScope.jd)(step.fingerprint)}，实际 ${(0, __contentScope.jd)((0, __contentScope.Ad)(l))}）`,
          };
        let d = await callbacks.checkpoint?.({ phase: `action`, step });
        if (d) return d;
        if (!l.isConnected)
          return {
            status: `failed`,
            message: `会话核验期间工作流输入控件已变化，已停止输入`,
          };
        let f = step.control ?? `text`;
        if (f === `select`) {
          if (l.tagName !== `SELECT`)
            return {
              status: `failed`,
              message: `工作流填充目标不是下拉框: ${step.selector}`,
            };
          let e = l,
            r = step.choice;
          if (r == null || !Number.isInteger(r) || r < 0 || r >= e.options.length)
            return {
              status: `failed`,
              message: `工作流下拉选项序号无效: ${String(step.choice)}（共 ${e.options.length} 项）`,
            };
          if (e.selectedIndex === r)
            return (logs.push(`工作流下拉框 ${step.selector} 已是第 ${r} 项，跳过`), null);
          let i = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, `value`)?.set,
            a = e.options[r].value;
          return (
            i ? i.call(e, a) : (e.value = a),
            (e.selectedIndex = r),
            e.dispatchEvent(new Event(`input`, { bubbles: true })),
            e.dispatchEvent(new Event(`change`, { bubbles: true })),
            logs.push(`工作流已选择 ${step.selector} 第 ${r} 项`),
            null
          );
        }
        if (f === `checkbox` || f === `radio`) {
          let e = l;
          if (l.tagName !== `INPUT` || (e.type !== `checkbox` && e.type !== `radio`))
            return {
              status: `failed`,
              message: `工作流填充目标不是${f === `radio` ? `单选` : `复选`}框: ${step.selector}`,
            };
          let r = step.checked ?? true;
          return e.checked === r
            ? (logs.push(
                `工作流${f === `radio` ? `单选` : `复选`}框 ${step.selector} 已是${r ? `选中` : `未选中`}，跳过`,
              ),
              null)
            : (e.click(), logs.push(`工作流已${r ? `勾选` : `取消勾选`} ${step.selector}`), null);
        }
        return (0, __contentScope.Ee)(l)
          ? ((0, __contentScope.De)(l, (0, __contentScope.Td)(step.value ?? ``, site)),
            logs.push(`工作流已填充 ${step.selector}`),
            null)
          : {
              status: `failed`,
              message: `工作流找不到可输入元素: ${step.selector}`,
            };
      }
      case `scroll`: {
        const nextStep = remainingSteps[0];
        if (
          nextStep?.type === 'scroll' &&
          nextStep.container === step.container &&
          nextStep.path === step.path
        )
          return null;
        const panel = step.container
          ? await (0, __contentScope.vd)(
              (delay) => (0, __contentScope.k)(step.container, delay),
              (0, __contentScope.kd)(step.timeoutMs, __contentScope.ed),
              checkWhileWaiting,
            )
          : (document.scrollingElement ?? document.documentElement);
        if (!panel)
          return { status: 'failed', message: '未找到学习时的滚动面板: ' + step.container };
        const viewport = step.container ? panel.clientHeight : window.innerHeight;
        const targetTop = Math.round(Math.max(0, panel.scrollHeight - viewport) * step.ratio);
        const currentTop = step.container ? panel.scrollTop : (0, __contentScope.md)();
        if (targetTop === currentTop) return null;
        if (step.container || typeof window.scrollBy !== 'function') panel.scrollTop = targetTop;
        else window.scrollBy(0, targetTop - currentTop);
        logs.push(`工作流滚动${step.container ?? '页面'}到 ${Math.round(step.ratio * 100)}%`);
        const followedByControl = nextStep?.type === 'click' || nextStep?.type === 'fill';
        const settleMs = (0, __contentScope.kd)(step.settleMs, followedByControl ? 0 : 400);
        if (settleMs > 0)
          await (0, __contentScope.vd)(
            async (delay) => {
              await (0, __contentScope.w)(delay);
              return null;
            },
            settleMs,
            checkWhileWaiting,
          );
        return null;
      }
      case `drag`: {
        if (!step.selector?.trim())
          return { status: `failed`, message: `工作流拖拽步骤缺少 selector` };
        if (!step.toSelector?.trim())
          return { status: `failed`, message: `工作流拖拽步骤缺少 toSelector` };
        const timeoutMs = (0, __contentScope.kd)(step.timeoutMs, __contentScope.ed);
        const i = await (0, __contentScope.yd)(
          step.selector,
          timeoutMs,
          logs,
          undefined,
          checkWhileWaiting,
        );
        if (!i) return (0, __contentScope.df)(`工作流找不到拖拽起点: ${step.selector}`, logs, null);
        const a = await (0, __contentScope.yd)(
          step.toSelector,
          timeoutMs,
          logs,
          undefined,
          checkWhileWaiting,
        );
        if (!a)
          return (0, __contentScope.df)(`工作流找不到拖拽终点: ${step.toSelector}`, logs, null);
        step.scrollIntoView &&
          typeof i.scrollIntoView == `function` &&
          (i.scrollIntoView({ block: `center`, inline: `center` }),
          await (0, __contentScope.w)(150));
        let o = __contentScope.Ue;
        if (typeof o != `function`)
          return {
            status: `failed`,
            message: `工作流拖拽原语 realDrag 尚未在 dom-utils 落地，无法回放拖拽 ${step.selector} → ${step.toSelector}`,
          };
        const interrupted = await callbacks.checkpoint?.({ phase: `action`, step });
        if (interrupted) return interrupted;
        try {
          await o(i, a, {
            fromAnchor: step.anchor,
            toAnchor: step.toAnchor,
            steps: step.steps,
          });
        } catch (e) {
          return (0, __contentScope.df)(
            `工作流拖拽失败: ${e instanceof Error ? e.message : String(e)}`,
            logs,
            i,
          );
        }
        return (logs.push(`工作流已拖拽 ${step.selector} 到 ${step.toSelector}`), null);
      }
      case `wait`:
        return step.selector?.trim() && step.ms !== void 0
          ? {
              status: `failed`,
              message: `工作流等待步骤只能设置 selector 或 ms 其中一个`,
            }
          : step.selector?.trim()
            ? (await (0, __contentScope.vd)(
                (e) => (0, __contentScope.k)(step.selector, e),
                (0, __contentScope.kd)(step.timeoutMs, __contentScope.ed),
                checkWhileWaiting,
              ))
              ? null
              : { status: `failed`, message: `工作流等待超时: ${step.selector}` }
            : (await (0, __contentScope.vd)(
                async (e) => (await (0, __contentScope.w)(e), null),
                (0, __contentScope.kd)(step.ms, 500),
                checkWhileWaiting,
              ),
              null);
      case `assert`: {
        const hasSelector = typeof step.selector === 'string' && step.selector.trim().length > 0;
        const hasText =
          Array.isArray(step.text) &&
          step.text.some((word) => typeof word === 'string' && word.trim());
        if (!hasSelector && !hasText)
          return { status: 'failed', message: '工作流断言需要 selector 或 text' };
        const readCompletion =
          progress.resultBeforeSubmission &&
          !site.checkin?.claimConfirmSelector &&
          acceptsCheckinReceipt(step)
            ? () => readNewWorkflowReceipt(site.checkin, progress)
            : undefined;
        const matched = await (0, __contentScope.Jd)(step, checkWhileWaiting, logs, readCompletion);
        if (!matched)
          return step.optional ? null : { status: 'failed', message: '工作流断言未命中' };
        if (step.result === 'already')
          return { status: 'already', message: '工作流确认今日已完成' };
        if (step.result === 'success') return { status: 'success', message: '工作流命中成功证据' };
        return null;
      }
      case `leilei-daily`: {
        let i = null,
          a = async (e) =>
            !i && ((i = (await callbacks.checkpoint?.({ phase: e, step })) ?? null), !i),
          o = await (0, __contentScope.So)(site, logs, {
            beforeAction: async () =>
              (await a(`before`)) && (!callbacks.beforeAction || (await callbacks.beforeAction())),
            beforeDispatch: () => a(`action`),
            afterAction: async () =>
              (!callbacks.afterAction || (await callbacks.afterAction())) && (await a(`after`)),
          });
        return i ?? o;
      }
      default:
        return {
          status: `failed`,
          message: `不支持的工作流步骤: ${String(step.type)}`,
        };
    }
  }

  function replayLegacyRepeatedRouteSteps(site, workflow) {
    if (!Array.isArray(workflow.route) || workflow.route.length === 0) return workflow.steps;
    const routePages = workflow.route.map((path) => (0, __contentScope.ef)(site, path));
    if (routePages.some((page) => !page)) return workflow.steps;
    return assignWorkflowStepRoutes(
      workflow,
      routePages.map((page) => `${page.pathname}${page.hash}`),
      (path) => {
        const page = (0, __contentScope.ef)(site, path);
        return page ? `${page.pathname}${page.hash}` : null;
      },
    );
  }

  async function readWorkflowCompletion(site, logs, callbacks) {
    const result = (0, __contentScope.Uu)(site.checkin);
    if (result.kind !== `already`) return null;
    const interruption = await callbacks.checkpoint?.({ phase: `result` });
    if (interruption) return interruption;
    logs.push(`页面显示今日已签到，跳过保存的签到动作`);
    return { status: `already`, message: `工作流确认今日签到已完成` };
  }

  async function replayWorkflow(site, workflow, logs, callbacks = {}) {
    if (!workflow || !Array.isArray(workflow.steps) || workflow.steps.length === 0)
      return { status: `failed`, message: `工作流没有配置任何步骤` };
    if (workflow.steps.length > __contentScope.rd)
      return {
        status: `failed`,
        message: `工作流最多支持 ${__contentScope.rd} 个步骤`,
      };
    workflow = { ...workflow, steps: replayLegacyRepeatedRouteSteps(site, workflow) };
    let route = (0, __contentScope.lf)(site, workflow.route, logs, callbacks.workflowRouteIndex);
    if (
      route &&
      route.routeIndex !== undefined &&
      route.routeIndex !== callbacks.workflowRouteIndex
    )
      await callbacks.saveWorkflowRouteIndex?.(route.routeIndex);
    if (route && route.status !== `ready`) {
      if (route.status !== `navigate`) return route;
      let sourcePath = `${location.pathname}${location.hash}`;
      if (
        !workflow.route?.some((path) => {
          let page = (0, __contentScope.ef)(site, path);
          return page && `${page.pathname}${page.hash}` === sourcePath;
        })
      )
        return route;
      let routeProgress = {
        steps: 0,
        sourcePath,
        routeNext: route.url,
        routeIndex: route.routeIndex,
      };
      for (let step of workflow.steps) {
        if (
          step.type !== `if` ||
          step.condition.type !== `path` ||
          !(0, __contentScope.Od)(step.condition)
        )
          continue;
        let outcome = await (0, __contentScope.ff)(site, step, logs, callbacks, routeProgress);
        if (outcome)
          return outcome.status === `failed` &&
            `${location.pathname}${location.hash}` === sourcePath &&
            /找不到|选择器|指纹|命中了错误|已失效/.test(outcome.message)
            ? (logs.push(`中间页的动作没能完成（${outcome.message}），按学习路线直接进入下一页`),
              route)
            : outcome;
      }
      return route;
    }
    let progress = {
      steps: 0,
      routeIndex: route?.routeIndex,
      checkinPage: route?.status === 'ready',
    };
    if (progress.checkinPage || workflow.steps[0].type !== `navigate`) {
      const completion = await readWorkflowCompletion(site, logs, callbacks);
      if (completion) return completion;
    }
    for (let [index, step] of workflow.steps.entries()) {
      if (!(0, __contentScope.wd)(step))
        return { status: `failed`, message: `工作流第 ${index + 1} 步格式无效` };
      if (step.type === `navigate` && index !== 0)
        return {
          status: `failed`,
          message: `工作流的 navigate 只能放在第一步`,
        };
      const remaining = workflow.steps.slice(index + 1);
      const outcome = await (0, __contentScope.ff)(
        site,
        step,
        logs,
        callbacks,
        progress,
        0,
        remaining,
      );
      if (outcome) return outcome;
      if (progress.resultBeforeSubmission && !site.checkin?.claimConfirmSelector) {
        const completion = await finishWorkflowBeforeCleanup(
          remaining,
          progress,
          callbacks,
          logs,
          site.checkin,
        );
        if (completion) return completion;
      }
    }
    let deadline = Date.now() + __contentScope.ad;
    for (let attempt = 0; attempt < __contentScope.cd; attempt += 1) {
      let startedAt = Date.now(),
        interruption = await callbacks.checkpoint?.({ phase: `result` });
      if (interruption) return interruption;
      if (((deadline += Math.max(0, Date.now() - startedAt)), callbacks.whileWaitingForResult)) {
        let waitingStartedAt = Date.now(),
          challenge = await callbacks.whileWaitingForResult();
        if (!challenge.resolved)
          return (
            logs.push(`签到结果等待期间检测到人机验证，未能完成`),
            { status: `failed`, message: `签到结果等待期间的人机验证未完成` }
          );
        if (challenge.detected) {
          deadline += Math.max(0, Date.now() - waitingStartedAt);
          let verificationStartedAt = Date.now(),
            checkpointResult = await callbacks.checkpoint?.({ phase: `result` });
          if (checkpointResult) return checkpointResult;
          deadline += Math.max(0, Date.now() - verificationStartedAt);
        }
      }
      if (progress.resultBeforeSubmission) {
        const receipt = readNewWorkflowReceipt(site.checkin, progress);
        if (receipt) return (0, __contentScope.Gu)(receipt, logs);
      }
      if (Date.now() >= deadline) break;
      await (0, __contentScope.w)(__contentScope.od);
    }
    return (0, __contentScope.Gu)({ kind: `unknown` }, logs);
  }
  Object.assign(operations, {
    md: readPageScroll,
    vd: waitWithCheckpoints,
    yd: waitForWorkflowTarget,
    Cd: readStepObject,
    wd: isWorkflowStep,
    Td: expandClaimText,
    Ed: readWorkflowText,
    Dd: matchesWorkflowText,
    Od: matchesWorkflowCondition,
    kd: resolveStepDuration,
    Ad: readControlFingerprint,
    jd: describeFingerprint,
    Md: compareFingerprint,
    Nd: matchesPartialText,
    Pd: verifyFingerprint,
    Fd: verifyWorkflowTarget,
    Id: findRecordedControl,
    Ld: findMatchingControl,
    Vd: hasFingerprintField,
    Hd: groupFingerprintFields,
    Ud: resolveFingerprintSelector,
    Wd: buildFingerprintSelector,
    Gd: isActionableControl,
    Kd: describeWorkflowControl,
    qd: findFingerprintTarget,
    Jd: waitForRecordedControl,
    Yd: isCurrentPage,
    Qd: describeRouteMiss,
    $d: describeRouteEntry,
    ef,
    tf: resolveLoginPath,
    nf,
    rf,
    af,
    of,
    sf,
    cf,
    lf: resolveRoutePosition,
    uf: readControlState,
    df: describeControlFailure,
    ff: runWorkflowStep,
    pf: executeWorkflowAction,
    mf: replayWorkflow,
  });
}
