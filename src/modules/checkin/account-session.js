import {
  SiteIdentityResolver,
  compareAccountIdentity,
  findIdentityMatch,
  identitiesEqual,
  identitySourceLabel,
  isIdentitySessionRejected,
  parseIdentityResponse,
  readIdentitySource,
  readVisibleAccountIdentity,
} from '../../shared/account-identity.js';
import { withSiteIdentityRecipe } from '../../shared/site-login-recipes.js';

export function registerAccountSession(__contentScope, operations, sessionEvidence) {
  let identityResolver;

  function shuffleClaimText() {
    let characters = [...__contentScope.Sr];
    for (let index = characters.length - 1; index > 0; --index) {
      let swapIndex = Math.floor(Math.random() * (index + 1));
      [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
    }
    return characters.slice(0, __contentScope.Cr).join(``);
  }

  function resolveClaimText(previousTexts, count) {
    if (count > __contentScope.Cr) return { text: (0, __contentScope.Tr)(), exhausted: true };
    let usedTexts = new Set((previousTexts ?? []).map((value) => value.trim())),
      text = ``;
    for (let attempt = 0; attempt < __contentScope.wr; attempt += 1)
      if (((text = (0, __contentScope.Tr)()), !usedTexts.has(text)))
        return { text, exhausted: false };
    return { text: text || (0, __contentScope.Tr)(), exhausted: true };
  }

  function getSiteOrigin(site) {
    let loginUrl = (0, __contentScope.Or)(site.loginUrl);
    return loginUrl ? new URL(loginUrl).origin : null;
  }

  function normalizeSiteUrl(address) {
    try {
      let url = new URL(address.trim());
      return (0, __contentScope.kr)(url) ? url.href : null;
    } catch {
      return null;
    }
  }

  function isSupportedSiteUrl(url) {
    let local =
      url.hostname === `localhost` || url.hostname === `127.0.0.1` || url.hostname === `[::1]`;
    return url.protocol === `https:` || (url.protocol === `http:` && local);
  }

  function isSameSiteAddress(site, address) {
    if (!address) return true;
    let origin = (0, __contentScope.Dr)(site);
    if (!origin) return false;
    try {
      return new URL(address, site.loginUrl).origin === origin;
    } catch {
      return false;
    }
  }

  function readStorageType(storageType) {
    return storageType === `localStorage` || storageType === `sessionStorage`
      ? storageType
      : void 0;
  }

  function trimLoginValue(value) {
    return typeof value == `string` && value.trim() ? value.trim() : void 0;
  }

  function getSiteIdentitySource(site) {
    return readIdentitySource(withSiteIdentityRecipe(site));
  }

  function isIdentityEndpoint(site, endpoint) {
    if (!endpoint) return false;
    let origin = (0, __contentScope.Dr)(site);
    if (!origin) return false;
    let url, siteHost;
    try {
      ((url = new URL(endpoint)), (siteHost = new URL(origin).hostname.toLowerCase()));
    } catch {
      return false;
    }
    if (url.protocol !== `https:`) return false;
    let endpointHost = url.hostname.toLowerCase();
    return endpointHost.includes(`.`)
      ? endpointHost === siteHost ||
          endpointHost.endsWith(`.${siteHost}`) ||
          siteHost.endsWith(`.${endpointHost}`)
      : false;
  }

  function isGithubLoginUrl(address) {
    if (!address) return false;
    try {
      let url = new URL(address);
      return (
        url.protocol === `https:` && url.hostname === `github.com` && url.pathname === `/login`
      );
    } catch {
      return false;
    }
  }

  function isGithubLogoutUrl(address) {
    if (!address) return false;
    try {
      let url = new URL(address);
      return (
        url.protocol === `https:` && url.hostname === `github.com` && url.pathname === `/logout`
      );
    } catch {
      return false;
    }
  }

  function isGithubLoginOrHome(address) {
    if (!address) return false;
    try {
      let url = new URL(address);
      return (
        url.protocol === `https:` &&
        url.hostname === `github.com` &&
        (url.pathname === `/login` || url.pathname === `/`)
      );
    } catch {
      return false;
    }
  }

  function isGithubAuthorizationUrl(address) {
    if (!address) return false;
    try {
      let url = new URL(address);
      return (
        url.protocol === `https:` &&
        url.hostname === `github.com` &&
        url.pathname.startsWith(`/login/oauth/authorize`)
      );
    } catch {
      return false;
    }
  }

  function isGithubSessionUrl(address) {
    if (!address) return false;
    try {
      let url = new URL(address);
      return url.protocol !== `https:` || url.hostname !== `github.com`
        ? false
        : url.pathname === `/login` ||
            url.pathname === `/logout` ||
            url.pathname.startsWith(`/login/`) ||
            url.pathname.startsWith(`/sessions/`) ||
            url.pathname.startsWith(`/account_verifications/`);
    } catch {
      return false;
    }
  }

  function buildUserHeaders(userId) {
    if (userId == null || userId === ``) return {};
    let value = String(userId),
      headers = {};
    for (let header of __contentScope.Br) headers[header] = value;
    return headers;
  }

  function getQuotaPerUnit({ quotaPerUnit, family }) {
    return quotaPerUnit && quotaPerUnit > 0
      ? quotaPerUnit
      : family === `new-api`
        ? __contentScope.Hr
        : 1;
  }

  function convertQuota(quota, settings) {
    return quota / (0, __contentScope.Ur)(settings);
  }

  function formatAmount(amount) {
    return amount
      .toFixed(2)
      .replace(/\.00$/, ``)
      .replace(/(\.\d)0$/, `$1`);
  }

  function formatQuota(quota, settings, currency = `$`) {
    return currency === `积分`
      ? `积分 ${(0, __contentScope.Gr)(quota)}`
      : `${currency}${(0, __contentScope.Wr)(quota, settings).toFixed(4)}`;
  }

  function formatReward(amount, settings, currency = `$`) {
    return currency === `积分`
      ? `${(0, __contentScope.Gr)(amount)} 积分`
      : (0, __contentScope.Kr)(amount, settings, currency);
  }

  function isAdapterFamily(family) {
    return typeof family == `string` && Object.values(__contentScope.s).includes(family);
  }

  function resolveSiteFamily(siteType) {
    return siteType === __contentScope.o.SUB2API
      ? __contentScope.s.SUB2API
      : siteType === __contentScope.o.VO_API_V2
        ? __contentScope.s.VO_API_V2
        : siteType && __contentScope.Yr.has(siteType)
          ? __contentScope.s.NEW_API
          : __contentScope.s.UNSUPPORTED;
  }

  function normalizeSitePath(path) {
    let trimmed = path?.trim();
    if (trimmed) return trimmed.startsWith(`/`) ? trimmed : `/${trimmed}`;
  }

  function getSiteAdapter(site) {
    let adapter = site.adapter,
      family = (0, __contentScope.Xr)(adapter?.family)
        ? adapter.family
        : (0, __contentScope.Zr)(adapter?.siteType),
      checkinPath =
        adapter && Object.prototype.hasOwnProperty.call(adapter, `checkinPath`)
          ? (0, __contentScope.Qr)(adapter?.checkinPath)
          : __contentScope.Jr[family].checkinPath,
      pathPatterns = (adapter?.checkin?.pathPatterns ?? [])
        .map((e) => (0, __contentScope.Qr)(e.replace(/\*$/, ``)))
        .filter((e) => !!e),
      titleWords = (adapter?.checkin?.titleWords ?? []).map((e) => e.trim()).filter(Boolean);
    return {
      family,
      ...(adapter?.siteType ? { siteType: adapter.siteType } : {}),
      ...(checkinPath ? { checkinPath } : {}),
      checkinPathPatterns: pathPatterns,
      checkinTitleWords: titleWords,
    };
  }

  function getCheckinPath(site) {
    return (0, __contentScope.$r)(site).checkinPath;
  }

  function matchesCheckinPage(site, pathname, title = ``) {
    let adapter = (0, __contentScope.$r)(site),
      patterns = [
        ...(adapter.checkinPath ? [adapter.checkinPath] : []),
        ...adapter.checkinPathPatterns,
      ];
    for (let pattern of patterns) {
      let currentPath = (0, __contentScope.Qr)(pathname)?.replace(/\/+$/, ``) || `/`,
        expectedPath = pattern.replace(/\/+$/, ``) || `/`;
      if (currentPath === expectedPath || currentPath.startsWith(`${expectedPath}/`)) return true;
    }
    let titleWords = adapter.checkinTitleWords.length
        ? adapter.checkinTitleWords
        : [`每日签到`, `daily check-in`],
      normalizedTitle = title.toLocaleLowerCase();
    return titleWords.some((e) => normalizedTitle.includes(e.toLocaleLowerCase()));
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
    return (0, __contentScope.W)(e, r)
      ? {
          url: r,
          method: `POST`,
          ...(t.tokenPath?.length ? { tokenPath: t.tokenPath } : {}),
          header: t.header?.trim() || `Authorization`,
          prefix: t.prefix ?? `Bearer `,
        }
      : null;
  }

  function readTokenFromResponse(e, t) {
    let n = t?.length ? [t] : __contentScope.ci;
    for (let t of n) {
      let n = e;
      for (let e of t) {
        if (typeof n != `object` || !n) {
          n = void 0;
          break;
        }
        n = n[e];
      }
      if (typeof n == `string` && n.trim().length > 20) return n.trim();
    }
    return null;
  }

  async function getRequestHeaders(site, logs) {
    let bootstrap = (0, __contentScope.si)(site);
    if (!bootstrap) return {};
    let cacheKey = `${site.id}|${bootstrap.url}`,
      cached = __contentScope.ai.get(cacheKey);
    if (cached) {
      let e = Object.keys(cached.headers).length ? __contentScope.ni : __contentScope.ri;
      if (Date.now() - cached.at < e) return { ...cached.headers };
    }
    let pending = __contentScope.oi.get(cacheKey);
    if (pending) return pending;
    let request = (0, __contentScope.fi)(bootstrap, logs)
      .then((e) => (__contentScope.ai.set(cacheKey, { headers: e, at: Date.now() }), e))
      .finally(() => {
        __contentScope.oi.delete(cacheKey);
      });
    return (__contentScope.oi.set(cacheKey, request), request);
  }

  function resetSessionEvidence() {
    (__contentScope.ai.clear(),
      __contentScope.oi.clear(),
      __contentScope.identityProbeHints.clear());
    sessionEvidence?.reset();
  }

  async function fetchBootstrapToken(e, t) {
    let n = new AbortController(),
      r = setTimeout(() => n.abort(), __contentScope.ii),
      i = (e) => (t?.push(`令牌引导未取到令牌（${e}），接口按原有凭据继续读`), {});
    try {
      let t = await fetch(e.url, {
        method: e.method,
        credentials: `include`,
        headers: { Accept: `application/json` },
        redirect: `error`,
        signal: n.signal,
      });
      if (!t.ok) return i(`HTTP ${t.status}`);
      if (!(t.headers.get(`content-type`)?.toLowerCase() ?? ``).includes(`json`))
        return i(`响应不是 JSON`);
      let r = (0, __contentScope.li)(await t.json().catch(() => null), e.tokenPath);
      return r ? { [e.header]: `${e.prefix}${r}` } : i(`响应里没有可用的 access_token`);
    } catch (e) {
      return i(e instanceof Error && e.name === `AbortError` ? `请求超时` : `请求失败`);
    } finally {
      clearTimeout(r);
    }
  }

  function failCborDecode(e) {
    throw Error(`CBOR 解码失败: ${e}`);
  }

  function decodeHalfFloat(bits) {
    let sign = bits & 32768 ? -1 : 1,
      exponent = (bits >> 10) & 31,
      fraction = bits & 1023;
    return exponent === 0
      ? sign * fraction * 2 ** -24
      : exponent === 31
        ? fraction
          ? NaN
          : sign * (1 / 0)
        : sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
  }

  function decodeCbor(e, t) {
    (e instanceof Uint8Array || (0, __contentScope.G)(`输入必须是 Uint8Array`),
      e.byteLength === 0 && (0, __contentScope.G)(`数据为空`));
    let n = { ...__contentScope.pi, ...t };
    e.byteLength > n.maxInputBytes && (0, __contentScope.G)(`超出输入长度上限`);
    let r = new __contentScope.hi(e, n),
      i = r.readItem(0);
    return (r.done() || (0, __contentScope.G)(`数据尾部有多余字节`), i);
  }

  function xi(source) {
    return identitySourceLabel(source);
  }

  function readIdentityResponse(response, fields) {
    return parseIdentityResponse(response, fields);
  }

  function readLocalUser() {
    try {
      let e = localStorage.getItem(`user`);
      if (!e) return;
      return (0, __contentScope.Si)(JSON.parse(e))?.userId;
    } catch {}
  }

  function readStoredValue(e, t) {
    let n = t ? [t] : [`localStorage`, `sessionStorage`];

    if (!t && e === `auth-token` && location.origin === `https://orevx.ai`)
      for (const areaName of n)
        try {
          const area = areaName === `localStorage` ? localStorage : sessionStorage,
            token = area.getItem(`auth-token`)?.trim(),
            sessionId = area.getItem(`auth-session-id`)?.trim(),
            storedUser = JSON.parse(area.getItem(`auth-user`) ?? `null`);
          if (token && sessionId && Number.isSafeInteger(storedUser?.id) && storedUser.id > 0)
            return token;
        } catch {}
    for (let t of n)
      try {
        let n = (
          t === `localStorage`
            ? typeof localStorage > `u`
              ? void 0
              : localStorage
            : typeof sessionStorage > `u`
              ? void 0
              : sessionStorage
        )
          ?.getItem(e)
          ?.trim();
        if (n) return n;
      } catch {}
  }

  function readStoredIdentity(e, t) {
    let n = (0, __contentScope.Ti)(e, t);
    if (!n) return null;
    try {
      let e = (0, __contentScope.Si)(JSON.parse(n));
      return e ? { ...e, source: `storage` } : null;
    } catch {
      return null;
    }
  }

  async function requestAccountProfile(e, t, n, options = {}) {
    if (
      !t.endpoint ||
      !t.tokenKey ||
      location.origin !== (0, __contentScope.Dr)(e) ||
      !(0, __contentScope.Nr)(e, t.endpoint)
    )
      return null;
    const url = new URL(t.endpoint),
      trace = (detail) =>
        options.diagnostics?.push(`身份接口 ${url.origin}${url.pathname}（本站 Token）：${detail}`);
    let r = n ?? (0, __contentScope.Ti)(t.tokenKey, t.tokenStorageType);
    if (!r) return (trace(`当前页面没有可用的会话 Token（存储键 ${t.tokenKey}）`), null);
    let i = { Accept: `application/cbor, application/json` };
    i[t.tokenHeader ?? `Authorization`] = `${t.tokenPrefix ?? `Bearer `}${r}`;
    let a = new AbortController(),
      o = setTimeout(
        () => a.abort(),
        Math.min(__contentScope.yi, Math.max(1, options.timeoutMs ?? __contentScope.yi)),
      );
    try {
      let e = await fetch(t.endpoint, {
        method: `GET`,
        credentials: `omit`,
        headers: i,
        cache: `no-store`,
        redirect: `error`,
        signal: a.signal,
      });
      let n = e.headers.get(`content-type`)?.toLowerCase() ?? ``;
      const structuredResponse = n.includes(`json`) || n.includes(`cbor`);
      if (!e.ok) {
        trace(`HTTP ${e.status}`);
        return e.status === 401 || (e.status === 403 && structuredResponse)
          ? { sessionRejected: true }
          : null;
      }
      if (e.redirected || (e.url && new URL(e.url).href !== url.href))
        return (trace(`响应发生跳转，未采用身份`), null);
      if (structuredResponse) {
        const body = n.includes(`cbor`)
          ? (0, __contentScope._i)(new Uint8Array(await e.arrayBuffer()))
          : await e.json().catch(() => null);
        if (body == null) return (trace(`JSON / CBOR 用户资料解析失败`), null);
        if (isIdentitySessionRejected(body))
          return (trace(`响应明确拒绝当前会话`), { sessionRejected: true });
        return { body };
      }
      trace(
        n.includes(`html`)
          ? `返回 HTML 页面，可能是访问验证或登录页`
          : `响应不是 JSON / CBOR 用户资料`,
      );
      return null;
    } catch (error) {
      trace(error?.name === `AbortError` ? `请求超时` : `请求失败或被站点访问校验拦截`);
      return null;
    } finally {
      clearTimeout(o);
    }
  }

  async function readApiIdentity(e, t, n, options = {}) {
    let r = await (0, __contentScope.Di)(e, t, n, options);
    if (!r || r.sessionRejected) return r;
    let i = (0, __contentScope.Si)(r.body, t.responseFields);
    const url = new URL(t.endpoint),
      endpoint = `${url.origin}${url.pathname}`;
    if (!i)
      options.diagnostics?.push(`身份接口 ${endpoint}（本站 Token）：未返回有效的当前用户字段`);
    return i ? { ...i, source: `api`, endpoint } : null;
  }

  function readPageIdentity(site) {
    return readVisibleAccountIdentity(
      document,
      location,
      site ? readIdentitySource(site) : undefined,
    );
  }

  async function resolveSiteIdentity(site, token, options = {}) {
    identityResolver ??= new SiteIdentityResolver({
      readObserved: sessionEvidence
        ? (selected, options) => sessionEvidence.read(selected, options)
        : undefined,
      getFamily: (selected) => (0, __contentScope.$r)(selected).family,
      readStorage: (key, type) => (0, __contentScope.Ti)(key, type),
      readPage: (selected) => (0, __contentScope.Bi)(selected),
      userIdHeaders: (hint) => (0, __contentScope.Vr)(hint),
      bootstrapHeaders: (selected) => (0, __contentScope.ui)(selected),
      readExternal: (selected, source, explicitToken, readOptions) =>
        (0, __contentScope.Oi)(selected, source, explicitToken, readOptions),
      transportHints: __contentScope.identityProbeHints,
    });

    const deadline = Date.now() + (options.timeoutMs ?? 4000),
      reader = Object.create(identityResolver);
    reader.readExternal = (selected, source, explicitToken) =>
      (0, __contentScope.Oi)(selected, source, explicitToken, {
        timeoutMs: Math.max(1, deadline - Date.now()),
        diagnostics: options.diagnostics,
      });
    return reader.read(withSiteIdentityRecipe(site), token, options);
  }

  function Ji(first, second) {
    return identitiesEqual(first, second);
  }

  function Yi(identity, username) {
    return findIdentityMatch(identity, username)?.value ?? null;
  }

  function Xi(identity, username, aliases, expectedIdentity) {
    return findIdentityMatch(identity, username, aliases, expectedIdentity);
  }

  function Zi(identity, username, userId, options) {
    return compareAccountIdentity(identity, username, userId, options);
  }

  function Qi(site, logs) {
    let patterns = [/token/i, /auth/i, /session/i, /user/i, /login/i],
      keys = site.checkin?.logoutStorageKeys ?? [],
      removedCount = 0;
    for (let e of [localStorage, sessionStorage]) {
      let t = [];
      for (let n = 0; n < e.length; n += 1) {
        let r = e.key(n);
        r && t.push(r);
      }
      for (let a of t)
        (keys.includes(a) || patterns.some((e) => e.test(a))) &&
          (e.removeItem(a), (removedCount += 1));
    }
    return (removedCount && logs.push(`已清除 ${removedCount} 项本地登录态`), removedCount);
  }

  async function $i(site, logs, options) {
    (0, __contentScope.di)();
    let r = (0, __contentScope.Qi)(site, logs),
      i = site.logoutApiUrl ?? site.checkin?.logoutApiUrl,
      a = false;
    if (i && !options) {
      let n = new URL(i, location.origin).href;
      if ((0, __contentScope.W)(site, n)) {
        for (let e of [`POST`, `GET`]) {
          let r = new AbortController(),
            i = setTimeout(() => r.abort(), __contentScope.bi);
          try {
            if (
              (
                await fetch(n, {
                  method: e,
                  credentials: `include`,
                  headers: { Accept: `application/json` },
                  signal: r.signal,
                })
              ).ok
            ) {
              ((a = true),
                logs.push(`已调用站点退出接口(${e} ${new URL(n).pathname})，服务端会话已失效`));
              break;
            }
          } catch {
          } finally {
            clearTimeout(i);
          }
        }
        a || logs.push(`退出接口无响应(${new URL(n).pathname})，改用重载登录页的方式切换账号`);
      } else logs.push(`配置的退出接口不在本站，已忽略`);
    }
    let o,
      s = false;
    if (options)
      try {
        ((o = await options()),
          o.failed > 0 || o.removed < o.matched
            ? ((s = true),
              logs.push(
                `本站浏览器 Cookie 清理后仍残留 ${o.failed || o.matched - o.removed} 项（清理前发现 ${o.matched} 项）`,
              ))
            : o.removed > 0
              ? logs.push(`已清除本站浏览器 Cookie ${o.removed} 项（含 HttpOnly）`)
              : logs.push(`已确认本站浏览器没有残留 Cookie`));
      } catch (e) {
        ((s = true),
          logs.push(`清除本站浏览器 Cookie 失败: ${e instanceof Error ? e.message : String(e)}`));
      }
    return {
      clearedKeys: r,
      serverLogout: a,
      ...(o ? { browserCookies: o } : {}),
      cookieMayRemain: options ? s || !o : !a,
    };
  }

  function applyTokenLogin(site, token, logs) {
    let config = site.tokenConfig;
    if (!config) return (logs.push(`站点未配置 Token 认证参数（tokenConfig）`), false);
    let storage = config.storageType === `sessionStorage` ? sessionStorage : localStorage;
    try {
      storage.setItem(config.storageKey, token);
      let e = config.storageType === `sessionStorage` ? `sessionStorage` : `localStorage`;
      return (logs.push(`已注入 Token 到 ${e}.${config.storageKey}`), true);
    } catch (e) {
      return (logs.push(`Token 注入失败: ${e instanceof Error ? e.message : String(e)}`), false);
    }
  }

  function buildSessionHeaders(e) {
    let t = { Accept: `application/json` },
      n;
    try {
      let e = localStorage.getItem(`user`);
      if (e) {
        let t = JSON.parse(e);
        typeof t?.id == `number` && Number.isFinite(t.id)
          ? (n = String(t.id))
          : typeof t?.id == `string` && t.id.trim() && (n = t.id.trim());
      }
    } catch {}
    Object.assign(t, (0, __contentScope.Vr)(n ?? e));
    for (let e of [`auth_token`, `access_token`, `token`]) {
      let n = localStorage.getItem(e)?.trim();
      if (n && n.length > 20 && !n.startsWith(`{`)) {
        t.Authorization = `Bearer ${n}`;
        break;
      }
    }
    return t;
  }
  Object.assign(operations, {
    Tr: shuffleClaimText,
    Er: resolveClaimText,
    Dr: getSiteOrigin,
    Or: normalizeSiteUrl,
    kr: isSupportedSiteUrl,
    W: isSameSiteAddress,
    Ar: readStorageType,
    jr: trimLoginValue,
    Mr: getSiteIdentitySource,
    Nr: isIdentityEndpoint,
    Pr: isGithubLoginUrl,
    Fr: isGithubLogoutUrl,
    Ir: isGithubLoginOrHome,
    Lr: isGithubAuthorizationUrl,
    Rr: isGithubSessionUrl,
    Vr: buildUserHeaders,
    Ur: getQuotaPerUnit,
    Wr: convertQuota,
    Gr: formatAmount,
    Kr: formatQuota,
    qr: formatReward,
    Xr: isAdapterFamily,
    Zr: resolveSiteFamily,
    Qr: normalizeSitePath,
    $r: getSiteAdapter,
    ei: getCheckinPath,
    ti: matchesCheckinPage,
    si: getTokenBootstrap,
    li: readTokenFromResponse,
    ui: getRequestHeaders,
    di: resetSessionEvidence,
    fi: fetchBootstrapToken,
    G: failCborDecode,
    gi: decodeHalfFloat,
    _i: decodeCbor,
    xi,
    Si: readIdentityResponse,
    Ci: readLocalUser,
    Ti: readStoredValue,
    Ei: readStoredIdentity,
    Di: requestAccountProfile,
    Oi: readApiIdentity,
    Bi: readPageIdentity,
    qi: resolveSiteIdentity,
    Ji,
    Yi,
    Xi,
    Zi,
    Qi,
    $i,
    ea: applyTokenLogin,
    ta: buildSessionHeaders,
  });
}
