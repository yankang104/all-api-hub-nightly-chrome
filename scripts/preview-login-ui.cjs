const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const workspace = path.resolve(__dirname, '..');
const buildRoot = path.join(workspace, 'output', 'chrome-mv3');
const port = Number(process.env.AAH_LOGIN_PREVIEW_PORT || 4176);
const builtinIds = [
  ...fs
    .readFileSync(path.join(workspace, 'src', 'modules', 'sites', 'view.js'), 'utf8')
    .matchAll(/id:\s*[`'"](builtin-[^`'"]+)[`'"]/g),
].map((match) => match[1]);
const entries = {
  multi: [
    { key: 'form:site-password', method: 'form', provider: 'site-password', label: '站内账号密码' },
    {
      key: 'github:github',
      method: 'github',
      provider: 'github',
      label: 'GitHub',
      matchText: '使用 GitHub 登录',
    },
    {
      key: 'oauth:google',
      method: 'oauth',
      provider: 'google',
      label: 'Google',
      matchText: '使用 Google 登录',
      hrefPath: '/oauth/google',
    },
    {
      key: 'oauth:linuxdo',
      method: 'oauth',
      provider: 'linuxdo',
      label: 'Linux DO',
      matchText: '使用 Linux DO 登录',
      hrefPath: '/oauth/linuxdo',
    },
    {
      key: 'manual:email-code',
      method: 'manual',
      provider: 'email-code',
      label: '邮箱验证码',
      matchText: '邮箱验证码登录',
    },
    {
      key: 'passkey:passkey',
      method: 'passkey',
      provider: 'passkey',
      label: 'Passkey / 通行密钥',
      matchText: '通行密钥登录',
    },
  ],
  github: [
    {
      key: 'github:github',
      method: 'github',
      provider: 'github',
      label: 'GitHub',
      matchText: '使用 GitHub 登录',
    },
  ],
  native: [
    { key: 'form:site-password', method: 'form', provider: 'site-password', label: '站内账号密码' },
  ],
  code: [
    {
      key: 'manual:email-code',
      method: 'manual',
      provider: 'email-code',
      label: '邮箱验证码',
      matchText: '邮箱验证码登录',
    },
  ],
};
const seed = {
  sites: [
    { id: 'preview-multi', name: '多入口测试站点', loginUrl: 'https://multi.example.test/login' },
    { id: 'preview-github', name: 'GitHub 单入口', loginUrl: 'https://github.example.test/login' },
    { id: 'preview-native', name: '站内密码单入口', loginUrl: 'https://native.example.test/login' },
    { id: 'preview-code', name: '邮箱验证码单入口', loginUrl: 'https://code.example.test/login' },
  ].map((site, index) => ({
    ...site,
    sortOrder: index,
    favicon: '/icon/32.png',
    loginMethod: 'form',
    selectors: {},
    checkin: { method: 'none' },
  })),
  accounts: [],
  proxies: [],
  status: {},
  results: {},
  balances: {},
  removedBuiltinSiteIds: builtinIds,
};
const checkinTypesSeed = {
  ...seed,
  sites: [
    {
      id: 'preview-checkin-button',
      name: '点击签到按钮测试站',
      loginUrl: 'https://button.example.test/login',
      checkin: { method: 'button', url: '/console/checkin', buttonSelector: 'text=每日签到' },
    },
    {
      id: 'preview-checkin-login',
      name: '登录即签到测试站',
      loginUrl: 'https://login.example.test/login',
      checkin: {
        method: 'none',
        learnedLoginAsCheckin: true,
        learnedLoginAsCheckinSource: 'explicit',
        workflowReplayDisabled: true,
      },
    },
    {
      id: 'preview-checkin-relogin',
      name: 'Agent Router · 退出再登录测试站',
      loginUrl: 'https://agentrouter.org/login',
      identitySource: {
        storageKey: 'user',
        storageType: 'localStorage',
        pagePath: '/console/personal',
      },
      checkin: {
        method: 'relogin',
        url: '/console',
        logoutApiUrl: '/api/user/logout',
        logoutStorageKeys: ['user', 'token', 'access_token'],
        logoutMenuSelector:
          '.semi-navigation-footer .semi-avatar, .semi-navigation-footer .semi-dropdown',
        logoutSelector: 'text=退出',
      },
    },
  ].map((site, index) => ({
    ...site,
    sortOrder: index,
    favicon: '/icon/32.png',
    loginMethod: 'form',
    selectors: {
      username: '#username, input[name="username"]',
      password: '#password, input[name="password"]',
      submit: 'button[type="submit"]',
    },
  })),
  accounts: ['button', 'login', 'relogin'].map((kind) => ({
    id: 'preview-account-' + kind,
    siteId: 'preview-checkin-' + kind,
    username: 'preview-' + kind + '@example.test',
    password: 'preview-only-password',
    label: '本地假账号',
    loginMethod: 'form',
    proxyMode: 'none',
  })),
};
const shim = `
(() => {
  const checkinTypes = new URLSearchParams(location.search).get('scenario') === 'checkin-types';
  const seed = checkinTypes ? ${JSON.stringify(checkinTypesSeed)} : ${JSON.stringify(seed)}, entries = ${JSON.stringify(entries)};
  const storageKey = checkinTypes ? 'aah-local-checkin-types-preview' : 'aah-local-login-preview';
  const saved = localStorage.getItem(storageKey);
  const local = saved ? JSON.parse(saved) : structuredClone(seed);
  const listeners = new Set();
  const learningSessions = new Map();
  const event = () => ({ addListener() {}, removeListener() {} });
  const storage = {
    async get(keys) {
      if (keys == null) return structuredClone(local);
      if (typeof keys === 'string') return { [keys]: structuredClone(local[keys]) };
      if (Array.isArray(keys)) return Object.fromEntries(keys.map(key => [key, structuredClone(local[key])]));
      return structuredClone({ ...keys, ...local });
    },
    async set(values) { Object.assign(local, structuredClone(values)); localStorage.setItem(storageKey, JSON.stringify(local)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete local[key]; localStorage.setItem(storageKey, JSON.stringify(local)); },
  };
  async function answer(message) {
    if (message.type === 'GET_LIVE_TASKS') return { ok: true, feature: { live: [], queue: { pending: [] } } };
    if (message.type === 'GET_LEARNING')
      return { ok: true, feature: { learningSessions: structuredClone([...learningSessions.values()]) } };
    if (message.type === 'TOGGLE_LEARNING') {
      const active = learningSessions.get(message.accountId);
      if (active) {
        learningSessions.delete(message.accountId);
        return { ok: true, feature: { learning: {
          active: false, saved: true, savedKinds: [], eventCount: 0,
          tabId: active.tabId, kind: active.kind, checkinMethod: active.checkinMethod,
          intent: active.kind === 'login' ? 'login' : 'both',
          report: { verdict: 'incomplete', lines: [{ status: 'missing', text: '本地模拟已结束。未录制网页操作，未生成或修改登录与签到流程。' }] },
        } } };
      }
      const account = local.accounts.find(account => account.id === message.accountId);
      const site = local.sites.find(site => site.id === account.siteId);
      const checkinMethod = site.checkin.method;
      const kind = checkinMethod === 'relogin' ? 'login' : message.kind;
      const labels = checkinMethod === 'relogin'
        ? ['退出当前账号', '登录并确认账号', '结束学习']
        : checkinMethod === 'none'
          ? ['登录并确认账号', '结束学习']
          : ['登录并确认账号', '点击签到按钮', '结束学习'];
      const hint = checkinMethod === 'relogin'
        ? '请先退出当前账号，再登录并确认账号，最后结束学习。不需要点击签到按钮。'
        : checkinMethod === 'none'
          ? '请登录并确认账号，再结束学习。不需要点击签到按钮。'
          : '请先登录并确认账号，再点击签到按钮，最后结束学习。';
      const learning = {
        accountId: account.id, tabId: local.accounts.indexOf(account) + 1,
        active: true, eventCount: 0, kind, checkinMethod,
        guide: {
          step: 1, total: labels.length,
          steps: labels.map((label, index) => ({ label, state: index === 0 ? 'current' : 'todo' })),
          hint,
          warning: '本地预览只模拟界面。不会打开网站，不执行真实登录、退出或签到，也不会录制网页操作。',
        },
      };
      learningSessions.set(account.id, learning);
      return { ok: true, feature: { learning: structuredClone(learning) } };
    }
    if (message.type === 'CANCEL_LEARNING') {
      learningSessions.delete(message.accountId);
      return { ok: true, feature: { learning: { active: false, eventCount: 0 } } };
    }
    if (message.type === 'PROBE_LOGIN_PAGE') {
      const current = local.sites.find(site => site.id === message.siteId),
        saved = current?.loginDiscovery?.result;
      if (saved && !message.force)
        return { ok: true, feature: { loginOptions: { ...structuredClone(saved), source: 'saved', persisted: true } } };
      if (message.savedOnly && !message.force)
        return { ok: true, feature: { loginOptions: {
          siteId: message.siteId, status: 'not-detected', methods: [], entries: [],
          source: 'none', persisted: false,
        } } };
      const kind = checkinTypes ? 'native' : message.siteId.replace('preview-', ''), actual = entries[kind] || [],
        result = {
        siteId: message.siteId, status: actual.length > 1 ? 'multiple' : actual.length ? 'detected' : 'unknown',
        entries: structuredClone(actual), methods: [...new Set(actual.map(entry => entry.method))],
        evidence: actual.map(entry => '页面可见「' + entry.label + '」登录入口'),
        checkedAt: Date.now(),
      };
      if (current) {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(current.loginUrl));
        current.loginDiscovery = {
          version: 1, urlKey: [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join(''),
          result: structuredClone(result),
        };
        await storage.set({ sites: local.sites });
      }
      return { ok: true, feature: { loginOptions: { ...result, source: 'page', persisted: !!current } } };
    }
    if (message.type === 'MUTATE_APP') {
      const mutation = message.mutation;
      if (mutation.action === 'add-account') {
        local.accounts.push({ ...structuredClone(mutation.input), id: 'preview-account-' + Date.now() });
        await storage.set({ accounts: local.accounts });
        return { ok: true };
      }
      if (mutation.action === 'update-account') {
        const index = local.accounts.findIndex(account => account.id === mutation.accountId);
        if (index >= 0) Object.assign(local.accounts[index], structuredClone(mutation.patch));
        await storage.set({ accounts: local.accounts });
        return { ok: true };
      }
      if (mutation.action === 'update-site') {
        const site = local.sites.find(site => site.id === mutation.siteId);
        Object.assign(site, structuredClone(mutation.patch));
        await storage.set({ sites: local.sites });
        return { ok: true };
      }
      return { ok: false, error: '本地预览只演示新增和编辑测试账号、修改站点设置' };
    }
    return { ok: false, error: '本地预览不执行真实签到、代理或网络操作' };
  }
  globalThis.chrome = {
    storage: { local: storage, session: storage, onChanged: event() },
    runtime: {
      id: 'local-ui-preview',
      getManifest: () => ({ version: '0.2.2', version_name: '本地 UI 验证', name: '自助签到中转站' }),
      getURL: value => new URL(value, location.origin).href,
      onMessage: { addListener: listener => listeners.add(listener), removeListener: listener => listeners.delete(listener) },
      sendMessage(message, callback) {
        const operation = answer(message);
        if (callback) operation.then(callback, error => callback({ ok: false, error: error.message }));
        return operation;
      },
      openOptionsPage: async () => {},
    },
    tabs: { query: async () => [], create: async () => ({ id: 1 }), get: async () => null },
    windows: { WINDOW_ID_CURRENT: 1, getCurrent: async () => ({ id: 1 }), onFocusChanged: event() },
    bookmarks: { getTree: async () => [] },
  };
})();
`;
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};
function createWrapper(checkinTypes) {
  const title = checkinTypes ? '三种签到类型' : '新版登录入口';
  const description = checkinTypes
    ? '点击签到按钮 · 登录即签到 · 退出再登录。每站一个假账号，可修改类型和模拟学习状态。'
    : '本地测试数据 · 可选择多入口、GitHub、站内密码或邮箱验证码测试站点';
  const scenarioQuery = checkinTypes ? '?scenario=checkin-types' : '';
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · 侧边栏预览</title><style>body{margin:0;background:#e8eef6;font:14px system-ui;color:#26354a}header{padding:14px 18px;background:white;border-bottom:1px solid #dbe3ef}header strong{display:block;margin-bottom:4px}header small{display:block;color:#66768d}header nav{margin-top:6px}header a{margin-right:14px;color:#365d9e}main{display:flex;justify-content:center;padding:14px;height:calc(100vh - 155px)}iframe{width:420px;max-width:100%;height:100%;border:1px solid #ccd8e8;border-radius:14px;background:white;box-shadow:0 10px 30px #213b6010}</style><header><strong>${title} · 420px 侧边栏预览</strong><small>${description}</small><small>仅模拟本地界面。不执行真实网络登录、退出或签到。</small><nav><a href="/">登录入口示例</a><a href="/?scenario=checkin-types">三种签到类型示例</a></nav></header><main><iframe title="扩展侧边栏" src="/sidepanel.html${scenarioQuery}"></iframe></main></html>`;
}

http
  .createServer((request, response) => {
    try {
      const url = new URL(request.url, `http://127.0.0.1:${port}`);
      if (url.pathname === '/') {
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.end(createWrapper(url.searchParams.get('scenario') === 'checkin-types'));
        return;
      }
      if (url.pathname === '/preview-shim.js') {
        response.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.end(shim);
        return;
      }
      const filename = path.resolve(buildRoot, `.${decodeURIComponent(url.pathname)}`);
      if (!filename.startsWith(buildRoot + path.sep) || !fs.statSync(filename).isFile())
        throw Error('Not found');
      let data = fs.readFileSync(filename);
      if (path.extname(filename) === '.html')
        data = Buffer.from(
          data.toString('utf8').replace('<head>', '<head><script src="/preview-shim.js"></script>'),
        );
      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(filename)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`Local login UI preview: http://127.0.0.1:${port}/`);
    console.log(`Local check-in types preview: http://127.0.0.1:${port}/?scenario=checkin-types`);
  });
