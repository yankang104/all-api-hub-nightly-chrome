(() => {
  // src/shared/account-identity.js
  function normalizeIdentityFieldValue(field, value) {
    if (typeof value !== "string") return void 0;
    const text = value.trim();
    if (!text || text.length > 128 || /[\r\n*•●]/.test(text)) return void 0;
    if (field === "userId") return /^[\w.:-]{1,128}$/.test(text) ? text : void 0;
    if (field === "email")
      return /^[\p{L}\p{N}._+%-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(text) ? text : void 0;
    if (field === "username")
      return /^[\p{L}\p{N}@][\p{L}\p{N}._+@'-]{1,79}$/u.test(text) ? text : void 0;
    return field === "displayName" ? text : void 0;
  }
  function discoverIdentityEndpoints(entries, origin) {
    const result = [];
    for (const entry of entries ?? []) {
      try {
        const url = new URL(typeof entry === "string" ? entry : entry.name, origin);
        if (url.origin !== origin || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash || /\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{20,})(?:\/|$)/i.test(url.pathname) || /(?:logout|signout|login|signin|register|check.?in|claim|delete|remove|token|keys?|invite|referral|list|search)/i.test(
          url.pathname
        ) || /\/(?:users|members)(?:\/|$)|\/(?:user|account)\/(?!(?:me|self|whoami|who-am-i|current(?:[-_]?(?:user|account))?|info|userinfo|user[-_]?info|profile)(?:\/|$))/i.test(
          url.pathname
        ) || !/(?:^|\/)(?:me|self|whoami|who-am-i|current[-_]?user|current[-_]?account|userinfo|user[-_]?info)(?:\/profile)?\/?$|\/(?:user|account)\/(?:current|info|profile)\/?$|^\/(?:api\/(?:v\d+\/)?)?profile\/?$/i.test(
          url.pathname
        ))
          continue;
        if (!result.includes(url.pathname)) result.push(url.pathname);
        if (result.length >= 6) break;
      } catch {
      }
    }
    return result;
  }
  function isIdentitySessionRejected(response) {
    const rejectionCode = /^(?:401|403)$/;
    const rejectionMessage = /unauthori[sz]ed|forbidden|login required/i;
    return rejectionCode.test(String(response?.code ?? "").trim()) || rejectionCode.test(String(response?.status ?? "").trim()) || /^(?:unauthori[sz]ed|forbidden)$/i.test(String(response?.status ?? "").trim()) || rejectionMessage.test(String(response?.message ?? "")) || rejectionMessage.test(String(response?.error ?? ""));
  }
  function parseIdentityResponse(response, fieldPaths) {
    const record = (value) => !!value && typeof value === "object" && !Array.isArray(value);
    const successful = (value) => {
      if (value.success === false || value.ok === false || value.status === false) return false;
      if (Array.isArray(value.errors) && value.errors.length) return false;
      if (isIdentitySessionRejected(value) || /^(?:error|failed|failure)$/i.test(String(value.status ?? "")))
        return false;
      return value.code == null || /^(?:0|200|success|ok)$/i.test(String(value.code).trim());
    };
    const scalar = (value) => {
      if (typeof value === "string" && value.trim()) return value.trim();
      if (Number.isFinite(value)) return String(value);
    };
    const identifier = (value) => {
      if (typeof value === "number")
        return Number.isSafeInteger(value) && value >= 0 ? String(value) : void 0;
      if (typeof value === "string" && /^[\w.:-]{1,128}$/.test(value.trim())) return value.trim();
    };
    const containers = [
      "user",
      "current_user",
      "currentUser",
      "viewer",
      "user_info",
      "userInfo",
      "profile",
      "identity",
      "account",
      "current_account",
      "currentAccount",
      "me"
    ];
    const candidates = [];
    const conflictingIds = /* @__PURE__ */ new Set();
    const seen = /* @__PURE__ */ new Set();
    function collect(value, depth = 0) {
      if (!record(value) || depth > 4 || seen.has(value) || !successful(value)) return;
      seen.add(value);
      const envelopes = ["data", "result"].filter((key) => record(value[key]));
      if (Object.prototype.hasOwnProperty.call(value, "data") || envelopes.length) {
        for (const key of envelopes) collect(value[key], depth + 1);
        for (const key of containers) if (record(value[key])) collect(value[key], depth + 1);
        return;
      }
      const nested = containers.filter((key) => record(value[key]));
      const ids2 = new Set(
        [value.id, value.user_id, value.userId, value.uid, value.account_id, value.accountId].map(identifier).filter(Boolean)
      );
      if (ids2.size > 1) for (const id of ids2) conflictingIds.add(id);
      const identity = {
        userId: ids2.size === 1 ? [...ids2][0] : void 0,
        username: scalar(value.username) ?? scalar(value.user_name) ?? scalar(value.login) ?? scalar(value.handle),
        email: scalar(value.email),
        displayName: scalar(value.display_name) ?? scalar(value.displayName) ?? scalar(value.nickname) ?? scalar(value.name)
      };
      if (identity.userId || identity.username || identity.email) {
        if (!nested.length || identity.username || identity.email || identity.displayName)
          candidates.push(identity);
      }
      for (const key of nested) collect(value[key], depth + 1);
    }
    collect(response);
    if (record(response) && successful(response) && record(fieldPaths)) {
      const mapped = {};
      const mappedFields = /* @__PURE__ */ new Set();
      for (const field of ["userId", "username", "email", "displayName"]) {
        const path = fieldPaths[field];
        if (typeof path !== "string" || !/^[\w-]+(?:\.[\w-]+)*$/.test(path)) continue;
        mappedFields.add(field);
        let value = response;
        for (const key of path.split(".")) {
          if (!record(value) || !successful(value) || !Object.hasOwn(value, key)) {
            value = void 0;
            break;
          }
          value = value[key];
        }
        mapped[field] = field === "userId" ? identifier(value) : scalar(value);
      }
      for (const identity of candidates) for (const field of mappedFields) delete identity[field];
      if (mappedFields.has("userId")) conflictingIds.clear();
      if (mapped.userId || mapped.username || mapped.email) candidates.push(mapped);
    }
    const ids = /* @__PURE__ */ new Set([
      ...conflictingIds,
      ...candidates.map((identity) => identity.userId).filter(Boolean)
    ]);
    if (ids.size > 1)
      return { identityConflict: `身份接口同时返回不同用户 ID（${[...ids].join("、")}）` };
    const result = {};
    for (const field of ["userId", "username", "email", "displayName"]) {
      const identifiers = candidates.map(
        (identity) => field === "username" || field === "email" ? normalizeIdentityFieldValue(field, identity[field]) : identity[field]
      );
      const values = [...new Set(identifiers.filter(Boolean))];
      if (values.length === 1) result[field] = values[0];
      else if (values.length > 1 && field !== "displayName")
        return { identityConflict: `身份接口同时返回不同${field === "email" ? "邮箱" : "用户名"}` };
    }
    return Object.keys(result).length ? result : null;
  }
  function discoverIdentityResponse(response, configuredFields) {
    const identity = parseIdentityResponse(response, configuredFields);
    if (!identity || identity.identityConflict) return { identity, responseFields: void 0 };
    const aliases = {
      userId: ["id", "user_id", "userId", "uid", "account_id", "accountId"],
      username: ["username", "user_name", "login", "handle"],
      email: ["email"],
      displayName: ["display_name", "displayName", "nickname", "name"]
    };
    const containers = [
      "user",
      "current_user",
      "currentUser",
      "viewer",
      "user_info",
      "userInfo",
      "profile",
      "identity",
      "account",
      "current_account",
      "currentAccount",
      "me"
    ];
    const paths = /* @__PURE__ */ new Map();
    function visit(value, path = [], depth = 0) {
      if (!value || typeof value !== "object" || Array.isArray(value) || depth > 4) return;
      const envelopes = ["data", "result"].filter(
        (key) => value[key] && typeof value[key] === "object" && !Array.isArray(value[key])
      );
      if (!Object.hasOwn(value, "data") && !envelopes.length)
        for (const [field, keys] of Object.entries(aliases)) {
          if (!identity[field] || configuredFields?.[field]) continue;
          for (const key of keys)
            if (Object.hasOwn(value, key) && ["string", "number"].includes(typeof value[key]) && String(value[key]).trim() === identity[field]) {
              const matches = paths.get(field) ?? [];
              matches.push([...path, key].join("."));
              paths.set(field, matches);
            }
        }
      for (const key of [...envelopes, ...containers])
        if (Object.hasOwn(value, key)) visit(value[key], [...path, key], depth + 1);
    }
    visit(response);
    const responseFields = {};
    for (const field of Object.keys(aliases)) {
      if (!identity[field]) continue;
      const configured = configuredFields?.[field];
      if (typeof configured === "string" && /^[\w-]+(?:\.[\w-]+)*$/.test(configured))
        responseFields[field] = configured;
      else {
        const candidates = paths.get(field);
        if (candidates?.length === 1) responseFields[field] = candidates[0];
      }
    }
    return {
      identity,
      responseFields: Object.keys(responseFields).length ? responseFields : void 0
    };
  }

  // src/shared/session-observation.js
  var channel = "aah-current-session-v1";
  var lifetimeMs = 15e3;
  var maxBodyBytes = 256 * 1024;
  var accountAction = /(?:^|\/)(?:log[-_]?in|sign[-_]?in|log[-_]?out|sign[-_]?out|authenticate)(?:\/|$)/i;
  var logoutAction = /(?:^|\/)(?:log[-_]?out|sign[-_]?out)(?:\/|$)/i;
  function currentUserEndpoint(url, origin) {
    return discoverIdentityEndpoints([url.href], origin).length > 0;
  }
  function bearerAuthorization(headers) {
    const authorization = new Headers(headers).get("Authorization");
    return /^Bearer\s+\S+$/i.test(authorization) ? authorization : null;
  }
  function authenticationBundle(body, rejected) {
    if (rejected || !body || typeof body !== "object" || Array.isArray(body)) return null;
    if (body.success === true)
      return body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : null;
    if (/^(?:0|200)$/.test(String(body.code ?? "").trim()))
      return body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : null;
    return null;
  }
  function bearerSessionToken(bundle) {
    if (!bundle || typeof bundle.access_token !== "string" || !/^\S+$/.test(bundle.access_token))
      return null;
    const tokenType = bundle.token_type;
    if (tokenType != null && !/^Bearer$/i.test(String(tokenType).trim())) return null;
    return bundle.access_token;
  }
  function loginIdentityEndpoint(url) {
    const match = url.pathname.match(/^(.*\/auth)\/login(?:\/2fa)?\/?$/i);
    return match ? `${match[1]}/me` : null;
  }
  var SessionObservationStore = class {
    constructor(origin, now = () => Date.now(), getBaseUrl = () => origin) {
      this.origin = origin;
      this.now = now;
      this.getBaseUrl = getBaseUrl;
      this.generation = 0;
      this.sequence = 0;
      this.entries = /* @__PURE__ */ new Map();
      this.inFlight = /* @__PURE__ */ new Map();
      this.authorization = null;
      this.loginIdentity = null;
      this.authenticationRejected = false;
      this.waiters = /* @__PURE__ */ new Set();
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
      return request.method === "GET" && currentUserEndpoint(request.url, this.origin);
    }
    authenticationRequest(request) {
      return request.url.origin === this.origin && request.method === "POST" && !logoutAction.test(request.url.pathname) && (accountAction.test(request.url.pathname) || request.url.pathname === "/api/user/auth/refresh");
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
            pending: true
          });
      return [...entries.values()].map(({ endpoint, method, sequence, replayable, pending }) => ({
        endpoint,
        method,
        sequence,
        replayable,
        ...pending ? { pending: true } : {},
        ...this.authorization ? { authorization: this.authorization.value } : {}
      }));
    }
    waitingForSession(statusOnly) {
      if (!this.inFlight.size) return false;
      if (statusOnly || !this.candidates().some((entry) => entry.authorization)) return true;
      return [...this.inFlight.values()].some(
        (request) => this.authenticationRequest(request) && request.sequence > (this.authorization?.sequence ?? 0)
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
    begin(address, method = "GET", authorization = null) {
      const url = new URL(address, this.getBaseUrl());
      method = method.toUpperCase();
      if (url.origin === this.origin && (logoutAction.test(url.pathname) || method !== "GET" && accountAction.test(url.pathname)))
        this.reset();
      const request = {
        url,
        method,
        authorization,
        sequence: ++this.sequence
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
      const rejected = status === 401 || status === 403 && jsonResponse || isIdentitySessionRejected(body);
      if (this.authenticationRequest(request)) {
        const bundle = authenticationBundle(body, rejected);
        const accessToken = bearerSessionToken(bundle);
        const acknowledged = status >= 200 && status < 300 && responseUrl === request.url.href && request.sequence >= (this.authorization?.sequence ?? 0);
        if (acknowledged && accessToken) {
          this.authorization = {
            value: `Bearer ${accessToken}`,
            sequence: request.sequence
          };
          this.authenticationRejected = false;
          const endpoint = loginIdentityEndpoint(request.url);
          const identity2 = endpoint ? parseIdentityResponse(body) : null;
          if (endpoint && identity2 && !identity2.identityConflict)
            this.loginIdentity = {
              endpoint,
              authorization: `Bearer ${accessToken}`,
              identity: {
                ...identity2.userId ? { userId: identity2.userId } : {},
                ...identity2.username ? { username: identity2.username } : {},
                ...identity2.email ? { email: identity2.email } : {}
              },
              sequence: request.sequence,
              observedAt: this.now()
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
              replayable: false
            });
        }
        this.notify();
        return;
      }
      const { url, method } = request;
      const key = `${url.origin}${url.pathname}`;
      this.discardOlderRequests(request.sequence);
      const identity = status >= 200 && status < 300 && responseUrl === url.href ? discoverIdentityResponse(body).identity : null;
      if (identity) this.authenticationRejected = false;
      else {
        if (rejected && request.sequence >= (this.authorization?.sequence ?? 0))
          this.authenticationRejected = true;
        for (const [endpoint, entry] of this.entries)
          if (entry.sequence <= request.sequence) this.entries.delete(endpoint);
        if (this.loginIdentity && this.loginIdentity.sequence <= request.sequence)
          this.loginIdentity = null;
        if (request.authorization === this.authorization?.value && request.sequence >= this.authorization.sequence)
          this.authorization = null;
      }
      if (identity && !request.authorization && request.sequence >= (this.authorization?.sequence ?? 0))
        this.authorization = null;
      this.entries.set(key, {
        endpoint: key,
        method,
        sequence: request.sequence,
        observedAt: this.now(),
        replayable: !!identity,
        ...identity && request.authorization ? { authorization: request.authorization } : {}
      });
      if (this.entries.size > 8) this.entries.delete(this.entries.keys().next().value);
      this.notify();
    }
    snapshot() {
      return [...this.entries.values()].filter(
        (entry) => !entry.replayable || entry.authorization || this.authorization || this.now() - entry.observedAt <= lifetimeMs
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
        identity: { ...this.loginIdentity.identity }
      };
    }
  };
  async function readJsonCopy(response) {
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        void reader.cancel().catch(() => {
        });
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
  function installSessionObserver(window2) {
    const store = new SessionObservationStore(
      window2.location.origin,
      () => Date.now(),
      () => window2.document.baseURI
    );
    const originalFetch = window2.fetch;
    window2.fetch = function(input, options) {
      const operation = Reflect.apply(originalFetch, this, arguments);
      let request;
      try {
        const address = typeof input === "string" || input instanceof URL ? String(input) : input.url;
        const method = String(options?.method ?? input.method ?? "GET").toUpperCase();
        const url = new URL(address, window2.document.baseURI);
        request = store.begin(
          address,
          method,
          store.shouldObserve({ url, method }) ? bearerAuthorization(options?.headers ?? input.headers) : null
        );
      } catch {
        return operation;
      }
      void operation.then((response) => {
        if (!store.shouldReadResponse(request)) return;
        const jsonResponse = (response.headers.get("content-type") ?? "").toLowerCase().includes("json");
        if (!response.ok || !jsonResponse || !response.body) {
          store.receive(request, response.status, null, response.url, jsonResponse);
          return;
        }
        void readJsonCopy(response.clone()).then((body) => store.receive(request, response.status, body, response.url)).catch(() => store.receive(request, response.status, null, response.url));
      }).catch(() => store.receive(request, 0, null));
      return operation;
    };
    const prototype = window2.XMLHttpRequest.prototype;
    const originalOpen = prototype.open;
    const originalSetRequestHeader = prototype.setRequestHeader;
    const originalSend = prototype.send;
    const requests = /* @__PURE__ */ new WeakMap();
    prototype.open = function(method, url) {
      requests.delete(this);
      const result = Reflect.apply(originalOpen, this, arguments);
      try {
        const address = new URL(url, window2.document.baseURI);
        requests.set(this, {
          method,
          url: address.href,
          observe: store.shouldObserve({ url: address, method: String(method).toUpperCase() }),
          headers: new Headers()
        });
      } catch {
      }
      return result;
    };
    prototype.setRequestHeader = function(name, value) {
      const result = Reflect.apply(originalSetRequestHeader, this, arguments);
      const request = requests.get(this);
      if (request.observe && String(name).toLowerCase() === "authorization")
        request.headers.append(name, value);
      return result;
    };
    prototype.send = function() {
      const { url, method, headers } = requests.get(this);
      const request = store.begin(url, method, bearerAuthorization(headers));
      this.addEventListener(
        "loadend",
        () => {
          if (!store.shouldReadResponse(request)) return;
          const jsonResponse = (this.getResponseHeader("content-type") ?? "").toLowerCase().includes("json");
          if (this.status < 200 || this.status >= 300 || !jsonResponse) {
            store.receive(request, this.status, null, this.responseURL, jsonResponse);
            return;
          }
          try {
            const body = this.responseType === "json" ? this.response : this.responseType === "" || this.responseType === "text" ? this.responseText.length <= maxBodyBytes ? JSON.parse(this.responseText) : null : null;
            store.receive(request, this.status, body, this.responseURL);
          } catch {
            store.receive(request, this.status, null, this.responseURL);
          }
        },
        { once: true }
      );
      return Reflect.apply(originalSend, this, arguments);
    };
    window2.addEventListener("message", (event) => {
      if (event.source !== window2 || event.origin !== window2.location.origin || event.data?.channel !== channel)
        return;
      if (event.data.action === "reset") store.reset();
      if (event.data.action === "read") {
        const { requestId, statusOnly, timeoutMs } = event.data;
        const reply = (pending) => {
          const snapshot = {
            channel,
            action: "snapshot",
            requestId,
            sessionRejected: store.authenticationRejected,
            pendingSession: store.waitingForSession(statusOnly),
            ...pending ? { pending: true } : {}
          };
          if (!statusOnly) {
            snapshot.entries = store.candidates();
            if (store.authorization) snapshot.authorization = store.authorization.value;
            const loginIdentity = store.loginIdentityHint();
            if (loginIdentity) snapshot.loginIdentity = loginIdentity;
          }
          window2.postMessage(snapshot, window2.location.origin);
        };
        if (store.waitingForSession(statusOnly)) {
          reply(true);
          void store.waitForSession(Math.min(timeoutMs ?? 1500, 1500), statusOnly).then(() => reply(false));
        } else reply(false);
      }
    });
    return store;
  }

  // src/entries/session-observer.js
  installSessionObserver(window);
})();
