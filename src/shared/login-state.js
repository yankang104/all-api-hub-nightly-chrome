import {
  identitySampleKey,
  readIdentitySource,
  stableIdentitySamples,
} from './account-identity.js';
import { checkinRules } from '../../output/rust/checkin-rules.js';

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
  const decision = [
    'oauth_pending',
    'second_factor_pending',
    'challenge_pending',
    'account_completion_required',
    'login_rejected',
    'login_form_visible',
    'identity_pending',
    'identity_conflict',
    'stable_identity',
    'identity_unstable',
    'identity_verifying',
    'page_controls',
  ][
    checkinRules().login_state(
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
    )
  ];
  if (decision === 'oauth_pending')
    return result('pending', 'oauth_pending', 'OAuth 尚未返回本站，等待授权流程完成');
  if (decision === 'second_factor_pending')
    return result('blocked', 'second_factor_pending', `登录后进入${page.secondFactor}步骤`);
  if (decision === 'challenge_pending')
    return result(
      'blocked',
      'challenge_pending',
      `${page.challenge.kind ?? '安全验证'}尚未完成，暂不确认登录成功`,
    );
  if (decision === 'account_completion_required')
    return result(
      'blocked',
      'account_completion_required',
      '授权后仍需完成注册、绑定或补充账号资料',
    );
  if (decision === 'login_rejected')
    return result('failed', 'login_rejected', `站点返回登录失败：${page.loginError}`);

  if (decision === 'login_form_visible')
    return result('pending', 'login_form_visible', '页面仍显示登录表单，尚未完成登录');

  if (decision === 'identity_pending')
    return result(
      'pending',
      current.sessionRejected ? 'session_probe_rejected' : 'identity_sources_disagree',
      current.identityPending || '网站未接受当前登录状态，请重新登录',
    );
  if (decision === 'identity_conflict')
    return result(
      'failed',
      'identity_conflict',
      `当前登录身份证据冲突：${current.identityConflict}`,
      current,
    );
  if (decision === 'identity_unstable')
    return result(
      'pending',
      decision,
      '连续两次读取的账号资料不一致或不完整，尚不能确认登录',
      hasIdentity ? current : undefined,
    );
  if (decision === 'stable_identity')
    return result(
      'authenticated',
      current.pageCorroborated
        ? 'network_page_identity'
        : current.source === 'api'
          ? 'stable_api_identity'
          : 'stable_page_identity',
      current.pageCorroborated
        ? '网站实际返回的当前账号与页面个人资料连续核对一致'
        : current.source === 'api'
          ? `当前用户接口${current.endpoint ? ` ${current.endpoint} ` : ''}连续两次返回一致的${current.userId ? `用户 ID ${current.userId}` : '完整登录标识'}`
          : `当前账号资料连续两次显示一致的${current.userId ? `用户 ID ${current.userId}` : '完整登录标识'}`,
      current,
    );
  if (decision === 'identity_verifying')
    return result('pending', decision, '已读到当前账号，正在再次核对', current);
  if (page.successIndicator)
    return result('authenticated', 'success_indicator', '命中可见的本站登录成功标志');
  if (page.logoutControl)
    return result(
      'authenticated',
      'logout_control',
      `页面显示可见的退出登录控件${page.logoutSource ? `（${page.logoutSource}）` : ''}`,
    );
  if (page.checkinControl)
    return result('authenticated', 'checkin_control', '页面显示本站配置的签到或已签到控件');
  if (page.accountShellVisible)
    return result(
      'pending',
      'account_shell_unverified',
      `${page.accountShellSource ?? '当前账号区域'}已显示，正在核验当前会话和账号身份`,
    );
  if (page.loginEntry)
    return result('pending', 'login_entry_visible', '页面仍显示登录入口，等待本站更新登录状态');
  return result(
    'pending',
    'success_evidence_missing',
    '未取得可见登录成功控件或连续一致的当前用户身份',
  );
}

function identityProbePendingState(site, messages) {
  const source = readIdentitySource(site);
  if (!source?.endpoint) return null;
  let endpoints;
  try {
    const url = new URL(source.endpoint, site.loginUrl);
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
  let reason;
  if (/没有可用的会话 Token/.test(message)) reason = 'session_token_missing';
  else if (/HTTP (?:401|403)\b/.test(message)) reason = 'session_probe_rejected';
  else if (/未返回有效的当前用户字段|用户资料解析失败/.test(message))
    reason = 'identity_response_unusable';
  else if (/HTTP |HTML|不是 JSON|请求失败|请求超时|响应发生跳转/.test(message))
    reason = 'identity_api_unavailable';
  return reason
    ? {
        status: 'pending',
        reason,
        detail: `${message}；等待当前会话或资料页身份核验`,
      }
    : null;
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
      identityTimeoutMs = 1500,
      stopOnLoginForm = false,
      diagnostics,
      serverOnly = false,
    } = {},
  ) {
    const deadline = this.now() + Math.max(0, timeoutMs);
    const reportedDiagnostics = new Set();
    let samples = [];
    let lastIdentityReason;
    let lastProbeState;
    const readState = (page) => {
      const state = classifyLoginState(page, samples);
      if (state.reason === 'login_form_visible') {
        samples = [];
        lastIdentityReason = null;
        lastProbeState = null;
      }
      if (state.status === 'authenticated' && !state.identity && lastIdentityReason)
        return lastIdentityReason;
      return state;
    };
    const interrupted = (state) =>
      state.status === 'blocked' ||
      state.status === 'failed' ||
      state.reason === 'oauth_pending' ||
      state.reason === 'session_probe_rejected' ||
      (stopOnLoginForm && state.reason === 'login_form_visible');
    for (;;) {
      const page = this.readPage(site);
      let state = readState(page);
      if (interrupted(state)) return state;
      if (
        state.status === 'authenticated' &&
        (typeof this.readIdentity !== 'function' || this.now() >= deadline)
      )
        return state;
      if (typeof this.readIdentity === 'function' && !page.loginForm && this.now() < deadline) {
        let identity;
        const messages = [];
        try {
          identity = await this.readIdentity(site, {
            timeoutMs: Math.min(identityTimeoutMs, Math.max(1, deadline - this.now())),
            discover: true,
            serverOnly,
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
        samples = identitySampleKey(previous) ? [previous, identity] : [identity];
        lastProbeState =
          identitySampleKey(identity) || identity?.identityPending
            ? null
            : (identityProbePendingState(site, messages) ?? lastProbeState);
        const updatedPage = this.readPage(site);
        state = readState(updatedPage);
        if (interrupted(state)) return state;
        if (lastProbeState?.reason === 'session_probe_rejected') return lastProbeState;
        if (state.status === 'authenticated') return state;
        if (
          ['identity_verifying', 'identity_unstable', 'identity_sources_disagree'].includes(
            state.reason,
          )
        )
          lastIdentityReason = state;
        if (
          state.reason === 'identity_verifying' &&
          (updatedPage.successIndicator || updatedPage.logoutControl || updatedPage.checkinControl)
        )
          continue;
        if (
          stopOnLoginForm &&
          state.reason === 'login_entry_visible' &&
          !lastIdentityReason &&
          !lastProbeState
        )
          return state;
      }
      if (this.now() >= deadline) {
        if (
          ['identity_verifying', 'identity_unstable'].includes(state.reason) ||
          ['identity_verifying', 'identity_unstable'].includes(lastIdentityReason?.reason)
        )
          return {
            status: 'pending',
            reason: 'identity_unstable',
            detail: '核验等待结束，当前登录身份仍未形成连续一致的有效样本',
          };
        if (lastIdentityReason) return lastIdentityReason;
        if (
          lastProbeState &&
          ['success_evidence_missing', 'account_shell_unverified'].includes(state.reason)
        )
          return {
            ...lastProbeState,
            detail:
              state.reason === 'account_shell_unverified'
                ? `${state.detail}；${lastProbeState.detail}`
                : lastProbeState.detail,
          };
        return state;
      }
      await this.sleep(Math.min(pollMs, Math.max(1, deadline - this.now())));
    }
  }
}

export function loginStateLog(state) {
  return `登录状态核验[${state.reason}]：${state.detail}`;
}
