import {
  discoverIdentityEndpoints,
  discoverIdentityResponse,
  isIdentitySessionRejected,
  parseIdentityResponse,
  readIdentitySource,
} from './account-identity.js';

const channel = 'aah-current-session-v1';
const lifetimeMs = 15000;
const maxBodyBytes = 256 * 1024;
const accountAction =
  /(?:^|\/)(?:log[-_]?in|sign[-_]?in|log[-_]?out|sign[-_]?out|authenticate)(?:\/|$)/i;
const logoutAction = /(?:^|\/)(?:log[-_]?out|sign[-_]?out)(?:\/|$)/i;

function currentUserEndpoint(url, origin) {
  return discoverIdentityEndpoints([url.href], origin).length > 0;
}

function bearerAuthorization(headers) {
  const authorization = new Headers(headers).get('Authorization');
  return /^Bearer\s+\S+$/i.test(authorization) ? authorization : null;
}

function authenticationBundle(body, rejected) {
  if (rejected || !body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (body.success === true)
    return body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? body.data
      : null;
  if (/^(?:0|200)$/.test(String(body.code ?? '').trim()))
    return body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? body.data
      : null;
  return null;
}

function bearerSessionToken(bundle) {
  if (!bundle || typeof bundle.access_token !== 'string' || !/^\S+$/.test(bundle.access_token))
    return null;
  const tokenType = bundle.token_type;
  if (tokenType != null && !/^Bearer$/i.test(String(tokenType).trim())) return null;
  return bundle.access_token;
}

function loginIdentityEndpoint(url) {
  const match = url.pathname.match(/^(.*\/auth)\/login(?:\/2fa)?\/?$/i);
  return match ? `${match[1]}/me` : null;
}

export class SessionObservationStore {
  constructor(origin, now = () => Date.now(), getBaseUrl = () => origin) {
    this.origin = origin;
    this.now = now;
    this.getBaseUrl = getBaseUrl;
    this.generation = 0;
    this.sequence = 0;
    this.entries = new Map();
    this.inFlight = new Map();
    this.authorization = null;
    this.loginIdentity = null;
    this.authenticationRejected = false;
    this.waiters = new Set();
  }

  reset() {
    this.generation += 1;
    this.entries.clear();
    this.inFlight.clear();
    this.authorization = null;
    this.loginIdentity = null;
    this.authenticationRejected = false;
    this.notify();
  }

  shouldObserve(request) {
    return request.method === 'GET' && currentUserEndpoint(request.url, this.origin);
  }

  authenticationRequest(request) {
    return (
      request.url.origin === this.origin &&
      request.method === 'POST' &&
      !logoutAction.test(request.url.pathname) &&
      (accountAction.test(request.url.pathname) ||
        request.url.pathname === '/api/user/auth/refresh')
    );
  }

  shouldReadResponse(request) {
    return this.shouldObserve(request) || this.authenticationRequest(request);
  }

  candidates() {
    const entries = new Map(this.snapshot().map((entry) => [entry.endpoint, entry]));
    for (const request of this.inFlight.values())
      if (this.shouldObserve(request))
        entries.set(`${request.url.origin}${request.url.pathname}`, {
          endpoint: `${request.url.origin}${request.url.pathname}`,
          method: request.method,
          sequence: request.sequence,
          replayable: false,
          pending: true,
        });
    return [...entries.values()].map(({ endpoint, method, sequence, replayable, pending }) => ({
      endpoint,
      method,
      sequence,
      replayable,
      ...(pending ? { pending: true } : {}),
      ...(this.authorization ? { authorization: this.authorization.value } : {}),
    }));
  }

  waitingForSession(statusOnly) {
    if (!this.inFlight.size) return false;
    if (statusOnly || !this.candidates().some((entry) => entry.authorization)) return true;
    return [...this.inFlight.values()].some(
      (request) =>
        this.authenticationRequest(request) &&
        request.sequence > (this.authorization?.sequence ?? 0),
    );
  }

  notify() {
    for (const waiter of this.waiters) waiter();
  }

  waitForSession(timeoutMs, statusOnly) {
    if (timeoutMs <= 0) return Promise.resolve();
    const generation = this.generation;
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(changed);
        resolve();
      };
      const changed = () => {
        if (generation !== this.generation || !this.waitingForSession(statusOnly)) finish();
      };
      const timer = setTimeout(finish, timeoutMs);
      this.waiters.add(changed);
    });
  }

  begin(address, method = 'GET', authorization = null) {
    const url = new URL(address, this.getBaseUrl());
    method = method.toUpperCase();
    if (
      url.origin === this.origin &&
      (logoutAction.test(url.pathname) || (method !== 'GET' && accountAction.test(url.pathname)))
    )
      this.reset();
    const request = {
      url,
      method,
      authorization,
      sequence: ++this.sequence,
    };
    if (this.shouldReadResponse(request)) this.inFlight.set(request.sequence, request);
    if (this.shouldObserve(request) && authorization)
      this.authorization = { value: authorization, sequence: request.sequence };
    this.notify();
    return request;
  }

  discardOlderRequests(sequence) {
    for (const pendingSequence of this.inFlight.keys())
      if (pendingSequence < sequence) this.inFlight.delete(pendingSequence);
  }

  receive(request, status, body, responseUrl = request.url.href, jsonResponse = body !== null) {
    if (!this.inFlight.delete(request.sequence)) return;
    const rejected =
      status === 401 || (status === 403 && jsonResponse) || isIdentitySessionRejected(body);
    if (this.authenticationRequest(request)) {
      const bundle = authenticationBundle(body, rejected);
      const accessToken = bearerSessionToken(bundle);
      const acknowledged =
        status >= 200 &&
        status < 300 &&
        responseUrl === request.url.href &&
        request.sequence >= (this.authorization?.sequence ?? 0);
      if (acknowledged && accessToken) {
        this.authorization = {
          value: `Bearer ${accessToken}`,
          sequence: request.sequence,
        };
        this.authenticationRejected = false;
        const endpoint = loginIdentityEndpoint(request.url);
        const identity = endpoint ? parseIdentityResponse(body) : null;
        if (endpoint && identity && !identity.identityConflict)
          this.loginIdentity = {
            endpoint,
            authorization: `Bearer ${accessToken}`,
            identity: {
              ...(identity.userId ? { userId: identity.userId } : {}),
              ...(identity.username ? { username: identity.username } : {}),
              ...(identity.email ? { email: identity.email } : {}),
            },
            sequence: request.sequence,
            observedAt: this.now(),
          };
      }
      if (rejected && request.sequence >= (this.authorization?.sequence ?? 0)) {
        this.authorization = null;
        this.loginIdentity = null;
        this.authenticationRejected = true;
        this.discardOlderRequests(request.sequence);
        for (const [endpoint, entry] of this.entries)
          this.entries.set(endpoint, {
            endpoint,
            method: entry.method,
            sequence: request.sequence,
            observedAt: this.now(),
            replayable: false,
          });
      }
      this.notify();
      return;
    }
    const { url, method } = request;
    const key = `${url.origin}${url.pathname}`;
    this.discardOlderRequests(request.sequence);
    const identity =
      status >= 200 && status < 300 && responseUrl === url.href
        ? discoverIdentityResponse(body).identity
        : null;
    if (identity) this.authenticationRejected = false;
    else {
      if (rejected && request.sequence >= (this.authorization?.sequence ?? 0))
        this.authenticationRejected = true;
      for (const [endpoint, entry] of this.entries)
        if (entry.sequence <= request.sequence) this.entries.delete(endpoint);
      if (this.loginIdentity && this.loginIdentity.sequence <= request.sequence)
        this.loginIdentity = null;
      if (
        request.authorization === this.authorization?.value &&
        request.sequence >= this.authorization.sequence
      )
        this.authorization = null;
    }
    if (
      identity &&
      !request.authorization &&
      request.sequence >= (this.authorization?.sequence ?? 0)
    )
      this.authorization = null;
    this.entries.set(key, {
      endpoint: key,
      method,
      sequence: request.sequence,
      observedAt: this.now(),
      replayable: !!identity,
      ...(identity && request.authorization ? { authorization: request.authorization } : {}),
    });
    if (this.entries.size > 8) this.entries.delete(this.entries.keys().next().value);
    this.notify();
  }

  snapshot() {
    return [...this.entries.values()].filter(
      (entry) =>
        !entry.replayable ||
        entry.authorization ||
        this.authorization ||
        this.now() - entry.observedAt <= lifetimeMs,
    );
  }

  loginIdentityHint() {
    if (!this.loginIdentity) return null;
    if (this.now() - this.loginIdentity.observedAt > lifetimeMs) {
      this.loginIdentity = null;
      return null;
    }
    return {
      endpoint: this.loginIdentity.endpoint,
      authorization: this.loginIdentity.authorization,
      identity: { ...this.loginIdentity.identity },
    };
  }
}

async function readJsonCopy(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBodyBytes) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function installSessionObserver(window) {
  const store = new SessionObservationStore(
    window.location.origin,
    () => Date.now(),
    () => window.document.baseURI,
  );
  const originalFetch = window.fetch;
  window.fetch = function (input, options) {
    const operation = Reflect.apply(originalFetch, this, arguments);
    let request;
    try {
      const address = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      const method = String(options?.method ?? input.method ?? 'GET').toUpperCase();
      const url = new URL(address, window.document.baseURI);
      request = store.begin(
        address,
        method,
        store.shouldObserve({ url, method })
          ? bearerAuthorization(options?.headers ?? input.headers)
          : null,
      );
    } catch {
      return operation;
    }
    void operation
      .then((response) => {
        if (!store.shouldReadResponse(request)) return;
        const jsonResponse = (response.headers.get('content-type') ?? '')
          .toLowerCase()
          .includes('json');
        if (!response.ok || !jsonResponse || !response.body) {
          store.receive(request, response.status, null, response.url, jsonResponse);
          return;
        }
        void readJsonCopy(response.clone())
          .then((body) => store.receive(request, response.status, body, response.url))
          .catch(() => store.receive(request, response.status, null, response.url));
      })
      .catch(() => store.receive(request, 0, null));
    return operation;
  };

  const prototype = window.XMLHttpRequest.prototype;
  const originalOpen = prototype.open;
  const originalSetRequestHeader = prototype.setRequestHeader;
  const originalSend = prototype.send;
  const requests = new WeakMap();
  prototype.open = function (method, url) {
    requests.delete(this);
    const result = Reflect.apply(originalOpen, this, arguments);
    try {
      const address = new URL(url, window.document.baseURI);
      requests.set(this, {
        method,
        url: address.href,
        observe: store.shouldObserve({ url: address, method: String(method).toUpperCase() }),
        headers: new Headers(),
      });
    } catch {}
    return result;
  };
  prototype.setRequestHeader = function (name, value) {
    const result = Reflect.apply(originalSetRequestHeader, this, arguments);
    const request = requests.get(this);
    if (request.observe && String(name).toLowerCase() === 'authorization')
      request.headers.append(name, value);
    return result;
  };
  prototype.send = function () {
    const { url, method, headers } = requests.get(this);
    const request = store.begin(url, method, bearerAuthorization(headers));
    this.addEventListener(
      'loadend',
      () => {
        if (!store.shouldReadResponse(request)) return;
        const jsonResponse = (this.getResponseHeader('content-type') ?? '')
          .toLowerCase()
          .includes('json');
        if (this.status < 200 || this.status >= 300 || !jsonResponse) {
          store.receive(request, this.status, null, this.responseURL, jsonResponse);
          return;
        }
        try {
          const body =
            this.responseType === 'json'
              ? this.response
              : this.responseType === '' || this.responseType === 'text'
                ? this.responseText.length <= maxBodyBytes
                  ? JSON.parse(this.responseText)
                  : null
                : null;
          store.receive(request, this.status, body, this.responseURL);
        } catch {
          store.receive(request, this.status, null, this.responseURL);
        }
      },
      { once: true },
    );
    return Reflect.apply(originalSend, this, arguments);
  };

  window.addEventListener('message', (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      event.data?.channel !== channel
    )
      return;
    if (event.data.action === 'reset') store.reset();
    if (event.data.action === 'read') {
      const { requestId, statusOnly, timeoutMs } = event.data;
      const reply = (pending) => {
        const snapshot = {
          channel,
          action: 'snapshot',
          requestId,
          sessionRejected: store.authenticationRejected,
          pendingSession: store.waitingForSession(statusOnly),
          ...(pending ? { pending: true } : {}),
        };
        if (!statusOnly) {
          snapshot.entries = store.candidates();
          if (store.authorization) snapshot.authorization = store.authorization.value;
          const loginIdentity = store.loginIdentityHint();
          if (loginIdentity) snapshot.loginIdentity = loginIdentity;
        }
        window.postMessage(snapshot, window.location.origin);
      };
      if (store.waitingForSession(statusOnly)) {
        reply(true);
        void store
          .waitForSession(Math.min(timeoutMs ?? 1500, 1500), statusOnly)
          .then(() => reply(false));
      } else reply(false);
    }
  });
  return store;
}

export function createSessionEvidenceClient(window) {
  let sequence = 0;
  const pending = new Map();
  const prefix = Math.random().toString(36).slice(2);
  window.addEventListener('message', (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      event.data?.channel !== channel ||
      event.data.action !== 'snapshot' ||
      typeof event.data.requestId !== 'string'
    )
      return;
    const request = pending.get(event.data.requestId);
    if (!request) return;
    if (event.data.pending === true) {
      request.snapshot = event.data;
      if (!request.waiting) {
        request.waiting = true;
        clearTimeout(request.timer);
        request.timer = setTimeout(() => {
          pending.delete(event.data.requestId);
          request.resolve({
            ...request.snapshot,
            pendingSession: true,
            observerTimeout: 'session',
          });
        }, request.timeoutMs + 150);
      }
      return;
    }
    pending.delete(event.data.requestId);
    clearTimeout(request.timer);
    request.resolve(event.data);
  });
  return {
    reset() {
      window.postMessage({ channel, action: 'reset' }, window.location.origin);
    },
    async read(site, options = {}) {
      const requestId = `${prefix}:${++sequence}`;
      const timeoutMs = Math.min(options.timeoutMs ?? 1500, 1500);
      const snapshot = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          resolve({ entries: [], observerTimeout: 'response' });
        }, 150);
        pending.set(requestId, { resolve, timer, timeoutMs });
        window.postMessage(
          { channel, action: 'read', requestId, timeoutMs, statusOnly: options.statusOnly },
          window.location.origin,
        );
      });
      if (options.statusOnly)
        return { sessionRejected: snapshot.sessionRejected, pending: snapshot.pendingSession };
      if (snapshot.observerTimeout)
        options.diagnostics?.push(
          snapshot.observerTimeout === 'response'
            ? '网页请求观察器未在 150 毫秒内回应；暂时无法判断是否捕获了当前用户请求'
            : '等待网页当前用户或登录刷新请求完成超时；保留已收到的读取线索，仍需独立读取当前用户资料',
        );
      const entries = snapshot.entries;
      const siteOrigin = new URL(site.loginUrl).origin;
      const candidates = (Array.isArray(entries) ? entries.slice(0, 8) : [])
        .filter((entry) => {
          if (
            !entry ||
            typeof entry.endpoint !== 'string' ||
            entry.method !== 'GET' ||
            typeof entry.replayable !== 'boolean'
          )
            return false;
          try {
            const url = new URL(entry.endpoint);
            return (
              url.origin === window.location.origin &&
              url.origin === siteOrigin &&
              !url.search &&
              !url.hash &&
              discoverIdentityEndpoints([url.href], url.origin).includes(url.pathname)
            );
          } catch {
            return false;
          }
        })
        .sort((left, right) => right.sequence - left.sequence);
      const loginHint = snapshot.loginIdentity;
      let loginCandidate = null;
      if (
        loginHint &&
        typeof loginHint === 'object' &&
        typeof loginHint.authorization === 'string' &&
        /^Bearer\s+\S+$/i.test(loginHint.authorization)
      ) {
        try {
          const url = new URL(loginHint.endpoint, siteOrigin);
          if (
            url.origin === window.location.origin &&
            url.origin === siteOrigin &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash &&
            discoverIdentityEndpoints([url.href], siteOrigin).includes(url.pathname)
          ) {
            const hintIdentity =
              loginHint.identity &&
              typeof loginHint.identity === 'object' &&
              !Array.isArray(loginHint.identity)
                ? Object.fromEntries(
                    ['userId', 'username', 'email'].flatMap((field) => {
                      const value = loginHint.identity[field];
                      return typeof value === 'string' && value.trim()
                        ? [[field, value.trim()]]
                        : [];
                    }),
                  )
                : {};
            loginCandidate = {
              endpoint: url.href,
              authorization: loginHint.authorization,
              ...(Object.keys(hintIdentity).length ? { loginIdentity: hintIdentity } : {}),
            };
          }
        } catch {}
      }
      let latest = candidates[0];
      if (
        latest &&
        loginCandidate &&
        new URL(latest.endpoint, siteOrigin).pathname ===
          new URL(loginCandidate.endpoint, siteOrigin).pathname
      )
        latest = {
          ...latest,
          ...(!latest.authorization ? { authorization: loginCandidate.authorization } : {}),
          ...(loginCandidate.loginIdentity ? { loginIdentity: loginCandidate.loginIdentity } : {}),
        };
      const configuredEndpoint =
        site.tokenConfig?.identityEndpoint || readIdentitySource(site)?.endpoint;
      if (
        configuredEndpoint &&
        typeof snapshot.authorization === 'string' &&
        /^Bearer\s+\S+$/i.test(snapshot.authorization)
      ) {
        try {
          const url = new URL(configuredEndpoint, siteOrigin);
          if (
            url.origin === window.location.origin &&
            url.origin === siteOrigin &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash
          )
            latest = {
              endpoint: url.href,
              authorization: snapshot.authorization,
              replayable: false,
            };
        } catch {}
      }
      if (!latest) latest = loginCandidate;
      if (!latest) {
        if (!snapshot.observerTimeout && !snapshot.sessionRejected && !snapshot.pendingSession)
          options.diagnostics?.push('网页请求观察器已回应，但尚未捕获可供独立读取的当前用户请求');
        return snapshot.sessionRejected || snapshot.pendingSession
          ? {
              source: 'observed-candidate',
              ...(snapshot.sessionRejected ? { sessionRejected: true } : {}),
              ...(snapshot.pendingSession ? { pending: true } : {}),
            }
          : null;
      }
      return {
        source: 'observed-candidate',
        identitySource: { endpoint: new URL(latest.endpoint, siteOrigin).pathname },
        ...(latest.pending || snapshot.pendingSession ? { pending: true } : {}),
        ...(snapshot.sessionRejected ? { sessionRejected: true } : {}),
        ...(typeof latest.authorization === 'string' && /^Bearer\s+\S+$/i.test(latest.authorization)
          ? { authorization: latest.authorization }
          : {}),
        ...(latest.loginIdentity ? { loginIdentity: latest.loginIdentity } : {}),
      };
    },
  };
}
