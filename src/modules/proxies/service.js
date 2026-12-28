import { withRustU32 } from '../../shared/rust-buffer.js';
import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState, isExtensionPage } from '../../shared/background-platform.js';

const bgProxiesState = { store: {} };

let proxyAccounts;
let proxySites;
let proxyLearning;
let proxyTasks;
let proxyRecords;

export function configureProxyServiceDependencies({ accounts, sites, learning, tasks, records }) {
  proxyAccounts = accounts;
  proxySites = sites;
  proxyLearning = learning;
  proxyTasks = tasks;
  proxyRecords = records;
}

function isLocalProxyHost(hostname) {
  let normalizedHostname = hostname.trim().toLowerCase();
  return (
    normalizedHostname === `localhost` ||
    normalizedHostname === `127.0.0.1` ||
    normalizedHostname === `::1` ||
    normalizedHostname === `[::1]`
  );
}

function normalizeProxyScheme(proxy) {
  let normalizedScheme = String(proxy.scheme).trim().toLowerCase(),
    scheme =
      normalizedScheme === `socks`
        ? `socks5`
        : normalizedScheme === `mixed`
          ? `http`
          : normalizedScheme === `https` ||
              normalizedScheme === `socks4` ||
              normalizedScheme === `socks5`
            ? normalizedScheme
            : `http`;
  return scheme === `https` && isLocalProxyHost(proxy.host) ? `http` : scheme;
}

function normalizeEndpoint(proxy) {
  let scheme = normalizeProxyScheme(proxy),
    host = String(proxy.host)
      .trim()
      .replace(/^\[|\]$/g, ``),
    port = Number(proxy.port);
  return scheme === proxy.scheme && host === proxy.host && port === proxy.port
    ? proxy
    : { ...proxy, scheme, host, port };
}

async function applyProxy(proxy) {
  if (proxySites.isNameOnlyProxy(proxy)) throw Error(bgProxiesState.be);
  let normalizedProxy = normalizeEndpoint(proxy);
  if (
    !normalizedProxy.host ||
    !Number.isInteger(normalizedProxy.port) ||
    normalizedProxy.port < 1 ||
    normalizedProxy.port > 65535
  )
    throw Error(`代理地址不完整，请重新导入或填写正确的主机和端口`);
  let proxyAddress = {
    scheme: normalizedProxy.scheme,
    host: normalizedProxy.host,
    port: normalizedProxy.port,
  };
  (await chrome.proxy.settings.set({
    value: {
      mode: `fixed_servers`,
      rules: { singleProxy: proxyAddress, bypassList: [`localhost`, `127.0.0.1`, `<local>`] },
    },
    scope: `regular`,
  }),
    await verifyAppliedProxy(proxyAddress));
  let username = proxy.username ?? ``,
    password = proxy.password ?? ``;
  username || password
    ? ((bgProxiesState.ve = { username, password }), registerProxyAuthenticationListener())
    : (bgProxiesState.ve = null);
}

async function verifyAppliedProxy(expectedProxy) {
  let browserProxySettings = await chrome.proxy.settings.get({ incognito: !1 }).catch(() => null);
  if (!browserProxySettings) throw Error(`无法读取浏览器代理设置，代理未生效`);
  let controlLevel = browserProxySettings.levelOfControl;
  if (controlLevel !== `controlled_by_this_extension`)
    throw Error(
      controlLevel === `controlled_by_other_extensions`
        ? `浏览器代理设置被其他扩展占用，本扩展改不动。请先停用那个扩展（常见的是 SwitchyOmega、各类加速器插件）`
        : controlLevel === `not_controllable`
          ? `浏览器代理设置被系统策略锁定，扩展无权修改`
          : `浏览器代理设置未被本扩展接管（${controlLevel}），代理未生效`,
    );
  let actualProxy = browserProxySettings.value?.rules?.singleProxy;
  if (
    !actualProxy ||
    actualProxy.host !== expectedProxy.host ||
    actualProxy.port !== expectedProxy.port
  )
    throw Error(
      `代理设置回读不一致：期望 ${expectedProxy.host}:${expectedProxy.port}，实际 ${actualProxy ? `${actualProxy.host}:${actualProxy.port}` : `空`}`,
    );
}

async function clearProxy() {
  ((bgProxiesState.ve = null), await chrome.proxy.settings.clear({ scope: `regular` }));
}

async function getControlledProxy() {
  let browserProxySettings = await chrome.proxy.settings.get({ incognito: !1 }).catch(() => null);
  if (
    !browserProxySettings ||
    browserProxySettings.levelOfControl !== `controlled_by_this_extension`
  )
    return null;
  let activeProxy = browserProxySettings.value?.rules?.singleProxy;
  return !activeProxy?.host || !Number.isInteger(activeProxy.port)
    ? null
    : { host: String(activeProxy.host), port: Number(activeProxy.port) };
}

function describeMissingLocalListener(host, port) {
  return `本机 ${host}:${port} 上没有程序在监听 —— 内核（Clash Verge / mihomo 等）没启动，或该节点的本地端口还没生效`;
}

function describeConnectionError(errorMessage, proxy) {
  return proxy && isLocalProxyHost(proxy.host)
    ? describeMissingLocalListener(proxy.host, proxy.port)
    : errorMessage;
}

function registerProxyAuthenticationListener() {
  bgProxiesState.ye ||
    ((bgProxiesState.ye = !0),
    chrome.webRequest.onAuthRequired.addListener(
      (e, t) => {
        !e.isProxy || !bgProxiesState.ve
          ? t?.({})
          : t?.({ authCredentials: { ...bgProxiesState.ve } });
      },
      { urls: [`<all_urls>`] },
      [`asyncBlocking`],
    ));
}

async function readPublicIpDetails() {
  for (let endpoint of bgProxiesState.Oe)
    try {
      let abortController = new AbortController(),
        timeoutId = setTimeout(() => abortController.abort(), 6e3),
        response = await fetch(endpoint.url, { signal: abortController.signal, cache: `no-store` });
      if ((clearTimeout(timeoutId), !response.ok)) continue;
      let responseData = await response.json(),
        ipAddress = responseData[endpoint.ip],
        countryName = responseData[endpoint.country];
      if (typeof ipAddress == `string` && ipAddress.trim())
        return {
          ip: ipAddress.trim(),
          ...(typeof countryName == `string` && countryName.trim()
            ? { country: countryName.trim() }
            : {}),
        };
    } catch {}
  return {};
}

async function probeLocalListener(host, port) {
  if (!isLocalProxyHost(host)) return;
  let abortController = new AbortController(),
    timedOut = !1,
    timeoutId = setTimeout(() => {
      ((timedOut = !0), abortController.abort());
    }, 2500);
  try {
    return (await fetch(`http://${host}:${port}/`, {
      signal: abortController.signal,
      cache: `no-store`,
      redirect: `manual`,
    }))
      ? `listening`
      : void 0;
  } catch {
    return timedOut ? void 0 : `closed`;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function testProxyConnection(
  proxy,
  testUrl = `https://www.gstatic.com/generate_204`,
  includeIpDetails = !1,
  timeoutMs = 12e3,
) {
  if (proxySites.isNameOnlyProxy(proxy)) return { ok: !1, ms: 0, message: bgProxiesState.be };
  let startedAt = Date.now(),
    normalizedProxy = normalizeEndpoint(proxy),
    proxyApplied = !1,
    timeoutId;
  try {
    (await applyProxy(proxy),
      (proxyApplied = !0),
      await new Promise((resolve) => setTimeout(resolve, 400)));
    let abortController = new AbortController();
    timeoutId = setTimeout(() => abortController.abort(), timeoutMs);
    let response = await fetch(testUrl, { signal: abortController.signal, cache: `no-store` });
    clearTimeout(timeoutId);
    let elapsedMs = Date.now() - startedAt,
      requestSucceeded =
        response.status === 204 || (response.status >= 200 && response.status < 400);
    if (!requestSucceeded)
      return { ok: requestSucceeded, ms: elapsedMs, message: `返回 ${response.status}` };
    let ipDetails = includeIpDetails ? await readPublicIpDetails() : {};
    return {
      ok: requestSucceeded,
      ms: elapsedMs,
      message: `${normalizedProxy.scheme === proxy.scheme ? `` : `本地代理已自动改用 http，`}${ipDetails.country ? `${ipDetails.country} · ` : ``}连通，${elapsedMs}ms`,
      ...ipDetails,
    };
  } catch (error) {
    let elapsedMs = Date.now() - startedAt,
      errorMessage = error instanceof Error ? error.message : String(error),
      timeoutSeconds = Math.max(1, Math.round(timeoutMs / 1e3));
    if (!proxyApplied) return { ok: !1, ms: elapsedMs, message: errorMessage };
    if (errorMessage.includes(`abort`))
      return { ok: !1, ms: elapsedMs, message: `超时（${timeoutSeconds}s）` };
    if (isLocalProxyHost(normalizedProxy.host)) {
      let listenerStatus = await probeLocalListener(normalizedProxy.host, normalizedProxy.port),
        listenerMessage =
          listenerStatus === `closed`
            ? `${normalizedProxy.host}:${normalizedProxy.port} 上没有任何程序在监听 —— Clash Verge 还没用上这份 listeners 配置(脚本没粘 / 粘错订阅 / 没重载)`
            : listenerStatus === `listening`
              ? `${normalizedProxy.host}:${normalizedProxy.port} 端口正常在监听,但流量出不去 —— 多半是当前激活的订阅与脚本里的节点名对不上,或该节点已失效`
              : `探测 ${normalizedProxy.host}:${normalizedProxy.port} 是否有程序监听时超时,无法判断是端口没生效还是节点连不通；请先在 Clash Verge 里确认该端口处于监听状态`;
      return {
        ok: !1,
        ms: elapsedMs,
        message: `无法通过本机代理 ${normalizedProxy.host}:${normalizedProxy.port} 连接测试地址。${listenerMessage}`,
        ...(listenerStatus ? { listenerProbe: listenerStatus } : {}),
      };
    }
    return { ok: !1, ms: elapsedMs, message: errorMessage };
  } finally {
    (timeoutId && clearTimeout(timeoutId), await clearProxy());
  }
}

function canRecoverLease(e) {
  return !!checkinRules().can_recover_proxy(
    e.activeTabId != null,
    e.activeTabId ?? 0,
    e.launchInFlight,
  );
}

const proxyLeaseActions = [`keep`, `refuse`, `acquire`, `replace`, `transfer`, `clear`];

async function hasOpenTab(tabId) {
  return chrome.tabs.get(tabId).then(
    () => true,
    () => false,
  );
}

function combineConnectionReasons(e, t) {
  return e ? `${e}；也可能是${t}` : t;
}

function describeNavigationError(e, t, n) {
  let r = e.replace(/^net::/, ``);
  if (r === `ERR_ABORTED`) return null;
  let i = t ? `扩展代理` : `Chrome/系统网络`,
    a = t && n && isLocalProxyHost(n.host) ? describeMissingLocalListener(n.host, n.port) : null;
  return r === `ERR_PROXY_CONNECTION_FAILED`
    ? (a ?? `${i}连接失败，请检查代理协议、主机和端口`)
    : r === `ERR_TUNNEL_CONNECTION_FAILED`
      ? (a ?? `${i}无法建立 HTTPS 隧道`)
      : r === `ERR_NAME_NOT_RESOLVED`
        ? combineConnectionReasons(a, `站点域名解析失败`)
        : r === `ERR_CONNECTION_TIMED_OUT` || r === `ERR_TIMED_OUT`
          ? combineConnectionReasons(a, `连接站点超时`)
          : r === `ERR_CONNECTION_REFUSED`
            ? (a ?? `站点或代理拒绝连接`)
            : r === `ERR_CONNECTION_CLOSED`
              ? (a ?? `${i}提前关闭了连接`)
              : r === `ERR_CONNECTION_RESET`
                ? combineConnectionReasons(a, `连接被站点或代理重置`)
                : r === `ERR_ADDRESS_UNREACHABLE` || r === `ERR_INTERNET_DISCONNECTED`
                  ? `${i}当前不可达`
                  : r.startsWith(`ERR_CERT_`)
                    ? `站点 TLS 证书错误（${r}）`
                    : null;
}

function planListenerEntries(
  names,
  startPort = bgProxiesState.Zt,
  reservedPorts = bgProxiesState.Xt,
  previousEntries = [],
) {
  const limit = bgProxiesState.$t;
  const start =
    Number.isInteger(startPort) && startPort > 0 && startPort <= limit
      ? startPort
      : bgProxiesState.Zt;
  const nodes = [...new Set(names.map((name) => String(name ?? '').trim()).filter(Boolean))];
  if (!nodes.length) return { entries: [], yaml: '', script: '', poolEntries: [], dropped: 0 };
  const previousByName = new Map();
  const previousPorts = [];
  for (const entry of previousEntries) {
    const name = String(entry?.nodeName ?? '').trim();
    const port = Number(entry?.port);
    if (!name || !Number.isInteger(port) || port < 1 || port > limit) continue;
    if (!previousByName.has(name)) previousByName.set(name, port);
    previousPorts.push(port);
  }
  const ports = withRustU32(
    [...reservedPorts, ...previousPorts, ...nodes.map((name) => previousByName.get(name) ?? 0)],
    (rules, pointer, length) => {
      rules.assign_listener_ports(
        pointer,
        length,
        reservedPorts.length,
        previousPorts.length,
        start,
        limit,
      );
      return new Uint32Array(rules.memory.buffer, pointer, length).slice(-nodes.length);
    },
  );
  const entries = nodes
    .flatMap((nodeName, index) => {
      const port = ports[index];
      return port ? [{ nodeName, port, listenerName: 'hub-' + port }] : [];
    })
    .sort((left, right) => left.port - right.port);
  return {
    entries,
    yaml: renderListenersYaml(entries),
    script: renderClashScript(entries),
    poolEntries: entries.map((entry) => ({
      name: entry.nodeName,
      scheme: 'http',
      host: bgProxiesState.Qt,
      port: entry.port,
    })),
    dropped: nodes.length - entries.length,
  };
}

function reconcileListenerNames(e, t) {
  let n = new Set();
  for (let t of e) {
    let e = String(t ?? ``).trim();
    e && n.add(e);
  }
  let r = [],
    i = [],
    a = new Set();
  for (let e of t) {
    let t = String(e?.nodeName ?? ``).trim(),
      o = Number(e?.port);
    t &&
      Number.isInteger(o) &&
      (a.has(t) ||
        (a.add(t), (n.has(t) ? r : i).push({ nodeName: t, port: o, listenerName: `hub-${o}` })));
  }
  let o = [];
  for (let e of n) a.has(e) || o.push(e);
  return { kept: r, addedNames: o, removed: i };
}

function renderListenersYaml(e) {
  if (!e.length) return ``;
  let t = [`listeners:`];
  for (let n of e)
    t.push(
      `  - name: ${n.listenerName}`,
      `    type: mixed`,
      `    port: ${n.port}`,
      `    listen: ${bgProxiesState.Qt}`,
      `    proxy: ${quoteYamlString(n.nodeName)}`,
    );
  return t.join(`
`);
}

function renderClashScript(e) {
  if (!e.length) return ``;
  let t = [
    `// 由「自助签到中转站」扩展生成 —— 一节点一本地端口，按名字锁定端口不漂移。`,
    `// 粘到 Clash Verge 对应订阅的「扩展配置 → Script」里；想完全回滚就清空这个文件再重载。`,
    `function main(config) {`,
    `  if (!config) return config;`,
    `  var map = {`,
  ];
  for (let n of e) t.push(`    ${quoteJavaScriptString(n.nodeName)}: ${n.port},`);
  return (
    t.push(
      `  };`,
      `  var listeners = [];`,
      `  for (var key in map) {`,
      `    if (!Object.prototype.hasOwnProperty.call(map, key)) continue;`,
      `    listeners.push({`,
      `      name: 'hub-' + map[key],`,
      `      type: 'mixed',`,
      `      port: map[key],`,
      `      listen: '127.0.0.1',`,
      `      proxy: key,`,
      `    });`,
      `  }`,
      `  config.listeners = listeners;`,
      `  return config;`,
      `}`,
    ),
    t.join(`
`)
  );
}

function quoteYamlString(e) {
  return `"${e
    .replace(/\\/g, `\\\\`)
    .replace(/"/g, `\\"`)
    .replace(/\t/g, `\\t`)
    .replace(/\n/g, `\\n`)
    .replace(/\r/g, `\\r`)
    .replace(bgProxiesState.on, (e) => {
      let t = e.charCodeAt(0);
      return t <= 255
        ? `\\x${t.toString(16).toUpperCase().padStart(2, `0`)}`
        : `\\u${t.toString(16).toUpperCase().padStart(4, `0`)}`;
    })}"`;
}

function readListenerPortMap(e, t) {
  let n = new Map(),
    r = Array.isArray(e)
      ? e
      : e && typeof e == `object` && Array.isArray(e.listeners)
        ? e.listeners
        : e && typeof e == `object` && e.listeners && typeof e.listeners == `object`
          ? Object.values(e.listeners)
          : [];
  for (let e of r) {
    if (!e || typeof e != `object`) continue;
    let r = e,
      i = typeof r.port == `number` ? r.port : Number(r.port),
      a =
        typeof r.proxy == `string` && r.proxy.trim()
          ? r.proxy.trim()
          : typeof r.name == `string` && r.name.trim()
            ? r.name.trim()
            : ``;
    Number.isInteger(i) && t.has(i) && a && n.set(i, a);
  }
  return n;
}

function readConfiguredListeners(e) {
  let t = [],
    n = new Set();
  for (let r of readListenerCollection(e)) {
    if (!isRecordObject(r)) continue;
    let e = normalizeListenerPort(r.port);
    if (e === null || n.has(e)) continue;
    let i = normalizeListenerName(r.name),
      a = normalizeListenerName(r.proxy);
    if (!i || !a) continue;
    let o = normalizeListenerType(r.type);
    bgProxiesState.pn.has(o) ||
      bgProxiesState.fn.has(a.toUpperCase()) ||
      (n.add(e), t.push({ listenerName: i, nodeName: a, port: e, listenerType: o }));
  }
  return t;
}

function readListenerCollection(e) {
  if (Array.isArray(e)) return e;
  if (!isRecordObject(e)) return [];
  let t = e.listeners;
  return Array.isArray(t) ? t : isRecordObject(t) ? Object.values(t) : [];
}

function normalizeListenerPort(e) {
  return !Number.isInteger(e) || e < bgProxiesState.ln || e > bgProxiesState.un ? null : e;
}

function normalizeListenerName(e) {
  if (typeof e != `string`) return ``;
  let t = e.trim();
  return !t || t.length > bgProxiesState.dn ? `` : t;
}

function normalizeListenerType(e) {
  return typeof e == `string`
    ? e
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, ``)
    : ``;
}

function isRecordObject(e) {
  return !!e && typeof e == `object` && !Array.isArray(e);
}

function quoteJavaScriptString(e) {
  return (
    `"` +
    e
      .replace(/\\/g, `\\\\`)
      .replace(/"/g, `\\"`)
      .replace(/'/g, `\\'`)
      .replace(/`/g, '\\`')
      .replace(/\t/g, `\\t`)
      .replace(/\n/g, `\\n`)
      .replace(/\r/g, `\\r`)
      .replace(bgProxiesState.on, ``) +
    `"`
  );
}

function isUtilityNodeName(e) {
  let t = e.trim().toLowerCase();
  return !t || bgProxiesState.Sn.some((e) => t.includes(e.toLowerCase()));
}

function parseProxyImport(e) {
  let t = e.trim();
  if (!t) return { nodes: [], skipped: [], duplicates: 0, unsupportedNames: [], format: `unknown` };
  if (isClashYaml(t)) return deduplicateProxyNodes(parseClashProxyList(t), `clash-yaml`);
  let n = decodeBase64ProxyText(t);
  if (n !== null) return deduplicateProxyNodes(parseUriList(n), `base64`);
  let r = parseUriList(t);
  return deduplicateProxyNodes(
    r,
    r.nodes.length > 0 || r.skips.length > 0 ? `uri-list` : `unknown`,
  );
}

function deduplicateProxyNodes(e, t) {
  let n = new Set(),
    r = [],
    i = 0;
  for (let t of e.nodes) {
    let e = `${t.scheme}://${t.host.toLowerCase()}:${t.port}`;
    n.has(e) ? (i += 1) : (n.add(e), r.push(t));
  }
  let a = new Map(),
    o = [],
    s = new Set();
  for (let t of e.skips) {
    let e = `${t.reason}:${t.scheme ?? ``}`,
      n = a.get(e);
    (n
      ? (n.count += 1)
      : a.set(e, { reason: t.reason, ...(t.scheme ? { scheme: t.scheme } : {}), count: 1 }),
      t.reason === `unsupported-scheme` &&
        t.name &&
        !s.has(t.name) &&
        !isUtilityNodeName(t.name) &&
        (s.add(t.name), o.push(t.name)));
  }
  return {
    nodes: r,
    skipped: [...a.values()].sort(
      (e, t) => t.count - e.count || (e.scheme ?? ``).localeCompare(t.scheme ?? ``),
    ),
    duplicates: i,
    unsupportedNames: o,
    format: t,
  };
}

function decodeBase64ProxyText(e) {
  let t = e.replace(/\s+/g, ``);
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(t)) return null;
  try {
    let e = t.replace(/-/g, `+`).replace(/_/g, `/`),
      n = e.padEnd(Math.ceil(e.length / 4) * 4, `=`),
      r = decodeUtf8(atob(n));
    return r.includes(`://`) ? r : null;
  } catch {
    return null;
  }
}

function decodeUtf8(e) {
  let t = Uint8Array.from(e, (e) => e.charCodeAt(0));
  return new TextDecoder().decode(t);
}

function parseUriList(e) {
  let t = { nodes: [], skips: [] };
  for (let n of e.split(/\r?\n/)) {
    let e = n.trim().replace(/^[-*]\s+/, ``);
    if (!e || e.startsWith(`#`)) continue;
    let r = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(e);
    if (!r) {
      let n = parseHostPortLine(e);
      n && t.nodes.push(n);
      continue;
    }
    let i = r[1].toLowerCase(),
      a = bgProxiesState.wn[i];
    if (!a || !bgProxiesState.xn.has(a)) {
      let e = readUnsupportedProxyName(i, r[2]);
      t.skips.push({ reason: `unsupported-scheme`, scheme: i, ...(e ? { name: e } : {}) });
      continue;
    }
    let o = parseProxyUri(a, r[2]);
    o ? t.nodes.push(o) : t.skips.push({ reason: `malformed`, scheme: i });
  }
  return t;
}

function parseHostPortLine(e) {
  let t = /^(?:(https?|socks4|socks5|socks)\s+)?(\[[^\]]+\]|[^\s:@]+)(?::|\s+)(\d{1,5})$/i.exec(e);
  if (!t) return null;
  let n = bgProxiesState.wn[(t[1] ?? `http`).toLowerCase()],
    r = t[2],
    i = Number(t[3]);
  return !n || !r || !Number.isInteger(i) || i < 1 || i > 65535
    ? null
    : {
        name: `${r.replace(/^\[|\]$/g, ``)}:${i}`,
        scheme: normalizeProxyScheme({ scheme: n, host: r }),
        host: r.replace(/^\[|\]$/g, ``),
        port: i,
        sourceLabel: `手动导入`,
      };
}

function readUnsupportedProxyName(e, t) {
  if (e === `vmess`) {
    let e = decodeBase64Text(t.split(/[?#]/)[0] ?? ``);
    if (!e) return null;
    try {
      let t = JSON.parse(e),
        n = t.ps ?? t.remarks;
      return typeof n == `string` && n.trim() ? n.trim() : null;
    } catch {
      return null;
    }
  }
  let n = t.indexOf(`#`);
  return n < 0 ? null : decodeUriComponentSafe(t.slice(n + 1)).trim() || null;
}

function parseProxyUri(e, t) {
  let n = t.indexOf(`#`),
    r = n >= 0 ? decodeUriComponentSafe(t.slice(n + 1)).trim() : ``,
    i = n >= 0 ? t.slice(0, n) : t;
  if (((i = i.split(/[/?]/)[0] ?? ``), !i)) return null;
  let a = ``,
    o = i.lastIndexOf(`@`);
  o >= 0 && ((a = i.slice(0, o)), (i = i.slice(o + 1)));
  let s = parseHostAndPort(i);
  if (!s) return null;
  let c = s.port ?? bgProxiesState.Tn[e];
  if (!Number.isInteger(c) || c <= 0 || c > 65535) return null;
  let { username: l, password: u } = parseProxyCredentials(a);
  return {
    name: r || `${s.host}:${c}`,
    scheme: normalizeProxyScheme({ scheme: e, host: s.host }),
    host: s.host,
    port: c,
    ...(l ? { username: l } : {}),
    ...(u ? { password: u } : {}),
  };
}

function parseHostAndPort(e) {
  if (e.startsWith(`[`)) {
    let t = e.indexOf(`]`);
    if (t < 0) return null;
    let n = e.slice(0, t + 1),
      r = e.slice(t + 1);
    return r
      ? r.startsWith(`:`)
        ? { host: n, port: parsePort(r.slice(1)) ?? void 0 }
        : null
      : { host: n };
  }
  let t = e.lastIndexOf(`:`);
  if (t < 0) return e ? { host: e } : null;
  let n = e.slice(0, t),
    r = parsePort(e.slice(t + 1));
  return !n || r == null ? null : { host: n, port: r };
}

function parsePort(e) {
  if (!/^\d+$/.test(e)) return null;
  let t = Number(e);
  return t > 0 && t <= 65535 ? t : null;
}

function parseProxyCredentials(e) {
  if (!e) return {};
  let t = decodeUriComponentSafe(e);
  if (!t.includes(`:`)) {
    let e = decodeBase64Text(t);
    e?.includes(`:`) && (t = e);
  }
  let n = t.indexOf(`:`);
  if (n < 0) return t ? { username: t } : {};
  let r = t.slice(0, n),
    i = t.slice(n + 1);
  return { ...(r ? { username: r } : {}), ...(i ? { password: i } : {}) };
}

function decodeBase64Text(e) {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(e)) return null;
  try {
    let t = e.replace(/-/g, `+`).replace(/_/g, `/`);
    return decodeUtf8(atob(t.padEnd(Math.ceil(t.length / 4) * 4, `=`)));
  } catch {
    return null;
  }
}

function decodeUriComponentSafe(e) {
  try {
    return decodeURIComponent(e);
  } catch {
    return e;
  }
}

function isClashYaml(e) {
  return /^\s*proxies\s*:/m.test(e);
}

function parseClashProxyList(e) {
  let t = { nodes: [], skips: [] },
    n = e.split(/\r?\n/),
    r = !1,
    i = [],
    a = () => {
      if (!i.length) return;
      let e = parseClashProxyItem(
        i.join(`
`),
        t,
      );
      (e && t.nodes.push(e), (i = []));
    };
  for (let e of n)
    /^\s*proxies\s*:/.test(e)
      ? (r = !0)
      : r &&
        (/^[^\s#-]/.test(e)
          ? (a(), (r = !1))
          : /^\s*-\s/.test(e)
            ? (a(), i.push(e.replace(/^\s*-\s/, ``)))
            : i.length && e.trim() && i.push(e.trim()));
  return (a(), t);
}

function parseClashProxyItem(e, t) {
  let n = readClashField(e, `type`)?.toLowerCase();
  if (!n) return null;
  let r = bgProxiesState.wn[n];
  if (!r || !bgProxiesState.xn.has(r)) {
    let r = readClashField(e, `name`);
    return (
      t.skips.push({ reason: `unsupported-scheme`, scheme: n, ...(r ? { name: r } : {}) }),
      null
    );
  }
  let i = readClashField(e, `server`),
    a = parsePort(readClashField(e, `port`) ?? ``);
  if (!i || a == null) return (t.skips.push({ reason: `malformed`, scheme: n }), null);
  let o = readClashField(e, `tls`)?.toLowerCase() === `true`,
    s = r === `http` && o ? `https` : r,
    c = readClashField(e, `username`),
    l = readClashField(e, `password`);
  return {
    name: readClashField(e, `name`) || `${i}:${a}`,
    scheme: normalizeProxyScheme({ scheme: s, host: i }),
    host: i,
    port: a,
    ...(c ? { username: c } : {}),
    ...(l ? { password: l } : {}),
  };
}

function readClashField(e, t) {
  let n = RegExp(`(?:^|[\\s{,])${t}\\s*:\\s*([^,}\\n]+)`, `i`).exec(e);
  if (!n) return null;
  let r = n[1]
      .trim()
      .replace(/\s+#.*$/, ``)
      .trim(),
    i = /^(['"])(.*)\1$/.exec(r);
  return (i ? i[2] : r).trim() || null;
}

function normalizeSafeSubscriptionUrl(e) {
  let t = String(e ?? ``).trim();
  if (!t) return null;
  let n;
  try {
    n = new URL(t);
  } catch {
    return null;
  }
  if (n.protocol !== `http:` && n.protocol !== `https:`) return null;
  let r = n.hostname.toLowerCase();
  return r === `localhost` ||
    r === `127.0.0.1` ||
    r === `::1` ||
    r === `0.0.0.0` ||
    /^10\./.test(r) ||
    /^192\.168\./.test(r) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(r) ||
    r.endsWith(`.local`) ||
    r === `169.254.169.254`
    ? null
    : n.href;
}

function isIgnoredNodeName(e) {
  let t = e.trim().toLowerCase();
  return !t || bgProxiesState.Wn.some((e) => t.includes(e.toLowerCase()));
}

function buildListenerImport(e, t) {
  let n = parseProxyImport(e).unsupportedNames.filter((e) => !isIgnoredNodeName(e)),
    r = t.filter((e) => !isIgnoredNodeName(e.nodeName)),
    i = reconcileListenerNames(n, r),
    a = planListenerEntries([...i.kept.map((e) => e.nodeName), ...i.addedNames], void 0, void 0, r),
    o = new Set(i.addedNames);
  return {
    entries: a.entries,
    addedEntries: a.entries.filter((e) => o.has(e.nodeName)),
    removedNames: i.removed.map((e) => e.nodeName),
    poolEntries: a.poolEntries.filter((e) => o.has(e.name)),
  };
}

async function readListenerPlan() {
  let e = await bgPlatformState.t.get(bgPlatformState.r.listenerPlan, []);
  return Array.isArray(e) ? e : [];
}

async function saveListenerPlan(e) {
  await bgPlatformState.t.set(bgPlatformState.r.listenerPlan, [...e]);
}

function createOperationQueue() {
  let e = Promise.resolve();
  return {
    run(t) {
      let n = e.then(t, t);
      return ((e = n.catch(() => void 0)), n);
    },
  };
}

function isTopFrame(e) {
  return e === 0;
}

function normalizeProxyNameKey(e) {
  return e
    .replace(/^\s*[[［(（]\s*[A-Za-z]{2}\s*[\]］)）]\s*/u, ``)
    .replace(/[(（]\s*\d{2,5}\s*[)）]\s*$/u, ``)
    .replace(/[\s_\-—－]+/gu, ``)
    .toLowerCase()
    .trim();
}

function proxyEndpointKey(e) {
  let t = e.host.trim().toLowerCase(),
    n = t.startsWith(`[`) && t.endsWith(`]`) ? t.slice(1, -1) : t;
  return n === `localhost` || n === `127.0.0.1` || n === `::1` || n === `0:0:0:0:0:0:0:1`
    ? `local-listener:${e.port}`
    : `${e.scheme}://${n}:${e.port}`;
}

function planProxyImport(e, t) {
  let n = new Map();
  for (let t of e) {
    if (t.nameOnly !== !0) continue;
    let e = normalizeProxyNameKey(t.name);
    if (!e) continue;
    let r = n.get(e) ?? [];
    (r.push(t), n.set(e, r));
  }
  let r = new Map();
  for (let t of e) {
    if (t.nameOnly === !0) continue;
    let e = proxyEndpointKey(t),
      n = r.get(e) ?? [];
    (n.push(t), r.set(e, n));
  }
  let i = [],
    a = [],
    o = [],
    s = new Set(),
    c = new Set();
  for (let e of t) {
    if (e.nameOnly === !0) {
      o.push(e);
      continue;
    }
    let t = proxyEndpointKey(e);
    if (c.has(t)) continue;
    c.add(t);
    let l = normalizeProxyNameKey(e.name),
      u = l ? (n.get(l) ?? []) : [],
      d = l && !s.has(l) ? u[0] : void 0,
      f = r.get(t) ?? [];
    if (f.length) {
      if (e.sourceLabel !== `Clash Verge`) continue;
      if (d) {
        (s.add(l),
          i.push({
            id: d.id,
            patch: {
              name: e.name,
              scheme: e.scheme,
              host: e.host,
              port: e.port,
              sourceLabel: e.sourceLabel,
            },
          }));
        for (let e of u) e.id !== d.id && a.push({ fromId: e.id, toId: d.id });
        for (let e of f) e.id !== d.id && a.push({ fromId: e.id, toId: d.id });
        continue;
      }
      let t = f[0],
        n = f.slice(1);
      (t.name !== e.name || t.sourceLabel !== e.sourceLabel || n.length) &&
        i.push({ id: t.id, patch: { name: e.name, sourceLabel: e.sourceLabel } });
      for (let e of n) a.push({ fromId: e.id, toId: t.id });
    } else if (d) {
      (s.add(l),
        i.push({
          id: d.id,
          patch: {
            name: e.name,
            scheme: e.scheme,
            host: e.host,
            port: e.port,
            ...(e.sourceLabel === void 0 ? {} : { sourceLabel: e.sourceLabel }),
          },
        }));
      for (let e of u) e.id !== d.id && a.push({ fromId: e.id, toId: d.id });
    } else o.push(e);
  }
  return { upgrades: i, merges: a, additions: o };
}

function assignableProxyIds(e) {
  return new Set(e.filter((e) => e.nameOnly !== !0).map((e) => e.id));
}

function applyProxyImportPlan(e, t, n, r, i) {
  let { upgrades: a, merges: o, additions: s } = planProxyImport(e, r),
    c = new Map(a.map((e) => [e.id, e.patch])),
    l = new Map(o.map(({ fromId: e, toId: t }) => [e, t])),
    u = new Set(l.keys()),
    d = (e) => (e.nameOnly ? `name:${e.name.trim()}` : proxyEndpointKey(e)),
    f = e.flatMap((e) => {
      if (u.has(e.id)) return [];
      let t = c.get(e.id);
      if (!t) return [e];
      let { nameOnly: n, ...r } = e;
      return [{ ...r, ...t }];
    }),
    p = new Set(f.map(d)),
    m = [];
  for (let e of s) {
    let t = d(e);
    p.has(t) || (p.add(t), m.push({ ...e, id: bgPlatformState.createPrefixedId(`px`) }));
  }
  let h = i ? new Set(r.filter((e) => e.nameOnly !== !0).map(proxyEndpointKey)) : void 0,
    g = i
      ? new Set(r.filter((e) => e.nameOnly === !0).map((e) => normalizeProxyNameKey(e.name)))
      : void 0,
    _ = new Set();
  for (let e of t) e.proxyId && _.add(e.proxyId);
  for (let e of n) e.proxyId && _.add(e.proxyId);
  let v = new Set(),
    y = 0;
  return {
    proxies: f
      .concat(m)
      .filter((e) =>
        !i ||
        e.sourceLabel !== i ||
        (e.nameOnly !== !0 && h?.has(proxyEndpointKey(e))) ||
        (e.nameOnly === !0 && g?.has(normalizeProxyNameKey(e.name)))
          ? !0
          : _.has(e.id)
            ? ((y += 1), !0)
            : (v.add(e.id), !1),
      ),
    accounts: t.map((e) => {
      if (!e.proxyId) return e;
      let t = l.get(e.proxyId);
      if (t) return { ...e, proxyId: t };
      if (!v.has(e.proxyId)) return e;
      let n = { ...e, proxyMode: `inherit` };
      return (delete n.proxyId, delete n.proxyPinned, n);
    }),
    sites: n.map((e) => {
      if (!e.proxyId) return e;
      let t = l.get(e.proxyId);
      return t ? { ...e, proxyId: t } : v.has(e.proxyId) ? { ...e, proxyId: void 0 } : e;
    }),
    added: m.length,
    skipped: r.length - m.length - a.length,
    upgraded: a.length,
    removed: v.size,
    keptInUse: y,
    changed: m.length > 0 || a.length > 0 || u.size > 0 || v.size > 0,
  };
}

function assertAssignableProxy(e, t) {
  if (e && !t.has(e)) throw Error(`只能绑定有真实 HTTP/SOCKS 出口的代理；仅名称条目不能分配`);
}

function serializeLease(e) {
  let t = bgProxiesState.Yo.then(e, e);
  return (
    (bgProxiesState.Yo = t.then(
      () => void 0,
      () => void 0,
    )),
    t
  );
}

function matchesControlledProxy(e, t) {
  const normalized = e ? normalizeEndpoint(e) : undefined,
    endpointsEqual =
      !!normalized && !!t && t.host === normalized.host && t.port === normalized.port;
  return checkinRules().proxy_connection_decision(!!e, t != null, endpointsEqual) === 0;
}

function describeProxyMismatch(e, t) {
  const normalized = e ? normalizeEndpoint(e) : undefined,
    endpointsEqual =
      !!normalized && !!t && t.host === normalized.host && t.port === normalized.port,
    decision = checkinRules().proxy_connection_decision(!!e, t != null, endpointsEqual);
  if (decision === 0) return null;
  if (decision === 1)
    return `这个账号按配置应该直连，但浏览器此刻仍被 ${t.host}:${t.port} 这条代理接管（通常是另一个签到任务或学习会话还没结束）；已放弃开始，避免在别人的出口上演示或签到`;
  const endpoint = `${normalized.host}:${normalized.port}`;
  return decision === 2
    ? `账号配置的代理 ${endpoint} 没有生效（浏览器此刻未走本扩展代理）；已放弃开始，避免直连泄露`
    : `浏览器此刻走的是 ${t.host}:${t.port}，不是这个账号配置的 ${endpoint}；已放弃在错误的出口上开始，避免学习与回放走的不是同一条线路`;
}

function normalizeLocalGateway(e) {
  if (typeof e != `string` && typeof e != `number`) return null;
  let t = String(e).trim();
  if (!t) return null;
  (/^\d+$/.test(t) && (t = `127.0.0.1:${t}`),
    /^[a-z][a-z\d+.-]*:\/\//i.test(t) || (t = `http://${t}`));
  try {
    let e = new URL(t);
    if (!bgProxiesState.as.has(e.protocol) || !e.hostname || e.username || e.password) return null;
    let n = e.hostname.toLowerCase().replace(/^\[|\]$/g, ``);
    return n !== `localhost` && n !== `127.0.0.1` && n !== `::1` ? null : e.origin;
  } catch {
    return null;
  }
}

function buildBearerHeader(e) {
  if (typeof e != `string`) return {};
  let t = e.trim();
  return !t || /[\r\n]/.test(t) ? {} : { Authorization: `Bearer ${t}` };
}

function readClashNodeNames(e) {
  if (!isRecord(e) || !isRecord(e.proxies)) return [];
  let t = [],
    n = new Set();
  for (let [r, i] of Object.entries(e.proxies)) {
    if (!isRecord(i)) continue;
    let e = normalizeClashNodeType(i.type),
      a = typeof i.name == `string` && i.name.trim() ? i.name.trim() : r.trim();
    if (!a || n.has(a)) continue;
    let o = Array.isArray(i.all) || bgProxiesState.ss.has(e),
      s = bgProxiesState.os.has(e) || (!e && bgProxiesState.cs.has(a.toUpperCase()));
    o || s || (n.add(a), t.push(a));
  }
  return t;
}

function normalizeClashNodeType(e) {
  return typeof e == `string`
    ? e
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, ``)
    : ``;
}

function isRecord(e) {
  return !!e && typeof e == `object` && !Array.isArray(e);
}

function isClashVersionPayload(e) {
  if (!e || typeof e != `object` || Array.isArray(e)) return !1;
  let t = e.version;
  return typeof t == `string` && t.trim().length > 0 && t.length <= 128;
}

async function detectClashController(e, { fetcher: t = fetch, timeoutMs: n = 800 } = {}) {
  let r = e ? normalizeLocalGateway(e.address) : null;
  if (e && !r) throw Error(`Clash controller 地址无效：只允许本机 HTTP(S) 地址`);
  let i = [
      ...new Set([
        ...(r ? [r] : []),
        ...bgProxiesState.ms.map((e) => `http://127.0.0.1:${e}`),
        ...bgProxiesState.ms.map((e) => `http://[::1]:${e}`),
      ]),
    ],
    a = async (i) => {
      let a = new AbortController(),
        o = setTimeout(() => a.abort(), n);
      try {
        let n = await t(`${i}/version`, {
          signal: a.signal,
          cache: `no-store`,
          credentials: `omit`,
          redirect: `error`,
          headers: i === r ? buildBearerHeader(e?.secret) : {},
        });
        if (n.status === 401 || n.status === 403)
          return { status: `found`, address: i, needsSecret: !0, verified: !1 };
        if (!n.ok) return null;
        let o = await n.text();
        return o.length > 4096 || !isClashVersionPayload(JSON.parse(o))
          ? null
          : { status: `found`, address: i, needsSecret: !1, verified: !0 };
      } catch {
        return null;
      } finally {
        clearTimeout(o);
      }
    };
  if (r) {
    let e = await a(r);
    if (e) return e;
  }
  let o = await Promise.all(i.filter((e) => e !== r).map(a));
  return (
    o.find((e) => e?.verified) ??
    o.find((e) => e?.needsSecret) ?? {
      status: `not-found`,
      message: `未连接到本机 HTTP 控制接口，这不代表 Clash Verge / mihomo 未启动。Clash Verge 可能只启用了 Windows 命名管道；如需同步节点，请在 Clash Verge 设置中启用外部控制器（HTTP），例如 127.0.0.1:9097，再填写地址和密钥。仅使用当前代理出口无需控制接口，可检测本机代理端口（Verge 默认 7897）。`,
    }
  );
}

async function holdNetworkOperation(e) {
  return (
    await bgPlatformState.n.set(bgProxiesState.Dm, { kind: e, at: Date.now() }),
    async () => {
      (await bgPlatformState.n.get(bgProxiesState.Dm, null))?.kind === e &&
        (await bgPlatformState.n.remove(bgProxiesState.Dm).catch(() => {}));
    }
  );
}

async function getNetworkOperation() {
  let e = await bgPlatformState.n.get(bgProxiesState.Dm, null);
  return !e ||
    typeof e.kind != `string` ||
    typeof e.at != `number` ||
    Date.now() - e.at > bgProxiesState.Om
    ? null
    : e.kind === `scan`
      ? `scan`
      : e.kind === `test`
        ? `test`
        : null;
}

async function networkOperationBlock(e) {
  if (await proxyTasks.isQueueBusy())
    return e === `scan`
      ? `签到队列正在使用网络配置，请完成后再扫描`
      : e === `queue`
        ? `签到队列正在使用网络配置`
        : `签到队列正在使用网络配置，请完成后再测试代理`;
  let { active: t } = proxyLearning.classifySessions(
    Object.entries(await chrome.storage.session.get(null)),
  );
  if (t.length > 0)
    return e === `scan`
      ? `有账号正在学习流程，学习会话占用着网络配置；请先结束学习再扫描`
      : e === `queue`
        ? `有账号正在学习流程，请先结束学习再开始签到（两者不能同时使用代理）`
        : `有账号正在学习流程，学习会话占用着网络配置；请先结束学习再测试代理`;
  let n = await getNetworkOperation();
  if (n) {
    let t = n === `scan` ? `本机端口扫描` : `代理测活`;
    return e === `queue`
      ? `${t}正在使用网络配置，请完成后再开始签到`
      : `${t}正在使用网络配置，请完成后再试`;
  }
  return null;
}

async function findLearningSession(e) {
  let { active: t, expired: n } = proxyLearning.classifySessions(
    Object.entries(await chrome.storage.session.get(null)),
  );
  for (let e of n) await proxyLearning.endSession(e);
  return t.find((t) => !e || t.accountId === e) ?? null;
}

async function scanLocalProxyPorts(e, t, n, r = !1, i) {
  let a = e.trim();
  if (!isLocalProxyHost(a)) return { ok: !1, error: `只支持扫描本机地址（127.0.0.1 / localhost）` };
  let o = [...new Set(t)].filter((e) => Number.isInteger(e) && e > 0 && e <= 65535);
  if (!o.length) return { ok: !1, error: `没有要扫描的端口` };
  if (o.length > bgProxiesState.rh)
    return { ok: !1, error: `一次最多扫 ${bgProxiesState.rh} 个端口，请缩小范围` };
  let s = await readClashListenerPorts(o, i);
  return bgPlatformState.X(async () => {
    let e = await networkOperationBlock(`scan`);
    if (e) return { ok: !1, error: e };
    let t = await holdNetworkOperation(`scan`);
    try {
      let e = [];
      for (let t of o.sort((e, t) => e - t)) {
        let i = await testProxyConnection(
          { id: `scan:${t}`, name: `${a}:${t}`, scheme: n, host: a, port: t },
          void 0,
          r,
          r ? 12e3 : bgProxiesState.ih,
        );
        e.push({
          port: t,
          ok: i.ok,
          ms: i.ms,
          message: i.message,
          ...(s.namesByPort.get(t) ? { name: s.namesByPort.get(t) } : {}),
          ...(i.ip ? { ip: i.ip } : {}),
          ...(i.country ? { country: i.country } : {}),
        });
      }
      let t = e.filter((e) => e.ok).length,
        i = e.filter((e) => e.name).length;
      return {
        ok: !0,
        feature: {
          portScan: {
            entries: e,
            live: t,
            exitChecked: r,
            ...(r ? { distinctExits: new Set(e.filter((e) => e.ip).map((e) => e.ip)).size } : {}),
            ...(i ? { named: i } : {}),
            ...(s.controllerPort ? { controllerPort: s.controllerPort } : {}),
            ...(s.controllerOrigin ? { controllerOrigin: s.controllerOrigin } : {}),
            ...(s.status ? { listenerStatus: s.status } : {}),
          },
        },
      };
    } finally {
      await t();
    }
  });
}

async function readClashListenerPorts(e, t) {
  let n = new Set(e),
    r = t ? normalizeLocalGateway(t.address) : null;
  if (t && !r) return { namesByPort: new Map(), status: `invalid` };
  let i = r ? [r] : bgProxiesState.ms.map((e) => `http://127.0.0.1:${e}`),
    a = await Promise.all(
      i.map(async (e) => {
        let r = new AbortController(),
          i = setTimeout(() => r.abort(), bgProxiesState.ah);
        try {
          let i = await fetch(`${e}/listeners`, {
              signal: r.signal,
              cache: `no-store`,
              redirect: `error`,
              credentials: `omit`,
              headers: buildBearerHeader(t?.secret),
            }),
            a = getUrlPort(e);
          if (i.status === 401 || i.status === 403)
            return {
              namesByPort: new Map(),
              controllerPort: a,
              controllerOrigin: e,
              status: `unauthorized`,
            };
          if (i.status === 404)
            return {
              namesByPort: new Map(),
              controllerPort: a,
              controllerOrigin: e,
              status: `unsupported`,
            };
          if (!i.ok)
            return {
              namesByPort: new Map(),
              controllerPort: a,
              controllerOrigin: e,
              status: `unavailable`,
            };
          let o = readListenerPortMap(await i.json(), n);
          return {
            namesByPort: o,
            controllerPort: a,
            controllerOrigin: e,
            status: o.size ? `mapped` : `empty`,
          };
        } catch {
          return { namesByPort: new Map(), controllerOrigin: e, status: `unavailable` };
        } finally {
          clearTimeout(i);
        }
      }),
    );
  return (
    a.find((e) => e.status === `mapped`) ??
    a.find((e) => e.status !== `unavailable`) ?? { namesByPort: new Map(), status: `unavailable` }
  );
}

async function readClashProxyNames(e) {
  let t = normalizeLocalGateway(e.address);
  if (!t)
    return { ok: !1, error: `Clash controller 地址无效，请填写端口、主机:端口或 http(s) 地址` };
  let n = new AbortController(),
    r = setTimeout(() => n.abort(), bgProxiesState.ah * 2);
  try {
    let r = await fetch(`${t}/proxies`, {
      signal: n.signal,
      cache: `no-store`,
      redirect: `error`,
      credentials: `omit`,
      headers: buildBearerHeader(e.secret),
    });
    return r.status === 401 || r.status === 403
      ? { ok: !1, error: `Clash controller 认证失败，请检查密钥` }
      : r.status === 404
        ? { ok: !1, error: `当前 Clash/Mihomo controller 不提供 /proxies 接口` }
        : r.ok
          ? {
              ok: !0,
              feature: {
                clashController: { origin: t, names: readClashNodeNames(await r.json()) },
              },
            }
          : { ok: !1, error: `Clash controller 返回 HTTP ${r.status}` };
  } catch (e) {
    return {
      ok: !1,
      error: (e instanceof Error ? e.message : String(e)).toLowerCase().includes(`abort`)
        ? `连接 Clash controller 超时`
        : `无法连接 Clash controller，请检查地址、external-controller 和防火墙`,
    };
  } finally {
    clearTimeout(r);
  }
}

function getUrlPort(e) {
  try {
    let t = new URL(e),
      n = t.port ? Number(t.port) : t.protocol === `https:` ? 443 : 80;
    return Number.isInteger(n) ? n : void 0;
  } catch {
    return;
  }
}

async function detectClashControllerFeature(e) {
  try {
    return { ok: !0, feature: { clashControllerDetect: await detectClashController(e) } };
  } catch (e) {
    return { ok: !1, error: e instanceof Error ? e.message : `检测 HTTP 控制接口失败` };
  }
}

async function parseClashListenerExits(e) {
  let t = normalizeLocalGateway(e.address);
  if (!t)
    return { ok: !1, error: `Clash controller 地址无效，请填写端口、主机:端口或 http(s) 地址` };
  let r = new AbortController(),
    i = setTimeout(() => r.abort(), bgProxiesState.ah * 2);
  try {
    let i = await fetch(`${t}/listeners`, {
      signal: r.signal,
      cache: `no-store`,
      redirect: `error`,
      credentials: `omit`,
      headers: buildBearerHeader(e.secret),
    });
    return i.status === 401 || i.status === 403
      ? { ok: !1, error: `内核控制器认证失败，请检查密钥` }
      : i.status === 404
        ? { ok: !1, error: `当前内核不提供 /listeners 接口` }
        : i.ok
          ? {
              ok: !0,
              feature: {
                clashListenerExits: { origin: t, exits: readConfiguredListeners(await i.json()) },
              },
            }
          : { ok: !1, error: `内核控制器返回 HTTP ${i.status}` };
  } catch (e) {
    return {
      ok: !1,
      error: (e instanceof Error ? e.message : String(e)).toLowerCase().includes(`abort`)
        ? `连接内核控制器超时`
        : `无法连接内核控制器，请检查地址、external-controller 和防火墙`,
    };
  } finally {
    clearTimeout(i);
  }
}

async function fetchSubscriptionText(e) {
  let t;
  try {
    t = new URL(e.trim());
  } catch {
    return { ok: !1, error: `订阅地址格式不对，请填完整的 http(s) 链接` };
  }
  if (t.protocol !== `http:` && t.protocol !== `https:`)
    return { ok: !1, error: `只支持 http/https 的订阅地址` };
  if (proxyAccounts.isPrivateHost(t.hostname))
    return { ok: !1, error: `订阅地址指向本机或内网，已拒绝` };
  let n = new AbortController(),
    r = setTimeout(() => n.abort(), bgProxiesState.mh);
  try {
    let e = await fetch(t.href, { signal: n.signal, cache: `no-store` });
    if (!e.ok) return { ok: !1, error: `订阅返回 ${e.status}` };
    let r = await e.text(),
      i = new TextEncoder().encode(r).length;
    return i > bgProxiesState.ph
      ? { ok: !1, error: `订阅内容过大（超过 2MB），请确认地址是否正确` }
      : r.trim()
        ? { ok: !0, feature: { subscription: { text: r, bytes: i } } }
        : { ok: !1, error: `订阅内容为空` };
  } catch (e) {
    let t = e instanceof Error ? e.message : String(e);
    return { ok: !1, error: t.includes(`abort`) ? `拉取订阅超时（15 秒）` : `拉取失败: ${t}` };
  } finally {
    clearTimeout(r);
  }
}

async function checkSubscriptionDrift() {
  let e = await bgPlatformState.t.get(bgPlatformState.r.subscriptionSource, null),
    n = e && typeof e.url == `string` ? normalizeSafeSubscriptionUrl(e.url) : null;
  if (!n) return { ok: !1, error: `还没有保存订阅地址:先在导入页粘一次订阅并生成配置` };
  let i = await fetchSubscriptionText(n);
  if (!i.ok)
    return (
      await bgPlatformState.t.set(bgPlatformState.r.subscriptionSource, {
        ...e,
        lastError: i.error,
      }),
      { ok: !1, error: i.error }
    );
  let a = i.feature?.subscription?.text ?? ``,
    o = await readListenerPlan();
  if (!o.length) return { ok: !1, error: `还没有端口映射:先在导入页生成一次 listeners 配置` };
  let s = buildListenerImport(a, o);
  (await saveListenerPlan(s.entries),
    s.poolEntries.length &&
      (await bgProxiesState.store.addProxies(
        s.poolEntries.map((e) => ({ ...e, sourceLabel: `Clash Verge` })),
      )));
  let c = Date.now();
  return (
    await bgPlatformState.t.set(bgPlatformState.r.subscriptionSource, {
      ...e,
      lastCheckedAt: c,
      lastError: void 0,
    }),
    {
      ok: !0,
      feature: {
        listenerDrift: {
          ok: !0,
          added: s.poolEntries.length,
          removed: s.removedNames.length,
          total: s.entries.length,
          checkedAt: c,
          needsResync: s.addedEntries.length > 0,
        },
      },
    }
  );
}

async function autoSyncSubscription() {
  let e = await bgPlatformState.t.get(bgPlatformState.r.subscriptionSource, null);
  e && e.autoSync === !0 && typeof e.url == `string` && (await checkSubscriptionDrift());
}

async function captureSession(e, n) {
  let i = (await bgPlatformState.t.get(bgPlatformState.r.accounts, [])).find((t) => t.id === e);
  if (!i) return { ok: !1, error: `账号不存在` };
  let a = await bgPlatformState.t.get(bgPlatformState.r.sites, []),
    o = proxySites.getConfig(i.siteId, a);
  if (!o) return { ok: !1, error: `站点配置不存在` };
  let s = n ?? (await proxyTasks.findSiteTab(o));
  if (s == null) return { ok: !1, error: `没找到该站点的标签页；请先在浏览器里打开并登录该站点` };
  let c = await chrome.scripting
    .executeScript({
      target: { tabId: s },
      world: `ISOLATED`,
      func: readStoredSessionCapture,
      args: [[...proxyAccounts.getSessionCaptureRules()], o.adapter?.siteType ?? ``],
    })
    .catch((e) => (e instanceof Error ? e.message : String(e)));
  if (typeof c == `string`) return { ok: !1, error: `无法读取该标签页：${c}` };
  let l = c[0]?.result;
  if (!l) return { ok: !1, error: `这个页面上没找到登录凭据；请确认已经登录，然后刷新页面重试` };
  let u = {
    ...(l.accessToken ? { accessToken: l.accessToken } : {}),
    ...(l.refreshToken ? { refreshToken: l.refreshToken } : {}),
    ...(l.tokenExpiresAt ? { tokenExpiresAt: l.tokenExpiresAt } : {}),
    capturedAt: Date.now(),
    ...(l.siteType ? { siteType: l.siteType } : {}),
  };
  return (
    await proxyAccounts.saveSession(e, u),
    bgPlatformState.notifyStatusChanged(),
    { ok: !0, feature: { captured: { session: u, identity: l.identity, evidence: l.evidence } } }
  );
}

function readStoredSessionCapture(e, t) {
  let n = (e) => {
      if (typeof e == `string` && e.trim()) return e.trim();
      if (Number.isFinite(e)) return String(e);
    },
    r = (e) => {
      let t = localStorage.getItem(e);
      if (!t) return null;
      try {
        let e = JSON.parse(t);
        return e && typeof e == `object` && !Array.isArray(e) ? e : null;
      } catch {
        return null;
      }
    },
    i = [...e.filter((e) => e.siteType === t), ...e.filter((e) => e.siteType !== t)];
  for (let e of i) {
    let t;
    if (e.tokenKey) t = localStorage.getItem(e.tokenKey)?.trim() || void 0;
    else if (e.nestedToken) {
      let i = r(e.nestedToken.key);
      for (let t of e.nestedToken.path) i = i && typeof i == `object` ? i[t] : void 0;
      t = n(i);
    }
    let i = e.userKey ? r(e.userKey) : null,
      a = { userId: n(i?.id), username: n(i?.username), email: n(i?.email) };
    if (!(t || (!e.tokenKey && !e.nestedToken && a.userId))) continue;
    let o = e.expiresKey ? localStorage.getItem(e.expiresKey) : null,
      s = o ? Number.parseInt(o, 10) : NaN;
    return {
      identity: a,
      accessToken: t,
      refreshToken: (e.refreshKey && localStorage.getItem(e.refreshKey)?.trim()) || void 0,
      tokenExpiresAt: Number.isFinite(s) ? s : void 0,
      siteType: e.siteType,
      evidence: e.evidence,
    };
  }
  return null;
}

async function refreshBalances(e) {
  return bgPlatformState.X(async () => {
    let n = await networkOperationBlock(`test`);
    if (n) return { ok: !1, error: n };
    let [i, a] = await Promise.all([
        bgPlatformState.t.get(bgPlatformState.r.accounts, []),
        bgPlatformState.t.get(bgPlatformState.r.sites, []),
      ]),
      o = 0,
      s = 0;
    for (let t of e) {
      let e = i.find((e) => e.id === t);
      if (!e) {
        s += 1;
        continue;
      }
      let n = proxySites.getConfig(e.siteId, a);
      n
        ? (await refreshAccountBalanceWithProxy(e, n)) === `refreshed`
          ? (o += 1)
          : (s += 1)
        : (await proxyRecords.saveBalanceError(t, `站点配置不存在`), (s += 1));
    }
    return (
      bgPlatformState.notifyStatusChanged(),
      { ok: !0, feature: { refreshed: o, failed: s } }
    );
  });
}

async function refreshAccountBalanceWithProxy(e, t) {
  if (!proxyTasks.getSiteOrigin(t))
    return (await proxyRecords.saveBalanceError(e.id, `站点地址无效，无法读取余额`), `failed`);
  let n = await proxyTasks.findSiteTab(t, { preferCheckinPage: !0 });
  if (n != null) {
    let r = await proxyTasks.resolveAccountProxy(e, t);
    if (r.ok && matchesControlledProxy(r.proxy, await getControlledProxy()))
      return readBalanceFromTab(e, t, n);
  }
  let r = await proxyTasks.resolveAccountProxy(e, t);
  if (!r.ok) return (await proxyRecords.saveBalanceError(e.id, r.error), `failed`);
  let i = await chrome.tabs.create({ url: `about:blank`, active: !1 }).catch(() => null);
  if (!i || i.id == null)
    return (await proxyRecords.saveBalanceError(e.id, `无法创建标签页`), `failed`);
  let a = i.id;
  try {
    if (r.proxy && !(await bgProxiesState.W.acquire(a, r.proxy)))
      return (
        await proxyRecords.saveBalanceError(e.id, `代理正被其他任务占用，请稍后再刷新`),
        `failed`
      );
    if (!r.proxy) {
      let t = describeProxyMismatch(void 0, await getControlledProxy());
      if (t) return (await proxyRecords.saveBalanceError(e.id, t), `failed`);
    }
    return matchesControlledProxy(r.proxy, await getControlledProxy())
      ? (await chrome.tabs.update(a, { url: proxyTasks.getCheckinUrl(t) }),
        await waitForTabComplete(a),
        await readBalanceFromTab(e, t, a))
      : (await proxyRecords.saveBalanceError(
          e.id,
          `代理未能按账号配置生效，已放弃本次余额刷新（出口不一致时读到的余额不可信）`,
        ),
        `failed`);
  } finally {
    (r.proxy && (await bgProxiesState.W.release(a).catch(() => {})),
      await proxyTasks.closeTaskTab(a).catch(() => {}));
  }
}

async function waitForTabComplete(e, t = 15e3) {
  let n = Date.now() + t;
  for (;;) {
    let t = await chrome.tabs.get(e).catch(() => null);
    if (!t || t.status === `complete` || Date.now() >= n) return;
    await new Promise((e) => setTimeout(e, 300));
  }
}

async function readBalanceFromTab(e, n, i) {
  let a = (() => {
      try {
        return new URL(n.loginUrl).hostname.toLowerCase() === `www.hvoy.ai`;
      } catch {
        return !1;
      }
    })(),
    o = (a ? [] : proxyRecords.getBalanceEndpoints(n)).filter((e) => proxyTasks.isSameOrigin(n, e)),
    s = proxyRecords.getIdentityBalanceRequest(n),
    c = await chrome.scripting
      .executeScript({
        target: { tabId: i },
        world: `ISOLATED`,
        func: proxyRecords.readPageBalance,
        args: [o, [...proxySites.getIdentityHeaderNames()], a, s, proxySites.getTokenBootstrap(n)],
      })
      .catch((e) => (e instanceof Error ? e.message : String(e)));
  if (typeof c == `string`)
    return (await proxyRecords.saveBalanceError(e.id, `无法读取该站点页面：${c}`), `failed`);
  let l = c[0]?.result;
  if (!l) return (await proxyRecords.saveBalanceError(e.id, `页面没有返回余额数据`), `failed`);
  let u = l.payloads.flatMap((e) => {
      if (!e.json) return [];
      try {
        return [{ path: e.path, value: JSON.parse(e.text) }];
      } catch {
        return [];
      }
    }),
    d = l.crossOrigin
      ? proxyRecords.decodeBalanceResponse(l.crossOrigin.contentType, l.crossOrigin.base64)
      : null,
    f =
      u
        .filter((e) => /\/(?:auth\/me|user\/(?:self|info))(?:\/|\?|#|$)/i.test(e.path))
        .map((e) => proxyAccounts.parseIdentityResponse(e.value))
        .find((e) => !!e) ??
      (d == null ? void 0 : (proxyAccounts.parseIdentityResponse(d) ?? void 0)),
    p = f ? { ...f, source: `api` } : proxyAccounts.readVisibleIdentity(l.bodyText),
    [m, h] = await Promise.all([
      bgPlatformState.t.get(bgPlatformState.r.accounts, []),
      bgPlatformState.t.get(bgPlatformState.r.sites, []),
    ]),
    g = proxyLearning.accountsForSite(m, h, n),
    _ = Object.fromEntries(
      g
        .filter((t) => t.id !== e.id && t.identity?.userId)
        .map((e) => [e.identity.userId, e.label || e.username]),
    ),
    v = e.identity?.userId ? _[e.identity.userId] : void 0,
    y = proxyAccounts.matchVisibleAccount(e.username, l.bodyText)?.matched,
    b =
      proxyAccounts.resolveLoginPolicy(e, n).loginMethod === `github`
        ? e.githubUsername?.trim()
        : void 0,
    x = e.identity?.source === `api` ? e.identity : void 0,
    S = proxyAccounts.compareIdentity(p, e.username, v ? void 0 : e.identity?.userId, {
      knownUsers: _,
      ...(y ? { pageAccountMatch: y } : {}),
      ...(b ? { expectedAliases: [b] } : {}),
      ...(x?.username || x?.email
        ? {
            expectedIdentity: {
              ...(x.username ? { username: x.username } : {}),
              ...(x.email ? { email: x.email } : {}),
            },
          }
        : {}),
    });
  if (S.match === `mismatch` || (g.length > 1 && S.match !== `confirmed`))
    return (
      await proxyRecords.clearBalance(e.id),
      await proxyRecords.saveBalanceError(
        e.id,
        `余额刷新已停止：当前页面身份未通过账号 ${e.username} 的核对（${S.detail}）`,
      ),
      `failed`
    );
  S.match === `confirmed` &&
    p?.source === `api` &&
    (await proxyAccounts.saveIdentity(e.id, p, { preserveBinding: !0 }));
  let C = Date.now(),
    w = proxyRecords.readRewardText(l.bodyText, proxyTasks.quotaPerUnit(n));
  w != null &&
    (await proxyRecords.saveReward(e.id, w.reward, bgPlatformState.formatLocalDate(), C, w.symbol));
  for (let t of u) {
    let r = t.value,
      i = proxyRecords.parseRewardResponse(r, proxyTasks.quotaPerUnit(n)),
      a = proxyRecords.mergeRewardObservation(w, i);
    a != null &&
      (!w || a.reward !== w.reward || a.symbol !== w.symbol) &&
      ((w = a),
      await proxyRecords.saveReward(
        e.id,
        a.reward,
        bgPlatformState.formatLocalDate(),
        C,
        a.symbol,
      ));
    let o = proxyRecords.parseBalanceResponse(r);
    if (o)
      return (
        await proxyRecords.saveBalance(e.id, {
          quota: o.quota,
          usedQuota: o.usedQuota,
          ...(o.symbol ? { symbol: o.symbol } : {}),
          at: C,
          source: `api`,
        }),
        `refreshed`
      );
  }
  let T = d == null ? null : proxyRecords.parsePointsResponse(d);
  if (T)
    return (
      await proxyRecords.saveBalance(e.id, {
        quota: T.quota,
        usedQuota: T.usedQuota,
        ...(T.symbol ? { symbol: T.symbol } : {}),
        at: C,
        source: `api`,
      }),
      `refreshed`
    );
  let E = proxyRecords.readPointsText(l.bodyText, n.adapter?.quotaPerUnit);
  return E
    ? (await proxyRecords.saveBalance(e.id, {
        quota: E.quota,
        usedQuota: E.usedQuota,
        ...(E.symbol ? { symbol: E.symbol } : {}),
        at: C,
        source: `visible`,
      }),
      `refreshed`)
    : (await proxyRecords.saveBalanceError(
        e.id,
        l.payloads.length
          ? `站点返回的数据里没有余额字段`
          : `读不到余额：可能登录态已失效，或该站点没有余额接口`,
      ),
      `failed`);
}

export async function handleProxiesMessage(e, i) {
  switch (e.type) {
    case `TEST_PROXY`:
      return isExtensionPage(i)
        ? proxySites.isNameOnlyProxy(e.proxy)
          ? {
              ok: !0,
              test: { ok: !1, ms: 0, message: `这是订阅节点名称，没有可用的浏览器代理出口` },
            }
          : bgPlatformState.X(async () => {
              let t = await networkOperationBlock(`test`);
              if (t) return { ok: !1, error: t };
              let n = await holdNetworkOperation(`test`);
              try {
                return { ok: !0, test: await testProxyConnection(e.proxy) };
              } finally {
                await n();
              }
            })
        : { ok: !1, error: `仅扩展管理页可以测试代理` };
    case `SCAN_LOCAL_PORTS`:
      return isExtensionPage(i)
        ? scanLocalProxyPorts(e.host, e.ports, e.scheme, e.withExit === !0, e.controller)
        : { ok: !1, error: `仅扩展管理页可以扫描本机端口` };
    case `READ_CLASH_PROXIES`:
      return isExtensionPage(i)
        ? readClashProxyNames(e.controller)
        : { ok: !1, error: `仅扩展管理页可以读取 Clash 节点` };
    case `DETECT_CLASH_CONTROLLER`:
      return isExtensionPage(i)
        ? detectClashControllerFeature(e.controller)
        : { ok: !1, error: `仅扩展管理页可以读取内核信息` };
    case `READ_CLASH_LISTENER_EXITS`:
      return isExtensionPage(i)
        ? parseClashListenerExits(e.controller)
        : { ok: !1, error: `仅扩展管理页可以读取内核信息` };
    case `SYNC_CLASH_PROXIES`:
      return isExtensionPage(i)
        ? {
            ok: !0,
            feature: { clashConfigSync: await bgProxiesState.store.syncClashProxies(e.inputs) },
          }
        : { ok: !1, error: `仅扩展管理页可以同步 Clash 配置` };
    case `FETCH_SUBSCRIPTION`:
      return isExtensionPage(i)
        ? fetchSubscriptionText(e.url)
        : { ok: !1, error: `仅扩展管理页可以拉取订阅` };
    case `CHECK_LISTENER_DRIFT`:
      return isExtensionPage(i)
        ? checkSubscriptionDrift()
        : { ok: !1, error: `仅扩展管理页可以检查订阅更新` };
  }
}

export async function handleProxiesMutation(e) {
  switch (e.action) {
    case `add-proxy`:
      return (await bgProxiesState.store.addProxy(e.input), { ok: !0 });
    case `add-proxies`:
      return { ok: !0, ...(await bgProxiesState.store.addProxies(e.inputs)) };
    case `update-proxy`:
      return (await bgProxiesState.store.updateProxy(e.proxyId, e.patch), { ok: !0 });
    case `remove-proxy`:
      return (await bgProxiesState.store.removeProxy(e.proxyId), { ok: !0 });
    case `assign-account-proxies`:
      return { ok: !0, ...(await bgProxiesState.store.assignAccountProxies(e.assignments)) };
  }
}

export const proxiesStartup = {
  initializeProxyDiscovery() {
    bgProxiesState.ve = null;
    bgProxiesState.ye = !1;
    bgProxiesState.be = `这是订阅节点名称，没有可用的浏览器代理出口`;
    bgProxiesState.Oe = [
      { url: `https://ipapi.co/json/`, ip: `ip`, country: `country_name` },
      { url: `https://ipwho.is/`, ip: `ip`, country: `country` },
    ];
  },
  initializeListenerRules() {
    bgProxiesState.Yt = 7901;
    bgProxiesState.Xt = [
      1053,
      7890,
      7891,
      7897,
      7898,
      7899,
      ...Array.from({ length: 10 }, (e, t) => 9090 + t),
    ];
    bgProxiesState.Zt = bgProxiesState.Yt;
    bgProxiesState.Qt = `127.0.0.1`;
    bgProxiesState.$t = 65535;
    bgProxiesState.on = RegExp(`[\\u0000-\\u001f\\u007f\\u0085\u2028\u2029]`, `g`);
    bgProxiesState.ln = 1;
    bgProxiesState.un = 65535;
    bgProxiesState.dn = 200;
    bgProxiesState.fn = new Set([
      `COMPATIBLE`,
      `DIRECT`,
      `GLOBAL`,
      `PASS`,
      `REJECT`,
      `REJECT-DROP`,
    ]);
    bgProxiesState.pn = new Set([`compatible`, `direct`, `pass`, `reject`, `rejectdrop`]);
    bgProxiesState.xn = new Set([`http`, `https`, `socks4`, `socks5`]);
    bgProxiesState.Sn = [
      `剩余流量`,
      `套餐到期`,
      `过滤掉`,
      `距离下次`,
      `重置`,
      `官网`,
      `订阅`,
      `有效期`,
      `到期时间`,
      `剩余时间`,
      `流量重置`,
      `请勿`,
      `群组`,
      `客服`,
      `telegram`,
      `教程`,
      `电报群`,
      `防失联`,
      `t.me`,
      `github.com`,
      `客户端`,
      `官网使用文档`,
      `发布页`,
      `频道`,
    ];
    bgProxiesState.wn = {
      http: `http`,
      https: `https`,
      socks: `socks5`,
      socks4: `socks4`,
      socks5: `socks5`,
      socks5h: `socks5`,
    };
    bgProxiesState.Tn = { http: 80, https: 443, socks4: 1080, socks5: 1080 };
    bgProxiesState.Wn = [
      `剩余流量`,
      `套餐到期`,
      `过滤掉`,
      `距离下次`,
      `重置`,
      `官网`,
      `订阅`,
      `有效期`,
      `到期时间`,
      `剩余时间`,
      `流量重置`,
      `请勿`,
      `群组`,
      `客服`,
      `telegram`,
      `教程`,
      `电报群`,
      `防失联`,
      `t.me`,
      `github.com`,
      `客户端`,
      `发布页`,
      `频道`,
    ];
  },
  initializeProxyStore() {
    Object.assign(bgProxiesState.store, {
      addProxy(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let n = await bgPlatformState.t.get(bgPlatformState.r.proxies, []);
          await bgPlatformState.t.set(
            bgPlatformState.r.proxies,
            n.concat({ ...e, id: bgPlatformState.createPrefixedId(`px`) }),
          );
        });
      },
    });
    Object.assign(bgProxiesState.store, {
      addProxies(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i, a] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.proxies, []),
              bgPlatformState.t.get(bgPlatformState.r.accounts, []),
              bgPlatformState.t.get(bgPlatformState.r.sites, []),
            ]),
            o = applyProxyImportPlan(n, i, a, e);
          if (o.changed) {
            let e = { [bgPlatformState.r.proxies]: o.proxies };
            (o.accounts.some((e, t) => e !== i[t]) && (e[bgPlatformState.r.accounts] = o.accounts),
              o.sites.some((e, t) => e !== a[t]) && (e[bgPlatformState.r.sites] = o.sites),
              await bgPlatformState.t.setMany(e));
          }
          return { added: o.added, skipped: o.skipped, upgraded: o.upgraded };
        });
      },
    });
    Object.assign(bgProxiesState.store, {
      syncClashProxies(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i, a] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.proxies, []),
              bgPlatformState.t.get(bgPlatformState.r.accounts, []),
              bgPlatformState.t.get(bgPlatformState.r.sites, []),
            ]),
            o = applyProxyImportPlan(n, i, a, e, `Clash Verge`);
          return (
            o.changed &&
              (await bgPlatformState.t.setMany({
                [bgPlatformState.r.proxies]: o.proxies,
                [bgPlatformState.r.accounts]: o.accounts,
                [bgPlatformState.r.sites]: o.sites,
              })),
            {
              added: o.added,
              skipped: o.skipped,
              upgraded: o.upgraded,
              removed: o.removed,
              keptInUse: o.keptInUse,
            }
          );
        });
      },
    });
    Object.assign(bgProxiesState.store, {
      updateProxy(e, n) {
        return bgPlatformState.withAppDataLock(async () => {
          let i = await bgPlatformState.t.get(bgPlatformState.r.proxies, []);
          await bgPlatformState.t.set(
            bgPlatformState.r.proxies,
            i.map((t) => (t.id === e ? { ...t, ...n } : t)),
          );
        });
      },
    });
    Object.assign(bgProxiesState.store, {
      removeProxy(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i, a] = await Promise.all([
            bgPlatformState.t.get(bgPlatformState.r.proxies, []),
            bgPlatformState.t.get(bgPlatformState.r.sites, []),
            bgPlatformState.t.get(bgPlatformState.r.accounts, []),
          ]);
          await bgPlatformState.t.setMany({
            [bgPlatformState.r.proxies]: n.filter((t) => t.id !== e),
            [bgPlatformState.r.sites]: i.map((t) =>
              t.proxyId === e ? { ...t, proxyId: void 0 } : t,
            ),
            [bgPlatformState.r.accounts]: a.map((t) => {
              if (t.proxyId !== e) return t;
              let n = { ...t, proxyMode: `inherit` };
              return (delete n.proxyId, n);
            }),
          });
        });
      },
    });
    Object.assign(bgProxiesState.store, {
      assignAccountProxies(e) {
        return bgPlatformState.withAppDataLock(async () => {
          let [n, i] = await Promise.all([
              bgPlatformState.t.get(bgPlatformState.r.accounts, []),
              bgPlatformState.t.get(bgPlatformState.r.proxies, []),
            ]),
            a = assignableProxyIds(i),
            o = new Map(e.filter((e) => a.has(e.proxyId)).map((e) => [e.accountId, e]));
          if (!o.size) return { assigned: 0 };
          let s = 0,
            c = n.map((e) => {
              let t = o.get(e.id);
              if (!t) return e;
              s += 1;
              let n = proxyAccounts.normalizeAccount(e, {
                proxyMode: `pool`,
                proxyId: t.proxyId,
              });
              if (t.pinned) return { ...n, proxyPinned: !0 };
              let { proxyPinned: r, ...i } = n;
              return i;
            });
          return (
            s && (await bgPlatformState.t.set(bgPlatformState.r.accounts, c)),
            { assigned: s }
          );
        });
      },
    });
  },
  initializeProxyLeases() {
    bgProxiesState.U = `proxyHolderTabId`;
    bgProxiesState.Yo = Promise.resolve();
    bgProxiesState.W = {
      holder() {
        return serializeLease(() => bgPlatformState.n.get(bgProxiesState.U, null));
      },
      acquire(tabId, proxy) {
        return serializeLease(async () => {
          const holder = await bgPlatformState.n.get(bgProxiesState.U, null),
            holderAlive = holder != null && holder !== tabId ? await hasOpenTab(holder) : false,
            action =
              proxyLeaseActions[
                checkinRules().acquire_proxy_lease(holder ?? 0, tabId, holderAlive)
              ];
          if (action === `refuse`) return false;
          if (action === `replace`) {
            await clearProxy();
            await bgPlatformState.n.remove(bgProxiesState.U);
          }
          await bgPlatformState.n.set(bgProxiesState.U, tabId);
          try {
            await applyProxy(proxy);
            return true;
          } catch (t) {
            throw (
              await clearProxy().catch(() => {}),
              (await bgPlatformState.n.get(bgProxiesState.U, null)) === tabId &&
                (await bgPlatformState.n.remove(bgProxiesState.U)),
              t
            );
          }
        });
      },
      transfer(sourceTabId, targetTabId) {
        return serializeLease(async () => {
          const holder = await bgPlatformState.n.get(bgProxiesState.U, null),
            targetAlive = await hasOpenTab(targetTabId),
            action =
              proxyLeaseActions[
                checkinRules().transfer_proxy_lease(
                  holder ?? 0,
                  sourceTabId,
                  targetTabId,
                  targetAlive,
                )
              ];
          if (action === `refuse`) return false;
          if (action === `transfer`) await bgPlatformState.n.set(bgProxiesState.U, targetTabId);
          return true;
        });
      },
      release(tabId) {
        return serializeLease(async () => {
          const holder = await bgPlatformState.n.get(bgProxiesState.U, null),
            holderAlive = holder != null && holder !== tabId ? await hasOpenTab(holder) : false,
            action =
              proxyLeaseActions[
                checkinRules().release_proxy_lease(holder ?? 0, tabId, holderAlive)
              ];
          if (action === `keep`) return;
          await clearProxy();
          await bgPlatformState.n.remove(bgProxiesState.U);
        });
      },
      recover(allowedTabIds = []) {
        return serializeLease(async () => {
          const holder = await bgPlatformState.n.get(bgProxiesState.U, null);
          if (holder == null) return;
          const alive = await hasOpenTab(holder),
            action =
              proxyLeaseActions[
                checkinRules().recover_proxy_lease(holder, allowedTabIds.includes(holder), alive)
              ];
          if (action === `clear`) {
            await clearProxy();
            await bgPlatformState.n.remove(bgProxiesState.U);
          }
        });
      },
    };
    bgProxiesState.as = new Set([`http:`, `https:`]);
    bgProxiesState.os = new Set([`compatible`, `direct`, `pass`, `reject`, `rejectdrop`]);
    bgProxiesState.ss = new Set([
      `fallback`,
      `loadbalance`,
      `relay`,
      `selector`,
      `smart`,
      `urltest`,
    ]);
    bgProxiesState.cs = new Set([
      `COMPATIBLE`,
      `DIRECT`,
      `GLOBAL`,
      `PASS`,
      `REJECT`,
      `REJECT-DROP`,
    ]);
    bgProxiesState.ms = [9097, 9090, 9095, 9096, 9091, 9092, 9093, 9094, 9098, 9099];
  },
  initializeListenerAlarm() {
    bgProxiesState.Bp = `listener-sync`;
  },
  initializeNetworkLock() {
    bgProxiesState.Dm = `networkToolLock`;
    bgProxiesState.Om = 3e5;
  },
  initializeProxyTimeouts() {
    bgProxiesState.rh = 64;
    bgProxiesState.ih = 8e3;
    bgProxiesState.ah = 1500;
    bgProxiesState.ph = 2097152;
    bgProxiesState.mh = 15e3;
  },
};

function handleSubscriptionAlarm(alarm) {
  if (alarm.name === bgProxiesState.Bp) autoSyncSubscription().catch(() => {});
}

export const proxyService = Object.freeze({
  createSubscriptionAlarm: () => chrome.alarms.create(bgProxiesState.Bp, { periodInMinutes: 360 }),
  handleAlarm: handleSubscriptionAlarm,
  captureSession: captureSession,
  refreshBalances: refreshBalances,
  assignableProxyIds: assignableProxyIds,
  assertAssignableProxy: assertAssignableProxy,
  getLeaseHolder: () => bgProxiesState.W.holder(),
  canRecoverLease: canRecoverLease,
  networkOperationBlock: networkOperationBlock,
  describeConnectionError: describeConnectionError,
  getControlledProxy: getControlledProxy,
  describeProxyMismatch: describeProxyMismatch,
  getNetworkOperation: getNetworkOperation,
  normalizeEndpoint: normalizeEndpoint,
  describeNavigationError: describeNavigationError,
  isTopFrame: isTopFrame,
  findLearningSession: findLearningSession,
  matchesControlledProxy: matchesControlledProxy,
  createOperationQueue: createOperationQueue,
  list: () => bgPlatformState.t.get(bgPlatformState.r.proxies, []),
  add: (...args) => bgProxiesState.store.addProxy(...args),
  importMany: (...args) => bgProxiesState.store.addProxies(...args),
  update: (...args) => bgProxiesState.store.updateProxy(...args),
  remove: (...args) => bgProxiesState.store.removeProxy(...args),
  assignAccounts: (...args) => bgProxiesState.store.assignAccountProxies(...args),
  acquire: (...args) => bgProxiesState.W.acquire(...args),
  transfer: (...args) => bgProxiesState.W.transfer(...args),
  release: (...args) => bgProxiesState.W.release(...args),
  recover: (...args) => bgProxiesState.W.recover(...args),
  handleMessage: handleProxiesMessage,
  handleMutation: handleProxiesMutation,
});
