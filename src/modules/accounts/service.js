import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';
import { recognizeProfileText } from './profile-ocr.js';
import {
  canBindSubmittedFormIdentity,
  compareAccountIdentity,
  findIdentityOwner,
  parseIdentityResponse,
  readProfileScreenshotIdentity,
} from '../../shared/account-identity.js';

const bgAccountsState = { store: {} };

let accountTasks;
let accountSites;
let accountProxies;
let accountLearning;

function resolveLoginPolicy(e, t) {
  const method = e.loginMethod || `auto`;
  return {
    loginMethod: method,
    loginMethodSource: method === `auto` ? `当前页面识别` : `账号级`,
    checkinMethod: t.checkin?.method || `auto`,
  };
}

const loginMethodCodes = {
  form: 1,
  github: 2,
  passkey: 3,
  token: 4,
  oauth: 5,
  manual: 6,
  auto: 7,
};

function loginRequirements(method, credentials = {}) {
  const methodCode = loginMethodCodes[method];
  if (methodCode === undefined)
    return { ok: false, message: `本账号选择的登录方式无效，请重新选择` };
  const requirement = checkinRules().checkin_login_requirement(
    methodCode,
    !!credentials.username?.trim(),
    !!credentials.password,
    !!credentials.githubUsername?.trim() && !!credentials.githubPassword,
    !!credentials.passkey,
    !!credentials.apiToken?.trim(),
    !!credentials.identity?.session?.accessToken,
  );
  if (requirement === 1) return { ok: false, message: `本账号选择的登录方式无效，请重新选择` };
  if (requirement === 2)
    return { ok: false, message: `该账号缺少可核验的站点用户名或完整邮箱，请编辑账号后填写` };
  if (requirement === 3)
    return { ok: false, message: `该账号缺少站点密码；请编辑账号并选择「站点账号密码」后填写` };
  if (requirement === 4)
    return { ok: false, message: `该账号的 GitHub 用户名或密码不完整；请编辑账号后补齐` };
  if (requirement === 5)
    return { ok: false, message: `该账号未启用 Passkey；请编辑账号并确认登录方式` };
  if (requirement === 6) return { ok: false, message: `该账号没有可用的 API Token 或已抓取登录态` };
  return { ok: true };
}

function canUseCheckinIdentity(loginMethod, identity) {
  const methodCode = loginMethodCodes[loginMethod];
  if (methodCode === undefined) return false;
  return !!checkinRules().can_use_checkin_identity(
    methodCode,
    identity?.source === `api`,
    identity?.verifiedByManagedLogin === true,
    identity?.verifiedByLearning === true,
  );
}

function describeLoginPolicy(e) {
  return `登录方式：${e.loginMethod}（${e.loginMethodSource}）；签到方式：${e.checkinMethod}（站点配置）`;
}

function isPrivateIpv4(e) {
  let t = Math.floor(e / 16777216) % 256,
    n = Math.floor(e / 65536) % 256;
  return (
    t === 0 ||
    t === 127 ||
    t === 10 ||
    (t === 172 && n >= 16 && n <= 31) ||
    (t === 192 && n === 168) ||
    (t === 169 && n === 254) ||
    (t === 100 && n >= 64 && n <= 127)
  );
}

function parseIpv4(e) {
  let t = e.split(`.`);
  if (t.length !== 4) return null;
  let n = 0;
  for (let e of t) {
    if (!/^\d{1,3}$/.test(e)) return null;
    let t = Number(e);
    if (t > 255) return null;
    n = n * 256 + t;
  }
  return n;
}

function parseIpv6(e) {
  if (!e.includes(`:`)) return null;
  let t = e,
    n = /:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(t);
  if (n) {
    let e = parseIpv4(n[1] ?? ``);
    if (e === null) return null;
    let r = (Math.floor(e / 65536) % 65536).toString(16),
      i = (e % 65536).toString(16);
    t = `${t.slice(0, n.index + 1)}${r}:${i}`;
  }
  let r = t.split(`::`);
  if (r.length > 2) return null;
  let i = (e) => {
    if (e === ``) return [];
    let t = [];
    for (let n of e.split(`:`)) {
      if (!/^[0-9a-f]{1,4}$/.test(n)) return null;
      t.push(parseInt(n, 16));
    }
    return t;
  };
  if (r.length === 2) {
    let e = i(r[0] ?? ``),
      t = i(r[1] ?? ``);
    if (!e || !t) return null;
    let n = 8 - e.length - t.length;
    if (n < 1) return null;
    let a = [...e, ...Array.from({ length: n }, () => 0), ...t];
    return a.length === 8 ? a : null;
  }
  let a = i(t);
  return a && a.length === 8 ? a : null;
}

function isPrivateIpv6(e) {
  if (e.every((e) => e === 0) || (e.slice(0, 7).every((e) => e === 0) && e[7] === 1)) return !0;
  let t = e.slice(0, 5).every((e) => e === 0),
    n = t && e[5] === 65535,
    r = t && e[5] === 0 && (e[6] !== 0 || e[7] !== 0);
  return n || r
    ? isPrivateIpv4(e[6] * 65536 + e[7])
    : (e[0] >= 64512 && e[0] <= 65023) || (e[0] >= 65152 && e[0] <= 65215);
}

function isPrivateHost(e) {
  let t = e
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, ``)
    .replace(/\.$/, ``);
  if (!t) return !0;
  let n = parseIpv4(t);
  if (n !== null) return isPrivateIpv4(n);
  let r = parseIpv6(t);
  return r
    ? isPrivateIpv6(r)
    : t === `localhost` ||
        t.endsWith(`.localhost`) ||
        t.endsWith(`.local`) ||
        t.endsWith(`.internal`);
}

function failCborDecode(e) {
  throw Error(`CBOR 解码失败: ${e}`);
}

function decodeHalfFloat(e) {
  let t = e & 32768 ? -1 : 1,
    n = (e >> 10) & 31,
    r = e & 1023;
  return n === 0
    ? t * r * 2 ** -24
    : n === 31
      ? r
        ? NaN
        : t * (1 / 0)
      : t * (1 + r / 1024) * 2 ** (n - 15);
}

function decodeCbor(e, t) {
  (e instanceof Uint8Array || failCborDecode(`输入必须是 Uint8Array`),
    e.byteLength === 0 && failCborDecode(`数据为空`));
  let n = { ...bgAccountsState.hr, ...t };
  e.byteLength > n.maxInputBytes && failCborDecode(`超出输入长度上限`);
  let r = new bgAccountsState._r(e, n),
    i = r.readItem(0);
  return (r.done() || failCborDecode(`数据尾部有多余字节`), i);
}

function parseAccountIdentity(response) {
  return parseIdentityResponse(response);
}

function readVisibleIdentity(e) {
  return parseVisibleTextIdentity(readVisibleIdentityText(e));
}

function readVisibleIdentityText(e, t = !1) {
  if (!e) return ``;
  let n = [],
    r = !1,
    i = !1;
  for (let a of e
    .split(/[\r\n]+/)
    .map((e) => e.trim())
    .filter(Boolean)) {
    if (bgAccountsState.wr.test(a)) {
      ((r = !0), (i = !1));
      continue;
    }
    let e = bgAccountsState.Tr.test(a);
    if (((e || bgAccountsState.Er.test(a)) && (r = !1), r || bgAccountsState.Cr.test(a))) {
      i = !1;
      continue;
    }
    let o = e || bgAccountsState.Dr.test(a),
      s = i && /^[^\s<>]{2,80}(?:\s*[·|]\s*[^\r\n]{1,40})?$/.test(a);
    ((t || o || s) && n.push(a), (i = o));
  }
  return n.join(`
`);
}

function isElementVisible(e) {
  for (let t = e; t; t = t.parentElement) {
    if (t.hidden || t.getAttribute(`aria-hidden`) === `true` || t.hasAttribute(`inert`)) return !1;
    let e = getComputedStyle(t);
    if (e.display === `none` || e.visibility === `hidden` || e.visibility === `collapse`) return !1;
  }
  return !0;
}

function readDocumentVisibleText() {
  let e = [readVisibleIdentityText(document.body?.innerText)];
  if (typeof document.querySelectorAll != `function`) return e[0];
  for (let t of document.querySelectorAll(
    `[role="menu"], [aria-haspopup="menu"], [aria-haspopup="true"]`,
  )) {
    if (!isElementVisible(t) || t.closest(`table, [role="table"], [role="grid"], .lottery-sidebar`))
      continue;
    let n = t.innerText ?? t.textContent ?? ``;
    if (!n.trim() || n.length > 2e3) continue;
    let r = t.getAttribute(`role`) === `menu` && bgAccountsState.Or.test(n),
      i =
        t.hasAttribute(`aria-haspopup`) &&
        (!!t.closest(`header, nav, [role="banner"]`) ||
          /user|account|profile|avatar|用户|账号|账户|个人|头像/i.test(
            `${t.getAttribute(`aria-label`) ?? ``} ${t.getAttribute(`title`) ?? ``}`,
          ));
    (r || i) && e.push(readVisibleIdentityText(n, !0));
  }
  return e.filter(Boolean).join(`
`);
}

function getUniqueCaseInsensitiveValue(e) {
  let t = new Map(e.map((e) => [e.toLowerCase(), e]));
  return t.size === 1 ? t.values().next().value : void 0;
}

function parseVisibleTextIdentity(e) {
  if (!e) return null;
  let t = { source: `visible` },
    n = parseVisibleUserId(e);
  n && (t.userId = n);
  let r = [...e.matchAll(/(?<![\w.+@*-])@([A-Za-z0-9][A-Za-z0-9._-]{1,38})\b/g)]
      .map((e) => e[1])
      .filter((e) => !e.includes(`.`)),
    i = [
      ...e.matchAll(
        /(?:^|\s)(?:用户名|登录名|当前(?:登录)?(?:账号|账户)|username|login name)(?:\s*[:：]\s*|\s+)([\p{L}\p{N}][\p{L}\p{N}._+@-]{1,79})/giu,
      ),
    ]
      .map((e) => e[1])
      .filter((e) => !e.includes(`@`)),
    a = getUniqueCaseInsensitiveValue(i.length ? i : r);
  a && (t.username = a);
  let o = getUniqueCaseInsensitiveValue(
    [...e.matchAll(/(?<![\w.+*-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g)].map((e) => e[0]),
  );
  return (o && (t.email = o), t.userId || t.username || t.email ? t : null);
}

function parseVisibleUserId(e) {
  let t = /(?<![A-Za-z])(?:用户\s*ID|User\s*ID|UID)\s*[:：#]?\s*(\d{1,12})\b/gi,
    n = new Set();
  for (let r of e.matchAll(t)) {
    let t = r[1];
    if (!t) continue;
    let i = e.slice(Math.max(0, (r.index ?? 0) - 14), r.index ?? 0);
    bgAccountsState.Cr.test(i) || n.add(t);
  }
  return n.size === 1 ? [...n][0] : void 0;
}

function matchVisibleAccount(e, t) {
  let n = e.trim().toLowerCase(),
    r = t == null ? readDocumentVisibleText() : readVisibleIdentityText(t);
  if (!r || n.length < bgAccountsState.Fr) return null;
  if (containsWholeIdentityText(r.toLowerCase(), n)) return { matched: e.trim(), masked: !1 };
  let i = n.lastIndexOf(`@`);
  if (i <= 0) return null;
  let a = n.slice(0, i),
    o = n.slice(i + 1);
  if (!o) return null;
  for (let e of r.matchAll(bgAccountsState.Lr)) {
    let t = (e[1] ?? ``).toLowerCase(),
      n = (e[2] ?? ``).toLowerCase();
    if (
      (t || n) &&
      (e[3] ?? ``).toLowerCase() === o &&
      (!t || a.startsWith(t)) &&
      (!n || a.endsWith(n))
    )
      return { matched: e[0], masked: !0 };
  }
  return null;
}

function containsWholeIdentityText(e, t) {
  for (let n = 0; n <= e.length;) {
    let r = e.indexOf(t, n);
    if (r < 0) return !1;
    let i = e[r - 1] ?? ` `,
      a = e[r + t.length] ?? ` `;
    if (!bgAccountsState.Ir.test(i) && !bgAccountsState.Ir.test(a)) return !0;
    n = r + 1;
  }
  return !1;
}

function identityTextMatches(e, t) {
  return !e || !t ? !1 : e.trim().toLowerCase() === t.trim().toLowerCase();
}

function compareIdentity(identity, username, userId, options) {
  return compareAccountIdentity(identity, username, userId, options);
}

function normalizeAccount(e, t) {
  let n = { ...e, ...t, id: e.id };
  const entry = accountSites.sanitizeLoginEntry(n.loginEntry),
    method = n.loginMethod || `auto`;
  if (entry && (method === `auto` || entry.method === method)) n.loginEntry = entry;
  else delete n.loginEntry;
  return (
    `loginMethod` in t && !t.loginMethod && delete n.loginMethod,
    `proxyMode` in t && t.proxyMode !== `pool` && (delete n.proxyId, delete n.proxyPinned),
    `proxyMode` in t && t.proxyMode !== `custom` && delete n.customProxy,
    n
  );
}

function validateIdentityBindingUpdate(e, t) {
  let n = e.effectiveLoginMethod ?? `auto`,
    r = e.accountIdentityUserId,
    hasBinding = !!r || !!e.accountIdentityUsername || !!e.accountIdentityEmail,
    sessionVerified =
      e.currentSessionVerified === !0 && (n === `auto` || n === `form`) && !hasBinding,
    managedForm =
      n === `form` &&
      e.formCredentialsSubmitted === !0 &&
      !!e.username?.trim() &&
      !!e.password &&
      t.verifiedByManagedLogin === !0;
  const managedGithub =
    n === `github` &&
    e.githubCredentialsSubmitted === !0 &&
    !!e.githubUsername?.trim() &&
    !!e.githubPassword &&
    t.verifiedByManagedLogin === !0;
  const managedToken =
    n === `token` &&
    !!(e.session?.accessToken || e.apiToken) &&
    t.source === `api` &&
    t.verifiedByManagedLogin === !0;
  if (t.identityConflict) return `身份证据冲突，已拒绝更新账号绑定`;
  if (
    t.source !== `api` &&
    !(t.source === `visible` && (managedForm || managedGithub || sessionVerified))
  )
    return `只有站点接口身份或本轮受控登录后核验的页面身份可以更新账号绑定`;
  if (!hasBinding && managedForm)
    return canBindSubmittedFormIdentity(t, e.username, {
      knownUsers: e.siteAccountUserIds,
      knownIdentities: e.siteAccountIdentities,
    })
      ? null
      : '本次登录后的身份与目标账号不符或无法确认，已拒绝首次绑定';
  if (t.userId && e.siteAccountUserIds?.[t.userId])
    return `该用户 ID 已属于本站其他账号，已拒绝修改本账号绑定`;
  if (findIdentityOwner(t, e.siteAccountIdentities))
    return `该身份已绑定给本站其他账号，已拒绝修改本账号绑定`;
  if (r && t.userId && String(r) !== String(t.userId))
    return `当前用户 ID 与本账号原有绑定不符，已保留原绑定`;
  if (!hasBinding && (t.userId || t.username || t.email)) {
    if (n === `auto` && !sessionVerified)
      return `首次绑定需要先识别当前页面的登录方式，并使用本账号的凭据登录`;
    if (n === `form` && !sessionVerified)
      return `首次绑定需要本轮提交此账号的站点密码并确认登录成功`;
    if (n === `token`)
      return managedToken ? null : `首次 Token 绑定需要本账号凭据取得的稳定接口身份`;
    if (n === `github`)
      return managedGithub ? null : `首次 GitHub 绑定需要本账号凭据登录后取得的稳定身份`;
  }
  if (n === `manual` && !hasBinding)
    return [t.username, t.email].some((value) => identityTextMatches(value, e.username))
      ? null
      : `手动登录首次绑定需要站点接口返回用户名或完整邮箱，与本账号精确一致`;
  let i = compareIdentity(t, e.username, r, {
    knownUsers: e.siteAccountUserIds,
    knownIdentities: e.siteAccountIdentities,
    expectedIdentity: { username: e.accountIdentityUsername, email: e.accountIdentityEmail },
    ...(n === `github` && e.githubUsername ? { expectedAliases: [e.githubUsername] } : {}),
  });
  return i.match === `confirmed` ||
    (i.match === `unknown` &&
      t.verifiedByManagedLogin === !0 &&
      n === `github` &&
      e.githubCredentialsSubmitted === !0 &&
      e.githubUsername?.trim() &&
      e.githubPassword &&
      t.userId)
    ? null
    : `账号身份未通过写入核验：${i.detail}`;
}

async function captureProfileViewport(tabId, page) {
  const target = { tabId };
  await chrome.debugger.attach(target, '1.3');
  try {
    const current = new URL((await chrome.tabs.get(tabId)).url);
    if (
      current.origin !== page.origin ||
      current.pathname !== page.pathname ||
      current.hash !== page.hash
    )
      throw Error('个人资料页已切换，请在当前页面重新识别账号');
    const screenshot = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
    });
    return screenshot.data;
  } finally {
    await chrome.debugger.detach(target);
  }
}

async function decodeProfileScreenshot(encodedImage, devicePixelRatio) {
  const bytes = Uint8Array.from(atob(encodedImage), (character) => character.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale =
      devicePixelRatio < 2 ? Math.max(1, Math.min(2 / devicePixelRatio, 2, 3000 / longestSide)) : 1;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const context = new OffscreenCanvas(width, height).getContext('2d');
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
}

async function readProfileScreenshot({ runId, path, devicePixelRatio }, sender) {
  const tabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || tabId == null)
    return { ok: false, error: '只能在当前任务的顶层页面识别个人资料' };
  const learning = await accountLearning.getSessionForTab(tabId);
  const task = learning ?? (await accountTasks.getTask(tabId));
  if (!task?.runId || task.runId !== runId || task.tabId !== tabId)
    return { ok: false, error: '当前学习或签到任务已结束' };
  const ownsPage = learning
    ? await accountLearning.ownsSessionPage(learning, sender)
    : accountTasks.ownsTaskPage(task, sender.url);
  if (!ownsPage) return { ok: false, error: '只能在任务所属站点识别个人资料' };
  const page = new URL(sender.url);
  if (page.pathname + page.hash !== path)
    return { ok: false, error: '请求的个人资料页与当前页面不一致' };
  const encodedImage = await captureProfileViewport(tabId, page);
  const image = await decodeProfileScreenshot(encodedImage, devicePixelRatio);
  const text = await recognizeProfileText(image);
  return { ok: true, identity: readProfileScreenshotIdentity(text) };
}

export async function handleAccountsMessage(e, i) {
  switch (e.type) {
    case 'READ_PROFILE_SCREENSHOT':
      return readProfileScreenshot(e, i);
    case `SAVE_IDENTITY`:
      return bgPlatformState.X(async () => {
        let t = i.tab?.id;
        if (t == null) return { ok: !1, error: `缺少任务标签页` };
        let n = await accountTasks.getTask(t);
        if (!n || n.runId !== e.runId) return { ok: !1, error: `任务已结束` };
        if (
          i.id !== chrome.runtime.id ||
          i.frameId !== 0 ||
          !accountTasks.ownsTaskPage(n, i.url ?? i.tab?.url ?? ``)
        )
          return { ok: !1, error: `只能由当前任务的本站顶层页面保存账号身份` };
        if (!(await accountTasks.hasCurrentAccountBinding(n)))
          return { ok: !1, error: `账号归属已变更，已拒绝写入旧站身份` };
        if (n.manualLoginWaitUntil) {
          const active = await accountTasks.getActiveTask();
          if (
            n.manualLoginWaitUntil <= Date.now() ||
            active?.tabId !== n.tabId ||
            active?.accountId !== n.accountId
          )
            return { ok: !1, error: `页面登录等待已结束，已拒绝更新账号身份` };
        }
        if (!e.identity || typeof e.identity !== `object` || Array.isArray(e.identity))
          return { ok: !1, error: `账号身份格式无效` };
        if (
          e.identity.userId !== void 0 &&
          (typeof e.identity.userId !== `string` ||
            !e.identity.userId.trim() ||
            e.identity.userId.length > 160)
        )
          return { ok: !1, error: `账号用户 ID 格式无效` };
        let accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
          current = accounts.find((account) => account.id === n.accountId);
        if (!current || current.siteId !== n.siteId)
          return { ok: !1, error: `账号归属已变更，已拒绝写入旧站身份` };
        if (
          n.effectiveLoginMethod === `manual` &&
          (!current.username?.trim() ||
            current.username.trim() !== n.username?.trim() ||
            (current.loginMethod || `auto`) !== (n.loginMethodPreference || `auto`))
        )
          return { ok: !1, error: `本账号的名称或登录偏好已改变，已拒绝旧页面的手动登录身份` };
        let r =
            (n.effectiveLoginMethod === `github` &&
              n.githubCredentialsSubmitted === !0 &&
              !!n.githubUsername?.trim() &&
              !!n.githubPassword &&
              current.githubUsername?.trim() === n.githubUsername.trim() &&
              current.githubPassword === n.githubPassword) ||
            (n.effectiveLoginMethod === `form` &&
              n.formCredentialsSubmitted === !0 &&
              !!n.username?.trim() &&
              !!n.password &&
              current.username?.trim() === n.username.trim() &&
              current.password === n.password) ||
            (n.effectiveLoginMethod === `token` &&
              !!(n.session?.accessToken || n.apiToken) &&
              (n.session?.accessToken ?? n.apiToken) ===
                (current.identity?.session?.accessToken ?? current.apiToken)),
          {
            verifiedByManagedLogin: a,
            verifiedByCurrentSession: currentSessionProof,
            ...o
          } = e.identity,
          s = a === !0 && r ? { ...o, verifiedByManagedLogin: !0 } : o,
          c = validateIdentityBindingUpdate(
            {
              ...n,
              formCredentialsSubmitted: n.effectiveLoginMethod === `form` && r,
              currentSessionVerified: currentSessionProof === true,
              accountIdentityUserId: current.identity?.userId,
              accountIdentityUsername: current.identity?.username,
              accountIdentityEmail: current.identity?.email,
              siteAccountIdentities: accounts
                .filter((account) => account.id !== current.id && account.siteId === current.siteId)
                .map((account) => ({
                  userId: account.identity?.userId,
                  username: account.identity?.username,
                  email: account.identity?.email,
                  label: account.label || account.username,
                })),
              siteAccountUserIds: Object.fromEntries(
                accounts
                  .filter(
                    (account) =>
                      account.id !== current.id &&
                      account.siteId === current.siteId &&
                      account.identity?.userId,
                  )
                  .map((account) => [account.identity.userId, account.label || account.username]),
              ),
            },
            s,
          );
        return c
          ? { ok: !1, error: c }
          : (await bgAccountsState.store.saveAccountIdentity(n.accountId, s, {
              preserveBinding: !0,
            }),
            await accountTasks.updateTaskIdentity(t, e.runId, s),
            { ok: !0 });
      });
    case `CAPTURE_SESSION`:
      return isExtensionPage(i)
        ? bgPlatformState.X(() => accountProxies.captureSession(e.accountId, e.tabId))
        : { ok: !1, error: `仅扩展管理页可以抓取登录态` };
    case `SESSION_REFRESHED`:
      return bgPlatformState.X(async () => {
        let t = i.tab?.id;
        if (t == null) return { ok: !1, error: `缺少标签页信息` };
        let n = await accountTasks.getTask(t);
        return !n || n.runId !== e.runId || n.accountId !== e.accountId
          ? { ok: !1, error: `任务已结束` }
          : (await accountTasks.hasCurrentAccountBinding(n))
            ? (await bgAccountsState.store.saveAccountSession(e.accountId, {
                accessToken: e.accessToken,
                refreshToken: e.refreshToken,
                tokenExpiresAt: e.tokenExpiresAt,
                capturedAt: Date.now(),
                ...(n.site.adapter?.siteType ? { siteType: n.site.adapter.siteType } : {}),
              }),
              { ok: !0 })
            : { ok: !1, error: `账号归属已变更，已拒绝写入旧站会话` };
      });
    case `CLEAR_SITE_COOKIES`:
      return bgPlatformState.X(async () => {
        let t = i.tab?.id,
          n = i.url ?? i.tab?.url;
        if (t == null || i.frameId !== 0) return { ok: !1, error: `缺少顶层任务标签页` };
        let r = await accountTasks.getTask(t);
        if (!r || r.runId !== e.runId) return { ok: !1, error: `任务已结束` };
        if (!accountTasks.ownsTaskPage(r, n)) return { ok: !1, error: `当前页面不属于该签到任务` };
        await accountTasks.resetSubmittedCredentials(t, r.runId);
        return {
          ok: !0,
          feature: { siteCookieClear: await accountLearning.clearSiteCookies(t, r.site.loginUrl) },
        };
      });
  }
}

export async function handleAccountsMutation(e) {
  switch (e.action) {
    case `add-account`:
      return (await bgAccountsState.store.addAccount(e.input), { ok: !0 });
    case `add-accounts`: {
      let n = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
        i = new Set([...n, ...accountSites.getBuiltinSites()].map((e) => e.id));
      return {
        ok: !0,
        ...(await bgAccountsState.store.addAccounts(e.inputs, i, e.preserveDuplicates)),
      };
    }
    case `update-account`: {
      let n = e.patch.siteId;
      return typeof n == `string`
        ? bgPlatformState.X(async () =>
            bgPlatformState.rm(async () => {
              let i = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find(
                (t) => t.id === e.accountId,
              );
              return (
                i && n !== i.siteId && (await accountTasks.cancel([e.accountId])),
                await bgAccountsState.store.updateAccount(e.accountId, e.patch),
                { ok: !0 }
              );
            }),
          )
        : (await bgAccountsState.store.updateAccount(e.accountId, e.patch), { ok: !0 });
    }
  }
}

export const accountsStartup = {
  initializeLoginPreference() {
    bgAccountsState.Ot = `auto`;
  },
  initializeIdentityReaders() {
    bgAccountsState.hr = {
      maxInputBytes: 1048576,
      maxDepth: 64,
      maxContainerLength: 65536,
      maxTextLength: 262144,
      maxTotalItems: 1e5,
    };
    bgAccountsState.gr = 2 ** 53 - 1;
    bgAccountsState._r = class {
      bytes;
      limits;
      pos = 0;
      items = 0;
      constructor(e, t) {
        ((this.bytes = e), (this.limits = t));
      }
      done() {
        return this.pos >= this.bytes.length;
      }
      readItem(e) {
        (e > this.limits.maxDepth && failCborDecode(`超出深度上限`),
          (this.items += 1),
          this.items > this.limits.maxTotalItems && failCborDecode(`超出解码总量上限`));
        let t = this.readByte(),
          n = t >> 5,
          r = t & 31;
        if (
          (r === 31 && failCborDecode(`不支持不定长度`),
          r > 27 && failCborDecode(`非法的类型字节（保留的 additional info）`),
          n === 7)
        )
          return this.readSimpleOrFloat(r);
        let i = r < 24 ? r : this.readUintArgument(r);
        switch (n) {
          case 0:
            return (i > bgAccountsState.gr && failCborDecode(`整数超出安全范围`), i);
          case 1:
            return (i >= bgAccountsState.gr && failCborDecode(`整数超出安全范围`), -1 - i);
          case 2:
            failCborDecode(`不支持字节串`);
          case 3:
            return this.readText(i);
          case 4:
            return this.readArray(i, e);
          case 5:
            return this.readMap(i, e);
          default:
            failCborDecode(`不支持标签`);
        }
      }
      readSimpleOrFloat(e) {
        switch (e) {
          case 20:
            return !1;
          case 21:
            return !0;
          case 22:
            return null;
          case 25:
            return decodeHalfFloat(this.readRaw16());
          case 26: {
            let e = this.readRaw32(),
              t = new DataView(new ArrayBuffer(4));
            return (t.setUint32(0, e), t.getFloat32(0));
          }
          case 27: {
            let e = this.readRaw32(),
              t = this.readRaw32(),
              n = new DataView(new ArrayBuffer(8));
            return (n.setUint32(0, e), n.setUint32(4, t), n.getFloat64(0));
          }
          default:
            failCborDecode(`不支持的简单值`);
        }
      }
      readArray(e, t) {
        this.checkContainerLength(e);
        let n = [];
        for (let r = 0; r < e; r += 1) n.push(this.readItem(t + 1));
        return n;
      }
      readMap(e, t) {
        this.checkContainerLength(e);
        let n = Object.create(null);
        for (let r = 0; r < e; r += 1) {
          let e = this.readItem(t + 1),
            r = this.readItem(t + 1);
          typeof e == `string` && (n[e] = r);
        }
        return n;
      }
      readText(e) {
        e > this.limits.maxTextLength && failCborDecode(`超出文本长度上限`);
        let t = this.readBytes(e);
        try {
          return new TextDecoder(`utf-8`, { fatal: !0 }).decode(t);
        } catch {
          failCborDecode(`文本不是合法 UTF-8`);
        }
      }
      checkContainerLength(e) {
        (e > this.limits.maxContainerLength && failCborDecode(`超出容器长度上限`),
          e > this.bytes.length - this.pos && failCborDecode(`数据不完整（容器长度超出剩余字节）`));
      }
      readUintArgument(e) {
        switch (e) {
          case 24:
            return this.readByte();
          case 25:
            return this.readRaw16();
          case 26:
            return this.readRaw32();
          case 27: {
            let e = this.readRaw32(),
              t = this.readRaw32(),
              n = e * 4294967296 + t;
            return (n > bgAccountsState.gr && failCborDecode(`整数超出安全范围`), n);
          }
          default:
            failCborDecode(`非法的类型字节（保留的 additional info）`);
        }
      }
      readByte() {
        return (
          this.pos >= this.bytes.length && failCborDecode(`数据不完整`),
          this.bytes[this.pos++]
        );
      }
      readRaw16() {
        return (this.readByte() << 8) | this.readByte();
      }
      readRaw32() {
        return (
          this.readByte() * 16777216 +
          (this.readByte() << 16) +
          (this.readByte() << 8) +
          this.readByte()
        );
      }
      readBytes(e) {
        e > this.bytes.length - this.pos && failCborDecode(`数据不完整`);
        let t = this.bytes.subarray(this.pos, this.pos + e);
        return ((this.pos += e), t);
      }
    };
    bgAccountsState.Cr =
      /(邀请|受邀|推荐|推广|上级|下级|下线|团队|排行|榜|赞助|作者|客服|管理员|中奖|获奖|公告|invit|referr|sponsor|winner|leaderboard|announcement)/i;
    bgAccountsState.wr =
      /中奖(?:名单|记录|用户)|获奖(?:名单|记录)|排行榜|排名榜|用户列表|成员列表|历史记录|公告|\b(?:winners?|leaderboard|rankings?|draw history|announcements?)\b/i;
    bgAccountsState.Tr =
      /^(?:个人资料|个人信息|账户信息|账号信息|我的账户|我的账号|我的资料|profile|my account|account (?:info(?:rmation)?|details))\s*[:：]?$/i;
    bgAccountsState.Er = /^(?:当前(?:登录)?(?:账号|账户|用户)|我的(?:账号|账户|邮箱))\s*[:：]?/;
    bgAccountsState.Dr =
      /(?<![A-Za-z])(?:用户\s*ID|User\s*ID|UID)\s*[:：#]?\s*\d|当前(?:登录)?(?:账号|账户|用户)|用户名|登录名|账[号户]|邮箱|电子邮件|\b(?:e-?mail|username|account)\b|欢迎回来|welcome back/i;
    bgAccountsState.Or =
      /退出登录|退出账号|注销登录|个人资料|账户设置|账号设置|\b(?:log\s*out|sign\s*out|my account|account settings|profile)\b/i;
    bgAccountsState.Fr = 4;
    bgAccountsState.Ir = /[A-Za-z0-9._+@-]/;
    bgAccountsState.Lr = /(?<![\w.+-])([\w.+-]*)\*+([\w.+-]*)@([\w-]+\.[\w.-]+)/g;
    [
      `button`,
      `a`,
      `[role="button"]`,
      `[role="link"]`,
      `[role="menuitem"]`,
      `[role="menuitemcheckbox"]`,
      `[role="menuitemradio"]`,
      `[role="tab"]`,
      `[role="option"]`,
      `[role="checkbox"]`,
      `[role="radio"]`,
      `[role="switch"]`,
      `[role="treeitem"]`,
      `input[type="submit"]`,
      `input[type="button"]`,
      `label`,
    ].join(`, `);
  },
  initializeSessionReaders() {
    bgAccountsState.Hi = {
      accessToken: `auth_token`,
      refreshToken: `refresh_token`,
      expiresAt: `token_expires_at`,
      user: `auth_user`,
    };
    bgAccountsState.Ui = [
      {
        siteType: accountSites.getSiteTypes().SUB2API,
        tokenKey: bgAccountsState.Hi.accessToken,
        refreshKey: bgAccountsState.Hi.refreshToken,
        expiresKey: bgAccountsState.Hi.expiresAt,
        userKey: bgAccountsState.Hi.user,
        evidence: `Sub2API：localStorage 的 auth_token / refresh_token`,
      },
      {
        siteType: accountSites.getSiteTypes().VO_API_V2,
        nestedToken: { key: `userStore`, path: [`auth`, `token`] },
        userKey: `user`,
        evidence: `VoAPI v2：localStorage 的 userStore.auth.token`,
      },
      {
        siteType: accountSites.getSiteTypes().NEW_API,
        userKey: `user`,
        evidence: `new-api 系：localStorage 的 user（登录态在 cookie 里）`,
      },
    ];
  },
  initializeAccountStore() {
    Object.assign(bgAccountsState.store, {
      addAccount(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i] = await Promise.all([
            bgPlatformState.t.get(bgPlatformState.r.accounts, []),
            bgPlatformState.t.get(bgPlatformState.r.proxies, []),
          ]);
          if ((e.proxyMode ?? `inherit`) === `pool`) {
            if (!e.proxyId) throw Error(`账号选择了代理池，但没有指定真实出口`);
            accountProxies.assertAssignableProxy(e.proxyId, accountProxies.assignableProxyIds(i));
          }
          await bgPlatformState.t.set(
            bgPlatformState.r.accounts,
            n.concat(normalizeAccount({ id: bgPlatformState.createPrefixedId(`acc`) }, e)),
          );
        });
      },
    });
    Object.assign(bgAccountsState.store, {
      addAccounts(e, n, i = !1) {
        return bgPlatformState.withAppDataLock(async () => {
          let [a, o] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.accounts, []),
              bgPlatformState.t.get(bgPlatformState.r.proxies, []),
            ]),
            s = accountProxies.assignableProxyIds(o),
            c = new Set(a.map((e) => `${e.siteId}\u0000${e.username.trim().toLowerCase()}`)),
            l = [];
          for (let t of e) {
            let e = t.username.trim(),
              r = `${t.siteId}\u0000${e.toLowerCase()}`;
            n.has(t.siteId) &&
              e &&
              t.password &&
              (i || !c.has(r)) &&
              ((t.proxyMode ?? `inherit`) !== `pool` || (t.proxyId && s.has(t.proxyId))) &&
              (c.add(r),
              l.push(
                normalizeAccount(
                  { id: bgPlatformState.createPrefixedId(`acc`) },
                  {
                    ...t,
                    username: e,
                    label: t.label?.trim() || void 0,
                  },
                ),
              ));
          }
          return (
            l.length && (await bgPlatformState.t.set(bgPlatformState.r.accounts, a.concat(l))),
            { added: l.length, skipped: e.length - l.length }
          );
        });
      },
    });
    Object.assign(bgAccountsState.store, {
      updateAccount(e, n) {
        return bgPlatformState.withAppDataLock(async () => {
          let [i, a, o, s] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.accounts, []),
              bgPlatformState.t.get(bgPlatformState.r.sites, []),
              bgPlatformState.t.get(bgPlatformState.r.removedBuiltinSiteIds, []),
              bgPlatformState.t.get(bgPlatformState.r.proxies, []),
            ]),
            c = i.find((t) => t.id === e);
          if (!c) throw Error(`账号不存在或已被删除`);
          let l = normalizeAccount(c, n);
          if (
            (l.proxyMode ?? `inherit`) === `pool` &&
            (l.proxyId !== c.proxyId || (c.proxyMode ?? `inherit`) !== `pool`)
          ) {
            if (!l.proxyId) throw Error(`账号选择了代理池，但没有指定真实出口`);
            accountProxies.assertAssignableProxy(l.proxyId, accountProxies.assignableProxyIds(s));
          }
          if (typeof n.siteId != `string` || n.siteId === c.siteId) {
            await bgPlatformState.t.set(
              bgPlatformState.r.accounts,
              i.map((t) => (t.id === e ? normalizeAccount(t, n) : t)),
            );
            return;
          }
          let u = n.siteId.trim(),
            d = new Set(o);
          if (!(
            a.some((e) => e.id === u) ||
            accountSites.getBuiltinSites().some((e) => e.id === u && !d.has(e.id))
          ))
            throw Error(`目标站点不存在，请重新选择`);
          let f = c.username.trim().toLowerCase();
          if (i.some((t) => t.id !== e && t.siteId === u && t.username.trim().toLowerCase() === f))
            throw Error(`目标站点已有同名账号，不能重复归属`);
          let p = normalizeAccount(c, { ...n, siteId: u });
          (delete p.identity,
            delete p.loginMethod,
            delete p.loginEntry,
            delete p.apiToken,
            delete p.githubUsername,
            delete p.githubPassword,
            delete p.passkey);
          let m = i.map((t) => (t.id === e ? p : t)),
            [h, g, _] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.status, {}),
              bgPlatformState.t.get(bgPlatformState.r.results, {}),
              bgPlatformState.t.get(bgPlatformState.r.balances, {}),
            ]),
            v = `${e}:`;
          await bgPlatformState.t.setMany({
            [bgPlatformState.r.accounts]: m,
            [bgPlatformState.r.status]: Object.fromEntries(
              Object.entries(h).filter(([e]) => !e.startsWith(v)),
            ),
            [bgPlatformState.r.results]: Object.fromEntries(
              Object.entries(g).filter(([t]) => t !== e),
            ),
            [bgPlatformState.r.balances]: Object.fromEntries(
              Object.entries(_).filter(([t]) => t !== e),
            ),
          });
        });
      },
    });
    Object.assign(bgAccountsState.store, {
      saveAccountSession(e, n) {
        return bgPlatformState.withAppDataLock(async () => {
          let i = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).map((t) =>
            t.id === e ? { ...t, identity: { ...t.identity, session: n } } : t,
          );
          await bgPlatformState.t.set(bgPlatformState.r.accounts, i);
        });
      },
    });
    Object.assign(bgAccountsState.store, {
      saveAccountIdentity(e, n, i = {}) {
        return bgPlatformState.withAppDataLock(async () => {
          let a = await bgPlatformState.t.get(bgPlatformState.r.accounts, []),
            o = a.find((t) => t.id === e);
          if (!o) return;
          let s = Object.fromEntries(Object.entries(n).filter(([, e]) => e != null && e !== ``)),
            c = typeof s.userId == `string` ? s.userId : void 0,
            l = new Set(
              c
                ? a
                    .filter((t) => t.id !== e && t.siteId === o.siteId && t.identity?.userId === c)
                    .map((e) => e.id)
                : [],
            ),
            u = !!c && !!o.identity?.userId && o.identity.userId !== c;
          if (
            !c &&
            findIdentityOwner(
              s,
              a
                .filter((account) => account.id !== e && account.siteId === o.siteId)
                .map((account) => ({
                  ...account.identity,
                  label: account.label || account.username,
                })),
            )
          )
            throw Error(`本站其他账号已占用该登录标识，已保留原账号数据`);
          if (
            i.preserveBinding &&
            !o.identity?.userId &&
            (o.identity?.username || o.identity?.email) &&
            compareAccountIdentity(s, o.username, void 0, {
              expectedIdentity: o.identity,
            }).match !== `confirmed`
          )
            throw Error(`登录标识与本账号原有绑定不符，已保留原绑定`);
          if (i.preserveBinding && (u || l.size > 0))
            throw Error(`身份绑定发生冲突，已保留原账号及其他账号的数据`);
          let d =
              s.verifiedByManagedLogin === !0 ||
              (o.identity?.verifiedByManagedLogin === !0 &&
                (!c || c === o.identity.userId) &&
                s.source === void 0),
            f = a.map((t) =>
              t.id === e
                ? {
                    ...t,
                    identity: (() => {
                      let e = { ...t.identity, ...s, fetchedAt: Date.now() };
                      return (
                        d ? (e.verifiedByManagedLogin = !0) : delete e.verifiedByManagedLogin,
                        e
                      );
                    })(),
                  }
                : l.has(t.id)
                  ? {
                      ...t,
                      identity: t.identity?.session ? { session: t.identity.session } : void 0,
                    }
                  : t,
            );
          if (l.size === 0 && !u) {
            await bgPlatformState.t.set(bgPlatformState.r.accounts, f);
            return;
          }
          let [p, m, h] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.status, {}),
              bgPlatformState.t.get(bgPlatformState.r.results, {}),
              bgPlatformState.t.get(bgPlatformState.r.balances, {}),
            ]),
            g = new Set(l);
          u && g.add(e);
          let _ = [...l].map((e) => `${e}:`);
          await bgPlatformState.t.setMany({
            [bgPlatformState.r.accounts]: f,
            [bgPlatformState.r.status]: Object.fromEntries(
              Object.entries(p).filter(([e]) => !_.some((t) => e.startsWith(t))),
            ),
            [bgPlatformState.r.results]: Object.fromEntries(
              Object.entries(m).filter(([e]) => !g.has(e)),
            ),
            [bgPlatformState.r.balances]: Object.fromEntries(
              Object.entries(h).filter(([e]) => !g.has(e)),
            ),
          });
        });
      },
    });
  },
};

export function configureAccountServiceDependencies({
  removeAccounts,
  tasks,
  sites,
  proxies,
  learning,
}) {
  bgAccountsState.store.removeAccounts = removeAccounts;
  accountTasks = tasks;
  accountSites = sites;
  accountProxies = proxies;
  accountLearning = learning;
}

function prepareStoredAccounts(storedAccounts) {
  const normalizedAccounts = storedAccounts.map((account) => {
    if (!Object.prototype.hasOwnProperty.call(account, `checkinMethod`)) return account;
    const { checkinMethod, ...normalizedAccount } = account;
    return normalizedAccount;
  });
  const identityAccounts = new Map();
  for (const account of normalizedAccounts) {
    const userId = account.identity?.userId?.trim();
    if (!userId) continue;
    const identityKey = `${account.siteId}\u0000${userId}`;
    const accountIds = identityAccounts.get(identityKey) ?? [];
    accountIds.push(account.id);
    identityAccounts.set(identityKey, accountIds);
  }
  const duplicateIdentityIds = new Set(
    [...identityAccounts.values()].filter((accountIds) => accountIds.length > 1).flat(),
  );
  const accounts = duplicateIdentityIds.size
    ? normalizedAccounts.map((account) =>
        duplicateIdentityIds.has(account.id)
          ? {
              ...account,
              identity: account.identity?.session ? { session: account.identity.session } : void 0,
            }
          : account,
      )
    : normalizedAccounts;
  return {
    accounts,
    duplicateIdentityIds,
    accountsChanged:
      storedAccounts.length !== accounts.length ||
      storedAccounts.some((account, index) => account !== accounts[index]),
  };
}

export const accountService = Object.freeze({
  prepareStoredAccounts,
  isPrivateHost: isPrivateHost,
  decodeCbor: decodeCbor,
  resolveLoginPolicy: resolveLoginPolicy,
  loginRequirements,
  canUseCheckinIdentity,
  describeLoginPolicy: describeLoginPolicy,
  parseIdentityResponse: parseAccountIdentity,
  readVisibleIdentity: readVisibleIdentity,
  matchVisibleAccount: matchVisibleAccount,
  compareIdentity: compareIdentity,
  normalizeAccount: normalizeAccount,
  getSessionCaptureRules: () => bgAccountsState.Ui,
  list: () => bgPlatformState.t.get(bgPlatformState.r.accounts, []),
  add: (...args) => bgAccountsState.store.addAccount(...args),
  addMany: (...args) => bgAccountsState.store.addAccounts(...args),
  update: (...args) => bgAccountsState.store.updateAccount(...args),
  remove: (accountId) => bgAccountsState.store.removeAccounts([accountId]),
  removeMany: (accountIds) => bgAccountsState.store.removeAccounts([...accountIds]),
  saveSession: (...args) => bgAccountsState.store.saveAccountSession(...args),
  saveIdentity: (...args) => bgAccountsState.store.saveAccountIdentity(...args),
  handleMessage: handleAccountsMessage,
  handleMutation: handleAccountsMutation,
});
