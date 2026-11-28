import { discoverIdentityEndpoints, discoverIdentityResponse } from './account-identity.js';

const channel = 'aah-current-session-v1';
const lifetimeMs = 15000;
const maxBodyBytes = 256 * 1024;
const accountAction =
  /(?:^|\/)(?:log[-_]?in|sign[-_]?in|log[-_]?out|sign[-_]?out|authenticate)(?:\/|$)/i;
const logoutAction = /(?:^|\/)(?:log[-_]?out|sign[-_]?out)(?:\/|$)/i;

function currentUserEndpoint(url, origin) {
  return discoverIdentityEndpoints([url.href], origin).length > 0;
}

/** 只保留当前用户候选地址及有效状态，不保存身份、请求头或响应正文。 */
export class SessionObservationStore {
  constructor(origin, now = () => Date.now(), getBaseUrl = () => origin) {
    this.origin = origin;
    this.now = now;
    this.getBaseUrl = getBaseUrl;
    this.generation = 0;
    this.sequence = 0;
    this.invalidatedThrough = 0;
    this.entries = new Map();
  }

  reset() {
    this.generation += 1;
    this.invalidatedThrough = 0;
    this.entries.clear();
  }

  shouldObserve(request) {
    return request.method === 'GET' && currentUserEndpoint(request.url, this.origin);
  }

  candidates() {
    return this.snapshot().map(({ endpoint, method, sequence, replayable }) => ({
      endpoint,
      method,
      sequence,
      replayable,
    }));
  }

  begin(address, method = 'GET') {
    const url = new URL(address, this.getBaseUrl());
    method = method.toUpperCase();
    if (logoutAction.test(url.pathname) || (method !== 'GET' && accountAction.test(url.pathname)))
      this.reset();
    return { url, method, generation: this.generation, sequence: ++this.sequence };
  }

  receive(request, status, body, responseUrl = request.url.href) {
    if (
      request.generation !== this.generation ||
      request.sequence < this.invalidatedThrough ||
      !this.shouldObserve(request)
    )
      return;
    const { url, method } = request;
    const key = `${url.origin}${url.pathname}`;
    const previous = this.entries.get(key);
    // 按请求发起顺序取较新的结果，晚回来的旧请求不能覆盖新账号。
    if (previous && previous.sequence > request.sequence) return;
    const identity =
      status >= 200 && status < 300 && responseUrl === url.href
        ? discoverIdentityResponse(body).identity
        : null;
    if (!identity) {
      // 失败只使此前的结果失效；已经发出的较新请求仍可提供新的读取位置。
      this.invalidatedThrough = request.sequence;
      for (const [endpoint, entry] of this.entries)
        if (entry.sequence <= request.sequence) this.entries.delete(endpoint);
    }
    this.entries.set(key, {
      endpoint: key,
      method,
      sequence: request.sequence,
      observedAt: this.now(),
      replayable: !!identity,
    });
    if (this.entries.size > 8) this.entries.delete(this.entries.keys().next().value);
  }

  snapshot() {
    return [...this.entries.values()].filter(
      // 拒绝结果的读取位置保留到新响应或登录切换，不能过期后改用页面旧身份。
      (entry) => !entry.replayable || this.now() - entry.observedAt <= lifetimeMs,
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

/** 在 MAIN world、document_start 执行，观察网页原请求，保留原 Promise 和响应。 */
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
      request = store.begin(
        typeof input === 'string' || input instanceof URL ? String(input) : input.url,
        options?.method ?? input.method ?? 'GET',
      );
    } catch {
      // 旁路解析不能把原请求的 Promise 拒绝改成同步异常。
      return operation;
    }
    void operation
      .then((response) => {
        if (!store.shouldObserve(request)) return;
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
  const originalSend = prototype.send;
  const requests = new WeakMap();
  prototype.open = function (method, url) {
    requests.delete(this);
    const result = Reflect.apply(originalOpen, this, arguments);
    try {
      requests.set(this, { method, url: new URL(url, window.document.baseURI).href });
    } catch {
      // URL 观察失败不能改变原生 XHR.open 的返回或异常。
    }
    return result;
  };
  prototype.send = function () {
    const { url, method } = requests.get(this);
    const request = store.begin(url, method);
    this.addEventListener(
      'loadend',
      () => {
        if (!store.shouldObserve(request)) return;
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
          // 旁路读取失败只意味着没有新增证据，不改变网页的请求结果。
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
    if (event.data.action === 'read')
      window.postMessage(
        {
          channel,
          action: 'snapshot',
          requestId: event.data.requestId,
          entries: store.candidates(),
        },
        window.location.origin,
      );
  });
  return store;
}

/** 网页消息只提供候选地址；身份字段必须由隔离环境重新读取。 */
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
    pending.delete(event.data.requestId);
    clearTimeout(request.timer);
    request.resolve(event.data.entries);
  });
  return {
    reset() {
      window.postMessage({ channel, action: 'reset' }, window.location.origin);
    },
    async read(site) {
      const requestId = `${prefix}:${++sequence}`;
      const entries = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          resolve([]);
        }, 150);
        pending.set(requestId, { resolve, timer });
        window.postMessage({ channel, action: 'read', requestId }, window.location.origin);
      });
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
      const latest = candidates[0];
      if (!latest) return null;
      return {
        source: 'observed-candidate',
        identitySource: { endpoint: new URL(latest.endpoint).pathname },
      };
    },
  };
}
