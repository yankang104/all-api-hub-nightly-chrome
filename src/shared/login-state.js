import {
  identitySampleKey,
  readIdentitySource,
  stableIdentitySamples,
  usesLearnedPageIdentity,
} from './account-identity.js';
import { checkinRules } from '../../output/rust/checkin-rules.js';

const loginReasons = [
  'oauth_pending',
  'second_factor_pending',
  'challenge_pending',
  'account_completion_required',
  'login_rejected',
  'login_form_visible',
  'identity_sources_disagree',
  'identity_conflict',
  'stable_api_identity',
  'identity_unstable',
  'identity_verifying',
  'page_controls',
  'network_page_identity',
  'stable_page_identity',
  'session_probe_rejected',
  'success_indicator',
  'logout_control',
  'checkin_control',
  'account_shell_unverified',
  'login_entry_visible',
  'success_evidence_missing',
  'session_token_missing',
  'identity_response_unusable',
  'identity_api_unavailable',
];
const loginReasonCodes = Object.fromEntries(loginReasons.map((reason, index) => [reason, index]));
const loginStatuses = { pending: 0, authenticated: 1, blocked: 2, failed: 3 };
const noLoginReason = 0xffffffff;
const waitActions = {
  returnState: 1,
  readIdentity: 2,
  returnRejectedProbe: 3,
  repeatImmediately: 4,
  returnUnstableIdentity: 5,
  returnRememberedIdentity: 6,
  returnProbe: 7,
  returnProbeWithPage: 8,
  rememberIdentity: 256,
};

export function classifyLoginState(page = {}, samples = []) {
  const result = (status, reason, detail, identity) => ({
    status,
    reason,
    detail,
    ...(identity ? { identity } : {}),
  });
  const previous = samples.at(-2);
  const current = samples.at(-1);
  const hasIdentity = !!identitySampleKey(current);
  const rules = checkinRules();
  const state = rules.login_state(
    page.sameOrigin === true,
    !!page.secondFactor,
    !!page.challenge,
    !!page.completionRequired,
    !!page.loginError,
    !!page.loginForm,
    !!(current?.identityPending || current?.sessionRejected),
    !!current?.identityConflict,
    stableIdentitySamples(previous, current),
    !!identitySampleKey(previous),
    hasIdentity,
    samples.length > 1,
  );
  const decision =
    loginReasons[
      rules.login_state_evidence(
        state,
        !!current?.sessionRejected,
        !!current?.pageCorroborated,
        current?.source === 'api',
        !!page.successIndicator,
        !!page.logoutControl,
        !!page.checkinControl,
        !!page.accountShellVisible,
        !!page.loginEntry,
      )
    ];
  if (decision === 'oauth_pending')
    return result('pending', decision, 'OAuth 尚未返回本站，等待授权流程完成');
  if (decision === 'second_factor_pending')
    return result('blocked', decision, `登录后进入${page.secondFactor}步骤`);
  if (decision === 'challenge_pending')
    return result(
      'blocked',
      decision,
      `${page.challenge.kind ?? '安全验证'}尚未完成，暂不确认登录成功`,
    );
  if (decision === 'account_completion_required')
    return result('blocked', decision, '授权后仍需完成注册、绑定或补充账号资料');
  if (decision === 'login_rejected')
    return result('failed', decision, `站点返回登录失败：${page.loginError}`);
  if (decision === 'login_form_visible')
    return result('pending', decision, '页面仍显示登录表单，尚未完成登录');
  if (decision === 'identity_sources_disagree' || decision === 'session_probe_rejected')
    return result(
      'pending',
      decision,
      current.identityPending || '网站未接受当前登录状态，请重新登录',
    );
  if (decision === 'identity_conflict')
    return result('failed', decision, `当前登录身份证据冲突：${current.identityConflict}`, current);
  if (decision === 'identity_unstable')
    return result(
      'pending',
      decision,
      '连续两次读取的账号资料不一致或不完整，尚不能确认登录',
      hasIdentity ? current : undefined,
    );
  if (
    decision === 'network_page_identity' ||
    decision === 'stable_api_identity' ||
    decision === 'stable_page_identity'
  )
    return result(
      'authenticated',
      decision,
      decision === 'network_page_identity'
        ? '网站实际返回的当前账号与页面个人资料连续核对一致'
        : decision === 'stable_api_identity'
          ? `当前用户接口${current.endpoint ? ` ${current.endpoint} ` : ''}连续两次返回一致的${current.userId ? `用户 ID ${current.userId}` : '完整登录标识'}`
          : `当前账号资料连续两次显示一致的${current.userId ? `用户 ID ${current.userId}` : '完整登录标识'}`,
      current,
    );
  if (decision === 'identity_verifying')
    return result('pending', decision, '已读到当前账号，正在再次核对', current);
  if (decision === 'success_indicator')
    return result('authenticated', decision, '命中可见的本站登录成功标志');
  if (decision === 'logout_control')
    return result(
      'authenticated',
      decision,
      `页面显示可见的退出登录控件${page.logoutSource ? `（${page.logoutSource}）` : ''}`,
    );
  if (decision === 'checkin_control')
    return result('authenticated', decision, '页面显示本站配置的签到或已签到控件');
  if (decision === 'account_shell_unverified')
    return result(
      'pending',
      decision,
      `${page.accountShellSource ?? '当前账号区域'}已显示，但尚未读取当前账号，仍需核验当前会话和账号身份${page.loginEntry ? `；页面同时显示登录入口${page.loginEntrySource ? `（${page.loginEntrySource}）` : ''}` : ''}`,
    );
  if (decision === 'login_entry_visible')
    return result(
      'pending',
      decision,
      `页面仍显示登录入口，等待本站更新登录状态${page.loginEntrySource ? `（${page.loginEntrySource}）` : ''}`,
    );
  return result('pending', decision, '未取得可见登录成功控件或连续一致的当前用户身份');
}

export function classifyPageLoginState(page, samples, includeAccountShell) {
  if (!page.loginEntry) return classifyLoginState(page, samples);
  return classifyLoginState(
    {
      ...page,
      accountShellVisible: includeAccountShell && page.accountShellVisible,
      successIndicator: false,
      logoutControl: false,
      checkinControl: false,
    },
    samples,
  );
}

export function canStartLogin(state) {
  return (
    state.status === 'pending' &&
    (state.reason === 'login_form_visible' || state.reason === 'login_entry_visible')
  );
}

export function isLoginInterrupted(state) {
  return (
    state.status === 'blocked' ||
    state.status === 'failed' ||
    state.reason === 'oauth_pending' ||
    canStartLogin(state)
  );
}

function identityProbePendingState(site, messages) {
  const configuredEndpoint =
    site.tokenConfig?.identityEndpoint || readIdentitySource(site)?.endpoint;
  if (!configuredEndpoint) return null;
  let endpoints;
  try {
    const url = new URL(configuredEndpoint, site.loginUrl);
    endpoints = [
      `${url.origin}${url.pathname}`,
      ...(url.origin === new URL(site.loginUrl).origin ? [url.pathname] : []),
    ];
  } catch {
    return null;
  }
  const message = messages
    .filter(
      (text) =>
        typeof text === 'string' &&
        endpoints.some((endpoint) => text.startsWith(`身份接口 ${endpoint}（`)),
    )
    .at(-1);
  if (!message) return null;
  const reasonCode =
    checkinRules().login_probe_reason(
      /没有可用的会话 Token/.test(message),
      /HTTP 401\b|HTTP 403\b(?!；返回 HTML)/.test(message),
      /未返回有效的当前用户字段|用户资料解析失败/.test(message),
      /HTTP |HTML|不是 JSON|请求失败|超时|响应发生跳转/.test(message),
    ) >>> 0;
  if (reasonCode === noLoginReason) return null;
  return {
    status: 'pending',
    reason: loginReasons[reasonCode],
    detail: `${message}；等待当前会话或资料页身份核验`,
  };
}

export class LoginStateResolver {
  constructor({
    readPage,
    readIdentity,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = () => Date.now(),
  }) {
    Object.assign(this, { readPage, readIdentity, sleep, now });
  }

  async wait(
    site,
    {
      timeoutMs = 8000,
      pollMs = 300,
      identityTimeoutMs = timeoutMs,
      stopOnLoginForm = false,
      diagnostics,
      compare,
      serverOnly = false,
      readAccountIdentity = true,
      preferPageControls = false,
      preferPageIdentity = false,
      acceptAccountShell = false,
    } = {},
  ) {
    const deadline = this.now() + Math.max(0, timeoutMs);
    const canReadIdentity = readAccountIdentity && typeof this.readIdentity === 'function';
    const reportedDiagnostics = new Set();
    const rules = checkinRules();
    let samples = [];
    let lastIdentityReason;
    let lastProbeState;
    const readState = (page) => {
      const currentIdentity = samples.at(-1);
      if (
        page.loginEntry &&
        currentIdentity?.source === 'visible' &&
        identitySampleKey(currentIdentity)
      )
        samples = [];
      const state = classifyPageLoginState(page, samples, !!lastProbeState);
      if (!canReadIdentity) return state;
      const observation = rules.login_observed_state(
        loginReasonCodes[state.reason],
        state.status === 'authenticated',
        !!state.identity,
        !!lastIdentityReason,
      );
      if (observation === 1) {
        samples = [];
        lastIdentityReason = null;
        lastProbeState = null;
      }
      if (observation === 2) return lastIdentityReason;
      return state;
    };
    const interrupted = (state) =>
      rules.login_wait_interrupted(
        loginStatuses[state.status],
        loginReasonCodes[state.reason],
        stopOnLoginForm,
      );
    const decideWaitAction = (identityReadComplete, state, page) =>
      rules.login_wait_action(
        identityReadComplete,
        loginStatuses[state.status],
        loginReasonCodes[state.reason],
        lastIdentityReason ? loginReasonCodes[lastIdentityReason.reason] : noLoginReason,
        lastProbeState ? loginReasonCodes[lastProbeState.reason] : noLoginReason,
        stopOnLoginForm,
        canReadIdentity,
        !!page.loginForm,
        this.now() >= deadline,
        !!(page.successIndicator || page.logoutControl || page.checkinControl),
      );
    for (;;) {
      const page = this.readPage(site);
      let state = readState(page);
      if (interrupted(state)) return state;
      if (
        preferPageControls &&
        !samples.length &&
        (state.status === 'authenticated' ||
          (acceptAccountShell && state.reason === 'account_shell_unverified') ||
          (stopOnLoginForm && state.reason === 'login_entry_visible'))
      )
        return state;
      let action = decideWaitAction(!canReadIdentity, state, page);
      if (action === waitActions.readIdentity) {
        let identity;
        const messages = [];
        try {
          identity = await this.readIdentity(site, {
            timeoutMs: Math.min(identityTimeoutMs, Math.max(1, deadline - this.now())),
            discover: true,
            serverOnly: serverOnly && !usesLearnedPageIdentity(site),
            preferPageIdentity,
            compare,
            diagnostics: {
              push: (message) => {
                messages.push(message);
                if (!reportedDiagnostics.has(message)) {
                  reportedDiagnostics.add(message);
                  diagnostics?.push?.(message);
                }
              },
            },
          });
        } catch {}
        const previous = samples.at(-1);
        const sampleUpdate = rules.login_sample_update(
          !!identitySampleKey(previous),
          !!identitySampleKey(identity),
          !!identity?.identityPending,
        );
        samples = sampleUpdate & 1 ? [previous, identity] : [identity];
        lastProbeState =
          sampleUpdate & 2 ? null : (identityProbePendingState(site, messages) ?? lastProbeState);
        const updatedPage = this.readPage(site);
        state = readState(updatedPage);
        if (interrupted(state)) return state;
        if (
          acceptAccountShell &&
          lastProbeState &&
          !lastIdentityReason &&
          ['success_evidence_missing', 'account_shell_unverified'].includes(state.reason)
        )
          return lastProbeState;
        action = decideWaitAction(true, state, updatedPage);
        if (action & waitActions.rememberIdentity) lastIdentityReason = state;
        action &= 255;
      }
      if (action === waitActions.returnState) return state;
      if (action === waitActions.returnRejectedProbe) return lastProbeState;
      if (action === waitActions.repeatImmediately) continue;
      if (action === waitActions.returnUnstableIdentity)
        return {
          status: 'pending',
          reason: 'identity_unstable',
          detail: '核验等待结束，当前登录身份仍未形成连续一致的有效样本',
        };
      if (action === waitActions.returnRememberedIdentity) return lastIdentityReason;
      if (action === waitActions.returnProbe) return lastProbeState;
      if (action === waitActions.returnProbeWithPage)
        return { ...lastProbeState, detail: `${state.detail}；${lastProbeState.detail}` };
      await this.sleep(Math.min(pollMs, Math.max(1, deadline - this.now())));
    }
  }
}

export function loginStateLog(state) {
  return `登录状态核验[${state.reason}]：${state.detail}`;
}
