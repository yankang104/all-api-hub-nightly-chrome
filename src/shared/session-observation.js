import {
  discoverIdentityEndpoints,
  discoverIdentityResponse,
  isIdentitySessionRejected,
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

export class SessionObservationStore {
  constructor(origin, now = () => Date.now(), getBaseUrl = () => origin) {
    this.origin = origin;
    this.now = now;
    this.getBaseUrl = getBaseUrl;
    this.generation = 0;
    this.sequence = 0;
    this.invalidatedThrough = 0;
    this.entries = new Map();
    this.inFlight = new Map();
    this.authorization = null;
    this.authenticationRejected = false;
    this.waiters = new Set();
  }

  reset() {
    this.generation += 1;
    this.invalidatedThrough = 0;
    this.entries.clear();
    this.inFlight.clear();
    this.authorization = null;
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
      if (this.shouldObserve(request) && request.sequence >= this.invalidatedThrough)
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

  waitingForSession() {
    if (!this.inFlight.size) return false;
    if (!this.candidates().some((entry) => entry.authorization)) return true;
    return [...this.inFlight.values()].some(
      (request) =>
        this.authenticationRequest(request) &&
        request.sequence > (this.authorization?.sequence ?? 0),
    );
  }

  notify() {
    for (const waiter of this.waiters) waiter();
  }

  waitForSession(timeoutMs) {
    if (!this.waitingForSession() || timeoutMs <= 0) return Promise.resolve();
    const generation = this.generation;
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.waiters.delete(changed);
        resolve();
      };
      const changed = () => {
        if (generation !== this.generation || !this.waitingForSession()) finish();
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
      generation: this.generation,
      sequence: ++this.sequence,
    };
    if (this.shouldReadResponse(request)) this.inFlight.set(request.sequence, request);
    if (this.shouldObserve(request) && authorization)
      this.authorization = { value: authorization, sequence: request.sequence };
    this.notify();
    return request;
  }

  receive(request, status, body, responseUrl = request.url.href) {
    this.inFlight.delete(request.sequence);
    if (
      request.generation !== this.generation ||
      request.sequence < this.invalidatedThrough ||
      !this.shouldReadResponse(request)
    ) {
      this.notify();
      return;
    }
    if (this.authenticationRequest(request)) {
      const rejected = status === 401 || isIdentitySessionRejected(body);
      const bundle = body?.success === true && !rejected ? body.data : null;
      if (
        status >= 200 &&
        status < 300 &&
        responseUrl === request.url.href &&
        bundle?.token_type === 'Bearer' &&
        typeof bundle.access_token === 'string' &&
        /^\S+$/.test(bundle.access_token) &&
        request.sequence >= (this.authorization?.sequence ?? 0)
      ) {
        this.authorization = {
          value: `Bearer ${bundle.access_token}`,
          sequence: request.sequence,
        };
        this.authenticationRejected = false;
      }
      if (rejected && request.sequence >= (this.authorization?.sequence ?? 0)) {
        this.authorization = null;
        this.authenticationRejected = true;
        this.invalidatedThrough = request.sequence;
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
    const previous = this.entries.get(key);

    if (previous && previous.sequence > request.sequence) {
      this.notify();
      return;
    }
    const identity =
      status >= 200 && status < 300 && responseUrl === url.href
        ? discoverIdentityResponse(body).identity
        : null;
    if (identity) this.authenticationRejected = false;
    if (!identity) {
      this.invalidatedThrough = request.sequence;
      for (const [endpoint, entry] of this.entries)
        if (entry.sequence <= request.sequence) this.entries.delete(endpoint);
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
        const type = (response.headers.get('content-type') ?? '').toLowerCase();
        if (!response.ok || !type.includes('json') || !response.body) {
          store.receive(request, response.status, null, response.url);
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
        const type = (this.getResponseHeader('content-type') ?? '').toLowerCase();
        if (this.status < 200 || this.status >= 300 || !type.includes('json')) {
          store.receive(request, this.status, null, this.responseURL);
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
      const reply = (pending) =>
        window.postMessage(
          {
            channel,
            action: 'snapshot',
            requestId: event.data.requestId,
            entries: store.candidates(),
            ...(store.authorization ? { authorization: store.authorization.value } : {}),
            sessionRejected: store.authenticationRejected,
            pendingSession: store.waitingForSession(),
            ...(pending ? { pending: true } : {}),
          },
          window.location.origin,
        );
      if (store.waitingForSession()) {
        reply(true);
        void store
          .waitForSession(Math.min(event.data.timeoutMs ?? 1500, 1500))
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
      if (!request.waiting) {
        request.waiting = true;
        clearTimeout(request.timer);
        request.timer = setTimeout(() => {
          pending.delete(event.data.requestId);
          request.resolve({ entries: [] });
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
          resolve({ entries: [] });
        }, 150);
        pending.set(requestId, { resolve, timer, timeoutMs });
        window.postMessage(
          { channel, action: 'read', requestId, timeoutMs },
          window.location.origin,
        );
      });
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
      let latest = candidates[0];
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
      if (!latest)
        return snapshot.sessionRejected || snapshot.pendingSession
          ? {
              source: 'observed-candidate',
              ...(snapshot.sessionRejected ? { sessionRejected: true } : {}),
              ...(snapshot.pendingSession ? { pending: true } : {}),
            }
          : null;
      return {
        source: 'observed-candidate',
        identitySource: { endpoint: new URL(latest.endpoint).pathname },
        ...(latest.pending || snapshot.pendingSession ? { pending: true } : {}),
        ...(snapshot.sessionRejected ? { sessionRejected: true } : {}),
        ...(typeof latest.authorization === 'string' && /^Bearer\s+\S+$/i.test(latest.authorization)
          ? { authorization: latest.authorization }
          : {}),
      };
    },
  };
}
