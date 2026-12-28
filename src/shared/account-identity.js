import { checkinRules } from '../../output/rust/checkin-rules.js';

export function readIdentitySource(site) {
  const source = site.identitySource;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
  const storageType = (value) =>
    value === 'localStorage' || value === 'sessionStorage' ? value : undefined;
  const fields = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const result = {};
    for (const field of ['userId', 'username', 'email', 'displayName']) {
      const selector = text(value[field]);
      if (selector && selector.length <= 500) result[field] = selector;
    }
    return Object.keys(result).length ? result : undefined;
  };
  const result = {
    storageKey: text(source.storageKey),
    storageType: storageType(source.storageType),
    endpoint: text(source.endpoint),
    pagePath: text(source.pagePath),
    pageFields: fields(source.pageFields),
    pageFieldRules: readIdentityFieldRules(source.pageFieldRules),
    responseFields: fields(source.responseFields),
    tokenKey: text(source.tokenKey),
    tokenStorageType: storageType(source.tokenStorageType),
    tokenHeader: text(source.tokenHeader),
    tokenPrefix: typeof source.tokenPrefix === 'string' ? source.tokenPrefix : undefined,
  };
  return result.storageKey ||
    result.endpoint ||
    result.pagePath ||
    result.pageFields ||
    result.responseFields
    ? result
    : null;
}

export function usesLearnedPageIdentity(site) {
  const source = readIdentitySource(site);
  return (
    !site.tokenConfig?.identityEndpoint &&
    !source?.endpoint &&
    !!(source?.pagePath || source?.pageFields || site.checkin?.workflow?.identityPath)
  );
}

function sessionIdentityIssue(observation) {
  if (observation?.pending)
    return {
      source: 'api',
      identityPending: '网站本轮账号请求仍在进行，尚未取得可独立确认的当前账号',
    };
  if (observation?.sessionRejected)
    return {
      source: 'api',
      sessionRejected: true,
      identityPending: '当前用户接口拒绝当前会话；不采用页面保留的旧身份',
    };
  return null;
}

export function readIdentityFieldRules(rules) {
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) return undefined;
  const result = {};
  for (const field of ['userId', 'username', 'email', 'displayName']) {
    const rule = rules[field];
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) continue;
    if (!['text', 'value', 'attribute'].includes(rule.kind)) continue;
    if (
      rule.kind === 'attribute' &&
      !/^data-(?:user-id|uid|username|user-name|email)$/.test(rule.attribute ?? '')
    )
      continue;
    if (
      ['prefix', 'suffix'].some(
        (key) => rule[key] != null && (typeof rule[key] !== 'string' || rule[key].length > 80),
      )
    )
      continue;
    if (
      rule.stopAt != null &&
      (field !== 'userId' || ![',', '，', ';', '；'].includes(rule.stopAt))
    )
      continue;
    result[field] = {
      kind: rule.kind,
      ...(rule.kind === 'attribute' ? { attribute: rule.attribute } : {}),
      ...(rule.prefix ? { prefix: rule.prefix } : {}),
      ...(rule.suffix ? { suffix: rule.suffix } : {}),
      ...(rule.stopAt ? { stopAt: rule.stopAt } : {}),
    };
  }
  return Object.keys(result).length ? result : undefined;
}

export function normalizeIdentityFieldValue(field, value) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text || text.length > 128 || /[\r\n*•●]/.test(text)) return undefined;
  if (field === 'userId') return /^[\w.:-]{1,128}$/.test(text) ? text : undefined;
  if (field === 'email')
    return /^[\p{L}\p{N}._+%-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(text)
      ? text
      : undefined;
  if (field === 'username')
    return /^[\p{L}\p{N}@][\p{L}\p{N}._+@'-]{1,79}$/u.test(text) ? text : undefined;
  return field === 'displayName' ? text : undefined;
}

export function parseVisibleUserIdLabel(text) {
  if (typeof text !== 'string') return null;
  const match = text
    .replace(/\s+/g, ' ')
    .trim()
    .match(
      /^((?:用户\s*ID|用戶\s*ID|User\s*ID|UID|ID)(?:\s*[:：#]\s*|\s+))([\w.:-]{1,128})(?:\s*([,，;；])\s*(.+))?$/i,
    );
  return match
    ? { prefix: match[1], value: match[2], ...(match[3] ? { stopAt: match[3] } : {}) }
    : null;
}

export function readIdentityField(node, field, rule = {}) {
  if (!node || !isIdentityElementVisible(node)) return undefined;
  const control = /^(?:INPUT|TEXTAREA)$/.test(node.tagName ?? '');
  if (control && node.closest?.('form')?.querySelector?.('input[type="password"]'))
    return undefined;
  if (node.closest?.('[role="grid"], [role="list"], [role="listitem"], .lottery-sidebar'))
    return undefined;
  const table = node.closest?.('table, [role="table"]');
  if (table?.querySelector?.('thead') && table.querySelectorAll?.('tbody tr')?.length > 1)
    return undefined;
  for (let current = node; current && current.tagName !== 'BODY'; current = current.parentElement) {
    const metadata = [
      current.id,
      current.className,
      current.getAttribute?.('data-testid'),
      current.getAttribute?.('aria-label'),
    ].join(' ');
    if (
      /用户列表|成员列表|邀请|排行榜|中奖|(?:^|[\s_-])(?:user[-_ ]list|member[-_ ]list|invitation|referral|leaderboard|winners?)(?:$|[\s_-])/i.test(
        metadata,
      )
    )
      return undefined;
  }
  if (
    control &&
    (!(
      node.readOnly ||
      node.disabled ||
      node.hasAttribute?.('readonly') ||
      node.hasAttribute?.('disabled')
    ) ||
      /^(?:password|hidden)$/i.test(node.type ?? ''))
  )
    return undefined;
  let value;
  if (rule.kind === 'attribute') value = node.getAttribute?.(rule.attribute);
  else if (rule.kind === 'value' || (!rule.kind && control)) value = control ? node.value : null;
  else
    value =
      (!rule.kind && field === 'userId' ? node.getAttribute?.('data-user-id') : null) ??
      node.innerText ??
      node.textContent;
  if (typeof value !== 'string') return undefined;
  value = value.replace(/\s+/g, ' ').trim();
  if (rule.prefix) {
    if (!value.startsWith(rule.prefix)) return undefined;
    value = value.slice(rule.prefix.length);
  }
  if (rule.suffix) {
    if (!value.endsWith(rule.suffix)) return undefined;
    value = value.slice(0, -rule.suffix.length);
  }
  if (rule.stopAt) {
    const stop = value.indexOf(rule.stopAt);
    if (stop >= 0) value = value.slice(0, stop).trim();
  }
  if (!rule.kind && field === 'userId') value = parseVisibleUserIdLabel(value)?.value ?? value;
  return normalizeIdentityFieldValue(field, value);
}

export function buildIdentityFieldSelector(node, document, currentValue) {
  const quote = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const stable = (value) =>
    typeof value === 'string' &&
    !!value &&
    value.length <= 100 &&
    !/\d{5,}|@|token|password|secret|^:r[\w:]+:$/i.test(value) &&
    (!currentValue || !value.toLowerCase().includes(currentValue.toLowerCase()));
  const unique = (selector) => {
    try {
      const nodes = document.querySelectorAll(selector);
      return nodes.length === 1 && nodes[0] === node;
    } catch {
      return false;
    }
  };
  for (const attribute of ['data-testid', 'id', 'name', 'aria-label']) {
    const value = node.getAttribute?.(attribute);
    if (!stable(value)) continue;
    const selector = `${node.tagName.toLowerCase()}[${attribute}="${quote(value)}"]`;
    if (unique(selector)) return selector;
  }
  const parts = [];
  for (let current = node; current && parts.length < 12; current = current.parentElement) {
    if (current === document.body || current === document.documentElement) {
      parts.unshift(current.tagName.toLowerCase());
      break;
    }
    const testId = current.getAttribute?.('data-testid');
    const id = current.getAttribute?.('id');
    if (current !== node && (stable(testId) || stable(id))) {
      parts.unshift(stable(testId) ? `[data-testid="${quote(testId)}"]` : `[id="${quote(id)}"]`);
      break;
    }
    const tag = current.tagName?.toLowerCase();
    if (!tag) return undefined;
    const siblings = [...(current.parentElement?.children ?? [current])].filter(
      (sibling) => sibling.tagName === current.tagName,
    );
    const index = siblings.indexOf(current);
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index + 1})` : tag);
  }
  const selector = parts.join(' > ');
  return selector.length <= 500 && unique(selector) ? selector : undefined;
}

export function describeIdentityField(node, field, document, observedValue) {
  if (!node || node === document.body || node === document.documentElement) return null;
  let kind = /^(?:INPUT|TEXTAREA)$/.test(node.tagName ?? '') ? 'value' : 'text';
  let raw = kind === 'value' ? node.value : (node.innerText ?? node.textContent);
  if (typeof raw !== 'string' || raw.length > 250) return null;
  raw = raw.replace(/\s+/g, ' ').trim();
  const idLabel = field === 'userId' ? parseVisibleUserIdLabel(raw) : null;
  if (idLabel && observedValue && idLabel.value !== observedValue) return null;
  let value = observedValue || normalizeIdentityFieldValue(field, idLabel?.value ?? raw);
  if (!value) {
    const labeled = raw.match(/^(.{1,50}?[:：#]\s*)([^\r\n]+)$/);
    if (labeled) value = normalizeIdentityFieldValue(field, labeled[2]);
  }
  if (!value) return null;
  const rule = { kind };
  const attributes =
    field === 'userId'
      ? ['data-user-id', 'data-uid']
      : field === 'username'
        ? ['data-username', 'data-user-name']
        : field === 'email'
          ? ['data-email']
          : [];
  for (const name of attributes)
    if (normalizeIdentityFieldValue(field, node.getAttribute?.(name)) === value) {
      rule.kind = 'attribute';
      rule.attribute = name;
      raw = value;
      break;
    }
  if (raw !== value && idLabel?.value === value && rule.kind === 'text') {
    rule.prefix = idLabel.prefix;
    if (idLabel.stopAt) rule.stopAt = idLabel.stopAt;
  } else if (raw !== value) {
    const index = raw.indexOf(value);
    if (index < 0 || raw.indexOf(value, index + value.length) >= 0) return null;
    if (index) rule.prefix = raw.slice(0, index);
    if (index + value.length < raw.length) rule.suffix = raw.slice(index + value.length);
  }
  if (!readIdentityFieldRules({ [field]: rule })) return null;
  if (readIdentityField(node, field, rule) !== value) return null;
  const selector = buildIdentityFieldSelector(node, document, value);
  return selector ? { value, selector, rule } : null;
}

export function discoverIdentityEndpoints(entries, origin) {
  const result = [];
  for (const entry of entries ?? []) {
    try {
      const url = new URL(typeof entry === 'string' ? entry : entry.name, origin);
      if (
        url.origin !== origin ||
        !/^https?:$/.test(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        /\/(?:\d+|[0-9a-f]{8}-[0-9a-f-]{20,})(?:\/|$)/i.test(url.pathname) ||
        /(?:logout|signout|login|signin|register|check.?in|claim|delete|remove|token|keys?|invite|referral|list|search)/i.test(
          url.pathname,
        ) ||
        /\/(?:users|members)(?:\/|$)|\/(?:user|account)\/(?!(?:me|self|whoami|who-am-i|current(?:[-_]?(?:user|account))?|info|userinfo|user[-_]?info|profile)(?:\/|$))/i.test(
          url.pathname,
        ) ||
        !/(?:^|\/)(?:me|self|whoami|who-am-i|current[-_]?user|current[-_]?account|userinfo|user[-_]?info)(?:\/profile)?\/?$|\/(?:user|account)\/(?:current|info|profile)\/?$|^\/(?:api\/(?:v\d+\/)?)?profile\/?$/i.test(
          url.pathname,
        )
      )
        continue;
      if (!result.includes(url.pathname)) result.push(url.pathname);
      if (result.length >= 6) break;
    } catch {}
  }
  return result;
}

export function identitySourceLabel(source) {
  return source === 'api'
    ? '站点接口'
    : source === 'storage'
      ? '本地登录态'
      : source === 'visible'
        ? '页面文本'
        : '未知来源';
}

export function identitiesEqual(first, second) {
  return (
    typeof first === 'string' &&
    typeof second === 'string' &&
    !!first.trim() &&
    first.trim().toLowerCase() === second.trim().toLowerCase()
  );
}

export function isIdentitySessionRejected(response) {
  const rejectionCode = /^(?:401|403)$/;
  const rejectionMessage = /unauthori[sz]ed|forbidden|login required/i;
  return (
    rejectionCode.test(String(response?.code ?? '').trim()) ||
    rejectionCode.test(String(response?.status ?? '').trim()) ||
    /^(?:unauthori[sz]ed|forbidden)$/i.test(String(response?.status ?? '').trim()) ||
    rejectionMessage.test(String(response?.message ?? '')) ||
    rejectionMessage.test(String(response?.error ?? ''))
  );
}

export function parseIdentityResponse(response, fieldPaths) {
  const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
  const successful = (value) => {
    if (value.success === false || value.ok === false || value.status === false) return false;
    if (Array.isArray(value.errors) && value.errors.length) return false;
    if (
      isIdentitySessionRejected(value) ||
      /^(?:error|failed|failure)$/i.test(String(value.status ?? ''))
    )
      return false;
    return value.code == null || /^(?:0|200|success|ok)$/i.test(String(value.code).trim());
  };
  const scalar = (value) => {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Number.isFinite(value)) return String(value);
  };
  const identifier = (value) => {
    if (typeof value === 'number')
      return Number.isSafeInteger(value) && value >= 0 ? String(value) : undefined;
    if (typeof value === 'string' && /^[\w.:-]{1,128}$/.test(value.trim())) return value.trim();
  };
  const containers = [
    'user',
    'current_user',
    'currentUser',
    'viewer',
    'user_info',
    'userInfo',
    'profile',
    'identity',
    'account',
    'current_account',
    'currentAccount',
    'me',
  ];
  const candidates = [];
  const conflictingIds = new Set();
  const seen = new Set();
  function collect(value, depth = 0) {
    if (!record(value) || depth > 4 || seen.has(value) || !successful(value)) return;
    seen.add(value);

    const envelopes = ['data', 'result'].filter((key) => record(value[key]));
    if (Object.prototype.hasOwnProperty.call(value, 'data') || envelopes.length) {
      for (const key of envelopes) collect(value[key], depth + 1);
      for (const key of containers) if (record(value[key])) collect(value[key], depth + 1);
      return;
    }
    const nested = containers.filter((key) => record(value[key]));
    const ids = new Set(
      [value.id, value.user_id, value.userId, value.uid, value.account_id, value.accountId]
        .map(identifier)
        .filter(Boolean),
    );
    if (ids.size > 1) for (const id of ids) conflictingIds.add(id);
    const identity = {
      userId: ids.size === 1 ? [...ids][0] : undefined,
      username:
        scalar(value.username) ??
        scalar(value.user_name) ??
        scalar(value.login) ??
        scalar(value.handle),
      email: scalar(value.email),
      displayName:
        scalar(value.display_name) ??
        scalar(value.displayName) ??
        scalar(value.nickname) ??
        scalar(value.name),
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
    const mappedFields = new Set();
    for (const field of ['userId', 'username', 'email', 'displayName']) {
      const path = fieldPaths[field];
      if (typeof path !== 'string' || !/^[\w-]+(?:\.[\w-]+)*$/.test(path)) continue;
      mappedFields.add(field);
      let value = response;
      for (const key of path.split('.')) {
        if (!record(value) || !successful(value) || !Object.hasOwn(value, key)) {
          value = undefined;
          break;
        }
        value = value[key];
      }
      mapped[field] = field === 'userId' ? identifier(value) : scalar(value);
    }

    for (const identity of candidates) for (const field of mappedFields) delete identity[field];
    if (mappedFields.has('userId')) conflictingIds.clear();
    if (mapped.userId || mapped.username || mapped.email) candidates.push(mapped);
  }
  const ids = new Set([
    ...conflictingIds,
    ...candidates.map((identity) => identity.userId).filter(Boolean),
  ]);
  if (ids.size > 1)
    return { identityConflict: `身份接口同时返回不同用户 ID（${[...ids].join('、')}）` };
  const result = {};
  for (const field of ['userId', 'username', 'email', 'displayName']) {
    const identifiers = candidates.map((identity) =>
      field === 'username' || field === 'email'
        ? normalizeIdentityFieldValue(field, identity[field])
        : identity[field],
    );
    const values = [...new Set(identifiers.filter(Boolean))];
    if (values.length === 1) result[field] = values[0];
    else if (values.length > 1 && field !== 'displayName')
      return { identityConflict: `身份接口同时返回不同${field === 'email' ? '邮箱' : '用户名'}` };
  }
  return Object.keys(result).length ? result : null;
}

export function discoverIdentityResponse(response, configuredFields) {
  const identity = parseIdentityResponse(response, configuredFields);
  if (!identity || identity.identityConflict) return { identity, responseFields: undefined };
  const aliases = {
    userId: ['id', 'user_id', 'userId', 'uid', 'account_id', 'accountId'],
    username: ['username', 'user_name', 'login', 'handle'],
    email: ['email'],
    displayName: ['display_name', 'displayName', 'nickname', 'name'],
  };
  const containers = [
    'user',
    'current_user',
    'currentUser',
    'viewer',
    'user_info',
    'userInfo',
    'profile',
    'identity',
    'account',
    'current_account',
    'currentAccount',
    'me',
  ];
  const paths = new Map();
  function visit(value, path = [], depth = 0) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 4) return;
    const envelopes = ['data', 'result'].filter(
      (key) => value[key] && typeof value[key] === 'object' && !Array.isArray(value[key]),
    );
    if (!Object.hasOwn(value, 'data') && !envelopes.length)
      for (const [field, keys] of Object.entries(aliases)) {
        if (!identity[field] || configuredFields?.[field]) continue;
        for (const key of keys)
          if (
            Object.hasOwn(value, key) &&
            ['string', 'number'].includes(typeof value[key]) &&
            String(value[key]).trim() === identity[field]
          ) {
            const matches = paths.get(field) ?? [];
            matches.push([...path, key].join('.'));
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
    if (typeof configured === 'string' && /^[\w-]+(?:\.[\w-]+)*$/.test(configured))
      responseFields[field] = configured;
    else {
      const candidates = paths.get(field);
      if (candidates?.length === 1) responseFields[field] = candidates[0];
    }
  }
  return {
    identity,
    responseFields: Object.keys(responseFields).length ? responseFields : undefined,
  };
}

function readAccountIdentifiers(identity) {
  return {
    username: normalizeIdentityFieldValue('username', identity?.username),
    email: normalizeIdentityFieldValue('email', identity?.email),
  };
}

function compareAccountIdentifiers(
  identity,
  expectedIdentity,
  username,
  aliases = [],
  expectedUserId,
) {
  const current = readAccountIdentifiers(identity);
  const expected = readAccountIdentifiers(expectedIdentity);
  const comparable = ['username', 'email'].filter((field) => current[field] && expected[field]);
  const differentField = comparable.find(
    (field) => !identitiesEqual(current[field], expected[field]),
  );
  if (differentField) return { differentField };
  if (comparable.length) {
    const field = comparable[0];
    return { match: { value: current[field], expected: expected[field], source: 'stored' } };
  }
  for (const value of [current.username, current.email])
    if (identitiesEqual(value, username))
      return { match: { value, expected: username, source: 'primary' } };
  for (const alias of aliases) {
    const field = typeof alias === 'string' && alias.includes('@') ? 'email' : 'username';
    if (identitiesEqual(current[field], alias))
      return { match: { value: current[field], expected: alias, source: 'alias' } };
  }
  const savedName = expected.username ?? expected.email;
  const differentLogin = normalizeIdentityFieldValue('email', username)
    ? !!(current.email ?? normalizeIdentityFieldValue('email', current.username))
    : !expectedUserId && !!current.username;
  return { savedName, differentLogin: !savedName && differentLogin };
}

export function findIdentityMatch(identity, username, aliases, expectedIdentity) {
  return compareAccountIdentifiers(identity, expectedIdentity, username, aliases).match ?? null;
}

export function findIdentityOwner(identity, knownIdentities = []) {
  const current = readAccountIdentifiers(identity);
  return knownIdentities.find((known) => {
    if (identity?.userId && known.userId) return String(identity.userId) === String(known.userId);
    const saved = readAccountIdentifiers(known);
    return ['username', 'email'].some((field) => identitiesEqual(current[field], saved[field]));
  });
}

export function canBindSubmittedFormIdentity(identity, login, accounts) {
  if (!identitySampleKey(identity)) return false;
  if (!identity.userId)
    return compareAccountIdentity(identity, login, undefined, accounts).match === 'confirmed';
  if (
    accounts.knownUsers?.[identity.userId] ||
    findIdentityOwner(identity, accounts.knownIdentities)
  )
    return false;
  const expectedEmail = normalizeIdentityFieldValue('email', login);
  if (!expectedEmail) return true;
  const currentEmail =
    normalizeIdentityFieldValue('email', identity.email) ??
    normalizeIdentityFieldValue('email', identity.username);
  return !currentEmail || identitiesEqual(currentEmail, expectedEmail);
}

export function conflictingIdentitySamples(first, second) {
  if (first?.identityConflict || second?.identityConflict) return true;
  if (first?.userId && second?.userId) return String(first.userId) !== String(second.userId);
  return !!compareAccountIdentifiers(first, second).differentField;
}

export function selectAccountIdentity(api, page, serverOnly, compare) {
  if (api?.identityPending || api?.sessionRejected || api?.identityConflict) return api;
  if (page?.identityConflict) return page;
  if (conflictingIdentitySamples(api, page))
    return {
      source: 'api',
      identityPending: '网站接口返回的当前账号与页面个人资料不同，等待页面更新',
    };
  if (serverOnly || !page) return api;
  if (!identitySampleKey(api)) return page;
  const corroborated =
    (api.userId && page.userId && String(api.userId) === String(page.userId)) ||
    ['username', 'email'].some((field) => identitiesEqual(api[field], page[field]));
  if (corroborated) return { ...page, ...api, pageCorroborated: true };
  if (compare) {
    if (compare(api).match !== 'unknown') return api;
    if (compare(page).match !== 'unknown') return page;
  }
  return !api.userId && page.userId ? page : api;
}

export function compareAccountIdentity(identity, username, expectedUserId, options = {}) {
  if (identity?.identityPending || identity?.sessionRejected)
    return { match: 'unknown', detail: identity.identityPending || '网站尚未确认当前登录状态' };
  if (identity?.identityConflict)
    return { match: 'unknown', detail: `身份证据冲突：${identity.identityConflict}` };
  if (!identity) return { match: 'unknown', detail: '未读到当前账号的用户 ID、完整登录名或邮箱' };
  const origin =
    identity.evidence === 'screenshot'
      ? '读自个人资料页截图'
      : `读自${identitySourceLabel(identity.source)}`;
  const owner = identity.userId ? options.knownUsers?.[identity.userId] : undefined;
  const nameOwner = findIdentityOwner(identity, options.knownIdentities);
  const { match, differentField, savedName, differentLogin } = compareAccountIdentifiers(
    identity,
    options.expectedIdentity,
    username,
    options.expectedAliases,
    expectedUserId,
  );
  const decision = ['unknown', 'confirmed', 'mismatch'][
    checkinRules().account_match(
      identity.source === 'api' || identity.source === 'visible',
      !!(owner || nameOwner),
      !!expectedUserId,
      !!identity.userId,
      String(identity.userId) === String(expectedUserId),
      !!differentField,
      !!match,
      !!differentLogin,
    )
  ];
  if (owner)
    return {
      match: decision,
      detail: `当前登录的是用户 ID ${identity.userId}（本站账号 ${owner}，${origin}），本次要签到的是 ${expectedUserId ?? username}`,
    };
  if (nameOwner)
    return {
      match: decision,
      detail: `当前身份已绑定给本站其他账号 ${nameOwner.label ?? nameOwner.username ?? nameOwner.email ?? nameOwner.userId}`,
    };
  if (expectedUserId && identity.userId) {
    if (decision === 'unknown')
      return {
        match: decision,
        detail: '本地保存的用户 ID 相同，但尚未确认当前登录会话',
      };
    if (decision === 'mismatch')
      return {
        match: decision,
        detail: `当前登录的是用户 ID ${identity.userId}（${origin}），本次要签到的是 ${expectedUserId}`,
      };
    return {
      match: decision,
      detail: `用户 ID ${identity.userId} 一致（${origin}，账号备注不参与身份核验）`,
    };
  }
  if (decision === 'confirmed')
    return {
      match: decision,
      detail:
        match.source === 'stored'
          ? `账号 ${username} 已保存的站点身份 ${match.expected} 与当前身份一致（${origin}）`
          : match.source === 'alias'
            ? `账号 ${username} 保存的身份别名 ${match.expected} 与当前身份 ${match.value} 一致（${origin}）`
            : `账号 ${username} 的完整登录标识一致（${origin}）`,
    };
  if (decision === 'unknown') {
    if (identity.source === 'storage')
      return { match: decision, detail: '本地登录态只是身份提示，不能证明当前登录账号' };
    return {
      match: decision,
      detail: savedName
        ? `本站已绑定登录标识 ${savedName}，当前尚未返回可核对的字段（${origin}）`
        : `站点未返回可核对的用户 ID、完整登录名或邮箱（${origin}）`,
    };
  }
  return {
    match: decision,
    detail: differentField
      ? `当前${differentField === 'email' ? '邮箱' : '登录名'}与本站已绑定的账号不一致（${origin}）`
      : `当前登录的是 ${identity.username ?? identity.email}（${origin}），本次要签到的是 ${username}`,
  };
}

export function identitySampleKey(identity) {
  if (
    !['api', 'visible'].includes(identity?.source) ||
    identity.identityConflict ||
    identity.identityPending ||
    identity.sessionRejected
  )
    return null;
  if (identity.userId) return JSON.stringify([identity.source, 'id', String(identity.userId)]);
  const { username, email } = readAccountIdentifiers(identity);
  if (!username && !email) return null;
  return JSON.stringify([identity.source, 'name', username?.toLowerCase(), email?.toLowerCase()]);
}

export function stableIdentitySamples(first, second) {
  if (!identitySampleKey(first) || !identitySampleKey(second)) return false;
  const { match, differentField } = compareAccountIdentifiers(first, second);
  return !!checkinRules().stable_identity(
    first.source === second.source,
    !!first.userId && !!second.userId,
    String(first.userId) === String(second.userId),
    !!differentField,
    !!match,
  );
}

export function sameIdentityReading(first, second) {
  if (!stableIdentitySamples(first, second)) return false;
  const previous = first.identitySource;
  const current = second.identitySource;
  if (previous?.pagePath !== current?.pagePath || previous?.endpoint !== current?.endpoint)
    return false;
  return ['userId', 'username', 'email'].some(
    (field) =>
      identitiesEqual(first[field], second[field]) &&
      previous?.responseFields?.[field] === current?.responseFields?.[field] &&
      previous?.pageFields?.[field] === current?.pageFields?.[field],
  );
}

export async function readStableProfileScreenshot({
  readScreenshot,
  readPage,
  previousIdentity,
  compare,
  wait,
  profileActive,
}) {
  const previous = identitySampleKey(previousIdentity) ? previousIdentity : null;
  async function readCurrentScreenshot() {
    const reading = await readScreenshot();
    if (!reading.ok) return reading;
    const page = await readPage();
    const pageMatch = compare(page).match;
    if (
      conflictingIdentitySamples(previous, page) ||
      conflictingIdentitySamples(previous, reading.identity) ||
      conflictingIdentitySamples(page, reading.identity) ||
      (pageMatch !== 'unknown' && pageMatch !== compare(reading.identity).match)
    )
      return { ok: false, error: '个人资料页截图与当前账号不一致，已停止身份核对' };
    return reading;
  }
  const first = await readCurrentScreenshot();
  if (!first.ok) return first;
  if (!first.identity) return { ok: false, error: '个人资料页截图未识别到可核对的账号' };
  await wait(350);
  if (!profileActive()) return { ok: false, error: '截图识别期间登录状态或个人资料页已改变' };
  const second = await readCurrentScreenshot();
  if (!second.ok) return second;
  if (!profileActive()) return { ok: false, error: '截图识别期间登录状态或个人资料页已改变' };
  if (!stableIdentitySamples(first.identity, second.identity))
    return { ok: false, error: '个人资料页两次截图识别的账号不一致' };
  return second;
}

export function resolveIdentityPage(
  site,
  document,
  location,
  configured = readIdentitySource(site)?.pagePath,
) {
  const safeUrl = (path) => {
    try {
      const url = new URL(path, site.loginUrl);
      if (
        url.origin !== new URL(site.loginUrl).origin ||
        url.origin !== location.origin ||
        url.username ||
        url.password ||
        url.search ||
        /(?:access_token|refresh_token|id_token|code|state|token|secret|password)=/i.test(url.hash)
      )
        return null;
      return url.href;
    } catch {
      return null;
    }
  };
  if (configured) return safeUrl(configured);
  for (const link of document?.querySelectorAll?.('a[href]') ?? []) {
    if (!isIdentityElementVisible(link)) continue;
    const labels = [
      link.innerText,
      link.getAttribute('aria-label'),
      link.getAttribute('title'),
    ].map((label) => (label ?? '').trim());
    if (
      !/[个個]人(?:设置|設定|资料|資料|中心|信息)|我的(?:账户|賬戶|帐户|帳戶|账号|賬號|帐号|帳號)|\b(?:profile|personal|my account|account settings)\b/i.test(
        labels.join(' '),
      )
    )
      continue;
    const url = safeUrl(link.getAttribute('href'));
    if (!url) continue;
    if (
      !link.closest?.(
        'header, nav, aside, [role="banner"], [role="navigation"], .semi-navigation',
      ) &&
      (!labels.some((label) =>
        /^(?:个人资料|個人資料|个人中心|個人中心|個人設定|profile|personal|account settings)$/i.test(
          label,
        ),
      ) ||
        !/(?:^|\/)(?:profile|personal|account[-_]?settings|settings\/profile|my[-_]account)\/?$/i.test(
          new URL(url).pathname,
        ))
    )
      continue;
    return url;
  }
  return null;
}

export class SiteIdentityResolver {
  constructor({
    getFamily = (site) => site.adapter?.family,
    readStorage = () => undefined,
    readPage = (site) =>
      readVisibleAccountIdentity(
        globalThis.document,
        globalThis.location,
        readIdentitySource(site),
      ),
    userIdHeaders = () => ({}),
    bootstrapHeaders = async () => ({}),
    readExternal = async () => null,
    readObserved = async () => null,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    getOrigin = () => globalThis.location.origin,
    fetch: request = (...args) => globalThis.fetch(...args),
    transportHints = new Map(),
  } = {}) {
    Object.assign(this, {
      getFamily,
      readStorage,
      readPage,
      userIdHeaders,
      bootstrapHeaders,
      readExternal,
      readObserved,
      sleep,
      getOrigin,
      request,
      transportHints,
    });
  }

  async read(site, explicitToken, options = {}) {
    const pageOnly = options.pageOnly || usesLearnedPageIdentity(site);
    if (!explicitToken && (pageOnly || options.preferPageIdentity)) {
      const status = await this.readObserved(site, {
        statusOnly: true,
        timeoutMs: options.timeoutMs,
      });
      const issue = sessionIdentityIssue(status);
      if (issue) return issue;
      const page = this.readPage(site);
      if (pageOnly || page?.identityConflict || options.compare(page).match === 'confirmed')
        return page;
    }
    const family = this.getFamily(site);
    const source = readIdentitySource(site);
    const origin = this.getOrigin();
    const deadline = Date.now() + (options.timeoutMs ?? 4000);
    const key = JSON.stringify([
      site.id,
      origin,
      site.tokenConfig?.identityEndpoint || source?.endpoint || null,
      site.tokenConfig?.headerName,
      source?.responseFields,
      !!source?.endpoint,
      !!site.authBootstrap?.endpoint,
    ]);
    const savedTransport = this.transportHints.get(key);
    let observed =
      source?.endpoint || site.tokenConfig?.identityEndpoint
        ? null
        : await this.readObserved(site, {
            timeoutMs: Math.max(0, deadline - Date.now()),
            diagnostics: options.diagnostics,
          });
    const observedLocation = (candidate) => {
      if (candidate?.source !== 'observed-candidate') return null;
      try {
        const url = new URL(candidate.identitySource?.endpoint, origin);
        const configuredEndpoint = site.tokenConfig?.identityEndpoint || source?.endpoint;
        return url.origin === origin &&
          url.origin === new URL(site.loginUrl).origin &&
          !url.search &&
          !url.hash &&
          (discoverIdentityEndpoints([url.href], origin).includes(url.pathname) ||
            (configuredEndpoint && new URL(configuredEndpoint, origin).href === url.href))
          ? url.pathname
          : null;
      } catch {
        return null;
      }
    };
    const observedEndpoint = observedLocation(observed);
    const reconcilePage = async (identity) => {
      if (!identity || explicitToken || identity.identityConflict) return identity;
      if (observed?.loginIdentity && observedEndpoint && identity.endpoint === observedEndpoint) {
        const mismatch = [
          ['userId', '用户 ID'],
          ['username', '用户名'],
          ['email', '邮箱'],
        ].find(
          ([field]) =>
            observed.loginIdentity[field] &&
            identity[field] &&
            !identitiesEqual(observed.loginIdentity[field], identity[field]),
        );
        if (mismatch)
          return {
            source: 'api',
            identityPending: `登录接口返回的${mismatch[1]}与当前用户接口不一致，尚未确认当前账号`,
          };
      }
      let page = this.readPage(site);
      const pageDeadline = Math.min(deadline, Date.now() + 1200);
      while (page && conflictingIdentitySamples(identity, page) && Date.now() < pageDeadline) {
        await this.sleep(Math.min(100, pageDeadline - Date.now()));
        page = this.readPage(site);
      }
      return selectAccountIdentity(identity, page, options.serverOnly, options.compare);
    };
    const observedFields = source?.responseFields;
    const sameOrigin = (endpoint) => {
      try {
        const url = new URL(endpoint, origin);
        return url.origin === origin && url.origin === new URL(site.loginUrl).origin;
      } catch {
        return false;
      }
    };
    const stored = (key, type) => {
      if (!key) return null;
      try {
        return parseIdentityResponse(JSON.parse(this.readStorage(key, type)));
      } catch {
        return null;
      }
    };
    const hint =
      (source?.storageKey && stored(source.storageKey, source.storageType)?.userId) ??
      stored('user')?.userId ??
      (family === 'sub2api' ? stored('auth_user')?.userId : undefined);
    const externalSource = source?.endpoint && !sameOrigin(source.endpoint) ? source : null;
    const endpoints = [
      ...new Set(
        site.tokenConfig?.identityEndpoint
          ? [site.tokenConfig.identityEndpoint]
          : externalSource
            ? []
            : source?.endpoint
              ? [source.endpoint]
              : observedEndpoint
                ? [observedEndpoint]
                : savedTransport
                  ? [savedTransport.endpoint]
                  : [],
      ),
    ];
    const endpointSource =
      site.tokenConfig?.identityEndpoint || source?.endpoint
        ? '本站保存的读取地址'
        : observedEndpoint
          ? '网页本轮观察到的候选地址，扩展独立重读'
          : '本扩展已独立读取过的地址，每次重新请求';
    if (!endpoints.length && !source?.endpoint && !observedEndpoint)
      options.diagnostics?.push(
        '尚未收到网站返回的当前用户资料，本站也未保存读取地址；不会猜测接口地址',
      );
    if (explicitToken && !endpoints.length && !externalSource)
      throw Error(
        '未取得本站当前用户接口地址，尚未验证 Token。请在站点编辑中填写身份接口，或先打开本站个人资料页后重试。',
      );
    const canRemember = endpoints.every((endpoint) => {
      try {
        const url = new URL(endpoint, origin);
        return !url.search && !url.hash;
      } catch {
        return false;
      }
    });
    const remembered =
      canRemember && endpoints.includes(savedTransport?.endpoint) ? savedTransport : null;
    const attempted = new Set();
    const diagnostics = new Set();
    let cookieRejected = false;
    let tokenRejected = false;
    let tokenAvailable = false;
    const trace = (endpoint, mode, detail) => {
      if (!options.diagnostics?.push) return;
      const message = `身份接口 ${endpoint}（${mode}；地址来源：${endpointSource}）：${detail}`;
      if (!diagnostics.has(message)) {
        diagnostics.add(message);
        options.diagnostics.push(message);
      }
    };
    const modes = {
      cookie: '当前会话',
      hint: '当前页面用户提示头',
      observed: '网页本轮登录令牌',
      token: '本站 Token',
      bootstrap: '会话令牌引导',
    };
    const read = async (headers, credentials, candidates = endpoints, mode = 'cookie') => {
      for (const endpoint of candidates) {
        let url;
        try {
          url = new URL(endpoint, origin);
        } catch {
          continue;
        }
        const attempt = `${mode}|${url.href}`;
        if (!sameOrigin(url.href) || attempted.has(attempt)) continue;
        attempted.add(attempt);
        const usesCookieOnly = mode === 'cookie' || mode === 'hint';
        if (!usesCookieOnly) tokenAvailable = true;
        if (Date.now() >= deadline) {
          trace(url.pathname, modes[mode], '身份读取已超时，未发出请求');
          continue;
        }
        const recordRejection = () => {
          if (usesCookieOnly) cookieRejected = true;
          else tokenRejected = true;
          if (!url.search && !url.hash) this.transportHints.set(key, { endpoint, mode });
        };
        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          Math.min(1500, Math.max(1, deadline - Date.now())),
        );
        try {
          const response = await this.request(url.href, {
            method: 'GET',
            credentials,
            headers: { Accept: 'application/json', ...headers },
            cache: 'no-store',
            redirect: 'error',
            signal: controller.signal,
          });
          const type = response.headers.get('content-type')?.toLowerCase() ?? '';
          if (!response.ok) {
            trace(
              url.pathname,
              modes[mode],
              type.includes('html')
                ? `HTTP ${response.status}；返回 HTML 页面，可能是访问验证或登录页`
                : `HTTP ${response.status}`,
            );
            if (response.status === 401 || (response.status === 403 && type.includes('json')))
              recordRejection();
            continue;
          }
          if (response.redirected || (response.url && new URL(response.url).href !== url.href)) {
            trace(url.pathname, modes[mode], '响应发生跳转，未采用身份');
            continue;
          }
          if (!type.includes('json')) {
            trace(
              url.pathname,
              modes[mode],
              type.includes('html')
                ? '返回 HTML 页面，可能是访问验证或登录页'
                : '响应不是 JSON 用户资料',
            );
            continue;
          }
          const body = await response.json().catch(() => null);
          if (isIdentitySessionRejected(body)) {
            recordRejection();
            trace(url.pathname, modes[mode], '响应明确拒绝当前会话');
            continue;
          }
          const discovered =
            options.discover === true ? discoverIdentityResponse(body, observedFields) : null;
          const identity = discovered?.identity ?? parseIdentityResponse(body, observedFields);
          if (!identity) {
            trace(url.pathname, modes[mode], '未返回有效的当前用户字段');
            continue;
          }
          const evidence = {
            ...identity,
            source: 'api',
            endpoint: url.pathname,
            ...(options.discover === true && !url.search && !url.hash && discovered?.responseFields
              ? {
                  identitySource: {
                    endpoint: url.pathname,
                    responseFields: discovered.responseFields,
                  },
                }
              : {}),
          };
          if (identity.identityConflict) return evidence;

          if (!identitySampleKey(evidence)) continue;
          if (!url.search && !url.hash) this.transportHints.set(key, { endpoint, mode });
          return evidence;
        } catch (error) {
          trace(
            url.pathname,
            modes[mode],
            error?.name === 'AbortError' ? '请求超时' : '请求失败或被站点访问校验拦截',
          );
        } finally {
          clearTimeout(timer);
        }
      }
      return null;
    };
    const readCookie = async (candidates = endpoints) => {
      for (const endpoint of candidates) {
        let identity = await read({}, 'include', [endpoint], 'cookie');
        if (identity) return identity;
        if (hint) {
          identity = await read(this.userIdHeaders(hint), 'include', [endpoint], 'hint');
          if (identity) return identity;
        }
      }
      return null;
    };
    let token =
      explicitToken ??
      (site.tokenConfig
        ? this.readStorage(site.tokenConfig.storageKey, site.tokenConfig.storageType)
        : source?.tokenKey
          ? this.readStorage(source.tokenKey, source.tokenStorageType)
          : undefined);
    if (!token && family === 'sub2api')
      for (const storageKey of ['auth_token', 'access_token', 'token']) {
        const value = this.readStorage(storageKey);
        if (value && value.length > 20 && !value.startsWith('{')) {
          token = value;
          break;
        }
      }
    const authorization = token
      ? {
          [site.tokenConfig?.headerName || source?.tokenHeader || 'Authorization']:
            `${site.tokenConfig?.headerPrefix ?? source?.tokenPrefix ?? 'Bearer '}${token}`,
        }
      : null;
    if (remembered) {
      let identity = null;
      if (explicitToken && remembered.mode === 'token' && authorization)
        identity = await read(
          { ...authorization, ...this.userIdHeaders(hint) },
          'omit',
          [remembered.endpoint],
          'token',
        );
      else if (!explicitToken) {
        identity =
          remembered.mode === 'hint' && hint
            ? await read(this.userIdHeaders(hint), 'include', [remembered.endpoint], 'hint')
            : await readCookie([remembered.endpoint]);
        if (!identity && remembered.mode === 'token' && authorization)
          identity = await read(
            { ...authorization, ...this.userIdHeaders(hint) },
            'omit',
            [remembered.endpoint],
            'token',
          );
        if (!identity && remembered.mode === 'bootstrap' && site.authBootstrap) {
          const headers = await this.bootstrapHeaders(site);
          if (Object.keys(headers).length)
            identity = await read(
              { ...headers, ...this.userIdHeaders(hint) },
              'omit',
              [remembered.endpoint],
              'bootstrap',
            );
        }
      }
      if (identity) return reconcilePage(identity);
    }
    if (!explicitToken && endpoints.length) {
      const identity = await readCookie();
      if (identity) return reconcilePage(identity);
      observed = await this.readObserved(site, {
        timeoutMs: Math.max(0, deadline - Date.now()),
        diagnostics: options.diagnostics,
      });
      const endpoint = observedLocation(observed);
      if (
        endpoint &&
        observed.authorization &&
        (endpoints.includes(endpoint) || endpoints.includes(new URL(endpoint, origin).href))
      ) {
        const identity = await read(
          { Authorization: observed.authorization },
          'include',
          [endpoint],
          'observed',
        );
        if (identity) {
          trace(endpoint, modes.observed, '已独立读取当前用户资料');
          return reconcilePage(identity);
        }
      }
    }
    if (authorization) {
      const identity = await read(
        { ...authorization, ...this.userIdHeaders(hint) },
        'omit',
        endpoints,
        'token',
      );
      if (identity) return reconcilePage(identity);
    }
    if (externalSource && Date.now() < deadline) {
      const identity = await this.readExternal(site, externalSource, explicitToken);
      if (identity?.identityConflict || identitySampleKey(identity)) return reconcilePage(identity);
      if (identity?.sessionRejected) tokenRejected = true;
    }
    if (!explicitToken && site.authBootstrap && Date.now() < deadline) {
      const headers = await this.bootstrapHeaders(site);
      if (Object.keys(headers).length) {
        const identity = await read(
          { ...headers, ...this.userIdHeaders(hint) },
          'omit',
          endpoints,
          'bootstrap',
        );
        if (identity) return reconcilePage(identity);
      }
    }
    if (explicitToken) return null;
    const issue = sessionIdentityIssue({
      pending: observed?.pending,
      sessionRejected:
        observed?.sessionRejected || tokenRejected || (cookieRejected && !tokenAvailable),
    });
    if (issue || options.serverOnly) return issue;
    return selectAccountIdentity(null, this.readPage(site));
  }
}

const actionLabel =
  /^(?:更新(?:资料|資料)?|保存(?:修改)?|儲存|编辑(?:资料|資料)?|編輯(?:資料)?|修改(?:资料|資料)?|提交|确认|確認|确定|確定|取消|返回|关闭|關閉|登出|退出(?:登录|登錄)?|登录|登錄|注册|註冊|绑定|綁定|解绑|解綁|充值|购买|購買|管理|复制|複製|设置|設定|详情|詳情|删除|刪除|移除|刷新|重试|重試)[.!！。]*$/i;

const identityPatterns = {
  excludedText:
    /(邀请|邀請|受邀|推荐|推薦|推广|推廣|上级|上級|下级|下級|下线|下線|团队|團隊|排行|榜|赞助|贊助|作者|客服|管理员|管理員|中奖|中獎|获奖|獲獎|公告|更新资料|更新資料|编辑资料|編輯資料|invit|referr|sponsor|winner|leaderboard|announcement)/i,
  excludedSection:
    /中奖(?:名单|记录|用户)|中獎(?:名單|記錄|用戶)?|获奖(?:名单|记录)|獲獎(?:名單|記錄)?|排行榜|排名榜|用户列表|用戶列表|成员列表|成員列表|历史记录|歷史記錄|公告|\b(?:winners?|leaderboard|rankings?|draw history|announcements?)\b/i,
  profileTitle:
    /^(?:个人资料|個人資料|个人信息|個人信息|个人中心|個人中心|个人设定|個人設定|账户信息|賬戶信息|帳戶信息|账号信息|賬號信息|帳號信息|我的账户|我的賬戶|我的帳戶|我的账号|我的賬號|我的帳號|我的资料|我的資料|profile|my account|account (?:info(?:rmation)?|details))\s*[:：]?$/i,
  personalLabel:
    /^(?:当前(?:登录)?(?:账号|账戶|账户|用户)|當前(?:登錄|登入)?(?:賬號|帳號|賬戶|帳戶|用戶)|我的(?:账号|账户|邮箱|賬號|帳號|賬戶|帳戶|郵箱))\s*[:：]?/,
  identityLabel:
    /(?<![A-Za-z])(?:用户\s*ID|用戶\s*ID|User\s*ID|UID)\s*[:：#]?\s*\d|当前(?:登录)?(?:账号|账户|用户)|當前(?:登錄|登入)?(?:賬號|帳號|賬戶|帳戶|用戶)|用户名|用戶名|登录名|登錄名|登入名|账[号户]|賬[號戶]|帳[號戶]|邮箱|郵箱|电子邮件|電子郵件|\b(?:e-?mail|username|account)\b|欢迎回来|歡迎回來|welcome back/i,
  accountMenu:
    /退出登录|退出登錄|退出账号|退出賬號|退出帳號|注销登录|註銷登錄|个人资料|個人資料|账户设置|賬戶設置|帳戶設置|账号设置|賬號設置|帳號設置|\b(?:log\s*out|sign\s*out|my account|account settings|profile)\b/i,
};

function filterIdentityText(identityText, includeUnlabeledLines = !1) {
  if (!identityText) return ``;
  let filteredLines = [],
    insideExcludedSection = !1,
    includeFollowingLineValue = !1;
  for (let lineText of identityText
    .split(/[\r\n]+/)
    .map((trimmedLine) => trimmedLine.trim())
    .filter(Boolean)) {
    if (identityPatterns.excludedSection.test(lineText)) {
      ((insideExcludedSection = !0), (includeFollowingLineValue = !1));
      continue;
    }
    let isProfileHeading = identityPatterns.profileTitle.test(lineText);
    if (
      ((isProfileHeading || identityPatterns.personalLabel.test(lineText)) &&
        (insideExcludedSection = !1),
      insideExcludedSection || identityPatterns.excludedText.test(lineText))
    ) {
      includeFollowingLineValue = !1;
      continue;
    }
    let hasIdentityLabel = isProfileHeading || identityPatterns.identityLabel.test(lineText),
      followsIdentityLabel =
        includeFollowingLineValue && /^[^\s<>]{2,80}(?:\s*[·|]\s*[^\r\n]{1,40})?$/.test(lineText);
    ((includeUnlabeledLines || hasIdentityLabel || followsIdentityLabel) &&
      filteredLines.push(lineText),
      (includeFollowingLineValue = hasIdentityLabel));
  }
  return filteredLines.join(`
`);
}

export function isIdentityElementVisible(e) {
  for (let t = e; t; t = t.parentElement) {
    if (t.hidden || t.getAttribute(`aria-hidden`) === `true` || t.hasAttribute(`inert`)) return !1;
    let e = getComputedStyle(t);
    if (
      e.display === `none` ||
      e.visibility === `hidden` ||
      e.visibility === `collapse` ||
      Number.parseFloat(e.opacity || `1`) <= 0.02
    )
      return !1;
  }
  return !0;
}

function collectIdentityText(document = globalThis.document) {
  let bodyText = document.body?.innerText;
  if (document.body && typeof document.createTreeWalker === 'function') {
    const text = [];
    const walker = document.createTreeWalker(document.body, 4);
    let node;
    let count = 0;
    while ((node = walker.nextNode()) && count++ < 6000) {
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest?.(
          'script, style, input, textarea, button, [role="button"], [role="menuitem"], [role="tab"], [role="option"], .btn, table, [role="table"], [role="grid"], [role="list"], [role="listitem"], .lottery-sidebar, [data-checkin-learning-guide]',
        ) ||
        !isIdentityElementVisible(parent)
      )
        continue;
      if (node.textContent?.trim()) text.push(node.textContent.trim());
    }
    bodyText = text.join('\n');
  }
  let e = [(0, filterIdentityText)(bodyText)];
  if (typeof document.querySelectorAll != `function`) return e[0];
  for (let t of document.querySelectorAll(
    `[role="menu"], [aria-haspopup="menu"], [aria-haspopup="true"]`,
  )) {
    if (
      !(0, isIdentityElementVisible)(t) ||
      t.closest(`table, [role="table"], [role="grid"], .lottery-sidebar`)
    )
      continue;
    let n = t.innerText ?? t.textContent ?? ``;
    if (!n.trim() || n.length > 2e3) continue;
    let r = t.getAttribute(`role`) === `menu` && identityPatterns.accountMenu.test(n),
      i =
        t.hasAttribute(`aria-haspopup`) &&
        (!!t.closest(`header, nav, [role="banner"]`) ||
          /user|account|profile|avatar|用户|用戶|账号|賬號|帳號|账户|賬戶|帳戶|个人|個人|头像|頭像/i.test(
            `${t.getAttribute(`aria-label`) ?? ``} ${t.getAttribute(`title`) ?? ``}`,
          ));
    (r || i) && e.push((0, filterIdentityText)(n, !0));
  }
  return e.filter(Boolean).join(`
`);
}

function uniqueIdentityValue(candidates) {
  const distinct = new Map();
  for (const value of candidates) distinct.set(value.toLowerCase(), value);
  return distinct.size === 1 ? distinct.values().next().value : undefined;
}

function readVisibleLoginNames(text) {
  const loginNames = [];
  const loginLabel =
    /(?:^|\s)(?:用户名|用戶名|登录名|登錄名|登入名|当前(?:登录)?(?:账号|账户)|當前(?:登錄|登入)?(?:賬號|帳號|賬戶|帳戶)|username|login name)(?:\s*[:：]\s*|\s+)([^\s,，;；|·]+)/giu;
  for (const match of text.matchAll(loginLabel)) {
    const name = normalizeIdentityFieldValue('username', match[1]);
    if (name && !name.includes('@') && !actionLabel.test(name)) loginNames.push(name);
  }
  if (!loginNames.length) {
    const handle = /(?:^|[\s:：,，;；|·])@([A-Za-z0-9][A-Za-z0-9_-]{1,38})(?=$|[\s,，;；|·])/g;
    for (const match of text.matchAll(handle))
      if (!actionLabel.test(match[1])) loginNames.push(match[1]);
  }
  return loginNames;
}

function readVisibleEmails(text) {
  const emails = [];
  for (const token of text.split(/[\s:：,，;；|·()（）<>]+/)) {
    if (!token.includes('@') || token.includes('...')) continue;
    const email = normalizeIdentityFieldValue('email', token);
    if (email) emails.push(email);
  }
  return emails;
}

const fieldLabels = { userId: '用户 ID', username: '用户名', email: '邮箱', displayName: '昵称' };

function resolveVisibleIdentity(text, values, mappedFields) {
  const identity = { source: 'visible' };
  const ids = new Set(values.get('userId'));
  if (!mappedFields.has('userId')) for (const id of collectVisibleUserIds(text, true)) ids.add(id);
  if (ids.size > 1)
    return {
      source: 'visible',
      identityConflict: `页面同时显示多个当前用户 ID（${[...ids].join('、')}）`,
    };
  if (ids.size) identity.userId = ids.values().next().value;
  for (const field of ['username', 'email']) {
    let candidates = values.get(field);
    if (!candidates) {
      if (mappedFields.has(field)) continue;
      candidates = field === 'username' ? readVisibleLoginNames(text) : readVisibleEmails(text);
      if (!candidates.length) continue;
    }
    const value = uniqueIdentityValue(candidates);
    if (!value)
      return {
        source: 'visible',
        identityConflict: `页面同时显示多个当前用户${fieldLabels[field]}`,
      };
    identity[field] = value;
  }
  const displayNames = values.get('displayName');
  if (displayNames?.size === 1) identity.displayName = displayNames.values().next().value;
  return identity.userId || identity.username || identity.email ? identity : null;
}

export function readProfileScreenshotIdentity(text) {
  const fieldLabel =
    /(?:^|[\s,，;；|]+)(?:(用户\s*ID|用户编号|账[户号]\s*ID|(?:user|account)\s*ID|UID|^ID)|(用户名|登录名|账号名|当前(?:登录)?账号|user\s*name|login\s*name)|(电子邮箱|电子邮件|我的邮箱|邮箱|e-?mail(?:\s+address)?))(?=[\s:：#]|$)\s*[:：#]?\s*/gi;
  const unrelatedSection =
    /其他用户|他人资料|其他账号|用户管理|邀请人|客服|弹窗|对话框|学习浮窗|测试账号|选择用户\s*ID|清除识别|结束学习|请核对当前账号|\b(?:other users?|user list|member list|contact us|customer support|pop-?up|modal|dialog)\b/i;
  const identity = { source: 'visible', evidence: 'screenshot' };
  let excluded = false;
  let inProfileHeader = false;
  let pendingField;
  for (const row of text.split(/[\r\n]+/)) {
    const line = row.trim();
    if (!line) continue;
    if (identityPatterns.profileTitle.test(line)) {
      excluded = false;
      inProfileHeader = true;
      pendingField = undefined;
      continue;
    }
    if (identityPatterns.excludedSection.test(line) || unrelatedSection.test(line)) excluded = true;
    if (excluded || identityPatterns.excludedText.test(line)) {
      inProfileHeader = false;
      pendingField = undefined;
      continue;
    }
    const labels = [...line.matchAll(fieldLabel)];
    const fields = labels.map((label, index) => {
      const field = label[1] ? 'userId' : label[2] ? 'username' : 'email';
      const value = line.slice(label.index + label[0].length, labels[index + 1]?.index).trim();
      return [field, value];
    });
    if (labels.length || !line.includes('@')) inProfileHeader = false;
    if (!labels.length && (pendingField || inProfileHeader))
      fields.push([pendingField ?? 'email', line]);
    pendingField = undefined;
    for (const [field, value] of fields) {
      if (!value) {
        pendingField = field;
        continue;
      }
      const key = field === 'username' && value.includes('@') ? 'email' : field;
      const candidate = normalizeIdentityFieldValue(key, value);
      if (
        !candidate ||
        actionLabel.test(candidate) ||
        /^(?:昵称|余额|账户余额|nickname|balance)$/i.test(candidate)
      )
        continue;
      if (
        identity[key] &&
        (key === 'userId'
          ? identity[key] !== candidate
          : !identitiesEqual(identity[key], candidate))
      )
        return null;
      identity[key] = candidate;
    }
  }
  return identity.userId || identity.username || identity.email ? identity : null;
}

export function readVisibleAccountIdentity(
  document = globalThis.document,
  location = globalThis.location,
  source = {},
  options = {},
) {
  if (!document) return null;
  const text = collectIdentityText(document);
  const values = new Map();
  const mappedFields = new Set(
    Object.keys(source?.pageFields ?? {}).filter((field) => fieldLabels[field]),
  );
  if (typeof document.querySelectorAll !== 'function')
    return resolveVisibleIdentity(text, values, mappedFields);
  const locations = new Map();
  const profileWords =
    /个人资料|個人資料|个人信息|個人信息|个人中心|個人中心|个人设定|個人設定|我的(?:账户|账号|资料|賬戶|帳戶|賬號|帳號|資料)|(?:^|[\s_-])(?:profile|personal|my[-_ ]account|account[-_ ](?:info|details)|user[-_ ]info)(?:$|[\s_-])/i;
  const excludedWords =
    /中奖|中獎|获奖|獲獎|邀请|邀請|推荐|推薦|排行榜|用户列表|用戶列表|成员列表|成員列表|公告|(?:^|[\s_-])(?:winners?|leaderboard|rankings?|user[-_ ]list|member[-_ ]list|invitation|referral|announcement)(?:$|[\s_-])/i;
  const profilePath =
    /\/(?:profile|personal|account|account-settings|my-account|settings\/profile)(?:\/|$)/i.test(
      `${typeof location === `undefined` ? `` : location.pathname}${typeof location === `undefined` ? `` : location.hash}`,
    );
  const savedPage = source?.pagePath ? new URL(source.pagePath, location.href) : null;
  const onSavedPage =
    savedPage &&
    savedPage.origin === location.origin &&
    savedPage.pathname + savedPage.hash === location.pathname + location.hash;
  function fieldName(label) {
    const name = String(label ?? ``)
      .replace(/[:：#*＊]/g, ``)
      .replace(/[\s_-]+/g, ``)
      .toLowerCase();
    if (
      /^(?:用户id|用戶id|用户编号|用戶編號|账号id|賬號id|帳號id|账户id|賬戶id|帳戶id|userid|uid|accountid|id)$/.test(
        name,
      )
    )
      return `userId`;
    if (
      /^(?:用户名|用戶名|登录名|登錄名|登入名|账号名|賬號名|帳號名|账户名|賬戶名|帳戶名|账号|賬號|帳號|账户|賬戶|帳戶|当前(?:登录)?(?:账号|账户|用户)|當前(?:登錄|登入)?(?:賬號|帳號|賬戶|帳戶|用戶)|我的(?:账号|账户|賬號|帳號|賬戶|帳戶)|username|loginname|account|currentuser|currentaccount|myaccount)$/.test(
        name,
      )
    )
      return `username`;
    if (
      /^(?:邮箱|郵箱|电子邮箱|電子郵箱|电子邮件|電子郵件|我的邮箱|我的郵箱|email|emailaddress)$/.test(
        name,
      )
    )
      return `email`;
    if (/^(?:昵称|暱稱|显示名称|顯示名稱|displayname|nickname)$/.test(name)) return `displayName`;
    return null;
  }
  function metadata(node) {
    return [
      node.getAttribute?.(`aria-label`),
      node.getAttribute?.(`title`),
      node.getAttribute?.(`data-testid`),
      node.id,
      typeof node.className === `string` ? node.className : ``,
    ]
      .filter(Boolean)
      .join(` `);
  }
  function excluded(node) {
    if (!(0, isIdentityElementVisible)(node)) return !0;
    if (
      node.closest?.(
        `table, [role="table"], [role="grid"], [role="list"], [role="listitem"], .lottery-sidebar`,
      )
    )
      return !0;
    for (
      let current = node;
      current && !/^(?:BODY|HTML)$/.test(current.tagName);
      current = current.parentElement
    ) {
      if (excludedWords.test(metadata(current))) return !0;
      const heading = current.querySelector?.(
        `:scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > [role="heading"]`,
      );
      if (heading && excludedWords.test(heading.innerText ?? heading.textContent ?? ``)) return !0;
    }
    return !1;
  }
  function profileArea(node, label) {
    if (/^(?:当前|我的|current\s|my\s)/i.test(String(label ?? ``).trim())) return !0;
    if (profilePath || onSavedPage) return true;
    for (
      let current = node;
      current && !/^(?:BODY|HTML)$/.test(current.tagName);
      current = current.parentElement
    ) {
      if (profileWords.test(metadata(current))) return !0;
      const heading = current.querySelector?.(
        `:scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > [role="heading"]`,
      );
      if (heading && profileWords.test(heading.innerText ?? heading.textContent ?? ``)) return !0;
    }
    return !1;
  }
  function add(label, node, value, explicit = false) {
    const field = fieldName(label);
    if (!field || !node || excluded(node) || (!explicit && !profileArea(node, label))) return;
    const normalized = normalizeIdentityFieldValue(field, value);
    if (!normalized) return;
    if ((field === `username` || field === `displayName`) && actionLabel.test(normalized)) return;
    const candidates = values.get(field) ?? new Set();
    candidates.add(normalized);
    values.set(field, candidates);
    if (options.collectSource === true) {
      const descriptor = describeIdentityField(node, field, document, normalized);
      if (descriptor) {
        const fields = locations.get(field) ?? [];
        fields.push(descriptor);
        locations.set(field, fields);
      }
    }
  }
  for (const term of document.querySelectorAll(`dt`)) {
    const description = term.nextElementSibling;
    if (description?.tagName?.toUpperCase() !== `DD` || excluded(term)) continue;
    add(
      term.innerText ?? term.textContent,
      description,
      description.innerText ?? description.textContent,
    );
  }
  for (const label of document.querySelectorAll(`label`)) {
    if (excluded(label)) continue;
    const id = label.htmlFor || label.getAttribute?.(`for`);
    const control = id
      ? document.getElementById?.(id)
      : label.querySelector?.(`input, textarea, output`);
    const text = label.innerText ?? label.textContent;
    add(text, control, readIdentityField(control, fieldName(text)));
  }
  for (const control of document.querySelectorAll(
    `input[readonly], input[disabled], textarea[readonly], textarea[disabled], output`,
  )) {
    const label =
      control.getAttribute?.(`aria-label`) || control.getAttribute?.(`name`) || control.id;
    add(label, control, readIdentityField(control, fieldName(label)));
  }
  let profileCardFound = false;
  for (const tag of document.querySelectorAll(`.semi-tag`)) {
    const match = (tag.innerText ?? tag.textContent ?? ``)
      .trim()
      .match(/^(?:用户\s*ID|用戶\s*ID|User\s*ID|UID|ID)\s*[:：#]\s*([\w.:-]{1,128})$/i);
    if (!match || excluded(tag) || !profileArea(tag, `ID`)) continue;

    let card = tag.parentElement;
    for (let depth = 0; card && depth < 4; depth++, card = card.parentElement) {
      if (excluded(card)) break;
      if (
        card.querySelector?.(
          `.semi-avatar, [data-testid="user-avatar"], [aria-label="用户头像"], [aria-label="用戶頭像"]`,
        )
      ) {
        add(`用户 ID`, tag, match[1]);
        const nameNode = tag.parentElement.previousElementSibling;
        if (nameNode) add('用户名', nameNode, nameNode.innerText ?? nameNode.textContent);
        profileCardFound = true;
        break;
      }
    }
  }
  if (profilePath) {
    let emailNode = null,
      emailText = ``;
    for (const node of [...document.querySelectorAll(`div, span, p`)].slice(0, 1500)) {
      if (node.children?.length || excluded(node)) continue;
      if (node.closest?.(`footer, nav, aside, [role="navigation"], [role="menu"]`)) continue;
      const text = normalizeIdentityFieldValue('email', node.innerText ?? node.textContent);
      if (!text) continue;
      emailNode = node;
      emailText = text;
      break;
    }
    if (emailNode) {
      add(`邮箱`, emailNode, emailText);
      let card = emailNode.parentElement;
      for (let depth = 0; card && depth < 4; depth += 1, card = card.parentElement) {
        if (/^(?:BODY|HTML)$/.test(card.tagName)) break;
        let nameNode = null,
          nameText = ``;
        for (const candidate of card.querySelectorAll(
          `h1, h2, h3, h4, strong, [class*="name"], [class*="title"]`,
        )) {
          if (candidate === emailNode || excluded(candidate)) continue;
          const text = normalizeIdentityFieldValue(
            'username',
            candidate.innerText ?? candidate.textContent,
          );
          if (
            text &&
            !actionLabel.test(text) &&
            !/个人|個人|设定|設定|设置|設置|资料|資料|头像|頭像|账户|賬戶|帳戶|用戶|用户/i.test(
              text,
            )
          ) {
            nameNode = candidate;
            nameText = text;
            break;
          }
        }
        if (nameNode) {
          add(`用户名`, nameNode, nameText);
          break;
        }
      }
    }
  }
  for (const node of [...document.querySelectorAll(`div, span, p`)].slice(0, 1500)) {
    if (node.children?.length || excluded(node) || !profileArea(node, `ID`)) continue;
    const label = parseVisibleUserIdLabel(node.innerText ?? node.textContent);
    if (!label) continue;
    let currentCard = false;
    for (
      let card = node.parentElement, depth = 0;
      card && depth < 3;
      depth++, card = card.parentElement
    ) {
      if (excluded(card) || /^(?:BODY|HTML)$/.test(card.tagName)) break;
      const context = (card.innerText ?? card.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (
        context.length <= 350 &&
        /(?:^|\s)(?:current\s+(?:user|account)|当前(?:用户|账号|账户)|當前(?:用戶|賬號|帳號|賬戶|帳戶)|目前(?:用戶|賬號|帳號|賬戶|帳戶))(?:\s|[:：]|$)/i.test(
          context,
        )
      ) {
        currentCard = true;
        break;
      }
    }
    if (currentCard) {
      add(`用户 ID`, node, label.value);
      profileCardFound = true;
    }
  }
  for (const field of mappedFields) {
    values.delete(field);
    locations.delete(field);
  }
  let mappedConflict;
  for (const [field, selector] of Object.entries(source?.pageFields ?? {})) {
    if (!fieldLabels[field]) continue;
    let nodes;
    try {
      nodes =
        !savedPage || onSavedPage
          ? [...document.querySelectorAll(selector)].filter(isIdentityElementVisible)
          : [];
    } catch {
      continue;
    }
    if (nodes.length > 1) {
      mappedConflict = `本站保存的${fieldLabels[field]}读取位置命中了多个可见元素`;
      continue;
    }
    const node = nodes[0];
    const rule = source.pageFieldRules?.[field];
    const value = readIdentityField(node, field, rule);
    if (!value) continue;
    values.set(field, new Set([value]));
    if (options.collectSource === true) {
      const descriptor = describeIdentityField(node, field, document, value);
      if (descriptor)
        locations.set(field, [{ ...descriptor, selector, ...(rule ? { rule } : {}) }]);
    }
  }
  if (mappedConflict) return { source: 'visible', identityConflict: mappedConflict };
  const identity = resolveVisibleIdentity(text, values, mappedFields);
  if (!identity || identity.identityConflict) return identity;
  if (values.size) identity.evidence = profileCardFound ? `profile-card` : `structured-fields`;
  if (options.collectSource === true && location?.origin) {
    const pageFields = {};
    const pageFieldRules = {};
    for (const [field, descriptors] of locations) {
      const descriptor = descriptors.find((item) => item.value === identity[field]);
      if (!descriptor || new Set(descriptors.map((item) => item.selector)).size !== 1) continue;
      pageFields[field] = descriptor.selector;
      pageFieldRules[field] = descriptor.rule;
    }
    if (Object.keys(pageFields).length)
      identity.identitySource = {
        pagePath: location.pathname + location.hash,
        pageFields,
        pageFieldRules,
      };
  }
  return identity;
}

function collectVisibleUserIds(identityText, includeAll = !1) {
  let userIdPattern =
      /(?<![A-Za-z])(?:用户\s*ID|用戶\s*ID|User\s*ID|UID)\s*[:：#]?\s*(\d{1,12})\b/gi,
    visibleUserIds = new Set();
  for (let regexMatch of identityText.matchAll(userIdPattern)) {
    let userId = regexMatch[1];
    if (!userId) continue;
    let precedingLabelText = identityText.slice(
      Math.max(0, (regexMatch.index ?? 0) - 14),
      regexMatch.index ?? 0,
    );
    identityPatterns.excludedText.test(precedingLabelText) || visibleUserIds.add(userId);
  }
  return includeAll
    ? [...visibleUserIds]
    : visibleUserIds.size === 1
      ? [...visibleUserIds][0]
      : void 0;
}
