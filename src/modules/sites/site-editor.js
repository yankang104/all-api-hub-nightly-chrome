import { clearSiteAdapterCheckin } from './checkin-presets.js';

const checkinLogoutFields = [
  `logoutApiUrl`,
  `logoutMenuSelector`,
  `logoutSelector`,
  `logoutStorageKeys`,
];

function isSupportedLoginMethod(loginMethod) {
  return [`form`, `github`, `oauth`, `passkey`, `manual`].includes(loginMethod);
}

export function registerSiteEditor(scope) {
  function LoginMethodFields({ form, onChange }) {
    let loginMethod = form.loginMethod ?? `form`,
      legacyLoginMethod = isSupportedLoginMethod(loginMethod) ? null : loginMethod;
    return (0, scope.W.jsxs)(scope.W.Fragment, {
      children: [
        (0, scope.W.jsxs)(`div`, {
          className: `space-y-2`,
          children: [
            (0, scope.W.jsx)(`span`, {
              className: `text-xs font-medium text-ink-800/70 dark:text-ink-100/60`,
              children: `登录方式`,
            }),
            (0, scope.W.jsx)(`div`, {
              className: `grid gap-2`,
              children: scope.Po.map((loginOption) =>
                (0, scope.W.jsxs)(
                  `button`,
                  {
                    type: `button`,
                    onClick: () => onChange({ loginMethod: loginOption.value }),
                    className: (0, scope.R)(
                      `flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors`,
                      loginMethod === loginOption.value
                        ? `bg-brand-500/10 ring-2 ring-brand-500/50`
                        : `bg-ink-50 ring-1 ring-black/5 hover:bg-ink-100 dark:bg-ink-900 dark:ring-white/10`,
                    ),
                    children: [
                      (0, scope.W.jsx)(`span`, {
                        className: (0, scope.R)(
                          `mt-0.5 size-3.5 shrink-0 rounded-full ring-2 transition-colors`,
                          loginMethod === loginOption.value
                            ? `bg-brand-500 ring-brand-500/40`
                            : `ring-black/15 dark:ring-white/20`,
                        ),
                      }),
                      (0, scope.W.jsxs)(`span`, {
                        className: `min-w-0`,
                        children: [
                          (0, scope.W.jsx)(`span`, {
                            className: `block text-xs font-medium text-ink-900 dark:text-ink-50`,
                            children: loginOption.label,
                          }),
                          (0, scope.W.jsx)(`span`, {
                            className: `block text-[11px] text-ink-800/50 dark:text-ink-100/40`,
                            children: loginOption.description,
                          }),
                        ],
                      }),
                    ],
                  },
                  loginOption.value,
                ),
              ),
            }),
            legacyLoginMethod &&
              (0, scope.W.jsxs)(`p`, {
                role: `status`,
                className: `text-[11px] text-ink-800/45 dark:text-ink-100/40`,
                children: [`当前兼容配置：`, scope.Fo[legacyLoginMethod]],
              }),
          ],
        }),
        (loginMethod === `oauth` ||
          loginMethod === `github` ||
          loginMethod === `passkey` ||
          loginMethod === `auto`) &&
          (0, scope.W.jsxs)(scope.w.div, {
            initial: { opacity: 0, height: 0 },
            animate: { opacity: 1, height: `auto` },
            className: `space-y-3 overflow-hidden rounded-xl bg-ink-50 p-3 dark:bg-ink-900/60`,
            children: [
              (0, scope.W.jsx)(scope.Q, {
                label:
                  loginMethod === `passkey`
                    ? `Passkey 按钮选择器`
                    : loginMethod === `github`
                      ? `GitHub 按钮选择器`
                      : `OAuth 按钮选择器`,
                hint:
                  loginMethod === `oauth`
                    ? `可选。留空会自动识别 GitHub/SSO 按钮；识别不准时再填精确选择器`
                    : loginMethod === `passkey`
                      ? `可选。留空会自动识别 Passkey 按钮`
                      : `可选。留空会自动识别 GitHub OAuth 按钮`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  placeholder: `text=使用 GitHub 继续, .oauth-github`,
                  value: form.oauthButtonSelector ?? ``,
                  onChange: (event) => onChange({ oauthButtonSelector: event.target.value }),
                }),
              }),
              (0, scope.W.jsxs)(`p`, {
                className: `text-[11px] leading-relaxed text-amber-700 dark:text-amber-400`,
                children: [
                  loginMethod === `github` &&
                    `站点会点站点的 OAuth 按钮跳到 GitHub；扩展在 GitHub 登录页自动填 GitHub 账密。`,
                  loginMethod === `passkey` &&
                    `Passkey 会触发浏览器/系统原生确认；扩展不会保存或模拟 Passkey 私钥。`,
                  loginMethod === `oauth` &&
                    `OAuth 会优先使用上面的选择器；留空时会自动寻找 GitHub / Google / LinuxDO / SSO 登录按钮。浏览器里需要已经登录过对应平台，否则会停在授权页等你手动操作。`,
                ],
              }),
            ],
          }),
        loginMethod === `token` &&
          (0, scope.W.jsxs)(scope.w.div, {
            initial: { opacity: 0, height: 0 },
            animate: { opacity: 1, height: `auto` },
            className: `space-y-3 overflow-hidden rounded-xl bg-ink-50 p-3 dark:bg-ink-900/60`,
            children: [
              (0, scope.W.jsx)(scope.Q, {
                label: `Token 存储键名`,
                hint: `必填。站点把 token 存在哪个键下，F12 → Application → Local Storage 里能看到`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  placeholder: `auth_token`,
                  value: form.tokenConfig?.storageKey ?? ``,
                  onChange: (event) =>
                    onChange({
                      tokenConfig: {
                        ...scope.Lo,
                        ...form.tokenConfig,
                        storageKey: event.target.value,
                      },
                    }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `存储位置`,
                hint: `多数站点用 localStorage；关掉标签页就失效的站点用 sessionStorage`,
                children: (0, scope.W.jsxs)(`select`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  value: form.tokenConfig?.storageType ?? `localStorage`,
                  onChange: (event) =>
                    onChange({
                      tokenConfig: {
                        ...scope.Lo,
                        ...form.tokenConfig,
                        storageType: event.target.value,
                      },
                    }),
                  children: [
                    (0, scope.W.jsx)(`option`, {
                      value: `localStorage`,
                      children: `localStorage`,
                    }),
                    (0, scope.W.jsx)(`option`, {
                      value: `sessionStorage`,
                      children: `sessionStorage`,
                    }),
                  ],
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `请求头名称`,
                hint: `必填。验证身份时用哪个头发 token，一般是 Authorization`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  placeholder: `Authorization`,
                  value: form.tokenConfig?.headerName ?? ``,
                  onChange: (event) =>
                    onChange({
                      tokenConfig: {
                        ...scope.Lo,
                        ...form.tokenConfig,
                        headerName: event.target.value,
                      },
                    }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `请求头前缀`,
                hint: `一般是 Bearer 加一个空格；有的站点不需要前缀，留空即可`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  placeholder: `Bearer `,
                  value: form.tokenConfig?.headerPrefix ?? ``,
                  onChange: (event) =>
                    onChange({
                      tokenConfig: {
                        ...scope.Lo,
                        ...form.tokenConfig,
                        headerPrefix: event.target.value,
                      },
                    }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `身份接口`,
                hint: `可选。填写本站实际的当前用户接口；留空使用网页已访问或本页已独立读取过的地址。没有地址会提示补充，不猜测接口或判定 Token 过期`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  placeholder: `/api/v1/auth/me`,
                  value: form.tokenConfig?.identityEndpoint ?? ``,
                  onChange: (event) =>
                    onChange({
                      tokenConfig: {
                        ...scope.Lo,
                        ...form.tokenConfig,
                        identityEndpoint: event.target.value,
                      },
                    }),
                }),
              }),
              (0, scope.W.jsx)(`p`, {
                className: `text-[11px] leading-relaxed text-amber-700 dark:text-amber-400`,
                children: `Token 填在**每个账号**的设置里，这里只描述站点怎么存和怎么用。 同一站点的多个账号各自持有独立 token，切换时会自动覆盖。`,
              }),
            ],
          }),
        (0, scope.W.jsx)(scope.Q, {
          label: `登录成功标志选择器`,
          hint: `可选。填写登录成功后才出现的控件，例如头像菜单。仅提交表单或离开登录页不算登录成功。`,
          children: (0, scope.W.jsx)(`input`, {
            className: scope.$,
            placeholder: `.dashboard, #user-avatar`,
            value: form.successIndicator ?? ``,
            onChange: (event) => onChange({ successIndicator: event.target.value }),
          }),
        }),
        (0, scope.W.jsxs)(`div`, {
          className: `space-y-3 rounded-xl bg-ink-50 p-3 dark:bg-ink-900/60`,
          children: [
            (0, scope.W.jsx)(`span`, {
              className: `text-xs font-medium text-ink-800/70 dark:text-ink-100/60`,
              children: `统一账号身份识别（可选配置）`,
            }),
            (0, scope.W.jsx)(`p`, {
              className: `text-[11px] leading-relaxed text-ink-800/50 dark:text-ink-100/40`,
              children: `用户 ID、完整登录名或邮箱任一项核对通过即可。先读网站的结构化数据，再读页面文字，必要时在本地识别页面截图。本站共用读取位置，各账号单独保存身份。`,
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `身份资料页`,
              hint: `可选。确认登录成功后，扩展会打开此页核对账号。学习时在个人资料页点「测试账号」，测试通过后会记住地址。`,
              children: (0, scope.W.jsx)(`input`, {
                className: scope.$,
                placeholder: `/console/personal`,
                value: form.identitySource?.pagePath ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: { ...form.identitySource, pagePath: event.target.value },
                  }),
              }),
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `身份存储键`,
              hint: `可选。本站保存用户信息 JSON 的键名；只用于提供接口需要的当前用户提示，不直接作为登录身份的证明`,
              children: (0, scope.W.jsx)(`input`, {
                className: scope.$,
                placeholder: `auth-user`,
                value: form.identitySource?.storageKey ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: { ...form.identitySource, storageKey: event.target.value },
                  }),
              }),
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `身份存储位置`,
              hint: `可选。不确定就留在「自动」：依次查 localStorage 和 sessionStorage`,
              children: (0, scope.W.jsxs)(`select`, {
                className: scope.$,
                value: form.identitySource?.storageType ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: {
                      ...form.identitySource,
                      storageType: event.target.value || void 0,
                    },
                  }),
                children: [
                  (0, scope.W.jsx)(`option`, { value: ``, children: `自动（推荐）` }),
                  (0, scope.W.jsx)(`option`, { value: `localStorage`, children: `localStorage` }),
                  (0, scope.W.jsx)(`option`, {
                    value: `sessionStorage`,
                    children: `sessionStorage`,
                  }),
                ],
              }),
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `当前用户接口`,
              hint: `可选。填写本站实际的当前用户接口，或通过学习保存；留空只从页面已访问的请求中查找。父 / 子域接口使用 HTTPS 并配置下方 Token，不填写用户列表接口`,
              children: (0, scope.W.jsx)(`input`, {
                className: scope.$,
                placeholder: `https://server.orevx.ai/api/user/me`,
                value: form.identitySource?.endpoint ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: { ...form.identitySource, endpoint: event.target.value },
                  }),
              }),
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `接口 Token 存储键`,
              hint: `父 / 子域接口必填。同源接口通常留空；只在本站明确使用 Token 认证时填写，如 auth-token`,
              children: (0, scope.W.jsx)(`input`, {
                className: scope.$,
                placeholder: `auth-token`,
                value: form.identitySource?.tokenKey ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: { ...form.identitySource, tokenKey: event.target.value },
                  }),
              }),
            }),
            (0, scope.W.jsx)(scope.Q, {
              label: `Token 存储位置`,
              hint: `可选。不确定就留在「自动」`,
              children: (0, scope.W.jsxs)(`select`, {
                className: scope.$,
                value: form.identitySource?.tokenStorageType ?? ``,
                onChange: (event) =>
                  onChange({
                    identitySource: {
                      ...form.identitySource,
                      tokenStorageType: event.target.value || void 0,
                    },
                  }),
                children: [
                  (0, scope.W.jsx)(`option`, { value: ``, children: `自动（推荐）` }),
                  (0, scope.W.jsx)(`option`, { value: `localStorage`, children: `localStorage` }),
                  (0, scope.W.jsx)(`option`, {
                    value: `sessionStorage`,
                    children: `sessionStorage`,
                  }),
                ],
              }),
            }),
            (0, scope.W.jsxs)(`details`, {
              className: `space-y-3`,
              children: [
                (0, scope.W.jsx)(`summary`, {
                  className: `cursor-pointer text-xs text-ink-800/60 dark:text-ink-100/50`,
                  children: `身份字段与已学习的读取位置`,
                }),
                ...[
                  [`userId`, `用户 ID`],
                  [`username`, `真实登录名`],
                  [`email`, `完整邮箱`],
                ].flatMap(([field, label]) => [
                  (0, scope.W.jsx)(
                    scope.Q,
                    {
                      label: `${label}接口字段`,
                      hint: `可选。本站接口字段名称不常见时填写 JSON 路径，例如 data.account.uid`,
                      children: (0, scope.W.jsx)(`input`, {
                        className: scope.$,
                        placeholder: field === `userId` ? `data.user.id` : `data.user.${field}`,
                        value: form.identitySource?.responseFields?.[field] ?? ``,
                        onChange: (event) =>
                          onChange({
                            identitySource: {
                              ...form.identitySource,
                              responseFields: {
                                ...form.identitySource?.responseFields,
                                [field]: event.target.value,
                              },
                            },
                          }),
                      }),
                    },
                    `${field}-response`,
                  ),
                  (0, scope.W.jsx)(
                    scope.Q,
                    {
                      label: `${label}页面字段`,
                      hint: `学习时点选自己的身份值，会自动记录这个位置。也可填写只指向当前用户资料的 CSS 选择器`,
                      children: (0, scope.W.jsx)(`input`, {
                        className: scope.$,
                        placeholder: field === `userId` ? `#profile-user-id` : `#profile-${field}`,
                        value: form.identitySource?.pageFields?.[field] ?? ``,
                        onChange: (event) =>
                          onChange({
                            identitySource: {
                              ...form.identitySource,
                              pageFields: {
                                ...form.identitySource?.pageFields,
                                [field]: event.target.value,
                              },
                              pageFieldRules: {
                                ...form.identitySource?.pageFieldRules,
                                [field]: void 0,
                              },
                            },
                          }),
                      }),
                    },
                    `${field}-page`,
                  ),
                  (0, scope.W.jsx)(
                    scope.Q,
                    {
                      label: `${label}标签前缀`,
                      hint: `点选时自动学习。例如页面显示「ID: 123」，这里只保存「ID: 」；账号自己的身份值单独保存`,
                      children: (0, scope.W.jsx)(`input`, {
                        className: scope.$,
                        placeholder: field === `userId` ? `ID: ` : `没有标签时留空`,
                        value: form.identitySource?.pageFieldRules?.[field]?.prefix ?? ``,
                        onChange: (event) =>
                          onChange({
                            identitySource: {
                              ...form.identitySource,
                              pageFieldRules: {
                                ...form.identitySource?.pageFieldRules,
                                [field]: {
                                  kind: `text`,
                                  ...form.identitySource?.pageFieldRules?.[field],
                                  prefix: event.target.value,
                                },
                              },
                            },
                          }),
                      }),
                    },
                    `${field}-prefix`,
                  ),
                ]),
              ],
            }),
          ],
        }),
        (0, scope.W.jsx)(scope.Q, {
          label: `令牌引导接口`,
          hint: `可选。站点用「会话 cookie 换短命 Bearer 令牌」时填（新版 new-api 分叉常见，如一梦五千年的 /api/user/auth/refresh）。填了之后，扩展读余额与身份之前会先换一枚令牌再用 —— 否则这类站点的接口一律 401，余额和签到前后的快照都读不到。只允许本站同源地址`,
          children: (0, scope.W.jsx)(`input`, {
            className: scope.$,
            placeholder: `/api/user/auth/refresh`,
            value: form.authBootstrap?.endpoint ?? ``,
            onChange: (event) =>
              onChange({
                authBootstrap: event.target.value.trim()
                  ? { ...form.authBootstrap, endpoint: event.target.value }
                  : void 0,
              }),
          }),
        }),
        (0, scope.W.jsx)(scope.Q, {
          label: `退出接口`,
          hint: '每个账号签到结束后调用本站退出接口。未配置时优先使用退出按钮，没有明确按钮时清除本站浏览器登录信息。',
          children: (0, scope.W.jsx)(`input`, {
            className: scope.$,
            placeholder: `/api/user/logout`,
            value: form.logoutApiUrl ?? ``,
            onChange: (event) => onChange({ logoutApiUrl: event.target.value }),
          }),
        }),
        (loginMethod === `form` || loginMethod === `auto`) &&
          (0, scope.W.jsx)(scope.Q, {
            label: `展开表单的前置点击`,
            hint: `可选。新版 new-api 登录页要先点「使用 邮箱或用户名 登录」才出现账密框。可写 text=按钮文字`,
            children: (0, scope.W.jsx)(`input`, {
              className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
              placeholder: `text=使用 邮箱或用户名 登录`,
              value: form.preLoginClickSelector ?? ``,
              onChange: (event) => onChange({ preLoginClickSelector: event.target.value }),
            }),
          }),
      ],
    });
  }

  function LoginSelectorFields({ form, advanced, onToggle, onChange }) {
    return (0, scope.W.jsxs)(scope.W.Fragment, {
      children: [
        (0, scope.W.jsxs)(`button`, {
          type: `button`,
          onClick: onToggle,
          className: `text-xs font-medium text-brand-600 hover:underline dark:text-brand-400`,
          children: [advanced ? `收起` : `展开`, `登录表单选择器`],
        }),
        advanced &&
          (0, scope.W.jsxs)(scope.w.div, {
            initial: { opacity: 0, height: 0 },
            animate: { opacity: 1, height: `auto` },
            className: `space-y-3 overflow-hidden rounded-xl bg-ink-50 p-3 dark:bg-ink-900/60`,
            children: [
              (0, scope.W.jsx)(scope.Q, {
                label: `用户名输入框选择器`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  value: form.selectors.username,
                  onChange: (event) =>
                    onChange({ selectors: { ...form.selectors, username: event.target.value } }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `密码输入框选择器`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  value: form.selectors.password,
                  onChange: (event) =>
                    onChange({ selectors: { ...form.selectors, password: event.target.value } }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `登录按钮选择器`,
                children: (0, scope.W.jsx)(`input`, {
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  value: form.selectors.submit,
                  onChange: (event) =>
                    onChange({ selectors: { ...form.selectors, submit: event.target.value } }),
                }),
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `公告弹窗关闭选择器`,
                hint: `每行一个，已预填常见中转站的通用选择器`,
                children: (0, scope.W.jsx)(`textarea`, {
                  rows: 4,
                  className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                  value: (form.closeModalSelectors ?? []).join(`
`),
                  onChange: (event) =>
                    onChange({
                      closeModalSelectors: event.target.value
                        .split(
                          `
`,
                        )
                        .map((selector) => selector.trim())
                        .filter(Boolean),
                    }),
                }),
              }),
              (0, scope.W.jsx)(`button`, {
                type: `button`,
                onClick: () => onChange({ closeModalSelectors: [...scope.Rt] }),
                className: `text-xs text-brand-600 hover:underline dark:text-brand-400`,
                children: `重置为通用选择器`,
              }),
            ],
          }),
      ],
    });
  }

  function SiteAddressFields({ form, proxies, onChange, onUrlSettled }) {
    let availableProxies = proxies.filter((proxy) => proxy.nameOnly !== true);
    return (0, scope.W.jsxs)(scope.W.Fragment, {
      children: [
        (0, scope.W.jsx)(scope.Q, {
          label: `登录页地址`,
          hint: `必填，例如 https://api.example.com/login`,
          children: (0, scope.W.jsx)(`input`, {
            className: scope.$,
            placeholder: `https://...`,
            value: form.loginUrl,
            onChange: (event) => onChange({ loginUrl: event.target.value }),
            onBlur: (event) => onUrlSettled?.(event.target.value),
          }),
        }),
        (0, scope.W.jsx)(scope.Q, {
          label: `站点名称`,
          hint: `留空则自动使用域名`,
          children: (0, scope.W.jsx)(`input`, {
            className: scope.$,
            placeholder: `我的中转站`,
            value: form.name,
            onChange: (event) => onChange({ name: event.target.value }),
          }),
        }),
        (0, scope.W.jsx)(scope.Q, {
          label: `访问代理`,
          hint: availableProxies.length
            ? `默认跟随 Chrome；只有需要强制指定出口时才选择`
            : `默认跟随 Chrome/系统网络设置`,
          children: (0, scope.W.jsxs)(`select`, {
            className: scope.$,
            value: form.proxyId ?? ``,
            onChange: (event) => onChange({ proxyId: event.target.value || void 0 }),
            children: [
              (0, scope.W.jsx)(`option`, { value: ``, children: `跟随 Chrome/系统代理（推荐）` }),
              form.proxyId &&
                proxies.find((proxy) => proxy.id === form.proxyId)?.nameOnly &&
                (0, scope.W.jsxs)(`option`, {
                  value: form.proxyId,
                  disabled: true,
                  children: [
                    proxies.find((proxy) => proxy.id === form.proxyId)?.name,
                    `（仅名称，无出口）`,
                  ],
                }),
              availableProxies.map((proxy) =>
                (0, scope.W.jsxs)(
                  `option`,
                  {
                    value: proxy.id,
                    children: [
                      proxy.name,
                      ` — `,
                      (0, scope.de)(proxy),
                      `://`,
                      proxy.host,
                      `:`,
                      proxy.port,
                    ],
                  },
                  proxy.id,
                ),
              ),
            ],
          }),
        }),
      ],
    });
  }

  function SiteEditorDialog({
    open,
    mode,
    editing,
    checkinTypeEditingDisabled: checkinTypeEditingDisabled = false,
    accountSetupRequested,
    sites,
    proxies,
    onClose,
    onSubmit,
    onSubmitAndAddAccount,
    onSubmitMany,
  }) {
    let [draft, setDraft] = (0, scope.G.useState)({}),
      [advanced, setAdvanced] = (0, scope.G.useState)(false),
      [checkinReplaced, setCheckinReplaced] = (0, scope.G.useState)(false),
      [saving, setSaving] = (0, scope.G.useState)(false),
      [errorMessage, setErrorMessage] = (0, scope.G.useState)(``),
      [probe, setProbe] = (0, scope.G.useState)(null);
    (0, scope.G.useEffect)(() => {
      setProbe(null);
      if (open) {
        setDraft({});
        setAdvanced(!!editing);
        setErrorMessage(``);
        setCheckinReplaced(false);
      }
    }, [open, editing]);
    const result = probe?.result,
      siteTemplate = editing
        ? null
        : ((result && scope.dn.find((template) => template.id === result.templateId)) ??
          (0, scope.vn)(draft.loginUrl ?? ``)),
      templateLabel = result?.templateLabel ?? siteTemplate?.label,
      probeEvidence = result?.evidence,
      probingSite = probe?.pending === true,
      defaults = editing ?? { ...(0, scope.Sn)(), ...(result?.preset ?? siteTemplate?.preset) };
    let form = { ...defaults, ...draft };
    if (form.checkinConfigured === true) form = clearSiteAdapterCheckin(form);
    const hasLoginUrl = form.loginUrl.trim().length > 0,
      groups = [`selectors`, `identitySource`, `tokenConfig`, `checkin`];
    for (const group of groups) {
      if (!draft[group]) continue;
      form[group] =
        group === `checkin` && checkinReplaced
          ? editing
            ? draft[group]
            : applyReloginDefaults(draft[group], defaults.checkin)
          : { ...defaults[group], ...draft[group] };
    }
    function applyReloginDefaults(checkin, defaultCheckin) {
      if (checkin.method !== `relogin`) return checkin;
      const logoutDefaults = Object.fromEntries(
        checkinLogoutFields
          .filter((field) => defaultCheckin?.[field] !== void 0)
          .map((field) => [field, defaultCheckin[field]]),
      );
      return { ...logoutDefaults, ...checkin };
    }
    function settledLoginUrl(loginUrl) {
      return siteTemplate ? (0, scope._n)(loginUrl.trim(), siteTemplate) : loginUrl.trim();
    }
    if (probe) form.loginUrl = settledLoginUrl(form.loginUrl);
    async function probeSite(loginUrl) {
      if (editing || probe || !loginUrl.trim()) return;
      const request = { pending: true };
      setProbe(request);
      let detectedSite;
      try {
        const response = await (0, scope.H)({
          type: `PROBE_SITE`,
          url: settledLoginUrl(loginUrl),
        });
        if (response.ok) detectedSite = response.feature?.probe;
      } finally {
        setProbe((current) =>
          current === request ? { pending: false, result: detectedSite } : current,
        );
      }
    }
    function updateForm(patch) {
      if (`loginUrl` in patch) setProbe(null);
      setDraft((previous) => {
        const next = { ...previous, ...patch };
        for (const group of groups) {
          if (!patch[group]) continue;
          const changes = Object.entries(patch[group]).filter(
            ([field, value]) => field === `method` || value !== form[group]?.[field],
          );
          next[group] = { ...previous[group], ...Object.fromEntries(changes) };
        }
        return next;
      });
    }
    function updateCheckin(patch, options) {
      if (options?.replaceCheckin === true) {
        setCheckinReplaced(true);
        const explicitCheckin = { ...patch };
        if (!editing && patch.method === `relogin`) {
          for (const field of checkinLogoutFields) {
            if (
              explicitCheckin[field] !== void 0 &&
              JSON.stringify(defaults.checkin?.[field]) === JSON.stringify(explicitCheckin[field])
            )
              delete explicitCheckin[field];
          }
        }
        setDraft((previous) =>
          clearSiteAdapterCheckin({
            ...previous,
            checkin: explicitCheckin,
            checkinConfigured: true,
          }),
        );
        return;
      }
      updateForm({ checkin: patch });
    }
    async function saveSite(addAccountAfterSave = false) {
      if (!(!hasLoginUrl || saving || probingSite)) {
        (setSaving(true), setErrorMessage(``));
        try {
          const loginUrl = editing ? form.loginUrl : settledLoginUrl(form.loginUrl),
            siteInput = { ...form, loginUrl, name: form.name.trim() || (0, scope.Lt)(loginUrl) };
          (addAccountAfterSave && onSubmitAndAddAccount
            ? await onSubmitAndAddAccount(siteInput)
            : await onSubmit(siteInput),
            onClose());
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : `站点保存失败`);
        } finally {
          setSaving(false);
        }
      }
    }
    async function importSites(siteInputs, options) {
      if (!(siteInputs.length === 0 || saving)) {
        (setSaving(true), setErrorMessage(``));
        try {
          if (!onSubmitMany) throw Error(`批量书签导入不可用`);
          (await onSubmitMany(siteInputs, options), onClose());
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : `书签导入失败`);
        } finally {
          setSaving(false);
        }
      }
    }
    return (0, scope.W.jsx)(scope.uo, {
      open,
      title: editing
        ? `编辑站点`
        : mode === `import`
          ? `从书签导入站点`
          : accountSetupRequested
            ? `先添加所属站点`
            : `添加站点`,
      onClose: () => !saving && onClose(),
      wide: !editing && mode === `import`,
      children: (0, scope.W.jsx)(`div`, {
        className: `space-y-4`,
        children:
          !editing && mode === `import`
            ? (0, scope.W.jsxs)(scope.W.Fragment, {
                children: [
                  (0, scope.W.jsx)(scope.Oo, { sites, disabled: saving, onImport: importSites }),
                  errorMessage &&
                    (0, scope.W.jsx)(`p`, {
                      role: `alert`,
                      className: `text-xs text-rose-600 dark:text-rose-400`,
                      children: errorMessage,
                    }),
                ],
              })
            : (0, scope.W.jsxs)(scope.W.Fragment, {
                children: [
                  accountSetupRequested &&
                    !editing &&
                    (0, scope.W.jsx)(`div`, {
                      className: `rounded-lg border border-brand-500/15 bg-brand-500/[0.06] px-3 py-2 text-xs leading-relaxed text-ink-800/70 dark:border-brand-400/15 dark:bg-brand-400/[0.08] dark:text-ink-100/65`,
                      children: `添加账号需要先选择所属站点。保存这个站点后，将继续填写账号信息。`,
                    }),
                  (0, scope.W.jsx)(SiteAddressFields, {
                    form,
                    proxies,
                    onChange: updateForm,
                    onUrlSettled: (loginUrl) => void probeSite(loginUrl),
                  }),
                  probingSite &&
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex items-center gap-2 rounded-lg bg-ink-100/70 px-3 py-2 text-[11px] text-ink-800/60 dark:bg-white/8 dark:text-ink-100/50`,
                      children: [
                        (0, scope.W.jsx)(scope.u, {
                          className: `size-3.5 shrink-0 animate-spin`,
                        }),
                        (0, scope.W.jsx)(`span`, { children: `正在识别站点系统…` }),
                      ],
                    }),
                  !probingSite &&
                    templateLabel &&
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex items-start gap-2 rounded-lg bg-brand-500/8 px-3 py-2 text-[11px] text-brand-700 dark:text-brand-300`,
                      children: [
                        (0, scope.W.jsx)(scope.A, { className: `mt-px size-3.5 shrink-0` }),
                        (0, scope.W.jsxs)(`span`, {
                          children: [
                            `已识别为 `,
                            (0, scope.W.jsx)(`strong`, {
                              className: `font-medium`,
                              children: templateLabel,
                            }),
                            `，已自动填好本站适配设置。本站只保留一个签到流程；切换签到类型或学习成功后，将替换原流程。`,
                            probeEvidence &&
                              (0, scope.W.jsxs)(`span`, {
                                className: `mt-0.5 block opacity-60`,
                                children: [`依据：`, probeEvidence],
                              }),
                          ],
                        }),
                      ],
                    }),
                  (0, scope.W.jsx)(scope.Mo, {
                    form,
                    onChange: updateCheckin,
                    checkinTypeEditingDisabled,
                  }),
                  (0, scope.W.jsx)(LoginMethodFields, { form, onChange: updateForm }),
                  (0, scope.W.jsx)(LoginSelectorFields, {
                    form,
                    advanced,
                    onToggle: () => setAdvanced(!advanced),
                    onChange: updateForm,
                  }),
                  errorMessage &&
                    (0, scope.W.jsx)(`p`, {
                      role: `alert`,
                      className: `text-xs text-rose-600 dark:text-rose-400`,
                      children: errorMessage,
                    }),
                  editing
                    ? (0, scope.W.jsxs)(scope.w.button, {
                        whileTap: { scale: 0.98 },
                        type: `button`,
                        disabled: !hasLoginUrl || saving,
                        onClick: () => void saveSite(),
                        className: `${scope.fo} inline-flex items-center justify-center gap-1.5`,
                        children: [
                          saving
                            ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                            : (0, scope.W.jsx)(scope.pt, { className: `size-4` }),
                          saving ? `保存中...` : `保存修改`,
                        ],
                      })
                    : (0, scope.W.jsxs)(`div`, {
                        className: `grid gap-2 sm:grid-cols-2`,
                        children: [
                          (0, scope.W.jsxs)(scope.w.button, {
                            whileTap: { scale: 0.98 },
                            type: `button`,
                            disabled: !hasLoginUrl || saving || probingSite,
                            onClick: () => void saveSite(),
                            className: `inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-4 py-2.5 text-sm font-medium text-ink-800 ring-1 ring-black/5 transition-colors hover:bg-ink-100 disabled:opacity-40 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/10`,
                            children: [
                              (0, scope.W.jsx)(scope.pt, { className: `size-4` }),
                              `仅保存站点`,
                            ],
                          }),
                          (0, scope.W.jsxs)(scope.w.button, {
                            whileTap: { scale: 0.98 },
                            type: `button`,
                            disabled: !hasLoginUrl || saving || probingSite,
                            onClick: () => void saveSite(true),
                            className: `${scope.fo} inline-flex items-center justify-center gap-1.5`,
                            children: [
                              saving
                                ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                                : (0, scope.W.jsx)(scope.Dt, { className: `size-4` }),
                              saving
                                ? `保存中...`
                                : accountSetupRequested
                                  ? `保存并继续`
                                  : `保存并添加账号`,
                            ],
                          }),
                        ],
                      }),
                ],
              }),
      }),
    });
  }

  Object.assign(scope, {
    Io: isSupportedLoginMethod,
    Ro: LoginMethodFields,
    zo: LoginSelectorFields,
    Bo: SiteAddressFields,
    Vo: SiteEditorDialog,
  });
}
