import {
  compareAccountIdentity,
  describeIdentityField,
  identitySampleKey,
  readIdentitySource,
  readStableProfileScreenshot,
  readVisibleAccountIdentity,
  resolveIdentityPage,
  sameIdentityReading,
  selectAccountIdentity,
} from '../../shared/account-identity.js';
import { isLoginInterrupted } from '../../shared/login-state.js';

const fieldLabels = { userId: '用户 ID', username: '登录名', email: '邮箱' };
const loginRequired = '尚未确认登录成功，请先完成登录，再读取或选择当前账号的身份信息';
const findingIdentity = '自动查找身份接口和资料字段；也可点选自己的用户 ID 或唯一登录名';

const guideSelector = '[data-checkin-learning-guide], [data-checkin-identity-picker]';

export function compareLearningIdentity(identity, target) {
  const githubLogin = target.effectiveLoginMethod === 'github';
  const comparison = compareAccountIdentity(
    identity,
    target.username,
    target.accountIdentityUserId,
    {
      expectedIdentity: {
        username: target.accountIdentityUsername,
        email: target.accountIdentityEmail,
      },
      ...(githubLogin && target.githubUsername ? { expectedAliases: [target.githubUsername] } : {}),
    },
  );
  const hasBinding =
    target.accountIdentityUserId || target.accountIdentityUsername || target.accountIdentityEmail;
  if (!hasBinding && identity?.userId && (comparison.match === 'unknown' || githubLogin))
    return { match: 'confirmed', detail: `首次学习的用户 ID ${identity.userId}` };
  return comparison;
}

export function identitySourceSummary(identity, source = identity?.identitySource) {
  const fields = [
    ['userId', '用户 ID'],
    ['username', '登录名'],
    ['email', '邮箱'],
  ].filter(([field]) => typeof identity?.[field] === 'string' && identity[field].trim().length > 0);
  if (!fields.length) return '尚未读到当前登录身份，可以点选自己的用户 ID 或唯一登录名';
  const recognized = fields
    .map(([field, label]) => `${label}「${identity[field].trim()}」`)
    .join('，');
  const pageFieldLabels = fields
    .filter(([field]) => source?.pageFields?.[field])
    .map(([, label]) => label);
  const endpoint = source?.endpoint ?? identity.endpoint;
  let position = '';
  if (identity.evidence === 'screenshot') position = `${source.pagePath} → 本地截图识别`;
  else if (identity.source === 'api') position = `站点接口${endpoint ? ` ${endpoint}` : ``}`;
  else if (pageFieldLabels.length && source?.pagePath)
    position = `${source.pagePath} → ${pageFieldLabels.join('、')}字段`;
  else if (source?.pagePath) position = source.pagePath;
  if (!position)
    return `读到 ${recognized}，但未保存可复用的身份读取位置；如不正确请点选自己的身份值确认`;
  return `已识别 ${recognized} · 读取位置：${position}`;
}

export class IdentitySourceLearner {
  constructor({
    site,
    send,
    requestIdentity,
    readSessionStatus,
    readProfileScreenshot,
    readLoginState,
    getProgress = () => ({}),
    onStatus = () => {},
    navigate = null,
    clearIdentity = null,
    learnedIdentity = null,
    document = globalThis.document,
    location = globalThis.location,
    window = globalThis.window,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }) {
    Object.assign(this, {
      site,
      send,
      requestIdentity,
      readSessionStatus,
      readProfileScreenshot,
      readLoginState,
      getProgress,
      onStatus,
      navigate,
      clearIdentity,
      learnedIdentity,
      document,
      location,
      window,
      wait,
    });
    this.source = readIdentitySource(site) ?? {};
    this.selectedFields = new Set();
    this.active = false;
    this.picking = null;
    this.status = findingIdentity;
    this.pendingApi = null;
    this.pendingTest = null;
    this.profileTestPhase = null;
    this.profileTestCount = 0;
    this.sentApi = null;
    this.lastProbeAt = 0;
    this.probeAttempts = new Map();
    this.learnedPhase = null;
    this.profileNavigationRequested = false;
    this.loginInterrupted = false;
    this.loginInterruptionCount = 0;
    this.identity = null;
    this.recognitionCleared = false;
    if (this.hasConfirmedIdentity()) {
      this.source = this.mergeIdentitySource(this.learnedIdentity.sourceDescriptor);
      if (this.readLoginState().status === 'authenticated') {
        this.identity = this.learnedIdentity.identity;
        this.status = identitySourceSummary(this.identity, this.source);
      }
    }
    this.onClick = this.onClick.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onKey = this.onKey.bind(this);
    this.onPointer = this.onPointer.bind(this);
  }

  path() {
    return this.location.pathname + this.location.hash;
  }

  normalizedPath(path) {
    const trimmed = path.replace(/\/+$/, '');
    return trimmed || '/';
  }

  mergeIdentitySource(source) {
    const previous = { ...this.source };
    if (
      previous.pagePath &&
      source.pagePath &&
      this.normalizedPath(previous.pagePath) !== this.normalizedPath(source.pagePath)
    ) {
      delete previous.pageFields;
      delete previous.pageFieldRules;
    }
    return { ...previous, ...source };
  }

  profileDestination() {
    const url = resolveIdentityPage(
      { ...this.site, identitySource: this.source },
      this.document,
      this.location,
    );
    if (!url) return null;
    const target = new URL(url);
    const path = this.normalizedPath(`${target.pathname}${target.hash}`);
    return path === this.normalizedPath(this.path()) ? null : target;
  }

  hasConfirmedIdentity() {
    return Boolean(
      this.learnedIdentity?.sourceDescriptor &&
      this.learnedIdentity.loginAt === this.getProgress().loginAt,
    );
  }

  currentLogin() {
    const state = this.readLoginState();
    const interrupted = isLoginInterrupted(state);
    const loginChanged = this.learnedIdentity && !this.hasConfirmedIdentity();
    if (interrupted !== this.loginInterrupted || loginChanged) {
      this.loginInterrupted = interrupted;
      if (interrupted) this.loginInterruptionCount += 1;
      this.cancelPick(false);
      this.identity = null;
      this.learnedIdentity = null;
      this.selectedFields.clear();
      this.profileNavigationRequested = false;
      this.lastProbeAt = 0;
      this.setStatus(interrupted ? loginRequired : findingIdentity);
    }
    return interrupted ? null : state;
  }

  loginPhase() {
    return JSON.stringify([
      this.path(),
      this.getProgress().loginAt,
      this.loginInterruptionCount,
      this.profileTestCount,
    ]);
  }

  currentRead(phase) {
    if (!this.active || this.recognitionCleared) return null;
    const state = this.currentLogin();
    return state && this.loginPhase() === phase ? state : null;
  }

  requestProfileNavigation(target, field, state) {
    if (state.status !== 'authenticated') {
      this.setStatus(loginRequired);
      return;
    }
    if (!target || !this.navigate) {
      this.setStatus(
        field
          ? `请先在对应账号的个人资料页中选择自己的${fieldLabels[field]}`
          : '身份接口未返回可核对字段；请点选个人资料页中自己的用户 ID 或唯一登录名',
      );
      return;
    }
    if (this.profileNavigationRequested && !field) return;
    this.profileNavigationRequested = true;
    const phase = this.loginPhase();
    const result = this.navigate(target.href, field);
    this.setStatus(
      field
        ? `正在进入对应账号的个人资料页，到达后请点击页面中自己的${fieldLabels[field]}`
        : '身份接口未返回可核对字段；正在进入对应账号的个人资料页，请在页面中点选自己的用户 ID 或唯一登录名',
    );
    if (result && typeof result.then === 'function')
      result.then((response) => {
        if (response?.ok !== false || !this.currentRead(phase)) return;
        this.profileNavigationRequested = false;
        this.setStatus(response.error || '无法进入对应账号的个人资料页，请手动打开后重新选择');
      });
  }

  setStatus(text) {
    this.status = text;
    this.onStatus(
      text,
      this.picking,
      this.identity ? identitySourceSummary(this.identity, this.source) : '',
    );
  }

  testRecognition() {
    if (this.pendingTest) return this.pendingTest;
    if (!this.active || !this.currentLogin()) return;
    if (this.picking) this.cancelPick(false);
    this.recognitionCleared = false;
    this.profileTestCount += 1;
    this.profileTestPhase = this.loginPhase();
    this.setStatus('正在核对当前页的账号，核对通过后将把此页记为个人资料页');
    this.pendingTest = this.verifyRecognition(this.profileTestPhase, true).finally(() => {
      this.pendingTest = null;
    });
    return this.pendingTest;
  }

  readApiIdentity(source) {
    return this.requestIdentity({ ...this.site, identitySource: source }, undefined, {
      discover: true,
      serverOnly: true,
      timeoutMs: 3000,
    });
  }

  showIdentityIssue(reading, testing = false) {
    const reason = reading?.pending
      ? '网站正在确认登录状态，请稍后重试'
      : reading?.sessionRejected
        ? '网站已拒绝当前登录，请先完成登录'
        : reading?.identityPending || reading?.identityConflict;
    if (!reason) return false;
    this.identity = null;
    this.learnedIdentity = null;
    this.setStatus(testing ? `测试失败：${reason}` : reason);
    return true;
  }

  async readTestScreenshot(phase, source, previousIdentity, compare) {
    this.setStatus('接口和网页文字没有可核对的字段，正在本地识别个人资料页截图');
    const guide = this.document.querySelector('[data-checkin-learning-guide]');
    if (guide) guide.hidden = true;
    return readStableProfileScreenshot({
      readScreenshot: this.readProfileScreenshot,
      readPage: () => readVisibleAccountIdentity(this.document, this.location, source),
      previousIdentity,
      compare,
      wait: this.wait,
      profileActive: () => this.currentRead(phase)?.status === 'authenticated',
    }).finally(() => {
      if (guide) guide.hidden = false;
    });
  }

  async readTestIdentity(source, phase, allowScreenshot) {
    const fields = Object.keys(source.pageFields ?? {}).filter((field) => fieldLabels[field]);
    const apiConfigured = source.endpoint || this.site.tokenConfig?.identityEndpoint;
    const { pagePath, ...discoverySource } = source;
    const discoverApi = !fields.length && pagePath !== this.source.pagePath;
    const useApi = this.requestIdentity && (apiConfigured || discoverApi);
    const api = useApi
      ? await this.readApiIdentity(apiConfigured ? source : discoverySource)
      : null;
    const status = useApi ? null : await this.readSessionStatus();
    const state = this.currentRead(phase);
    if (!state || this.showIdentityIssue(status, true)) return;
    const fail = (reason) =>
      this.setStatus(`测试失败：${reason}；请确认当前登录账号和个人资料页后重试`);
    const page = readVisibleAccountIdentity(this.document, this.location, source, {
      collectSource: true,
    });
    const compare = (candidate) => compareLearningIdentity(candidate, this.site);
    let identity = selectAccountIdentity(api, page, false, compare);
    if (this.showIdentityIssue(identity, true)) return;
    let comparison = compare(identity);
    if (
      comparison.match === 'unknown' &&
      allowScreenshot &&
      this.readProfileScreenshot &&
      this.site.effectiveLoginMethod !== 'token' &&
      state.status === 'authenticated'
    ) {
      const screenshot = await this.readTestScreenshot(phase, source, identity, compare);
      const screenshotStatus = await this.readSessionStatus();
      if (
        this.currentRead(phase)?.status !== 'authenticated' ||
        this.showIdentityIssue(screenshotStatus, true)
      )
        return;
      if (!screenshot.ok) return fail(screenshot.error);
      identity = screenshot.identity;
      comparison = compare(identity);
    }
    if (!identitySampleKey(identity)) {
      const missing = fields.find((field) => this.selectedFields.has(field));
      return fail(missing ? `${fieldLabels[missing]}未读到` : '当前页未读到登录账号');
    }
    if (comparison.match !== 'confirmed') return fail(comparison.detail);
    const identitySource =
      identity.evidence === 'screenshot'
        ? { pagePath: source.pagePath }
        : { ...page?.identitySource, pagePath: source.pagePath };
    if (identity.source === 'api') {
      identitySource.endpoint = api.identitySource?.endpoint ?? source.endpoint;
      identitySource.responseFields = api.identitySource?.responseFields ?? source.responseFields;
    }
    return { ...identity, identitySource };
  }

  async verifyRecognition(phase, profilePageTested) {
    const path = this.path();
    const source = this.mergeIdentitySource({ pagePath: path });
    const first = await this.readTestIdentity(source, phase, profilePageTested);
    if (!first) return;
    if (profilePageTested) {
      let testedIdentity = first;
      if (first.evidence !== 'screenshot') {
        await this.wait(350);
        if (!this.currentRead(phase)) return;
        testedIdentity = await this.readTestIdentity(source, phase, false);
        if (!testedIdentity) return;
        if (!sameIdentityReading(first, testedIdentity)) {
          this.setStatus('测试失败：两次读到的账号或读取位置不一致，请确认当前登录账号后重试');
          return;
        }
      }
      if (source.pageFields && this.selectedFields.size)
        testedIdentity.selectedFields = [...this.selectedFields].filter(
          (field) => testedIdentity[field],
        );
      const result = await this.report(
        { identity: testedIdentity, path, profilePageTested },
        phase,
      );
      if (!result?.ok || result.ignored) return;
      if (!source.pageFields) this.selectedFields.clear();
    } else {
      this.identity = first;
    }
    const tested = Object.entries(fieldLabels)
      .filter(([field]) => this.identity[field])
      .map(([field, label]) => `${label}「${this.identity[field]}」`)
      .join('，');
    const destination = profilePageTested
      ? `已将 ${path} 记为个人资料页`
      : '下次执行仍按此位置读取';
    const method =
      this.identity.evidence === 'screenshot'
        ? '从个人资料页截图读到'
        : this.identity.source === 'api'
          ? '从站点接口读到'
          : source.endpoint || this.site.tokenConfig?.identityEndpoint
            ? '接口未提供完整身份，已从个人资料页读到'
            : '从个人资料页读到';
    this.setStatus(`测试通过：${method} ${tested}；${destination}`);
  }

  clearRecognition() {
    this.cancelPick(false);
    this.profileTestPhase = null;
    this.learnedIdentity = null;
    this.identity = null;
    this.recognitionCleared = true;
    this.selectedFields.clear();
    const source = { ...(readIdentitySource(this.site) ?? {}) };
    delete source.pageFields;
    delete source.pageFieldRules;
    this.source = source;
    const cleared = this.clearIdentity?.();
    if (cleared && typeof cleared.then === 'function')
      cleared.then((result) => {
        if (result?.ok === false && this.active)
          this.setStatus(result.error || '清除身份识别结果失败');
      });
    this.setStatus('已清除当前页面的身份识别结果；请点选自己的用户 ID、登录名或邮箱重新识别');
  }

  readVisible() {
    if (
      !this.currentLogin() ||
      this.recognitionCleared ||
      this.profileTestPhase === this.loginPhase()
    )
      return null;
    const identity = readVisibleAccountIdentity(this.document, this.location, this.source, {
      collectSource: true,
    });
    if (
      identity?.identitySource &&
      this.selectedFields.size &&
      this.source.pagePath === this.path()
    )
      identity.selectedFields = [...this.selectedFields];
    return identity;
  }

  async reportVisible(observation) {
    const phase = this.loginPhase();
    return this.report(observation, phase, await this.readSessionStatus());
  }

  async report(observation, phase = this.loginPhase(), sessionStatus) {
    if (
      observation.path !== this.path() ||
      !this.currentRead(phase) ||
      this.showIdentityIssue(sessionStatus)
    )
      return { ok: true, ignored: true };
    const result = await this.send({
      ...observation,
      stable: true,
      ...(observation.identity.identitySource
        ? { identitySource: observation.identity.identitySource }
        : {}),
      ...(observation.identity.selectedFields
        ? { selectedFields: observation.identity.selectedFields }
        : {}),
    });
    if (!this.currentRead(phase)) return { ...result, ignored: true };
    if (result?.ok && !result.ignored) {
      const source = observation.identitySource ?? observation.identity?.identitySource;
      if (source) this.source = this.mergeIdentitySource(source);
      this.identity = observation.identity;
      if (!this.picking)
        this.setStatus(identitySourceSummary(observation.identity, source ?? this.source));
      if (source)
        this.learnedIdentity = {
          identity: this.identity,
          sourceDescriptor: source,
          loginAt: this.getProgress().loginAt,
        };
    } else if (result?.ignored) {
      if (!this.picking)
        this.setStatus(result.reason || '已读到页面身份；请先确认当前登录账号是否为本账号');
    } else {
      this.setStatus(result?.error || '身份读取位置保存失败');
    }
    return result;
  }

  probe() {
    if (this.pendingTest) return this.pendingTest;
    if (this.pendingApi) return this.pendingApi;
    if (!this.active || this.recognitionCleared || !this.currentLogin() || !this.requestIdentity)
      return Promise.resolve();
    const path = this.path();
    const phase = this.loginPhase();
    if (this.profileTestPhase === phase) return Promise.resolve();
    if (this.learnedPhase === phase || (this.probeAttempts.get(phase) ?? 0) >= 3)
      return Promise.resolve();
    this.probeAttempts.set(phase, (this.probeAttempts.get(phase) ?? 0) + 1);
    this.lastProbeAt = Date.now();
    this.pendingApi = (async () => {
      const first = await this.readApiIdentity(this.source);
      const state = this.currentRead(phase);
      if (!state || this.showIdentityIssue(first)) return;
      if (!first?.identitySource || first.source !== 'api') {
        if (
          !this.paused &&
          !this.picking &&
          !this.selectedFields.size &&
          !this.hasConfirmedIdentity()
        )
          this.requestProfileNavigation(this.profileDestination(), null, state);
        return;
      }
      await this.wait(350);
      if (!this.currentRead(phase)) return;
      const second = await this.readApiIdentity(this.source);
      if (!this.currentRead(phase) || this.showIdentityIssue(second)) return;
      if (!sameIdentityReading(first, second)) return;
      const key = JSON.stringify([
        phase,
        second.userId,
        second.username,
        second.email,
        second.identitySource,
      ]);
      if (this.sentApi === key) return;
      const result = await this.report({ identity: second, path }, phase);
      if (result?.ok && !result.ignored) {
        this.sentApi = key;
        this.learnedPhase = phase;
      }
    })().finally(() => {
      this.pendingApi = null;
    });
    return this.pendingApi;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.paused = false;

    this.document.addEventListener('click', this.onClick, true);
    this.document.addEventListener('pointermove', this.onMove, true);
    this.document.addEventListener('keydown', this.onKey, true);
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'])
      this.document.addEventListener(name, this.onPointer, true);
    this.timer = setInterval(() => {
      if (Date.now() - this.lastProbeAt >= 5000) this.probe().catch(() => {});
    }, 650);
    this.setStatus(this.status);
    this.probe().catch(() => {});
  }

  pause() {
    this.paused = true;
    clearInterval(this.timer);
    this.timer = undefined;
    this.document.removeEventListener('click', this.onClick, true);
    this.document.removeEventListener('pointermove', this.onMove, true);
    this.document.removeEventListener('keydown', this.onKey, true);
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'])
      this.document.removeEventListener(name, this.onPointer, true);
    this.cancelPick(false);
  }

  stop() {
    if (!this.paused) this.pause();
    this.active = false;
  }

  async flush() {
    await Promise.all([this.pendingTest, this.pendingApi]);
  }

  pick(field) {
    if (!fieldLabels[field] || !this.active) return;
    const state = this.currentLogin();
    if (!state) return;
    if (this.picking === field) {
      this.cancelPick();
      return;
    }
    const target = this.profileDestination();
    if (target) {
      this.requestProfileNavigation(target, field, state);
      return;
    }
    this.picking = field;
    this.setStatus(`点击页面中自己的${fieldLabels[field]}；不要选择昵称或其他用户。按 Esc 取消`);
  }

  cancelPick(update = true) {
    this.picking = null;
    this.overlay?.remove();
    this.overlay = null;
    if (update) this.setStatus('已退出字段点选，可继续演示登录和签到');
  }

  target(event) {
    return event.composedPath().find((node) => node?.nodeType === 1 && node.tagName);
  }

  inGuide(event) {
    return event.composedPath().some((node) => node?.matches?.(guideSelector));
  }

  onPointer(event) {
    if (!this.picking || this.inGuide(event) || !this.currentLogin()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  onKey(event) {
    if (!this.picking || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.cancelPick();
  }

  onMove(event) {
    if (!this.picking || this.inGuide(event)) return;
    const node = this.target(event);
    if (!node || node === this.document.body || node === this.document.documentElement) return;
    const rect = node.getBoundingClientRect();
    if (!this.overlay) {
      this.overlay = this.document.createElement('div');
      this.overlay.setAttribute('data-checkin-identity-picker', '');
      this.overlay.style.cssText =
        'position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #fbbf24;background:rgba(251,191,36,.12);box-sizing:border-box;border-radius:3px';
      this.document.body.append(this.overlay);
    }
    Object.assign(this.overlay.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
  }

  onClick(event) {
    if (!this.picking || this.inGuide(event)) return;
    const state = this.currentLogin();
    if (!state) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const field = this.picking;
    const target = this.profileDestination();
    if (target) {
      this.cancelPick(false);
      this.requestProfileNavigation(target, field, state);
      return;
    }
    const node = this.target(event);
    const labels = [
      node?.getAttribute?.('aria-label'),
      node?.getAttribute?.('name'),
      node?.id,
      node?.previousElementSibling?.textContent,
    ].join(' ');
    if (field === 'username' && /昵称|显示名|nickname|display[-_ ]?name/i.test(labels)) {
      this.setStatus('这是显示昵称，请选择本站的唯一登录名，或改选用户 ID');
      return;
    }
    const descriptor = describeIdentityField(node, field, this.document);
    if (!descriptor) {
      this.setStatus(
        `这个元素不能稳定读取${fieldLabels[field]}，请点中身份值本身；不要选登录输入框`,
      );
      return;
    }
    if (this.source.pagePath !== this.path()) {
      this.source = { ...this.source, pageFields: {}, pageFieldRules: {} };
      this.selectedFields.clear();
    }
    this.source = {
      ...this.source,
      pagePath: this.path(),
      pageFields: { ...this.source.pageFields, [field]: descriptor.selector },
      pageFieldRules: { ...this.source.pageFieldRules, [field]: descriptor.rule },
    };
    this.selectedFields.add(field);
    this.recognitionCleared = false;
    this.profileTestPhase = null;
    this.cancelPick(false);
    this.setStatus(
      `已选中${fieldLabels[field]}「${descriptor.value}」，请点“测试账号”确认个人资料页`,
    );
    this.verifyRecognition(this.loginPhase(), false);
  }
}
