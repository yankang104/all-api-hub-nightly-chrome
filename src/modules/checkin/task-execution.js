import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { resolveSiteLogout } from '../sites/checkin-presets.js';
import { readSavedWorkflowPaths } from '../sites/workflow-pages.js';
import { compareBalances } from '../../shared/checkin-results.js';
import {
  canBindSubmittedFormIdentity,
  identitySampleKey,
  readStableProfileScreenshot,
  resolveIdentityPage,
  stableIdentitySamples,
} from '../../shared/account-identity.js';
import {
  canStartLogin,
  classifyPageLoginState,
  isLoginInterrupted,
  loginStateLog,
} from '../../shared/login-state.js';

export function registerTaskExecution(
  __contentScope,
  operations,
  { performSiteLogout, endBrowserSession },
) {
  function entryTimeout(timeoutMs, defaultTimeout) {
    return Number.isFinite(timeoutMs)
      ? Math.min(__contentScope.xp, Math.max(0, Math.round(timeoutMs)))
      : defaultTimeout;
  }

  function normalizeEntryPath(path) {
    return path.replace(/\/+$/, ``) || `/`;
  }

  function resolveEntryUrl(site) {
    let checkinUrl = site.checkin?.url;
    if (!checkinUrl || !(0, __contentScope.W)(site, checkinUrl)) return null;
    try {
      return new URL(checkinUrl, location.href);
    } catch {
      return null;
    }
  }

  function matchesEntryUrl(target) {
    if (!target) return false;
    try {
      let current = new URL(location.href);
      return (
        current.origin === target.origin &&
        (0, __contentScope.wp)(current.pathname) === (0, __contentScope.wp)(target.pathname) &&
        current.search === target.search &&
        (!target.hash || current.hash === target.hash)
      );
    } catch {
      return false;
    }
  }

  function resolveEntryFallback(site, entry, logs, reason) {
    let target = (0, __contentScope.Tp)(site);
    return entry.fallbackToUrl !== false && target && !(0, __contentScope.Ep)(target)
      ? (logs.push(
          `${reason}，回退到同源签到地址 ${target.pathname}${target.search}${target.hash}`,
        ),
        { status: `navigate`, url: target.href })
      : { status: `failed`, message: reason };
  }

  async function clickEntryControl(site, step, index, logs, callbacks) {
    if (!step.selector?.trim())
      return {
        status: `failed`,
        message: `签到入口第 ${index + 1} 步缺少 selector`,
      };
    let timeoutMs = (0, __contentScope.Cp)(step.timeoutMs, __contentScope.yp);
    if (step.waitFor?.trim() && (0, __contentScope.D)(step.waitFor)) return null;
    let initialControl = await (0, __contentScope.k)(step.selector, timeoutMs);
    if (!initialControl)
      return {
        status: `failed`,
        message: `签到入口第 ${index + 1} 步未找到控件: ${step.selector}`,
        ...(index === 0 ? { fallbackEligible: true } : {}),
      };
    if (callbacks.beforeAction && !(await callbacks.beforeAction()))
      return {
        status: `failed`,
        message: `签到入口第 ${index + 1} 步前的人机验证未完成`,
      };
    let control = callbacks.beforeAction
      ? await (0, __contentScope.k)(step.selector, timeoutMs)
      : initialControl;
    if (!control)
      return {
        status: `failed`,
        message: `完成人机验证后未找到签到入口控件: ${step.selector}`,
      };
    if (await (0, __contentScope.B)(control, site, logs, `签到入口控件`))
      return {
        status: `failed`,
        message: `签到入口第 ${index + 1} 步仍被公告或遮罩挡住`,
      };
    try {
      await (0, __contentScope.M)(control, { mayNavigate: step.mayNavigate === true });
    } catch (error) {
      return {
        status: `failed`,
        message: `签到入口第 ${index + 1} 步点击失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    return (
      logs.push(`已完成签到入口第 ${index + 1} 步`),
      step.waitFor?.trim() && !(await (0, __contentScope.k)(step.waitFor, timeoutMs))
        ? step.mayNavigate
          ? (logs.push(`签到入口第 ${index + 1} 步可能已触发整页导航，等待新页面继续`), null)
          : {
              status: `failed`,
              message: `签到入口第 ${index + 1} 步后未出现预期控件: ${step.waitFor}`,
            }
        : null
    );
  }

  async function openCheckinPage(site, logs, callbacks = {}) {
    let entry = site.checkin?.entry;
    if (!entry) return { status: `ready` };
    if (!entry.readySelector?.trim())
      return { status: `failed`, message: `签到入口缺少页面就绪选择器` };
    if (!Array.isArray(entry.steps) || entry.steps.length === 0)
      return { status: `failed`, message: `签到入口没有配置任何站内步骤` };
    if (entry.steps.length > __contentScope.Sp)
      return {
        status: `failed`,
        message: `签到入口最多支持 ${__contentScope.Sp} 个步骤`,
      };
    if ((0, __contentScope.D)(entry.readySelector)) return { status: `ready` };
    if ((0, __contentScope.Ep)((0, __contentScope.Tp)(site)))
      return (await (0, __contentScope.k)(
        entry.readySelector,
        (0, __contentScope.Cp)(entry.readyTimeoutMs, __contentScope.bp),
      ))
        ? { status: `ready` }
        : {
            status: `failed`,
            message: `已进入签到页，但页面未完成渲染: ${entry.readySelector}`,
          };
    logs.push(`当前页需要通过站内用户菜单进入签到资料页`);
    for (let [index, step] of entry.steps.entries()) {
      if ((0, __contentScope.D)(entry.readySelector)) return { status: `ready` };
      let outcome = await (0, __contentScope.Op)(site, step, index, logs, callbacks);
      if (outcome)
        return outcome.fallbackEligible
          ? (0, __contentScope.Dp)(site, entry, logs, outcome.message)
          : outcome;
    }
    return (await (0, __contentScope.k)(
      entry.readySelector,
      (0, __contentScope.Cp)(entry.readyTimeoutMs, __contentScope.bp),
    ))
      ? (logs.push(`签到资料页已就绪，开始核对账号`), { status: `ready` })
      : {
          status: `failed`,
          message: `站内入口已执行，但签到资料页未就绪: ${entry.readySelector}`,
        };
  }

  function isFailureDetail(line) {
    return !__contentScope.Kp.some((pattern) => pattern.test(line));
  }

  function classifyTaskFailure(message, logs = []) {
    const lines = [message, ...logs.filter(__contentScope.qp).reverse()];
    for (const line of lines)
      for (const { code, patterns } of __contentScope.Gp)
        if (patterns.some((pattern) => pattern.test(line))) return code;
    return __contentScope.Q.UNKNOWN;
  }

  function resolveRetry(failureCode, attempt) {
    let delays = __contentScope.Yp[failureCode],
      maxAttempts = delays?.length ?? 0;
    if (!delays || attempt >= maxAttempts)
      return {
        retry: false,
        delayMs: 0,
        attempt,
        maxAttempts,
        reason: delays ? `已达重试上限` : `这类失败重试也不会变好，需要人工处理`,
      };
    let delayMs = delays[attempt];
    return {
      retry: true,
      delayMs,
      attempt: attempt + 1,
      maxAttempts,
      reason: `${Math.round(delayMs / 1e3)} 秒后重试（第 ${attempt + 1}/${maxAttempts} 次）`,
    };
  }

  function isExternalLoginMethod(loginMethod) {
    return ['oauth', 'github', 'passkey', 'manual'].includes(loginMethod);
  }

  function resolveCheckinIdentityAction(context) {
    const decision = checkinRules().checkin_identity_action(
      !!context.identityConfirmedThisRun,
      context.verdict === 'confirmed',
      context.verdict === 'mismatch',
      (0, __contentScope.isExternalLoginMethod)(context.loginMethod),
      context.loginMethod === 'manual',
      !!context.canSwitchAccount,
      !!context.checkinPageAvailable,
    );
    const [action, reason] = [
      ['proceed', 'already-confirmed-this-run'],
      ['proceed', 'confirmed'],
      ['switch-account', 'mismatch'],
      ['handoff', 'mismatch-external'],
      ['defer-to-checkin-page', 'identity-visible-on-checkin-page'],
      ['handoff', 'unknown-manual-identity'],
      ['switch-account', 'unknown'],
      ['handoff', 'unknown-multi-account'],
    ][decision];
    return { action, reason };
  }

  function expiresSoon(expiresAt) {
    return !Number.isFinite(expiresAt) ? false : expiresAt - Date.now() <= __contentScope.em;
  }

  function hasExpired(expiresAt) {
    return !Number.isFinite(expiresAt) ? false : expiresAt <= Date.now();
  }

  function isSessionObject(value) {
    return typeof value == `object` && !!value && !Array.isArray(value);
  }

  async function refreshSiteSession(site, session, logs) {
    if ((0, __contentScope.$r)(site).family !== __contentScope.s.SUB2API)
      return { status: `unsupported` };
    if (!(0, __contentScope.nm)(session.tokenExpiresAt)) return { status: `still-valid` };
    if (!session.refreshToken)
      return (0, __contentScope.rm)(session.tokenExpiresAt)
        ? {
            status: `expired`,
            reason: `登录态已过期且没有 refresh token，需要重新抓取`,
          }
        : { status: `still-valid` };
    let refreshUrl = new URL(__contentScope.tm, location.origin).href;
    if (!(0, __contentScope.W)(site, refreshUrl))
      return { status: `expired`, reason: `换 token 的地址不在本站，已拒绝` };
    logs.push(`访问令牌即将到期，正在用 refresh token 换新`);
    let response = null;
    try {
      response = await (
        await fetch(refreshUrl, {
          method: `POST`,
          headers: {
            'Content-Type': `application/json`,
            ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
          },
          body: JSON.stringify({ refresh_token: session.refreshToken }),
        })
      )
        .json()
        .catch(() => null);
    } catch {
      return (0, __contentScope.rm)(session.tokenExpiresAt)
        ? { status: `expired`, reason: `换 token 的请求失败，且当前令牌已过期` }
        : { status: `still-valid` };
    }
    let tokens = (0, __contentScope.om)(response);
    return tokens
      ? (localStorage.setItem(__contentScope.$p.accessToken, tokens.accessToken),
        localStorage.setItem(__contentScope.$p.refreshToken, tokens.refreshToken),
        localStorage.setItem(__contentScope.$p.expiresAt, String(tokens.tokenExpiresAt)),
        logs.push(`已换到新的访问令牌`),
        { status: `refreshed`, tokens })
      : (0, __contentScope.rm)(session.tokenExpiresAt)
        ? {
            status: `expired`,
            reason: `站点拒绝了换 token 请求，需要重新抓取登录态`,
          }
        : { status: `still-valid` };
  }

  function parseRefreshResponse(response) {
    if (
      !(0, __contentScope.im)(response) ||
      response.code !== 0 ||
      !(0, __contentScope.im)(response.data)
    )
      return null;
    let {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: expiresIn,
    } = response.data;
    return typeof accessToken != `string` ||
      !accessToken.trim() ||
      typeof refreshToken != `string` ||
      !refreshToken.trim() ||
      typeof expiresIn != `number` ||
      expiresIn <= 0
      ? null
      : {
          accessToken: accessToken.trim(),
          refreshToken: refreshToken.trim(),
          tokenExpiresAt: Date.now() + expiresIn * 1e3,
        };
  }

  function getRouteNavigationPath(step) {
    const profilePrefix = `进入个人信息页: `;
    if (step.startsWith(__contentScope.Xm)) return step.slice(__contentScope.Xm.length).trim();
    if (step.startsWith(profilePrefix)) return step.slice(profilePrefix.length);
    return null;
  }

  function ah(steps) {
    return steps.map(getRouteNavigationPath).filter((path) => path !== null);
  }

  function oh(steps, prefix) {
    for (let index = steps.length - 1; index >= 0; --index)
      if (steps[index].startsWith(prefix)) return index;
    return -1;
  }

  function ch(steps) {
    return __contentScope.sh.reduce(
      (latest, prefix) => Math.max(latest, (0, __contentScope.oh)(steps, prefix)),
      -1,
    );
  }

  function lh(steps) {
    let lastMatch = (0, __contentScope.oh)(steps, __contentScope.rh);
    return lastMatch < 0 ? false : lastMatch > (0, __contentScope.ch)(steps);
  }

  function uh(steps) {
    let lastMatch = (0, __contentScope.oh)(steps, __contentScope.ih);
    return lastMatch < 0 ? false : lastMatch > (0, __contentScope.ch)(steps);
  }

  function dh(paths) {
    if (paths.length < __contentScope.eh) return null;
    let [first, middle, last] = paths.slice(-3);
    return first === middle || first !== last ? null : { first, second: middle };
  }

  function fh(path) {
    try {
      let url = new URL(path, location.origin);
      return { pathname: url.pathname, hash: url.hash };
    } catch {
      return { pathname: path, hash: `` };
    }
  }

  function ph(left, right) {
    if (left === right) return true;
    let leftUrl = (0, __contentScope.fh)(left),
      rightUrl = (0, __contentScope.fh)(right);
    return leftUrl.pathname === rightUrl.pathname
      ? leftUrl.hash && rightUrl.hash
        ? leftUrl.hash === rightUrl.hash
        : true
      : false;
  }

  function mh(steps) {
    let count = 0;
    return (
      steps.forEach((step, index) => {
        const path = getRouteNavigationPath(step);
        if (path === null) return;
        steps
          .slice(Math.max(0, index - 2), index)
          .some(
            (line) =>
              (line.startsWith(`工作流接入学习路线: `) && line.endsWith(`进入 ${path}`)) ||
              (line.startsWith(`学习路线未命中: `) && line.endsWith(`尝试进入 ${path}`)),
          ) && (count += 1);
      }),
      count
    );
  }

  async function runCheckinTask(task, actions) {
    task = { ...task, site: { ...task.site, selectors: { ...task.site.selectors } } };
    if (task.loginEntry?.method === task.effectiveLoginMethod)
      task.site = { ...task.site, loginEntry: task.loginEntry, oauthButtonSelector: `` };
    let steps = [...(task.steps ?? [])],
      loginMethod =
        task.effectiveLoginMethod ??
        (task.formCredentialsSubmitted
          ? `form`
          : task.githubCredentialsSubmitted
            ? `github`
            : `auto`),
      usesExternalLogin =
        loginMethod === `oauth` || loginMethod === `github` || loginMethod === `passkey`,
      githubAlias = loginMethod === `github` ? task.githubUsername?.trim() : void 0,
      canSwitchGithub =
        loginMethod === `github` &&
        !!task.githubUsername &&
        !!task.githubPassword &&
        !!actions.startGithubLogout,
      knownAccounts = {
        knownUsers: task.siteAccountUserIds ?? {},
        knownIdentities: task.siteAccountIdentities ?? [],
      },
      boundUserId = task.accountIdentityUserId,
      duplicateOwner = boundUserId ? knownAccounts.knownUsers[boundUserId] : void 0,
      originalUserId = duplicateOwner ? void 0 : boundUserId,
      confirmedUserId = originalUserId,
      formLoginSubmitted = task.formCredentialsSubmitted === true,
      manualWaitingStage = [`verify-manual`, `relogin-verify-manual`].includes(task.stage)
        ? task.stage
        : null,
      boundUsername = task.accountIdentityUsername,
      boundEmail = task.accountIdentityEmail,
      targetUserId = () => confirmedUserId ?? originalUserId,
      routeIndex = task.workflowRouteIndex,
      getTaskSite = () =>
        (!task.site.adapter && !confirmedUserId) || task.site.adapter?.userId === confirmedUserId
          ? task.site
          : { ...task.site, adapter: { ...task.site.adapter, userId: confirmedUserId } },
      getCheckinSite = () => {
        let t = getTaskSite(),
          n = task.effectiveCheckinMethod
            ? {
                ...t,
                checkin: { ...t.checkin, method: task.effectiveCheckinMethod },
              }
            : t;
        if (n.checkin?.method === `none`) {
          let e = { ...n.checkin };
          return (
            delete e.entry,
            delete e.url,
            e.workflow?.steps?.length && (e.workflow = { ...e.workflow, steps: [] }),
            { ...n, checkin: e }
          );
        }
        if (
          !(0, __contentScope.p)(n) ||
          !n.checkin ||
          (n.checkin.method === `workflow` && !n.checkin.workflow?.route?.length)
        )
          return n;
        let r = { ...n.checkin };
        return (delete r.entry, r.workflow?.route?.length && delete r.url, { ...n, checkin: r });
      },
      getCurrentPageSite = () => {
        let e = getCheckinSite(),
          t = (() => {
            try {
              return new URL(location.href).pathname || `/`;
            } catch {
              return `/`;
            }
          })(),
          n = {
            ...e,
            adapter: {
              ...e.adapter,
              checkinPath: ``,
              checkin: {
                pathPatterns: [t],
                titleWords: [...(e.adapter?.checkin?.titleWords ?? [])],
              },
            },
          };
        if (e.checkin) {
          let t = { ...e.checkin };
          if ((delete t.url, t.workflow?.route)) {
            let { route: e, ...n } = t.workflow;
            t.workflow = n;
          }
          n.checkin = t;
        }
        return n;
      },
      reportedMessages = new Set(steps),
      progress = {
        push: (e) => {
          if (e.startsWith(`身份接口 `) || e.startsWith(`网页请求观察器`)) {
            if (reportedMessages.has(e)) return;
            reportedMessages.add(e);
          }
          steps.push(e);
          console.log(`[签到助手]`, e);
          actions.reportProgress?.([...steps]);
        },
      };
    async function resolvePageMethod(waitMs = 0) {
      const deadline = Date.now() + waitMs;
      do {
        const choice = (0, __contentScope.detectPageLogin)(task.site, task);
        if (choice) {
          if (!actions.resolveLoginMethod)
            throw Error(`当前运行环境无法保存页面识别的登录方式，请重新加载扩展后重试`);
          const method = await actions.resolveLoginMethod(choice.method, choice.loginEntry);
          if (method !== choice.method) throw Error(`后台未确认页面识别的登录方式，已停止提交凭据`);
          loginMethod = method;
          task.effectiveLoginMethod = method;
          task.loginEntry = choice.loginEntry;
          if ([`github`, `oauth`, `passkey`, `manual`].includes(method))
            task.site = { ...task.site, loginEntry: choice.loginEntry, oauthButtonSelector: `` };
          usesExternalLogin =
            loginMethod === `oauth` || loginMethod === `github` || loginMethod === `passkey`;
          githubAlias = loginMethod === `github` ? task.githubUsername?.trim() : void 0;
          canSwitchGithub =
            loginMethod === `github` &&
            !!task.githubUsername &&
            !!task.githubPassword &&
            !!actions.startGithubLogout;
          formLoginSubmitted = false;
          progress.push(`根据当前页面识别登录方式：${method}（${choice.evidence}）`);
          if (method === `form` && choice.entry) {
            if (!(await waitBeforeLoginClick(`login`, __contentScope.$)))
              throw Error(`账密登录入口前的安全验证尚未完成`);
            await (0, __contentScope.dr)(choice.entry, task.site, progress, `账密登录入口`, () => {
              const current = (0, __contentScope.detectPageLogin)(task.site, task);
              return current ? current.entry : null;
            });
          }
          return true;
        }
        if (Date.now() >= deadline) return false;
        await (0, __contentScope.w)(100);
      } while (Date.now() <= deadline);
      return false;
    }
    duplicateOwner &&
      !steps.some((e) => e.startsWith(`身份绑定冲突:`)) &&
      progress.push(
        `身份绑定冲突: 站点用户 ID ${boundUserId} 同时绑定给当前账号和 ${duplicateOwner}；本轮已忽略这个旧绑定，必须重新核对页面身份后才能签到`,
      );
    let submittedStage = [`checkin-reward`, `checkin-result`].includes(task.stage)
      ? task.stage
      : null;
    async function saveSubmission(stage) {
      if (submittedStage === stage) return;
      await actions.markStage(stage, steps);
      submittedStage = stage;
    }
    let failedResult = (t, r) => ({
      accountId: task.accountId,
      ok: false,
      message: t,
      steps,
      ...(r ? { metrics: r } : {}),
    });
    async function retryOrFail(r, i) {
      if (submittedStage) return failedResult(r, i);
      let a = (0, __contentScope.Jp)(r, steps),
        o = steps.filter((e) => e.startsWith(__contentScope.Um)).length;
      if (steps.length > __contentScope.Ym) {
        let e = o > 0 ? `（已重试 ${o} 次仍未成功，停止重试）` : `（本轮步骤过多，停止重试）`;
        return failedResult(`${r}${e}`, i);
      }
      let s = (0, __contentScope.Xp)(a, o);
      return s.retry
        ? (progress.push(`${__contentScope.Um} ${r} → ${s.reason}`),
          await (0, __contentScope.w)(s.delayMs),
          await actions.navigate(task.site.loginUrl, steps, `login`),
          null)
        : failedResult(r, i);
    }
    let successfulResult = (t, r) => ({
        accountId: task.accountId,
        ok: true,
        message: t,
        steps,
        ...(r ? { metrics: r } : {}),
      }),
      describeMissingForm = () =>
        [...steps].reverse().find((e) => e.startsWith(`找不到`) || e.startsWith(`当前页没有`)) ??
        `未能识别登录表单`,
      checkinActions = {
        workflowCheckpoint: checkWorkflowIdentity,
        get workflowRouteIndex() {
          return routeIndex;
        },
        saveWorkflowRouteIndex: async (e) => {
          (await actions.saveWorkflowRouteIndex?.(e),
            (routeIndex === void 0 || e > routeIndex) &&
              ((routeIndex = e), progress.push(`${__contentScope.Zm}${e}`)));
        },
        beforeCheckinClick: () => prepareSubmission(`checkin`),
        rewardPending: task.stage === `checkin-reward`,
        beforeRewardPage: () => saveSubmission(`checkin-reward`),
        beforeCheckinSubmit: () => saveSubmission(`checkin-result`),
        beforeWorkflowNavigate: () => actions.markStage(submittedStage ?? `checkin`, steps),
        afterCheckinClick: async (action) =>
          (
            await readCheckinVerification(
              2500,
              action?.checkinAction === false ? '页面点击' : undefined,
              action?.pageReady,
            )
          ).resolved,
        whileWaitingForCheckinResult: () => readCheckinVerification(),
        beforeLogoutClick: () => actions.markStage(`relogin`, steps),
        saveReloginBalanceBefore: async (e) => {
          actions.saveReloginBalanceBefore
            ? await actions.saveReloginBalanceBefore(e)
            : await actions.saveBalance?.(e);
        },
        saveButtonBalanceBefore: async (e) => {
          if (!actions.saveButtonBalanceBefore)
            throw Error(`当前运行环境无法持久化按钮签到基线，已停止点击`);
          await actions.saveButtonBalanceBefore(e);
        },
        buttonBalanceBefore:
          task.context?.buttonCheckinPending === true ? task.context.balanceBefore : void 0,
        saveBalance: async (e) => {
          if (e)
            try {
              await actions.saveBalance?.(e);
            } catch (e) {
              progress.push(
                `余额快照未能写入账号（${e instanceof Error ? e.message : String(e)}）；本次签到结果不受影响`,
              );
            }
        },
      };
    async function saveConfirmedIdentity(identity, stable = false) {
      const persist =
        (identity.source === `api` &&
          (loginMethod !== `manual` || hasBoundIdentity() || matchesManualAccount(identity)) &&
          !(loginMethod === `form` && !formLoginSubmitted && !hasBoundIdentity())) ||
        (identity.verifiedByManagedLogin === true &&
          ((loginMethod === `form` && formLoginSubmitted) ||
            (loginMethod === `github` && task.githubCredentialsSubmitted === true))) ||
        (identity.verifiedByCurrentSession === true &&
          (loginMethod === `auto` || loginMethod === `form`) &&
          !hasBoundIdentity());
      if (!persist) return false;
      if (!hasBoundIdentity() && !stable) {
        await (0, __contentScope.w)(350);
        const next = await observeIdentity(`首次身份绑定复核`);
        if (
          !stableIdentitySamples(identity, next.identity) ||
          hasDifferentUserId(next) ||
          (identity.verifiedByManagedLogin !== true &&
            compareCurrentAccount(next.identity).match !== `confirmed`)
        )
          throw Error(`首次绑定的身份尚未形成与本账号一致的稳定样本，已保留原账号数据`);
        identity = { ...identity, ...next.identity };
      }
      if (!hasBoundIdentity() && !actions.saveIdentity)
        throw Error(`无法保存本账号首次确认的身份，请重新加载扩展后重试`);
      await actions.saveIdentity?.(identity);
      if (identity.userId) confirmedUserId = identity.userId;
      if (identity.username) boundUsername = identity.username;
      if (identity.email) boundEmail = identity.email;
      return persist;
    }
    async function saveApiIdentity(e) {
      return (await saveConfirmedIdentity(e)) && e.source === `api`;
    }
    function stableLoginObservation() {
      if (lastLoginState?.status === `authenticated` && lastLoginState.identity)
        return { identity: lastLoginState.identity, stable: true };
      return null;
    }
    async function verifySecondLogin(loginDescription, tokenIdentity) {
      if (!identityConfirmedThisRun) {
        const { evidence, verdict } = await readProfileEvidence(tokenIdentity);
        if (await enterIdentityPage(evidence, verdict, `relogin-verify`)) return null;
        if (verdict.match !== 'confirmed') {
          logIdentityEvidence(evidence, verdict);
          await actions.needsUser(
            `第二次登录身份核验未通过：${verdict.detail}。已停止签到结果确认，保留原账号绑定，请核对当前登录账号后重试。`,
            steps,
          );
          return null;
        }
        await actions.confirmIdentity();
      }
      const balanceAfter = await (0, __contentScope.za)(getTaskSite());
      if (!tokenIdentity) await confirmCurrentAccount(`记录重登结果`);
      if (balanceAfter) await actions.saveBalance?.(balanceAfter);
      else progress.push('第二次登录成功，但未能读取登录后的余额');
      const metrics = {
        ...compareBalances(task.context?.balanceBefore, balanceAfter),
        source: `balance-diff`,
      };
      const pageResult = (0, __contentScope.Uu)(getCheckinSite().checkin).kind;
      const evidence =
        metrics.verdict === `rewarded`
          ? `重登后总额度增加`
          : [`already`, `success`].includes(pageResult)
            ? `页面显示今日签到已完成`
            : metrics.verdict === `unknown`
              ? `未读到可比较的余额，奖励金额未知`
              : `今日总额度未增加`;
      return successfulResult(`${loginDescription}成功，${evidence}`, metrics);
    }
    function checkinInterruption() {
      if (!task.unattended && task.stage !== `checkin`) return null;
      const state = classifyPageLoginState((0, __contentScope.readLoginSnapshot)(getTaskSite()));
      return isLoginInterrupted(state) ? state : null;
    }
    function requireCheckinPage(phase) {
      const interruption = checkinInterruption();
      if (interruption) throw Error(`${phase}时${interruption.detail}，已停止本次签到`);
    }
    async function observeIdentity(phase) {
      const identity = await (0, __contentScope.qi)(getTaskSite(), void 0, {
        diagnostics: progress,
        compare: compareCurrentAccount,
        preferPageIdentity: loginMethod !== 'token' && isCurrentIdentityPage(),
      });
      requireCheckinPage(phase);
      return { identity };
    }
    function compareCurrentAccount(identity) {
      if (identity?.identityPending || identity?.sessionRejected)
        throw Error(
          `${identity.identityPending || '网站未接受当前登录状态'}；本轮未确认账号，已停止签到并保留当前登录状态`,
        );
      return (0, __contentScope.Zi)(identity, task.username, targetUserId(), {
        ...knownAccounts,
        expectedIdentity: { username: boundUsername, email: boundEmail },
        ...(githubAlias ? { expectedAliases: [githubAlias] } : {}),
      });
    }
    function hasBoundIdentity() {
      return !!targetUserId() || !!boundUsername || !!boundEmail;
    }
    function identityPageRequestMessage(path, stage) {
      const phase = stage.startsWith(`relogin`) ? `第二次登录` : `本轮登录`;
      return `身份读取进入资料页: ${path}（${phase}）`;
    }
    function identityPageWasRequested(path, stage) {
      let loginStart = 0;
      for (let index = 0; index < steps.length; index++)
        if (
          steps[index].startsWith(__contentScope.Wm) ||
          steps[index].startsWith(`开始第二次登录以完成签到`)
        )
          loginStart = index;
      const currentLoginSteps = steps.slice(loginStart);
      return (
        currentLoginSteps.includes(identityPageRequestMessage(path, stage)) ||
        currentLoginSteps.includes(`进入个人信息页: ${path}`)
      );
    }
    function resolveLoginIdentityPage() {
      const site = getCheckinSite();
      if ((0, __contentScope.rf)(site) && readSavedWorkflowPaths(site).profile)
        return (0, __contentScope.sf)(site);
      const profileUrl = resolveIdentityPage(site, document, location);
      if (profileUrl) return profileUrl;
      const currentPath = `${location.pathname}${location.hash}`;
      if (identityPageWasRequested(currentPath, task.stage)) return location.href;
      return null;
    }
    function isCurrentIdentityPage() {
      const profileUrl = resolveLoginIdentityPage();
      if (!profileUrl) return false;
      const profilePage = new URL(profileUrl);
      return (
        `${profilePage.pathname}${profilePage.hash}` === `${location.pathname}${location.hash}`
      );
    }
    function savedProfileBeforeIdentityCheck() {
      const site = getCheckinSite();
      if (
        !site.identitySource?.pagePath ||
        site.checkin?.entry ||
        (0, __contentScope.rf)(site) ||
        identityConfirmedThisRun ||
        [`token`, `manual`].includes(loginMethod)
      )
        return null;
      const observation = stableLoginObservation();
      if (observation && compareCurrentAccount(observation.identity).match !== 'unknown')
        return null;
      const url = resolveIdentityPage(site, document, location);
      if (!url || isCurrentIdentityPage()) return null;
      return url;
    }
    async function enterIdentityPage(
      observation,
      verdict,
      stage = `checkin`,
      navigationOptions = {},
    ) {
      const loginVerification = navigationOptions.loginVerification === true,
        workflow = (0, __contentScope.rf)(getCheckinSite());
      if (
        loginMethod === `token` ||
        loginMethod === `manual` ||
        (workflow && !loginVerification) ||
        observation.identity?.identityConflict ||
        verdict.match !== `unknown`
      )
        return false;
      const identitySite = getCheckinSite();
      const url = loginVerification
        ? resolveLoginIdentityPage()
        : resolveIdentityPage(identitySite, document, location);
      if (!url) return false;
      return navigateToIdentityPage(url, stage);
    }
    async function navigateToIdentityPage(url, stage) {
      const target = new URL(url);
      const path = `${target.pathname}${target.hash}`;
      if (path === `${location.pathname}${location.hash}`) return false;
      if (identityPageWasRequested(path, stage)) {
        progress.push(
          `身份核验页未能到达：已尝试 ${path}，当前页为 ${location.pathname}${location.hash}；停止重复跳转`,
        );
        return false;
      }
      progress.push(identityPageRequestMessage(path, stage));
      await actions.navigate(url, steps, stage);
      return true;
    }
    function hasConflictingProfile(e, t) {
      if (![`api`, `visible`].includes(e.identity?.source)) return false;
      let n = e.identity.userId;
      return n && targetUserId()
        ? n !== targetUserId()
        : n && knownAccounts.knownUsers[n]
          ? true
          : t.match === `mismatch` &&
            (!usesExternalLogin ||
              (!targetUserId() &&
                hasBoundIdentity() &&
                (e.identity.source === `api` ||
                  [`structured-fields`, `profile-card`, `screenshot`].includes(
                    e.identity.evidence,
                  ))));
    }
    function hasDifferentUserId(e) {
      let t = e.identity?.userId;
      return t
        ? [`api`, `visible`].includes(e.identity?.source) && targetUserId() && t !== targetUserId()
          ? true
          : !!knownAccounts.knownUsers[t]
        : false;
    }
    function matchesManualAccount(identity) {
      const target = String(task.username ?? ``)
        .trim()
        .toLowerCase();
      return (
        !!target &&
        [identity?.username, identity?.email].some(
          (value) => typeof value === `string` && value.trim().toLowerCase() === target,
        )
      );
    }
    async function confirmManualIdentity() {
      const first = await observeIdentity(`页面登录身份`),
        verdict = compareCurrentAccount(first.identity);
      if (
        first.identity?.identityConflict ||
        hasDifferentUserId(first) ||
        verdict.match === `mismatch`
      )
        return {
          confirmed: false,
          conflict: true,
          differentAccount: hasAccountMismatch(first, verdict),
          detail: verdict.detail,
        };
      if (
        first.identity?.source !== `api` ||
        (!first.identity.userId && !first.identity.username && !first.identity.email) ||
        (hasBoundIdentity() ? verdict.match !== `confirmed` : !matchesManualAccount(first.identity))
      )
        return { confirmed: false, detail: `尚未读到与账号 ${task.username} 一致的实时身份` };
      await (0, __contentScope.w)(350);
      const next = await observeIdentity(`页面登录身份复核`),
        nextVerdict = compareCurrentAccount(next.identity);
      if (
        next.identity?.identityConflict ||
        hasDifferentUserId(next) ||
        nextVerdict.match === `mismatch`
      )
        return { confirmed: false, conflict: true, detail: nextVerdict.detail };
      if (
        next.identity?.source !== `api` ||
        !stableIdentitySamples(first.identity, next.identity) ||
        (hasBoundIdentity()
          ? nextVerdict.match !== `confirmed`
          : !matchesManualAccount(next.identity))
      )
        return { confirmed: false, detail: `页面登录身份尚未形成连续稳定样本` };
      if (!actions.saveIdentity) throw Error(`当前运行环境无法保存页面登录身份，请重新加载扩展`);
      await saveConfirmedIdentity(next.identity, true);
      await actions.confirmIdentity?.();
      progress.push(
        `已连续核对页面登录身份，本站${targetUserId() ? `用户 ID ${targetUserId()}` : `登录标识 ${boundUsername ?? boundEmail}`} 与账号 ${task.username} 一致`,
      );
      return { confirmed: true };
    }
    async function resumeManualSession() {
      const verification = await confirmManualIdentity();
      if (verification.confirmed) return continueToCheckin((0, __contentScope.uh)(steps));
      if (verification.differentAccount)
        return reloginTargetAccount(`识别到其他账号（${verification.detail}）`, `当前页面`);
      return stopForUnclearIdentity(verification.detail).result;
    }
    async function establishSessionIdentityBinding(first) {
      let identity = first.identity;
      if (!first.stable) {
        await (0, __contentScope.w)(350);
        const second = await observeIdentity(`当前登录身份复核`),
          secondVerdict = compareCurrentAccount(second.identity);
        if (
          secondVerdict.match !== `confirmed` ||
          !stableIdentitySamples(first.identity, second.identity)
        )
          return stopForUnclearIdentity(
            second.identity?.identityConflict
              ? secondVerdict.detail
              : `连续读取的身份不一致，无法确认账号 ${task.username}`,
          );
        identity = second.identity;
      }
      await saveConfirmedIdentity({ ...identity, verifiedByCurrentSession: true }, true);
      await actions.confirmIdentity?.();
      progress.push(
        `已连续核对当前登录账号为 ${task.username}，已保存本账号首次身份绑定并继续签到`,
      );
      return { proceed: true };
    }
    async function waitManualLogin(stage, announce = true) {
      if (!actions.waitForManualLogin)
        throw Error(`当前运行环境无法保留页面登录任务，请重新加载扩展后重试`);
      const waitingUntil = announce
          ? await actions.waitForManualLogin(
              `请在当前站点页面完成「${task.loginEntry?.label ?? `验证码 / 页面登录`}」，登录账号应为 ${task.username}；完成后会核验身份并继续签到。`,
              steps,
            )
          : void 0,
        deadline =
          typeof waitingUntil === `number`
            ? Math.min(waitingUntil, Date.now() + __contentScope.$)
            : Date.now() + __contentScope.$;
      do {
        if (location.origin !== (0, __contentScope.Dr)(task.site))
          return { confirmed: false, detail: `请在登录页面完成验证并返回本站` };
        if (!(0, __contentScope.On)(task.site) && !(0, __contentScope.nr)()) {
          const verification = await confirmManualIdentity();
          if (verification.confirmed || verification.conflict) {
            if (verification.conflict)
              await actions.needsUser(
                `当前登录身份与账号 ${task.username} 不一致（${verification.detail}），请切换到目标账号后重试。`,
                steps,
              );
            else
              await actions.markStage(
                stage === `relogin-verify-manual` ? `relogin-verify` : `checkin`,
                steps,
              );
            return verification;
          }
        }
        await (0, __contentScope.w)(1000);
      } while (Date.now() < deadline);
      return { confirmed: false, detail: `等待页面登录超时，请完成验证后重新签到` };
    }
    async function beginManualLogin(relogin = false) {
      if (!actions.waitForManualLogin)
        throw Error(`当前运行环境无法保留页面登录任务，请重新加载扩展后重试`);
      const stage = relogin ? `relogin-verify-manual` : `verify-manual`,
        selected = task.loginEntry,
        control = selected
          ? (0, __contentScope.findSelectedLoginControl)(selected, `manual`)
          : null;
      await actions.markStage(stage, steps);
      manualWaitingStage = stage;
      if (
        control &&
        !(0, __contentScope.H)(control) &&
        !(control.form && control.type === `submit`) &&
        !(control instanceof HTMLInputElement && control.type === `submit`) &&
        control.getAttribute(`type`) !== `submit`
      ) {
        if (!(await waitBeforeLoginClick(stage, __contentScope.$)))
          return failedResult(`页面登录入口前的安全验证尚未完成`);
        const current = (0, __contentScope.findSelectedLoginControl)(selected, `manual`);
        if (current) {
          const blocker = await (0, __contentScope.B)(current, task.site, progress, `页面登录入口`);
          if (blocker) return failedResult(`页面登录入口被遮挡，请完成当前页面提示后重试`);
          progress.push(`已进入账号选定的「${selected.label}」登录入口`);
          await (0, __contentScope.M)(current, { mayNavigate: true });
        }
      }
      const verification = await waitManualLogin(stage);
      return verification.confirmed
        ? relogin
          ? verifySecondLogin(`退出后页面登录`)
          : continueToCheckin(true)
        : verification.conflict
          ? null
          : failedResult(verification.detail);
    }
    function hasAccountMismatch(observation, verdict) {
      const identity = observation.identity;
      return (
        verdict.match === `mismatch` &&
        [`api`, `visible`].includes(identity?.source) &&
        !identity.identityConflict &&
        (hasConflictingProfile(observation, verdict) ||
          (task.username.includes(`@`) && !!identity.email))
      );
    }
    function canBindGithubIdentity(t) {
      return (
        loginMethod === `github` &&
        canSwitchGithub &&
        task.githubCredentialsSubmitted === true &&
        (t.identity?.userId ||
          ((t.identity?.username || t.identity?.email) &&
            (t.identity.source === `api` ||
              [`structured-fields`, `profile-card`, `screenshot`].includes(
                t.identity.evidence,
              )))) &&
        !hasDifferentUserId(t) &&
        (!hasBoundIdentity() || compareCurrentAccount(t.identity).match === `confirmed`)
      );
    }
    function canEstablishFormIdentity(observation) {
      return (
        loginMethod === `form` &&
        formLoginSubmitted &&
        !hasBoundIdentity() &&
        canBindSubmittedFormIdentity(observation.identity, task.username, knownAccounts)
      );
    }
    async function beforeFormSubmit(stage) {
      if (!(await prepareSubmission(stage))) return false;
      if (actions.recordFormCredentialsSubmitted) {
        await actions.recordFormCredentialsSubmitted();
        formLoginSubmitted = true;
        identityConfirmedThisRun = false;
      } else if (!targetUserId() && (0, __contentScope.rf)(getCheckinSite())) {
        throw Error(`当前运行环境无法确认本账号的登录提交，请重新加载扩展后重试`);
      }
      return true;
    }
    async function resolveGithubIdentity(t, n) {
      if (canBindGithubIdentity(t)) {
        if (!hasBoundIdentity() && !t.stable) {
          const first = t.identity;
          await (0, __contentScope.w)(350);
          const next = await observeIdentity(`${n}首次身份复核`);
          if (!canBindGithubIdentity(next) || !stableIdentitySamples(first, next.identity))
            return `unresolved`;
          t = next;
        }
        let r = t.identity;
        return (
          await saveConfirmedIdentity({ ...r, verifiedByManagedLogin: true }, true),
          progress.push(
            `本轮已用账号 ${task.username} 保存的 GitHub 凭据登录，${n}显示的 ${r.username ?? r.email ?? r.userId} 已连续核对；` +
              `已保存本站${r.userId ? `用户 ID ${r.userId}` : `登录标识 ${r.username ?? r.email}`}，以后直接核对本账号绑定`,
          ),
          `confirmed`
        );
      }
      return loginMethod === `github` &&
        canSwitchGithub &&
        task.githubCredentialsSubmitted !== true &&
        (progress.push(
          `${n}只显示第三方身份，且本轮沿用的是浏览器里已有的 GitHub 会话，改为用本账号保存的 GitHub 凭据重新登录`,
        ),
        (await switchGithubAccount()) === `started`)
        ? `switching`
        : `unresolved`;
    }
    function describeUnknownIdentity(t) {
      let n = t.identity,
        r = n?.username ?? n?.displayName ?? n?.email;
      return {
        match: `unknown`,
        detail: r
          ? `资料页目前只显示第三方身份 ${r}，尚未显示站点账号 ${task.username}`
          : `资料页尚未显示站点账号 ${task.username}`,
      };
    }
    function getNextCheckinUrl() {
      let e = getCheckinSite(),
        t = e.checkin;
      if (!t?.url || !(0, __contentScope.W)(e, t.url)) return null;
      try {
        let n = new URL(t.url, location.href);
        return (0, __contentScope.kf)(e, t, location.href) ? null : n.href;
      } catch {
        return null;
      }
    }
    let getPathWithQuery = (e) => {
        try {
          let t = new URL(e);
          return `${t.pathname}${t.search}`;
        } catch {
          return e;
        }
      },
      getRouteWithHash = (e) => {
        try {
          let t = new URL(e, location.href);
          return `${t.pathname}${t.search}${t.hash}`;
        } catch {
          return e;
        }
      };
    async function readVerificationResult(e, r = 12e4, i = true, a = 0, stopWhenReady) {
      let o = await (0, __contentScope.zu)(progress, waitingLoginChallenge, r, {
        includePendingResponse: i,
        appearanceWaitMs: a,
        stopWhenReady,
      });
      return o.resolved
        ? (o.detected && (await actions.markStage(submittedStage ?? e, steps)), o)
        : (progress.push(`${o.kind ?? `安全验证`}未在等待时间内完成`), o);
    }
    async function waitingLoginChallenge(message) {
      if (loginMethod === `manual` && manualWaitingStage) {
        if (!actions.waitForManualLogin)
          throw Error(`当前运行环境无法保留页面登录任务，请重新加载扩展后重试`);
        await actions.waitForManualLogin(message, steps);
      } else await actions.needsUser(message, steps);
    }
    async function waitForVerification(e, t = 12e4, n = true, r = 0, stopWhenReady) {
      return (await readVerificationResult(e, t, n, r, stopWhenReady)).resolved;
    }
    function waitBeforeLoginClick(e, t = 12e4) {
      return waitForVerification(e, t, false);
    }
    const loginVerificationNavigation = { result: null };
    const unattendedEnded = {};
    let checkinResultBeforeClick, lastLoginState;
    let verifyingSavedProfile = false;
    let identityConfirmedThisRun =
      task.identityConfirmed === true && !task.stage.startsWith(`relogin`);
    const savedConfirmIdentity = actions.confirmIdentity;
    const reportNeedsUser = actions.needsUser;
    actions = {
      ...actions,
      needsUser: async (message, steps) => {
        if (task.unattended && identityConfirmedThisRun) throw Error(message);
        await reportNeedsUser(message, steps);
        if (task.unattended) throw unattendedEnded;
      },
      confirmIdentity: async () => {
        await savedConfirmIdentity?.();
        identityConfirmedThisRun = true;
      },
    };
    async function readCurrentLoginState(timeoutMs = 6e3, stopOnLoginForm = true) {
      const state = await (0, __contentScope.readLoginState)(getTaskSite(), {
        timeoutMs,
        stopOnLoginForm,
        diagnostics: progress,
        compare: compareCurrentAccount,
        ...loginIdentityOptions(),
      });
      lastLoginState = state;
      if (canStartLogin(state)) {
        identityConfirmedThisRun = false;
        formLoginSubmitted = false;
      }
      if (task.stage !== 'verify-logout') progress.push(loginStateLog(state));
      return state;
    }
    async function visitLearnedProfileForLogin(state) {
      if (
        ![
          'account_shell_unverified',
          'session_token_missing',
          'identity_api_unavailable',
          'identity_response_unusable',
        ].includes(state.reason) ||
        identityConfirmedThisRun ||
        submittedStage ||
        ['manual', 'token'].includes(loginMethod)
      )
        return false;
      const site = getCheckinSite();
      if (!readSavedWorkflowPaths(site).profile) return false;
      const profileUrl = resolveLoginIdentityPage();
      if (!profileUrl) return false;
      const page = (0, __contentScope.readLoginSnapshot)(site);
      if (isLoginInterrupted(classifyPageLoginState(page))) return false;
      if (isCurrentIdentityPage()) {
        if (!actions.readProfileScreenshot) return false;
        verifyingSavedProfile = true;
        progress.push('已在保存的个人信息页，继续核对当前账号');
        loginVerificationNavigation.result = await continueToCheckin();
        throw loginVerificationNavigation;
      }
      return navigateToIdentityPage(profileUrl, 'checkin');
    }
    async function stopForUnconfirmedLogin(state) {
      if (state.identity?.identityConflict) {
        const observation = { identity: state.identity };
        return (
          await resolveAccountIdentity(observation, compareCurrentAccount(observation.identity))
        ).result;
      }
      if (state.status === `failed`) return failedResult(`登录状态核验未通过：${state.detail}`);
      if (task.unattended && state.status === `blocked`)
        return failedResult(`登录未完成。${state.detail}，已停止本次签到`);
      await actions.needsUser(
        state.status === `blocked`
          ? `登录步骤尚未完成：${state.detail}。请在本站完成这一项后重新执行。`
          : `当前登录状态尚未确认：${state.detail}。没有看到可操作的登录表单或登录入口，已保留当前会话；请查看账号详情里的身份读取来源，或在本站资料页补充可核对的身份字段后重试。`,
        steps,
      );
      return null;
    }
    function loginIdentityOptions() {
      if (task.stage === 'verify-logout' || identityConfirmedThisRun)
        return {
          readAccountIdentity: false,
          preferPageControls: true,
          acceptAccountShell: task.stage === 'logout',
        };
      const site = getCheckinSite();
      if (!resolveLoginIdentityPage() || isCurrentIdentityPage())
        return { preferPageIdentity: !['manual', 'token'].includes(loginMethod) };
      if (task.stage === 'logout') return { readAccountIdentity: true };
      const hasEndpoint = !!(site.identitySource?.endpoint || site.tokenConfig?.identityEndpoint);
      const canVisitProfile =
        !!readSavedWorkflowPaths(site).profile &&
        !['manual', 'token'].includes(loginMethod) &&
        !task.stage.startsWith('relogin');
      return {
        preferPageControls: hasEndpoint || canVisitProfile,
        acceptAccountShell: canVisitProfile,
        readAccountIdentity: hasEndpoint,
        serverOnly: true,
      };
    }
    async function confirmCurrentAccount(phase, { identityPageStage, beforeSubmission } = {}) {
      let observation;
      if (identityConfirmedThisRun) {
        requireCheckinPage(phase);
        observation = readVisibleIdentity();
      } else observation = await observeIdentity(phase);
      const verdict = compareCurrentAccount(observation.identity);
      if (
        !observation.identity?.identityConflict &&
        verdict.match !== `mismatch` &&
        (identityConfirmedThisRun || verdict.match === `confirmed`)
      )
        return;
      if (beforeSubmission && !submittedStage && hasAccountMismatch(observation, verdict)) {
        const failure = await reloginTargetAccount(
          `账号发生变化（${verdict.detail}）`,
          `${phase}时`,
        );
        if (failure) throw Error(failure.message);
        throw loginVerificationNavigation;
      }
      if (
        identityPageStage &&
        (await enterIdentityPage(observation, verdict, identityPageStage, {
          loginVerification: true,
        }))
      )
        throw loginVerificationNavigation;
      const reason = verdict.match === `mismatch` ? `账号发生变化` : `无法确认当前账号`;
      throw Error(`${phase}时${reason}，已停止本次签到。${verdict.detail}`);
    }
    async function prepareSubmission(stage) {
      if (!(await waitForVerification(stage, __contentScope.$))) return false;
      if (stage === `checkin`) {
        if (!(0, __contentScope.p)(getCheckinSite())) {
          const relogin = getCheckinSite().checkin?.method === `relogin`;
          await confirmCurrentAccount(relogin ? `退出重登前` : `提交签到前`, {
            identityPageStage: relogin ? `checkin` : undefined,
            beforeSubmission: true,
          });
        }
        const result = (0, __contentScope.Uu)(getCheckinSite().checkin);
        checkinResultBeforeClick = JSON.stringify(result);
      }
      return true;
    }
    function loginResultReady() {
      return (
        classifyPageLoginState((0, __contentScope.readLoginSnapshot)(getTaskSite())).status ===
        `authenticated`
      );
    }
    function waitAfterLoginClick(e) {
      return waitForVerification(e, __contentScope.$, true, 2500, loginResultReady);
    }
    function readPostLoginVerification(e) {
      return readVerificationResult(e, __contentScope.$, true, 2500, loginResultReady);
    }
    async function readCheckinVerification(appearanceWaitMs = 0, actionLabel, pageReady) {
      const verification = await (0, __contentScope.Vp)(
        progress,
        (message) => actions.needsUser(message, steps),
        __contentScope.$,
        appearanceWaitMs,
        actionLabel,
        {
          stopWhenReady: () => {
            if (pageReady?.()) return true;
            const result = (0, __contentScope.Uu)(getCheckinSite().checkin);
            return (
              checkinResultBeforeClick !== void 0 &&
              (result.kind === `success` || result.kind === `already`) &&
              JSON.stringify(result) !== checkinResultBeforeClick
            );
          },
        },
      );
      if (!verification.resolved)
        progress.push(
          verification.error
            ? `签到验证未完成：${verification.error}`
            : `${verification.kind ?? '安全验证'}未在等待时间内完成`,
        );
      else if (verification.detected) {
        await actions.markStage(submittedStage ?? 'checkin', steps);
        progress.push('本次签到的安全验证处理已结束，继续等待明确的签到结果');
      }
      return verification;
    }
    async function waitForLoginResult(stage, onChallenge) {
      let a = await readVerificationResult(stage);
      if ((onChallenge?.(a), !a.resolved)) {
        lastLoginState = {
          status: `blocked`,
          reason: `challenge_pending`,
          detail: `${a.kind ?? `安全验证`}尚未完成，暂不确认登录成功`,
        };
        progress.push(loginStateLog(lastLoginState));
        return false;
      }
      const confirmLogin = async () => {
        await (0, __contentScope.U)(task.site, progress, { waitForAppear: true });
        const state = await readCurrentLoginState(8e3, false);
        if (stage !== 'relogin-verify' && (await visitLearnedProfileForLogin(state)))
          throw loginVerificationNavigation;
        if (state.status !== 'authenticated') return false;
        const profileUrl = savedProfileBeforeIdentityCheck();
        if (profileUrl && (await navigateToIdentityPage(profileUrl, stage)))
          throw loginVerificationNavigation;
        return true;
      };
      if (await confirmLogin()) return true;

      let s = (0, __contentScope.nr)();
      if (!s) return false;
      if (task.unattended) throw Error(`${s}需要本人操作，已停止本次登录`);
      (progress.push(`检测到${s}，等待你在当前标签页完成`),
        await actions.needsUser(`${s}需要你在当前标签页完成`, steps));
      let c = Date.now() + 3e5;
      for (; Date.now() < c && (0, __contentScope.nr)();) await (0, __contentScope.w)(500);
      return (0, __contentScope.nr)()
        ? (progress.push(`${s}等待超时`), false)
        : (progress.push(`${s}已完成，继续验证登录结果`),
          await actions.markStage(stage, steps),
          confirmLogin());
    }
    function loginFailureMessage(fallback) {
      return lastLoginState && lastLoginState.status !== `authenticated`
        ? `${fallback}：${lastLoginState.detail}`
        : fallback;
    }
    async function verifyOAuthIdentity() {
      if ((0, __contentScope.rf)(getCheckinSite()))
        return (
          progress.push(`OAuth 会话已建立，账号身份交由个人资料页统一核验`),
          { proceed: true }
        );
      const { evidence: observation, verdict } = await readProfileEvidence();
      if (observation.identity?.identityConflict) {
        return resolveAccountIdentity(observation, verdict);
      }
      if (await enterIdentityPage(observation, verdict, `verify-oauth`))
        return { proceed: false, result: null };
      if (loginMethod === `github` && !hasBoundIdentity()) {
        const binding = await resolveGithubIdentity(observation, `OAuth 返回页`);
        if (binding === `confirmed`) {
          await actions.confirmIdentity?.();
          return { proceed: true };
        }
        if (binding === `switching`) return { proceed: false, result: null };
        return {
          proceed: false,
          result: await reloginTargetAccount(
            `GitHub 身份尚未稳定（${verdict.detail}）`,
            `OAuth 返回页`,
          ),
        };
      }
      if (
        loginMethod === `github` &&
        task.githubCredentialsSubmitted === true &&
        observation.identity?.source === `api` &&
        verdict.match === `confirmed` &&
        !hasConflictingProfile(observation, verdict) &&
        !hasDifferentUserId(observation)
      ) {
        await saveConfirmedIdentity(observation.identity);
        const identityLabel =
          observation.identity.username ??
          observation.identity.email ??
          observation.identity.displayName ??
          observation.identity.userId ??
          `已验证身份`;
        return (
          progress.push(
            `本轮已使用账号 ${task.username} 保存的 GitHub 凭据完成登录；站点返回身份 ${identityLabel}，已建立账号映射并继续签到`,
          ),
          await actions.confirmIdentity?.(),
          { proceed: true }
        );
      }
      if (
        (getCheckinSite().checkin?.entry || (0, __contentScope.rf)(getCheckinSite())) &&
        verdict.match !== `confirmed` &&
        !hasConflictingProfile(observation, verdict)
      )
        return (
          progress.push(`OAuth 返回页身份字段不完整，将进入本站签到页面后核对`),
          { proceed: true }
        );
      if (
        verdict.match !== `confirmed` &&
        !hasConflictingProfile(observation, verdict) &&
        observation.identity
      ) {
        const binding = await resolveGithubIdentity(observation, `OAuth 返回页`);
        if (binding === `switching`) return { proceed: false, result: null };
        if (binding === `confirmed`) return (await actions.confirmIdentity?.(), { proceed: true });
      }
      const decision = (0, __contentScope.resolveCheckinIdentityAction)({
        loginMethod,
        verdict: verdict.match,
        checkinPageAvailable: !!getNextCheckinUrl(),
        canSwitchAccount: canSwitchGithub,
      });
      if (decision.action === `proceed`) {
        if (decision.reason === `confirmed` && observation.identity) {
          const methodLabel =
            loginMethod === `passkey`
              ? `Passkey`
              : loginMethod === `github`
                ? `GitHub OAuth`
                : `OAuth`;
          (await saveApiIdentity(observation.identity))
            ? progress.push(`已核对并记住 ${methodLabel} 账号身份：${verdict.detail}`)
            : (progress.push(`已核对 ${methodLabel} 当前页面身份：${verdict.detail}`),
              progress.push(`当前身份证据不是站点接口结果，只用于本轮核对，不更新账号长期映射`));
        } else progress.push(`${loginMethod} 登录后仍读不到身份，但本站只有该账号，继续执行`);
        return (await actions.confirmIdentity?.(), { proceed: true });
      }
      if (decision.action === `defer-to-checkin-page`)
        return (
          progress.push(`OAuth 返回页读不到可核对身份，将在签到页核对后再执行签到`),
          { proceed: true }
        );
      if (decision.action === `switch-account`) {
        return {
          proceed: false,
          result: await reloginTargetAccount(
            verdict.match === `mismatch`
              ? `识别到其他账号（${verdict.detail}）`
              : `无法读取当前账号身份（${verdict.detail}）`,
            `OAuth 返回页`,
          ),
        };
      }
      logIdentityEvidence(observation, verdict);
      await actions.needsUser(
        `OAuth 返回后的账号身份核验未通过：${verdict.detail}。已停止签到并保留原账号绑定，请核对本站当前登录账号。`,
        steps,
      );
      return { proceed: false, result: null };
    }
    async function continueAfterOAuthLogin() {
      const verification = await verifyOAuthIdentity();
      if (!verification.proceed) return verification.result;
      return continueToCheckin(true);
    }
    async function clearPreviousSession() {
      if (
        loginMethod !== `token` &&
        steps.filter((e) => e.startsWith(__contentScope.Wm)).length >= __contentScope.Gm
      )
        return (
          progress.push(`账号身份仍不匹配，已达到自动切换次数上限，不再清除 Cookie`),
          `exhausted`
        );
      let i = await (0, __contentScope.$i)(task.site, progress, actions.clearSiteCookies);
      formLoginSubmitted = false;
      identityConfirmedThisRun = false;
      if (i.cookieMayRemain && actions.clearSiteCookies) return `blocked`;
      if (loginMethod === `token`)
        return i.cookieMayRemain && !actions.clearSiteCookies
          ? (progress.push(`该站点凭据只存在本地，清空即已退出，无需重载页面`), `cleared`)
          : i.cookieMayRemain
            ? `blocked`
            : `cleared`;
      return (
        progress.push(
          i.cookieMayRemain
            ? `${__contentScope.Wm} 本地登录态已清空，重新打开登录页以彻底退出`
            : `${__contentScope.Wm} 本站浏览器 Cookie 已清除，重新打开登录页`,
        ),
        await actions.navigate(task.site.loginUrl, steps, `login`),
        `reloading`
      );
    }
    async function switchGithubAccount() {
      identityConfirmedThisRun = false;
      return !canSwitchGithub || !actions.startGithubLogout
        ? `blocked`
        : steps.some((e) => e.startsWith(__contentScope.Km))
          ? `exhausted`
          : (await (0, __contentScope.$i)(task.site, progress, actions.clearSiteCookies))
                .cookieMayRemain
            ? `blocked`
            : (progress.push(`${__contentScope.Km} 已退出站点账号，正在退出当前 GitHub 会话`),
              await actions.startGithubLogout(steps),
              `started`);
    }
    async function reloginTargetAccount(reason, source) {
      if (requiresPersonalLogin())
        return failedResult(`${source}${reason}。切换账号需要本人操作，已保留当前登录状态`);
      if (loginMethod === `token`)
        return failedResult(
          `本账号 Token 身份尚未确认（${reason}），请检查并重新抓取该账号的 Token`,
        );
      progress.push(`${source}${reason}，清除当前会话并使用账号 ${task.username} 重新登录`);
      if (loginMethod === `github` && canSwitchGithub) {
        const result = await switchGithubAccount();
        if (result === `started`) return null;
        return failedResult(
          result === `exhausted`
            ? `已达到本轮 GitHub 账号切换次数上限，请重新执行签到`
            : `无法清理当前 GitHub / 本站会话，为避免给错账号签到已停止`,
        );
      }
      const result = await clearPreviousSession();
      if (result === `reloading`) return null;
      if (result === `exhausted`) return failedResult(`已达到本轮账号切换次数上限，请重新执行签到`);
      if (result === `blocked`)
        return failedResult(
          `无法清除当前站点会话，为避免给错账号签到已停止；请检查扩展 Cookie 权限`,
        );
      return failedResult(`无法为账号 ${task.username} 重新打开登录页`);
    }
    async function loginWithToken() {
      if (!task.site.tokenConfig)
        return failedResult(`站点未配置 Token 参数（存储键名/请求头），请在站点编辑里补全`);
      let n = task.session;
      if (!n?.accessToken && !task.apiToken)
        return failedResult(`该账号还没有登录凭据；请手动登录该站点一次后点「抓取登录态」`);
      let r = await (0, __contentScope.$i)(task.site, progress, actions.clearSiteCookies);
      if (actions.clearSiteCookies && r.cookieMayRemain)
        return failedResult(`无法清除本站浏览器 Cookie，为避免复用其他账号会话已停止`);
      let i = n?.accessToken ?? task.apiToken;
      if (!(0, __contentScope.ea)(task.site, i, progress))
        return failedResult(`Token 注入失败，无法继续`);
      if (n) {
        let r = await (0, __contentScope.am)(task.site, n, progress);
        if (r.status === `expired`)
          return failedResult(`${r.reason}；请重新登录该站点后再点「抓取登录态」`);
        r.status === `refreshed` &&
          ((i = r.tokens.accessToken), await actions.saveSession?.(r.tokens));
      }
      let a = await (0, __contentScope.qi)(getTaskSite(), i, { diagnostics: progress });
      if (!a)
        return failedResult(
          n
            ? `登录凭据已失效，请重新登录该站点后点「抓取登录态」`
            : `Token 无效或已过期，请重新从站点获取`,
        );
      if (
        !hasBoundIdentity() &&
        a.source === `api` &&
        identitySampleKey(a) &&
        !hasDifferentUserId({ identity: a })
      ) {
        await (0, __contentScope.w)(350);
        const next = await (0, __contentScope.qi)(getTaskSite(), i, { diagnostics: progress });
        if (!stableIdentitySamples(a, next) || hasDifferentUserId({ identity: next }))
          return failedResult(`本账号 Token 返回的身份尚未形成稳定样本，已停止首次绑定和签到`);
        if (!actions.saveIdentity)
          return failedResult(`无法保存本账号首次确认的 Token 身份，请重新加载扩展后重试`);
        a = { ...next, verifiedByManagedLogin: true };
        await saveConfirmedIdentity(a, true);
        progress.push(
          `已使用本账号 Token 确认本站${targetUserId() ? `用户 ID ${targetUserId()}` : `登录标识 ${boundUsername ?? boundEmail}`}`,
        );
      }
      let o = compareCurrentAccount(a);
      return o.match !== `confirmed`
        ? failedResult(
            o.match === `mismatch`
              ? `凭据对应的不是本账号：${o.detail}；请重新抓取该账号的登录态`
              : `Token 身份尚未确认：${o.detail}；已停止签到，请核对本账号的登录态`,
          )
        : (progress.push(`Token 认证成功：${a.email ?? a.username ?? a.userId}`),
          await actions.confirmIdentity?.(),
          await (0, __contentScope.U)(task.site, progress, { waitForAppear: true }),
          continueToCheckin(true));
    }
    async function runSiteCheckin(site, options) {
      let balance;
      const result = await (0, __contentScope.executeSiteCheckin)(site, progress, {
        ...options,
        saveBalance(snapshot) {
          balance = snapshot;
        },
      });
      if (balance || [`success`, `already`].includes(result.status))
        await confirmCurrentAccount(`记录签到结果`);
      if (balance) await checkinActions.saveBalance(balance);
      return result;
    }
    async function readSubmittedCheckin() {
      const site = getCheckinSite();
      progress.push(`签到已提交，跳转后只读取本次结果`);
      const deadline = Date.now() + __contentScope.ad;
      let kind;
      do {
        requireCheckinPage(`读取签到结果`);
        kind = (0, __contentScope.Uu)(site.checkin, !!site.checkin?.claimConfirmSelector).kind;
        if (kind !== `unknown` || Date.now() >= deadline) break;
        await (0, __contentScope.w)(__contentScope.od);
      } while (true);
      const balance = checkinActions.buttonBalanceBefore
        ? await (0, __contentScope.za)(site, progress)
        : null;
      await confirmCurrentAccount(`记录跳转后的签到结果`);
      if (balance) await checkinActions.saveBalance(balance);
      const metrics = balance
        ? {
            ...compareBalances(checkinActions.buttonBalanceBefore, balance),
            source: `balance-diff`,
          }
        : undefined;
      if (metrics?.verdict === `rewarded`)
        return handleSiteCheckinResult({
          status: `success`,
          message: `签到提交后总额度增加`,
          metrics,
        });
      if (kind === `already` || kind === `success`)
        return handleSiteCheckinResult({
          status: kind,
          message: kind === `already` ? `跳转后页面显示今日已签到` : `跳转后页面显示签到成功`,
          metrics,
        });
      return failedResult(`提交后未能确认今日签到结果，未重复提交`, metrics);
    }
    async function handleSiteCheckinResult(outcome, loggedInThisRun = false) {
      if (outcome.status === `interrupted`)
        return outcome.terminal ? failedResult(outcome.message) : null;
      if (outcome.status === `navigate`) {
        const pageName = outcome.identityPage ? `个人信息页` : `签到页`;
        let i = getRouteWithHash(outcome.url),
          a = Math.max(
            (0, __contentScope.oh)(steps, __contentScope.Zm),
            (0, __contentScope.ch)(steps),
          ),
          routeSteps = steps.slice(a + 1),
          o = (0, __contentScope.ah)(routeSteps),
          s = o.filter((e) => (0, __contentScope.ph)(e, i)).length,
          c = (0, __contentScope.dh)([...o, i]),
          l = (0, __contentScope.mh)(routeSteps),
          u =
            s >= __contentScope.Qm
              ? `${pageName} ${i} 已跳转 ${s} 次仍未到达（站点把它重定向到了 ${getRouteWithHash(location.href)}）`
              : c
                ? `${pageName}在 ${c.first} 与 ${c.second} 之间往返：站点每次都把当前页 ${getRouteWithHash(location.href)} 重定向回去，再跳只是原样重复`
                : !(0, __contentScope.af)(getCheckinSite()) && l >= __contentScope.$m
                  ? `当前页 ${getRouteWithHash(location.href)} 不在学习路线上，已为此跳了 ${l} 次仍未落到路线上`
                  : null;
        if (u) {
          let r = (0, __contentScope.sf)(getCheckinSite()),
            a = (0, __contentScope.lh)(steps) || identityConfirmedThisRun;
          if (r && !a)
            return (
              progress.push(`身份核验页无法到达，拒绝降级绕过身份核验执行签到：${u}`),
              await actions.needsUser(
                `身份核验页未能到达：${u}。本轮跳转预算已用尽，已停止签到；请检查身份核验页是否被站点重定向，确认可以打开后重试。`,
                steps,
              ),
              null
            );
          if ((0, __contentScope.rf)(getCheckinSite())) {
            return (
              progress.push(`${u}，学习路线无法继续，已停止本次回放`),
              await actions.needsUser(
                `学习路线无法继续：${u}。已保存的流程仍保留；请确认站点页面可正常打开后重试，页面已改版时重新学习。`,
                steps,
              ),
              null
            );
          }
          progress.push(`${u}，改为在当前页直接寻找签到入口`);
          let s = await runSiteCheckin(getCurrentPageSite(), checkinActions);
          if (s.status === `success` || s.status === `already`) return handleSiteCheckinResult(s);
          let c = new Set(o);
          c.add(getRouteWithHash(location.href));
          let l = __contentScope.th.find((t) => !c.has(t) && (0, __contentScope.W)(task.site, t));
          return l
            ? (progress.push(`${__contentScope.Xm}${l}`),
              await actions.navigate(new URL(l, location.href).href, steps, `checkin`),
              null)
            : failedResult(
                `签到页 ${i} 无法到达（站点重定向到 ${getRouteWithHash(location.href)}），已试过 ${[...c].join(`、`)} 都没有签到入口。请打开站点编辑，把签到页改成实际地址`,
              );
        }
        return (
          progress.push(outcome.identityPage ? `进入个人信息页: ${i}` : `${__contentScope.Xm}${i}`),
          await actions.navigate(outcome.url, steps, `checkin`),
          null
        );
      }
      if (outcome.status === `relogin`)
        return (
          progress.push(outcome.message),
          await actions.navigate(outcome.url, steps, `relogin`),
          null
        );
      let a = new Set([
        ...(outcome.claimTextsUsed ?? []),
        ...(outcome.claimTextUsed ? [outcome.claimTextUsed] : []),
      ]);
      for (let e of a) await actions.saveClaimText?.(e);
      if (
        ((outcome.status === `success` || outcome.status === `already`) &&
          actions.saveCheckinReward?.(document.body?.innerText ?? ``).catch(() => {}),
        outcome.status === `failed`)
      )
        return retryOrFail(outcome.message, outcome.metrics);
      if (outcome.status === `skipped`) return failedResult(outcome.message, outcome.metrics);
      if (outcome.status === `unverified`) {
        if (task.unattended) return failedResult(outcome.message, outcome.metrics);
        const explanation = loggedInThisRun
            ? `本轮已登录，但没有签到动作可确认，未执行签到。`
            : `打开时已登录，本轮没有重新登录，无法把「登录即签到」归因到本轮，未执行签到。`,
          a = loggedInThisRun
            ? `请打开该站点标签页确认余额是否已经增加。`
            : `若确认今天的额度已经到账，可在账号行手动标记完成；想每轮都强制退出再登录，请把本站签到方式改成「退出再登录」。`,
          o = /[。！？]$/.test(outcome.message) ? `` : `。`,
          s = `${explanation}${outcome.message}${o}${a}`;
        return (progress.push(s), await actions.needsUser(s, steps), null);
      }
      return successfulResult(outcome.message, outcome.metrics);
    }
    function logIdentityEvidence(e, t) {
      let n = e.identity,
        r = [
          `URL ${location.href}`,
          `来源 ${n?.source ?? `none`}`,
          ...(n?.endpoint ? [`实时接口 ${n.endpoint}`] : []),
          ...(n?.evidence === `structured-fields` ? [`页面证据 来自明确的资料字段`] : []),
          ...(n?.evidence === `profile-card` ? [`页面证据 来自个人设置中的当前用户卡片`] : []),
          ...(n?.evidence === `screenshot` ? [`页面证据 来自个人资料页截图`] : []),
          ...(n?.identityConflict ? [`身份证据冲突 ${n.identityConflict}`] : []),
          `目标 userId ${targetUserId() ?? `尚未绑定`}`,
          `userId ${n?.userId ?? `未读取`}`,
          `username ${n?.username ?? `未读取`}`,
          `email ${n?.email ?? `未读取`}`,
          `displayName ${n?.displayName ?? `未读取`}`,
          `受控身份别名 ${githubAlias ?? `未配置`}`,
          `结论 ${t.match}: ${t.detail}`,
        ];
      progress.push(`身份页诊断：${r.join(`；`)}`);
    }
    function readVisibleIdentity() {
      return { identity: (0, __contentScope.Bi)(getTaskSite()) };
    }
    function profileLoginActive() {
      if (!isCurrentIdentityPage()) return false;
      const state = classifyPageLoginState((0, __contentScope.readLoginSnapshot)(getTaskSite()));
      if (isLoginInterrupted(state)) return false;
      return (
        state.status === 'authenticated' ||
        lastLoginState?.status === 'authenticated' ||
        verifyingSavedProfile ||
        identityPageWasRequested(location.pathname + location.hash, task.stage)
      );
    }
    async function finishProfileReading(evidence, verdict) {
      if (canEstablishFormIdentity(evidence))
        return { evidence: { ...evidence, managedLoginStable: true }, verdict };
      if (verdict.match === 'mismatch' && !hasAccountMismatch(evidence, verdict)) {
        progress.push('个人资料页只读到第三方登录名，尚不能确认站点账号');
        return { evidence, verdict: describeUnknownIdentity(evidence) };
      }
      if (
        verdict.match !== 'unknown' ||
        evidence.identity?.identityConflict ||
        loginMethod === 'token' ||
        !actions.readProfileScreenshot ||
        !profileLoginActive()
      )
        return { evidence, verdict };
      progress.push('个人资料页没有可核对的字段，正在本地识别截图');
      const result = await readStableProfileScreenshot({
        readScreenshot: actions.readProfileScreenshot,
        readPage: () => (0, __contentScope.qi)(getTaskSite(), void 0, { pageOnly: true }),
        previousIdentity: evidence.identity,
        compare: compareCurrentAccount,
        wait: __contentScope.w,
        profileActive: profileLoginActive,
      });
      if (!result.ok) throw Error(result.error);
      const screenshot = { identity: result.identity, stable: true };
      screenshot.managedLoginStable = canEstablishFormIdentity(screenshot);
      return { evidence: screenshot, verdict: compareCurrentAccount(screenshot.identity) };
    }
    async function readProfileEvidence(tokenIdentity) {
      if (tokenIdentity) {
        const evidence = { identity: tokenIdentity, stable: true };
        return { evidence, verdict: compareCurrentAccount(evidence.identity) };
      }
      let evidence = stableLoginObservation() ?? (await observeIdentity('个人资料页'));
      let verdict = compareCurrentAccount(evidence.identity);
      if (evidence.stable || evidence.identity?.identityConflict)
        return finishProfileReading(evidence, verdict);
      const firstLogin = canEstablishFormIdentity(evidence);
      if (
        !firstLogin &&
        !isCurrentIdentityPage() &&
        !getCheckinSite().checkin?.entry &&
        verdict.match !== 'confirmed'
      )
        return { evidence, verdict };
      const deadline = Date.now() + __contentScope.nh;
      let delay = 300;
      while (Date.now() < deadline) {
        await (0, __contentScope.w)(delay);
        delay = Math.min(1200, delay + 180);
        const previous = evidence;
        const previousMatch = verdict.match;
        evidence = await observeIdentity('个人资料页');
        verdict = compareCurrentAccount(evidence.identity);
        if (evidence.identity?.identityConflict) return { evidence, verdict };
        const stable = stableIdentitySamples(previous.identity, evidence.identity);
        if (firstLogin && (!stable || !canEstablishFormIdentity(evidence)))
          return {
            evidence,
            verdict: { match: 'unknown', detail: '本账号首次登录后的身份尚未形成一致的稳定样本' },
          };
        if (stable && previousMatch === verdict.match)
          return finishProfileReading({ ...evidence, stable: true }, verdict);
        if (!identitySampleKey(previous.identity) && !identitySampleKey(evidence.identity))
          return finishProfileReading(evidence, verdict);
      }
      return {
        evidence,
        verdict: { match: 'unknown', detail: '个人资料页身份仍在变化，无法确认当前账号' },
      };
    }
    async function verifyProfileIdentity(profileUrl) {
      const { evidence, verdict } = await readProfileEvidence();
      if (profileUrl && !isCurrentIdentityPage())
        return stopForUnclearIdentity('核对期间已离开个人信息页');
      const gate = await resolveAccountIdentity(evidence, verdict);
      if (gate.proceed && !(0, __contentScope.lh)(steps)) progress.push(__contentScope.rh);
      return gate;
    }
    function stopForUnclearIdentity(detail) {
      return {
        proceed: false,
        result: failedResult(`无法确认当前登录身份：${detail}。已停止签到并保留当前登录状态`),
      };
    }
    async function resolveAccountIdentity(observation, verdict) {
      if (observation.identity?.identityConflict) {
        logIdentityEvidence(observation, verdict);
        return stopForUnclearIdentity(`身份证据冲突：${observation.identity.identityConflict}`);
      }
      if (hasAccountMismatch(observation, verdict) && !observation.managedLoginStable)
        return {
          proceed: false,
          result: await reloginTargetAccount(
            `识别到其他账号（${verdict.detail}）`,
            isCurrentIdentityPage() ? `个人资料页` : `当前页面`,
          ),
        };
      if (loginMethod === `form` && !hasBoundIdentity() && formLoginSubmitted) {
        if (observation.managedLoginStable) {
          try {
            await saveConfirmedIdentity(
              { ...observation.identity, verifiedByManagedLogin: true },
              true,
            );
          } catch (error) {
            return {
              proceed: false,
              result: failedResult(
                `本账号首次身份未能保存，已停止签到：${error instanceof Error ? error.message : String(error)}`,
              ),
            };
          }
          progress.push(`已使用本账号凭据登录并连续核对身份，已保存本账号绑定`);
          if (isCurrentIdentityPage()) progress.push(__contentScope.rh);
          await actions.confirmIdentity?.();
          return { proceed: true };
        }
        logIdentityEvidence(observation, verdict);
        await actions.needsUser(
          `本次登录后还不能确认是账号 ${task.username}（${verdict.detail}）。已停止签到，请确认账号及资料页后重试。`,
          steps,
        );
        return { proceed: false, result: null };
      }
      if (verdict.match === `confirmed`) {
        if (!hasBoundIdentity() && (loginMethod === `auto` || loginMethod === `form`))
          return establishSessionIdentityBinding(observation);
        progress.push(`已确认当前登录账号：${verdict.detail}`);
        await actions.confirmIdentity?.();
        return { proceed: true };
      }
      if (loginMethod === `github` && !hasBoundIdentity()) {
        const binding = await resolveGithubIdentity(observation, `个人资料页`);
        if (binding === `confirmed`) {
          if (isCurrentIdentityPage()) progress.push(__contentScope.rh);
          await actions.confirmIdentity?.();
          return { proceed: true };
        }
        if (binding === `switching`) return { proceed: false, result: null };
        logIdentityEvidence(observation, verdict);
        return {
          proceed: false,
          result: await reloginTargetAccount(
            `GitHub 身份尚未稳定（${verdict.detail}）`,
            `个人资料页`,
          ),
        };
      }
      if (
        verdict.match === `unknown` &&
        identityConfirmedThisRun &&
        (!(0, __contentScope.rf)(getCheckinSite()) || (0, __contentScope.lh)(steps))
      ) {
        progress.push(`本轮登录账号已经确认，当前页面暂未返回额外身份字段，继续签到`);
        return { proceed: true };
      }
      logIdentityEvidence(observation, verdict);
      return stopForUnclearIdentity(verdict.detail);
    }
    async function recoverWorkflowLogin() {
      const message = `学习流程中登录状态已失效，需要重新登录`;
      const recoveries = steps.filter((step) => step.startsWith(__contentScope.qm)).length;
      if (recoveries >= __contentScope.Jm)
        return {
          status: `interrupted`,
          message: `${message}；自动恢复 ${__contentScope.Jm} 次仍未保持会话`,
          terminal: true,
        };
      progress.push(
        `${__contentScope.qm} ${recoveries + 1}/${__contentScope.Jm}，返回登录页重新认证`,
      );
      (0, __contentScope.di)();
      await actions.navigate(task.site.loginUrl, steps, `login`);
      return { status: `interrupted`, message };
    }
    async function checkWorkflowIdentity(checkpoint) {
      const site = getCheckinSite();
      if (!(0, __contentScope.p)(site)) return null;
      if (!(0, __contentScope.W)(site, location.href))
        return {
          status: `interrupted`,
          message: `学习流程已离开本站，停止页面操作`,
          terminal: true,
        };
      if (checkpoint.phase !== `action`) {
        await (0, __contentScope.U)(site, progress, { waitForAppear: false });
        const verification = await readCheckinVerification();
        if (!verification.resolved)
          return {
            status: `interrupted`,
            message: verification.error ?? `学习流程的人机验证未完成，已停止操作`,
            terminal: true,
          };
      }
      const loginPage =
        ((0, __contentScope.An)(site) ||
          (0, __contentScope.xm)(`${location.pathname}${location.hash}`)) &&
        !(0, __contentScope.ir)(site);
      const checkingResult = checkpoint.phase === `result`;
      const apiIdentity =
        !identityConfirmedThisRun && (loginPage || checkingResult || checkpoint.phase === `action`)
          ? await (0, __contentScope.qi)(getTaskSite(), void 0, { serverOnly: true })
          : null;
      const observation =
        apiIdentity?.source === `api` ||
        apiIdentity?.sessionRejected ||
        apiIdentity?.identityPending ||
        apiIdentity?.identityConflict
          ? { identity: apiIdentity }
          : readVisibleIdentity();
      const verdict = compareCurrentAccount(observation.identity);
      if (observation.identity?.identityConflict)
        return {
          status: `interrupted`,
          terminal: true,
          message: `身份证据冲突：${observation.identity.identityConflict}，已停止签到并保留当前登录状态`,
        };
      const interruption = checkinInterruption();
      if (hasAccountMismatch(observation, verdict)) {
        if (submittedStage || checkingResult || loginPage || interruption)
          return {
            status: `interrupted`,
            terminal: true,
            message: `学习流程中的账号发生变化，已停止签到。${verdict.detail}`,
          };
        const failure = await reloginTargetAccount(
          `账号发生变化（${verdict.detail}）`,
          `学习流程中`,
        );
        return failure
          ? { status: `interrupted`, terminal: true, message: failure.message }
          : { status: `interrupted`, message: `账号已变化，正在切换到目标账号后重新执行` };
      }
      const recoveringLogin = interruption && canStartLogin(interruption);
      if (
        interruption &&
        (!recoveringLogin ||
          submittedStage ||
          checkingResult ||
          checkpoint.phase === `after` ||
          checkpoint.phase === `waiting`)
      )
        return {
          status: `interrupted`,
          terminal: true,
          message: `学习流程已停止。${interruption.detail}`,
        };
      if (
        !recoveringLogin &&
        checkpoint.phase === 'action' &&
        (0, __contentScope.lh)(steps) &&
        (0, __contentScope.rf)(site) &&
        !(0, __contentScope.of)(site)
      )
        return {
          status: 'interrupted',
          terminal: true,
          message: '页面已离开保存的签到网址，已停止操作',
        };
      if (recoveringLogin || (loginPage && apiIdentity?.source !== `api`)) {
        const loginState = interruption ?? (await readCurrentLoginState());
        if (loginState.status === `authenticated`) return null;
        if (submittedStage || checkingResult)
          return {
            status: `interrupted`,
            terminal: true,
            message: `签到已提交，未重复提交。${loginState.detail}`,
          };
        if (!canStartLogin(loginState)) {
          await stopForUnconfirmedLogin(loginState);
          return {
            status: `interrupted`,
            message: `学习流程中的登录状态尚未确认：${loginState.detail}`,
            terminal: true,
          };
        }
        return recoverWorkflowLogin();
      }
      if (
        task.unattended &&
        (checkpoint.phase === `action` || checkingResult) &&
        verdict.match !== `confirmed` &&
        !identityConfirmedThisRun
      )
        return {
          status: `interrupted`,
          message: `无法核对学习流程中的当前账号。${verdict.detail}`,
          terminal: true,
        };
      return null;
    }
    async function continueToCheckin(loginThisRun = false) {
      let site = getCheckinSite();
      const loginOnly = site.checkin?.method === `none`;
      const checkinEntry = site.checkin?.entry;
      const buttonOnCurrentPage = site.checkin?.method === `button` && !getNextCheckinUrl();
      const hasLearnedRoute = (0, __contentScope.rf)(site);
      const profileUrl = hasLearnedRoute
        ? resolveLoginIdentityPage()
        : (0, __contentScope.sf)(site);
      const onProfile = isCurrentIdentityPage();
      const onTarget = (0, __contentScope.of)(site, routeIndex);
      const pageAction = ['continue', 'visit-profile', 'prepare', 'verify-profile'][
        checkinRules().workflow_page_action(
          hasLearnedRoute,
          !!profileUrl,
          onProfile,
          onTarget,
          loginOnly,
          (0, __contentScope.lh)(steps),
          identityConfirmedThisRun,
          task.stage === 'checkin' || !!checkinEntry || buttonOnCurrentPage,
        )
      ];
      const savedProfile = savedProfileBeforeIdentityCheck();
      if (pageAction === 'visit-profile' || savedProfile) {
        if (task.stage === `checkin`) {
          let state = classifyPageLoginState((0, __contentScope.readLoginSnapshot)(getTaskSite()));
          if (state.status === `pending` && !canStartLogin(state))
            state = await readCurrentLoginState();
          if (canStartLogin(state) && hasLearnedRoute)
            return handleSiteCheckinResult(await recoverWorkflowLogin());
          if (await visitLearnedProfileForLogin(state)) return null;
          if (state.status !== `authenticated`) return stopForUnconfirmedLogin(state);
        }
        if (savedProfile) {
          if (await navigateToIdentityPage(savedProfile, `checkin`)) return null;
          return failedResult(`未能到达已保存的个人信息页，已停止签到`);
        }
        if (loginThisRun) progress.push(__contentScope.ih + task.username);
        return handleSiteCheckinResult({ status: 'navigate', url: profileUrl, identityPage: true });
      }
      if (!identityConfirmedThisRun && !(0, __contentScope.p)(site))
        requireCheckinPage(`进入签到页面`);
      if (
        !profileUrl &&
        !onProfile &&
        !hasBoundIdentity() &&
        !formLoginSubmitted &&
        (loginMethod === `auto` || loginMethod === `form`) &&
        !identityConfirmedThisRun
      ) {
        const observation = stableLoginObservation() ?? (await observeIdentity(`当前登录身份`));
        const verdict = compareCurrentAccount(observation.identity);
        if (await enterIdentityPage(observation, verdict, `checkin`, { loginVerification: true }))
          return null;
        const gate = await resolveAccountIdentity(observation, verdict);
        if (!gate.proceed) return gate.result;
      }
      if (requiresPersonalLogin() && site.checkin?.method === `relogin`)
        return failedResult(`重新登录需要本人操作，已保留当前登录状态`);
      if (identityConfirmedThisRun && !(0, __contentScope.p)(site))
        await confirmCurrentAccount(`继续签到`, { beforeSubmission: true });
      if (
        !profileUrl &&
        !onProfile &&
        !identityConfirmedThisRun &&
        hasBoundIdentity() &&
        lastLoginState?.status === `authenticated` &&
        lastLoginState.identity
      ) {
        const observation = { identity: lastLoginState.identity },
          verdict = compareCurrentAccount(observation.identity),
          gate = await resolveAccountIdentity(observation, verdict);
        if (!gate.proceed) return gate.result;
        progress.push(`已使用本轮登录时读取的账号资料，继续本站签到流程`);
      }
      if (
        (0, __contentScope.p)(site) &&
        ((0, __contentScope.xm)(`${location.pathname}${location.hash}`) ||
          ((0, __contentScope.An)(site) && !(0, __contentScope.ir)(site)))
      ) {
        let e = await checkWorkflowIdentity({ phase: `before` });
        if (e) return e.status === `failed` || e.terminal ? failedResult(e.message) : null;
      }
      if (hasLearnedRoute && !profileUrl && !identityConfirmedThisRun)
        return (
          progress.push(`学习签到路线缺少身份核验页`),
          await actions.needsUser(
            `本站统一签到流程没有记录到可核验账号的身份页；请用本站任一账号更新流程，先访问能显示当前账号的个人资料页，再完成签到并结束学习。更新后本站账号共用这条路线。`,
            steps,
          ),
          null
        );
      if (!hasLearnedRoute && !checkinEntry && !identityConfirmedThisRun) {
        const { evidence, verdict } = await readProfileEvidence();
        if (await enterIdentityPage(evidence, verdict, `checkin`)) return null;
        const gate = await resolveAccountIdentity(evidence, verdict);
        if (!gate.proceed) return gate.result;
      }
      if (checkinEntry || (site.checkin?.method === 'button' && task.stage !== 'checkin'))
        await actions.markStage('checkin', steps);
      if (pageAction !== 'continue') {
        if (!(await waitForVerification(`checkin`)))
          return failedResult(`安全验证超时，请完成后重新签到`);
        await (0, __contentScope.U)(site, progress, { waitForAppear: true });
      }
      if (checkinEntry) {
        let e = await (0, __contentScope.kp)(site, progress, {
          beforeAction: () => waitForVerification(`checkin`, __contentScope.$),
        });
        if (e.status === `navigate`) return (await actions.navigate(e.url, steps, `checkin`), null);
        if (e.status === `failed`) return failedResult(e.message);
        await (0, __contentScope.U)(site, progress, { waitForAppear: true });
      }
      if (pageAction === 'verify-profile' && (profileUrl || !identityConfirmedThisRun)) {
        if (!(await waitForVerification(`checkin`, __contentScope.$)))
          return failedResult(`个人资料页身份核对前的人机验证未完成`);
        let e = await verifyProfileIdentity(profileUrl);
        if (!e.proceed) return e.result;
      }
      if (hasLearnedRoute && !loginOnly && (0, __contentScope.lh)(steps)) {
        const workflow = site.checkin.workflow;
        const checkinRouteIndex = workflow.route.length - 1;
        if (routeIndex !== checkinRouteIndex)
          await checkinActions.saveWorkflowRouteIndex(checkinRouteIndex);
        if (!(0, __contentScope.of)(site)) {
          const checkinUrl = new URL(readSavedWorkflowPaths(site).checkin, site.loginUrl);
          return handleSiteCheckinResult({ status: 'navigate', url: checkinUrl.href });
        }
      }
      let workflowSite = getCheckinSite(),
        loginHappened = loginThisRun || (0, __contentScope.uh)(steps),
        baseline = loginHappened ? task.context?.loginCheckinBalanceBefore : void 0,
        actionOptions =
          workflowSite.checkin?.method === `none`
            ? {
                ...checkinActions,
                loginHappenedThisRun: loginHappened,
                ...(baseline ? { loginCheckinBalanceBefore: baseline } : {}),
              }
            : checkinActions;
      const result = await runSiteCheckin(workflowSite, actionOptions);
      return handleSiteCheckinResult(result, loginHappened);
    }
    function requiresPersonalLogin() {
      return task.unattended && (loginMethod === `manual` || loginMethod === `passkey`);
    }
    function personalLoginUnavailable() {
      const method =
        task.loginEntry?.label ?? (loginMethod === `passkey` ? `通行密钥` : `页面验证`);
      return failedResult(`${method}需要本人操作，已停止本次登录`);
    }
    async function finishSiteLogout() {
      const site = getTaskSite();
      await (0, __contentScope.U)(site, progress, { waitForAppear: true });
      const state = await readCurrentLoginState();
      const action = ['signed-out', 'unverified', 'blocked', 'identify'][
        checkinRules().logout_action(
          canStartLogin(state),
          task.stage === 'verify-logout',
          state.status === 'blocked' || state.status === 'failed',
        )
      ];
      if (action === 'signed-out') return successfulResult('已确认本站显示登录入口');
      if (action === 'unverified') return failedResult('退出后仍未看到登录入口。' + state.detail);
      if (action === 'blocked') return failedResult(state.detail);
      const observation = identityConfirmedThisRun
        ? readVisibleIdentity()
        : state.identity
          ? { identity: state.identity }
          : await observeIdentity('退出前');
      const verdict = compareCurrentAccount(observation.identity);
      if (
        observation.identity?.identityConflict ||
        verdict.match === 'mismatch' ||
        (!identityConfirmedThisRun && verdict.match !== 'confirmed')
      ) {
        if (
          !identityConfirmedThisRun &&
          (await enterIdentityPage(observation, verdict, 'logout', { loginVerification: true }))
        )
          return null;
        return failedResult('当前账号与任务不符或无法确认，未退出。' + verdict.detail);
      }
      progress.push('正在退出本轮已确认的账号');
      const { method, settings } = resolveSiteLogout(site);
      const markLogout = () => actions.markStage('verify-logout', steps);
      if (method === 'api') await markLogout();
      const failure =
        method === 'browser'
          ? await endBrowserSession(site, settings, progress, actions.clearSiteCookies, markLogout)
          : await performSiteLogout(site, settings, progress, {
              beforeLogoutClick: markLogout,
              beforeCheckinClick: async () => {
                await confirmCurrentAccount('点击退出前');
                return true;
              },
            });
      if (failure) return failedResult(failure);
      if (site.tokenConfig) {
        const storage =
          site.tokenConfig.storageType === 'sessionStorage' ? sessionStorage : localStorage;
        storage.removeItem(site.tokenConfig.storageKey);
      }
      (0, __contentScope.di)();
      await actions.navigate(site.loginUrl, steps, 'verify-logout');
      return null;
    }
    async function executeStage() {
      if (task.stage === 'logout' || task.stage === 'verify-logout') return finishSiteLogout();
      let a = (0, __contentScope.Wp)();
      if (a) {
        let r = steps.filter((e) => e.startsWith(__contentScope.Hm)).length;
        if (!submittedStage && a.retryable && r < __contentScope.Vm.length) {
          let i = r + 1;
          return (
            progress.push(`${__contentScope.Hm} ${i}/${__contentScope.Vm.length}: ${a.message}`),
            await (0, __contentScope.w)(__contentScope.Vm[r]),
            await actions.navigate(location.href, steps, task.stage),
            null
          );
        }
        return failedResult(`${a.message}，已停止本次签到；这不是表单选择器问题`);
      }
      if (
        !task.unattended &&
        loginMethod === `manual` &&
        [`login`, `relogin`].includes(task.stage)
      ) {
        if (!actions.waitForManualLogin)
          throw Error(`当前运行环境无法保留页面登录任务，请重新加载扩展后重试`);
        manualWaitingStage = task.stage === `relogin` ? `relogin-verify-manual` : `verify-manual`;
        await actions.markStage(manualWaitingStage, steps);
      }
      let s = await (0, __contentScope.Lu)(progress, waitingLoginChallenge);
      if (!s.resolved)
        return failedResult(`${s.kind ?? `Cloudflare 安全验证`}超时，请完成后重新签到`);
      switch ((s.detected && (await actions.markStage(task.stage, steps)), task.stage)) {
        case `verify-manual`:
        case `relogin-verify-manual`: {
          if (task.unattended) return personalLoginUnavailable();
          const verification = await waitManualLogin(task.stage);
          return verification.confirmed
            ? task.stage === `relogin-verify-manual`
              ? verifySecondLogin(`退出后页面登录`)
              : continueToCheckin(true)
            : verification.conflict
              ? null
              : failedResult(verification.detail);
        }
        case `checkin`:
          return continueToCheckin((0, __contentScope.uh)(steps));
        case `checkin-reward`:
          await (0, __contentScope.U)(task.site, progress, { waitForAppear: true });
          await confirmCurrentAccount(`进入领奖页`);
          return handleSiteCheckinResult(await runSiteCheckin(getCheckinSite(), checkinActions));
        case `checkin-result`:
          return readSubmittedCheckin();
        case `verify`:
          if (location.origin !== (0, __contentScope.Dr)(task.site))
            return failedResult(`登录跳转到了非本站页面，已停止自动操作`);
          if (!(await waitForLoginResult(`verify`)))
            return failedResult(
              loginFailureMessage(`未找到明确的登录成功证据(${location.pathname})`),
            );
          progress.push(`登录结果已确认(${location.pathname})`);
          if (!(0, __contentScope.rf)(getCheckinSite())) {
            const { evidence, verdict } = await readProfileEvidence();
            if (evidence.identity?.identityConflict)
              return (await resolveAccountIdentity(evidence, verdict)).result;
            if (await enterIdentityPage(evidence, verdict, `verify`)) return null;
            if (targetUserId() && verdict.match === `unknown`) {
              logIdentityEvidence(evidence, verdict);
              await actions.needsUser(
                `登录身份核验未通过：${verdict.detail}。本账号已绑定用户 ID ${targetUserId()}，本轮尚未确认该 ID，已停止签到。`,
                steps,
              );
              return null;
            }
            const gate = await resolveAccountIdentity(evidence, verdict);
            if (!gate.proceed) return gate.result;
          }
          return continueToCheckin(true);
        case `verify-oauth`:
          if (location.origin !== (0, __contentScope.Dr)(task.site))
            return failedResult(`OAuth 尚未返回本站，请在授权页完成操作`);
          if (!(await waitForLoginResult(`verify-oauth`)))
            return failedResult(loginFailureMessage(`OAuth 授权后缺少明确的登录成功证据`));
          progress.push(`OAuth 授权完成，已跳回本站(${location.pathname})`);
          return continueAfterOAuthLogin();
        case `relogin`:
          progress.push(`开始第二次登录以完成签到`);
          await (0, __contentScope.U)(task.site, progress, { waitForAppear: true });
          await (0, __contentScope.lr)(progress, {
            beforeClick: () => waitBeforeLoginClick(`relogin`, __contentScope.$),
          });
          if (loginMethod !== `token`) {
            const loginState = await readCurrentLoginState();
            if (loginState.status === `authenticated`)
              return (
                progress.push(`站点退出后会话仍然有效（${loginState.detail}），退出没有生效`),
                await actions.needsUser(
                  `本站的退出操作没有真正结束会话（${loginState.detail}），无法完成「退出再登录」。请核对本站退出流程后重新执行。`,
                  steps,
                ),
                null
              );
            if (!canStartLogin(loginState)) {
              await actions.needsUser(
                `退出后的登录状态尚未确认：${loginState.detail}。没有看到登录表单或登录入口，已停止第二次登录；请核对本站退出流程及当前页面。`,
                steps,
              );
              return null;
            }
            progress.push(`退出后已显示登录入口，开始本账号的第二次登录`);
            (0, __contentScope.di)();
          }
          if (loginMethod === `auto` && !(await resolvePageMethod(1500)))
            return failedResult(`当前登录页尚未显示可识别的登录方式，请等待页面加载完成后重试`);
          if (loginMethod === `token`) {
            let t = task.session;
            if (!t?.accessToken && !task.apiToken)
              return failedResult(`该账号未填写 API Token 也没有抓取登录态，无法完成第二次登录`);
            let n = t?.accessToken ?? task.apiToken;
            if (!(0, __contentScope.ea)(task.site, n, progress))
              return failedResult(`Token 注入失败，第二次登录未完成`);
            let r = await (0, __contentScope.qi)(getTaskSite(), n);
            if (!r) return failedResult(`第二次注入 Token 后仍读不到身份，签到未完成`);
            const observation = { identity: r },
              verdict = compareCurrentAccount(observation.identity);
            if (verdict.match !== `confirmed`)
              return failedResult(`第二次 Token 身份未能确认：${verdict.detail}，签到未完成`);
            progress.push(`第二次 Token 认证成功：${r.email ?? r.username ?? r.userId}`);
            return verifySecondLogin(`退出后重新登录（Token）`, r);
          }
          if (requiresPersonalLogin()) return personalLoginUnavailable();
          if (loginMethod === `manual`) return beginManualLogin(true);
          return usesExternalLogin
            ? (await (0, __contentScope.U)(task.site, progress, { waitForAppear: true }),
              (await waitBeforeLoginClick(`relogin`, __contentScope.$))
                ? (await (0, __contentScope.mr)(
                    task.site,
                    progress,
                    loginMethod === `github`
                      ? `github`
                      : loginMethod === `passkey`
                        ? `passkey`
                        : `oauth`,
                    { beforeClick: () => waitBeforeLoginClick(`relogin`, __contentScope.$) },
                  ),
                  (await waitForVerification(`relogin`))
                    ? (await (0, __contentScope.vr)(
                        task.site,
                        progress,
                        {
                          beforeClick: () => prepareSubmission(`relogin`),
                          afterClick: () => waitAfterLoginClick(`relogin-verify`),
                          beforeAuxiliaryClick: () =>
                            waitBeforeLoginClick(`relogin`, __contentScope.$),
                          beforeNavigate: () => actions.markStage(`relogin-verify`, steps),
                        },
                        loginMethod === `github`
                          ? `github`
                          : loginMethod === `passkey`
                            ? `passkey`
                            : `oauth`,
                      ))
                      ? (await (0, __contentScope.yr)(task.site, progress))
                        ? null
                        : (await waitForLoginResult(`relogin-verify`))
                          ? verifySecondLogin(
                              `退出后重新登录（${loginMethod === `passkey` ? `Passkey` : loginMethod === `github` ? `GitHub OAuth` : `OAuth`}）`,
                            )
                          : failedResult(
                              loginFailureMessage(
                                `第二次${loginMethod === `passkey` ? ` Passkey` : ` OAuth`} 登录未确认成功`,
                              ),
                            )
                      : failedResult(
                          `未找到${loginMethod === `passkey` ? ` Passkey` : ` OAuth`} 按钮，无法完成第二次登录`,
                        )
                    : failedResult(`安全验证超时，请完成后重新签到`))
                : failedResult(`展开第二次登录入口前的人机验证未完成`))
            : (await (0, __contentScope.pr)(task.site, progress, {
                beforeClick: () => waitBeforeLoginClick(`relogin`, __contentScope.$),
              }),
              (await (0, __contentScope.hr)(
                task.site,
                task.username,
                task.password,
                progress,
                async () => (
                  await actions.markStage(`relogin`, steps),
                  prepareSubmission(`relogin`)
                ),
                () => waitBeforeLoginClick(`relogin`, __contentScope.$),
              ))
                ? (await (0, __contentScope.U)(task.site, progress),
                  (await (0, __contentScope.gr)(task.site, progress, {
                    beforeClick: () => beforeFormSubmit(`relogin`),
                    afterClick: () => waitAfterLoginClick(`relogin-verify`),
                    beforeAuxiliaryClick: () => waitBeforeLoginClick(`relogin`, __contentScope.$),
                    beforeNavigate: () => actions.markStage(`relogin-verify`, steps),
                  }))
                    ? (await waitForLoginResult(`relogin-verify`))
                      ? verifySecondLogin(`退出后重新登录`)
                      : failedResult(loginFailureMessage(`第二次登录未确认成功`))
                    : failedResult(`未能提交登录表单`))
                : failedResult(describeMissingForm()));
        case `relogin-verify`:
          if (!(await waitForLoginResult(`relogin-verify`)))
            return failedResult(
              loginFailureMessage(`重新登录后缺少明确的登录成功证据，签到未完成`),
            );
          progress.push(`第二次登录结果已确认，继续核验账号身份`);
          return verifySecondLogin(`退出后重新登录`);
        default: {
          (progress.push(`开始处理站点「${task.site.name}」账号 ${task.username}`),
            await (0, __contentScope.U)(task.site, progress, { waitForAppear: true }),
            await (0, __contentScope.lr)(progress, {
              beforeClick: () => waitBeforeLoginClick(`login`, __contentScope.$),
            }));
          const initialLoginState = await readCurrentLoginState();
          const entryAction = ['identify', 'login', 'token', 'stop'][
            checkinRules().checkin_entry(
              initialLoginState.status === 'authenticated',
              canStartLogin(initialLoginState),
              loginMethod === 'token',
            )
          ];
          if (entryAction === 'stop') {
            if (await visitLearnedProfileForLogin(initialLoginState)) return null;
            return stopForUnconfirmedLogin(initialLoginState);
          }
          if (entryAction === 'token') return loginWithToken();
          if (entryAction === 'identify') {
            if (loginMethod === `manual`) return resumeManualSession();
            return continueToCheckin((0, __contentScope.uh)(steps));
          }
          progress.push('页面已明确显示登录入口，开始使用本账号保存的登录方式');
          (0, __contentScope.di)();
          if (loginMethod === `auto`) {
            if (!(await resolvePageMethod(1500))) {
              const entry = (0, __contentScope.In)();
              if (entry) {
                if (!(await waitBeforeLoginClick(`login`, __contentScope.$)))
                  return failedResult(`登录入口前的安全验证尚未完成`);
                await (0, __contentScope.dr)(entry, task.site, progress, `登录入口`);
                await resolvePageMethod(1500);
              }
            }
            if (loginMethod === `auto`) {
              if ((0, __contentScope.detectPageLogin)(task.site, {}, true).length > 1)
                return failedResult(
                  `当前页面有多个登录入口，请编辑本账号，选择自己使用的具体登录方式后重试`,
                );
              const link = (0, __contentScope.Nn)();
              if (link) {
                progress.push(`当前页未显示登录方式，进入本站登录页后识别`);
                await actions.navigate(link.href, steps, `login`);
                return null;
              }
              return failedResult(
                `当前页面尚未显示站内账密或第三方登录入口，请确认本站登录页能够正常打开`,
              );
            }
          }

          await (0, __contentScope.U)(task.site, progress, { waitForAppear: true });
          const beforeLoginState = await readCurrentLoginState(2500);
          if (beforeLoginState.status === `authenticated`) {
            progress.push(`准备登录期间已确认当前会话登录，转入账号核验`);
            if (loginMethod === `form` && formLoginSubmitted) {
              return continueToCheckin(true);
            }
            if (loginMethod === `manual`) return resumeManualSession();
            return continueToCheckin((0, __contentScope.uh)(steps));
          }
          if (!canStartLogin(beforeLoginState)) {
            if (await visitLearnedProfileForLogin(beforeLoginState)) return null;
            return stopForUnconfirmedLogin(beforeLoginState);
          }
          if (requiresPersonalLogin()) return personalLoginUnavailable();
          if (loginMethod === `manual`) return beginManualLogin();
          if (loginMethod === `oauth` || loginMethod === `github` || loginMethod === `passkey`)
            return (
              await (0, __contentScope.U)(task.site, progress, { waitForAppear: true }),
              (await waitBeforeLoginClick(task.stage, __contentScope.$))
                ? (await (0, __contentScope.mr)(task.site, progress, loginMethod, {
                    beforeClick: () => waitBeforeLoginClick(task.stage, __contentScope.$),
                  }),
                  (await (0, __contentScope.vr)(
                    task.site,
                    progress,
                    {
                      beforeClick: () => prepareSubmission(task.stage),
                      afterClick: () => waitAfterLoginClick(`verify-oauth`),
                      beforeAuxiliaryClick: () =>
                        waitBeforeLoginClick(task.stage, __contentScope.$),
                      beforeNavigate: () => actions.markStage(`verify-oauth`, steps),
                    },
                    loginMethod,
                  ))
                    ? (loginMethod === `passkey` &&
                        progress.push(`已触发 Passkey 登录，请在浏览器/系统原生提示中确认`),
                      (await (0, __contentScope.yr)(task.site, progress))
                        ? null
                        : (await waitForLoginResult(`verify-oauth`))
                          ? continueAfterOAuthLogin()
                          : failedResult(loginFailureMessage(`OAuth 授权后未能确认登录成功`)))
                    : failedResult(
                        task.loginEntry
                          ? `当前页面未找到账号选定的「${task.loginEntry.label}」登录入口，请手动更新本站登录方式`
                          : loginMethod === `passkey`
                            ? `未找到 Passkey 登录按钮，请检查选择器配置`
                            : `未找到 OAuth 按钮，请检查选择器配置`,
                      ))
                : failedResult(`展开第三方登录入口前的人机验证未完成`)
            );
          if (
            (await (0, __contentScope.pr)(task.site, progress, {
              beforeClick: () => waitBeforeLoginClick(task.stage, __contentScope.$),
            }),
            !(await (0, __contentScope.hr)(
              task.site,
              task.username,
              task.password,
              progress,
              async () => (await actions.markStage(`login`, steps), prepareSubmission(`login`)),
              () => waitBeforeLoginClick(`login`, __contentScope.$),
            )))
          )
            return failedResult(describeMissingForm());
          await (0, __contentScope.U)(task.site, progress);
          let s = false;
          if (
            !(await (0, __contentScope.gr)(task.site, progress, {
              beforeClick: () => beforeFormSubmit(task.stage),
              afterClick: async () => {
                let e = await readPostLoginVerification(`verify`);
                return ((s ||= e.detected && e.resolved && e.kind === `Slider`), e.resolved);
              },
              beforeAuxiliaryClick: () => waitBeforeLoginClick(task.stage, __contentScope.$),
              beforeNavigate: () => actions.markStage(`verify`, steps),
            }))
          )
            return failedResult(`未能提交登录表单`);
          let c = await waitForLoginResult(`verify`, (e) => {
              s ||= e.detected && e.resolved && e.kind === `Slider`;
            }),
            l = (() => {
              try {
                let t = new URL(task.site.loginUrl);
                return (
                  t.protocol === `https:` &&
                  t.hostname.toLowerCase() === `www.hvoy.ai` &&
                  t.port === `` &&
                  location.origin === `https://www.hvoy.ai`
                );
              } catch {
                return false;
              }
            })();
          if (!c && task.stage === `login` && loginMethod === `form` && l && s) {
            if (
              (await (0, __contentScope._r)(task.site, progress, {
                afterClick: () => waitAfterLoginClick(`verify`),
                beforeNavigate: () => actions.markStage(`verify`, steps),
              })) === `blocked`
            )
              return failedResult(`滑块通过后无法安全地重新提交登录表单`);
            c = await waitForLoginResult(`verify`);
          }
          return c
            ? (progress.push(`本轮账号 ${task.username} 登录成功，开始核对当前账号`),
              await (0, __contentScope.U)(task.site, progress),
              continueToCheckin(true))
            : failedResult(loginFailureMessage(`登录结果未确认，请手动查看该标签页`));
        }
      }
    }
    try {
      return await executeStage();
    } catch (e) {
      if (e === loginVerificationNavigation) return e.result;
      if (e === unattendedEnded) return null;
      let t = e instanceof Error ? e.message : String(e);
      return (progress.push(`异常: ${t}`), failedResult(t));
    }
  }
  Object.assign(operations, {
    Cp: entryTimeout,
    wp: normalizeEntryPath,
    Tp: resolveEntryUrl,
    Ep: matchesEntryUrl,
    Dp: resolveEntryFallback,
    Op: clickEntryControl,
    kp: openCheckinPage,
    qp: isFailureDetail,
    Jp: classifyTaskFailure,
    Xp: resolveRetry,
    isExternalLoginMethod,
    resolveCheckinIdentityAction,
    nm: expiresSoon,
    rm: hasExpired,
    im: isSessionObject,
    am: refreshSiteSession,
    om: parseRefreshResponse,
    ah,
    oh,
    ch,
    lh,
    uh,
    dh,
    fh,
    ph,
    mh,
    runCheckinTask,
  });
}
