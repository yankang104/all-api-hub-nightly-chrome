import { resolveIdentityPage } from '../../shared/account-identity.js';
import { LoginStateResolver, classifyPageLoginState } from '../../shared/login-state.js';
import { readSiteLoginEvidence, withSiteIdentityRecipe } from '../../shared/site-login-recipes.js';

export function registerLoginPage(__contentScope, operations) {
  const directLoginLabel =
    /^(?:登录|登陆|登入|立即登录|继续登录|前往登录|sign[\s-]?in|log[\s-]?in)[.!。！›»>→]*$/i;

  const loginControlSelector = `button, a[href], [role="button"], input[type="button"], input[type="submit"]`;

  async function prepareLoginClick(e, t) {
    if (e.beforeClick && !(await e.beforeClick()))
      throw Error(`${t}前的人机验证未完成，已停止页面操作`);
  }

  function matchesSelector(e, t) {
    if (!t?.trim() || t.includes(`text=`)) return false;
    try {
      return e.matches(t);
    } catch {
      return false;
    }
  }

  function matchesAnySelector(e, t) {
    return t.some((t) => (0, __contentScope.bn)(e, t));
  }

  function readFormText(e) {
    return (e.closest(`form, [role="dialog"], main, section`)?.textContent ?? ``)
      .replace(/\s+/g, ` `)
      .trim()
      .slice(0, 1e3);
  }

  function readInputHints(e) {
    let t = [...(e.labels ?? [])].map((e) => e.textContent ?? ``);
    return [e.id, e.name, e.placeholder, e.autocomplete, e.getAttribute(`aria-label`), ...t]
      .filter(Boolean)
      .join(` `);
  }

  function rankLoginFields(e, t, n) {
    let r = [...t.querySelectorAll(`input`)].filter(
        (e) =>
          e !== n &&
          !e.disabled &&
          !e.readOnly &&
          [`text`, `email`, `tel`, ``].includes(e.type.toLowerCase()) &&
          (0, __contentScope.O)(e),
      ),
      a = r
        .map((t) => {
          let n = (0, __contentScope.Cn)(t),
            a = (0, __contentScope.Sn)(t),
            o = (0, __contentScope.bn)(t, e),
            s = 0;
          return (
            o && (s += 220),
            __contentScope.an.test(n) && !o
              ? { element: t, score: -1 / 0 }
              : ((0, __contentScope.xn)(t, __contentScope.i) && (s += 70),
                /^(?:username|email)$/i.test(t.autocomplete) && (s += 120),
                t.type.toLowerCase() === `email` && (s += 90),
                __contentScope.nn.test(n) && (s += 70),
                t.type.toLowerCase() === `text` && (s += 10),
                r.length === 1 && (s += 50),
                __contentScope.cn.test(a) && (s += 30),
                __contentScope.ln.test(a) && !__contentScope.cn.test(a) && (s -= 180),
                __contentScope.rn.test(n) && (s -= 200),
                { element: t, score: s })
          );
        })
        .sort((e, t) => t.score - e.score)[0];
    return !a || a.score < 60
      ? null
      : {
          element: a.element,
          selector: `页面表单语义`,
          fallback: !(0, __contentScope.bn)(a.element, e),
        };
  }

  function findUsernameField(e, t, n) {
    return (0, __contentScope.wn)(e, t, n);
  }

  async function waitForLoginField(e, t, n = document) {
    let r = Date.now() + t;
    for (; Date.now() < r;) {
      let t = (0, __contentScope.V)(e, n);
      if (t) return t;
      await (0, __contentScope.w)(200);
    }
    return null;
  }

  function findLoginField(e) {
    return (
      (0, __contentScope.V)(e.selectors.password, document) ??
      (0, __contentScope.Tn)(e.selectors.username, document)
    );
  }

  function hasVisibleLoginSubmit(region) {
    return [...region.querySelectorAll(`button, [role="button"], input[type="submit"]`)].some(
      (control) =>
        (0, __contentScope.O)(control) &&
        !control.closest(`footer, [role="contentinfo"]`) &&
        directLoginLabel.test(
          (
            control.innerText ||
            control.textContent ||
            control.value ||
            control.getAttribute(`aria-label`) ||
            ``
          ).trim(),
        ),
    );
  }

  function hasLoginForm(site, requireLoginSubmit) {
    const selectors = site.selectors ?? {};
    const password = (0, __contentScope.V)(selectors.password, document);
    if (password && (0, __contentScope.kn)()) {
      if (!requireLoginSubmit) return true;
      const field = password.element;
      const region = field.form ?? field.closest(`form, [role="dialog"], main`) ?? document;
      return hasVisibleLoginSubmit(region);
    }
    let t = (0, __contentScope.Tn)(selectors.username, document);
    if (!t) return false;
    let n = t.element;
    let r = (0, __contentScope.Cn)(n);
    if (__contentScope.rn.test(r)) return false;
    if (
      !/^(?:username|email)$/i.test(n.autocomplete) &&
      n.type.toLowerCase() !== `email` &&
      !__contentScope.nn.test(r)
    )
      return false;

    const region = n.form ?? n.closest?.(`form, [role="dialog"], main, section`) ?? document,
      heading = region.querySelector?.(`h1, h2, h3, [role="heading"]`),
      title = heading?.innerText ?? heading?.textContent ?? ``,
      registration = /注册|创建(?:新)?账号|sign\s*up|create\s+(?:an?\s+)?account/i.test(title),
      loginRoute = /(?:^|\/)(?:login|sign-?in)(?:\/|$)/i.test(
        `${location.pathname}${location.hash.replace(/^#/, `/`)}`,
      ),
      loginHeading = /登录|登入|sign\s*in|log\s*in/i.test(title);
    return !registration && (loginRoute || loginHeading || hasVisibleLoginSubmit(region));
  }

  function hasNoExcludedPasswordField() {
    return ![...document.querySelectorAll(`input[type="password"]`)]
      .filter((e) => !e.disabled && !e.readOnly && (0, __contentScope.O)(e))
      .some(
        (e) =>
          __contentScope.sn.test((0, __contentScope.Cn)(e)) ||
          e.autocomplete.toLowerCase() === `new-password`,
      );
  }

  function hasLoginChallenge(e) {
    return (
      ((0, __contentScope.V)(e.selectors.password, document) !== null &&
        (0, __contentScope.kn)()) ||
      (0, __contentScope.nr)() !== null
    );
  }

  async function waitForLoginForm(e, t) {
    let n = Date.now() + t;
    for (; Date.now() < n;) {
      let t = (0, __contentScope.Dn)(e);
      if (t) return t;
      await (0, __contentScope.w)(200);
    }
    return null;
  }

  function describeInputSelector(e) {
    let { element: t } = e;
    return t.id
      ? `#${t.id}`
      : t.name
        ? `input[name="${t.name}"]`
        : t.autocomplete
          ? `input[autocomplete="${t.autocomplete}"]`
          : e.selector;
  }

  function isLoginHelpControl(control) {
    return /为什么|为何|如何|怎么|怎样|教程|指南|帮助|文档|常见(?:问答|问题)|问题解答|\b(?:how|why|what|faq|help|documentation|docs?|tutorial|guide)\b|[?？]\s*$/i.test(
      (0, __contentScope.Rn)(control),
    );
  }

  function isLoginNoticeControl(control) {
    const text = (
      control.innerText ||
      control.textContent ||
      control.getAttribute(`aria-label`) ||
      control.getAttribute(`title`) ||
      control.value ||
      ``
    )
      .replace(/\s+/g, ` `)
      .trim();
    return (
      text.length > 96 ||
      /点击查看详情|查看详情|公告|版本变化|故障通知|(?:登录|认证|授权).{0,12}(?:失败|问题)|(?:failed|failure|issue|incident|announcement|release\s+note)/i.test(
        text,
      )
    );
  }

  function isPasswordLoginControl(control) {
    const label = (
      control.innerText ||
      control.textContent ||
      control.getAttribute(`aria-label`) ||
      control.value ||
      ``
    ).replace(/\s+/g, ``);
    return (
      !/忘记|重置|找回|修改|验证码|登录链接|forgot|reset|recover|change|signup|register|emailcode|magiclink/i.test(
        label,
      ) &&
      /^(?:使用|通过|用)?(?:邮箱或用户名|用户名或邮箱|邮箱|用户名|账号|密码|账密|账号密码)(?:登录|登陆|登入)[.!。！›»>→]*$|^账号密码$|^(?:sign|log)in(?:with|using)?(?:email|password)$|^(?:use|continuewith)password$|^password(?:login)?$/i.test(
        label,
      )
    );
  }

  function findLoginLink() {
    let e;
    try {
      e = new URL(location.href);
    } catch {
      return null;
    }
    for (let t of document.querySelectorAll(`a[href]`))
      if ((0, __contentScope.O)(t) && !isLoginHelpControl(t) && !isLoginNoticeControl(t))
        try {
          let n = new URL(t.href, e.href),
            r = n.pathname === e.pathname && n.search === e.search,
            label = (t.innerText || t.textContent || t.getAttribute(`aria-label`) || ``).trim();
          if (
            n.origin === e.origin &&
            !r &&
            /(?:^|\/)(?:login|sign-?in)(?:\/|$)/i.test(n.pathname) &&
            ((!label && /^\/(?:login|sign-?in)\/?$/i.test(n.pathname)) ||
              directLoginLabel.test(label) ||
              isPasswordLoginControl(t) ||
              (0, __contentScope.describeLoginControl)(t))
          )
            return t;
        } catch {}
    return null;
  }

  function findPasswordLoginButton() {
    let loginButton = null;
    for (let e of document.querySelectorAll(`button, [role="button"]`)) {
      if (!(0, __contentScope.O)(e) || isLoginHelpControl(e) || isLoginNoticeControl(e)) continue;
      if (isPasswordLoginControl(e)) return e;
      let t = (
        e.innerText ||
        e.textContent ||
        e.getAttribute(`aria-label`) ||
        e.getAttribute(`title`) ||
        ``
      )
        .replace(/\s+/g, ``)
        .toLowerCase();
      if (
        t &&
        !__contentScope.Fn.some((e) => t.includes(e.replace(/\s+/g, ``))) &&
        directLoginLabel.test(t)
      )
        loginButton ??= e;
    }
    return loginButton;
  }

  function hasLoginLink() {
    let e;
    try {
      e = new URL(location.href);
    } catch {
      return false;
    }
    return [...document.querySelectorAll(`a[href]`)].some((t) => {
      if (!(0, __contentScope.O)(t)) return false;
      try {
        let n = new URL(t.href, e.href);
        return (
          n.origin === e.origin && /(?:^|\/)(?:check-?in|daily-check-?in)(?:\/|$)/i.test(n.pathname)
        );
      } catch {
        return false;
      }
    });
  }

  function readLoginLabel(e) {
    return [
      e.textContent,
      e.getAttribute(`value`),
      e.getAttribute(`aria-label`),
      e.getAttribute(`title`),
    ]
      .filter(Boolean)
      .join(` `)
      .trim();
  }

  function readLoginAttributes(e) {
    let t = typeof e.className == `string` ? e.className : ``,
      n = e instanceof HTMLAnchorElement ? e.href : ``;
    return [(0, __contentScope.Rn)(e), e.id, t, n]
      .filter(Boolean)
      .join(` `)
      .replace(/\s+/g, ` `)
      .trim();
  }

  function describeLoginTrigger(e) {
    return (
      (0, __contentScope.Rn)(e).replace(/\s+/g, ` `).trim() ||
      (0, __contentScope.zn)(e) ||
      e.tagName.toLowerCase()
    );
  }

  function readLoginAlert() {
    for (let e of [
      `[role="alert"]`,
      `.semi-toast-content`,
      `.semi-notification-content`,
      `.ant-message-notice-content`,
      `.ant-notification-notice-message`,
    ]) {
      let t = [...document.querySelectorAll(e)]
        .find((e) => (0, __contentScope.O)(e))
        ?.innerText?.replace(/\s+/g, ` `)
        .trim();
      if (t) return t.slice(0, 160);
    }
    return null;
  }

  function readLoginError() {
    let e = (0, __contentScope.Vn)();
    return e && __contentScope.Hn.test(e) ? e : null;
  }

  function hasLoginRequest() {
    return performance.getEntriesByType(`resource`).some((e) => {
      try {
        return /\/(?:user\/login|auth\/login)(?:\/|$)/i.test(
          new URL(e.name, location.href).pathname,
        );
      } catch {
        return false;
      }
    });
  }

  function isProviderLoginPage(site) {
    const route = location.hash.startsWith(`#/`)
      ? location.hash.slice(1).split(`?`)[0]
      : location.pathname;
    if (/^\/(?:login|sign-?in|auth|oauth2?|sso)\/?$/i.test(route)) return true;
    if (!site?.loginUrl) return false;
    const loginUrl = new URL(site.loginUrl);
    if (loginUrl.origin !== location.origin || loginUrl.pathname !== location.pathname)
      return false;
    if (loginUrl.hash !== location.hash && !location.hash.startsWith(`${loginUrl.hash}?`))
      return false;
    if (!loginUrl.search) return true;
    const pageParameters = new URL(location.href).searchParams;
    return [...loginUrl.searchParams].every(([name, value]) => pageParameters.has(name, value));
  }

  function describeLoginControl(control, site) {
    if (
      !(0, __contentScope.O)(control) ||
      (!(control instanceof HTMLAnchorElement) && control.closest(`a[href]`)) ||
      isLoginHelpControl(control) ||
      isLoginNoticeControl(control)
    )
      return null;
    const matchText = (
      control.innerText ||
      control.textContent ||
      control.getAttribute(`aria-label`) ||
      control.getAttribute(`title`) ||
      control.value ||
      ``
    )
      .replace(/\s+/g, ` `)
      .trim();
    if (directLoginLabel.test(matchText) || isPasswordLoginControl(control)) return null;
    let hrefPath = ``,
      url = null;
    try {
      if (control instanceof HTMLAnchorElement && control.href) {
        url = new URL(control.href, location.href);
        if (![`http:`, `https:`].includes(url.protocol)) return null;
        hrefPath = url.pathname;
      }
    } catch {
      return null;
    }
    const semantic = [
      matchText,
      control.id,
      typeof control.className === `string` ? control.className : ``,
      url ? `${url.hostname}${url.pathname}` : ``,
    ]
      .filter(Boolean)
      .join(` `);
    if (
      /注册|忘记|重置|找回|修改|退出|注销|帮助|文档|绑定|解绑|关联账号|账号设置|账户设置|管理密钥|添加密钥|sign\s*up|register|forgot|reset|recover|log[\s-]?out|sign[\s-]?out|documentation|settings|manage|disconnect|(?:link|unlink)\s+(?:an?\s+)?account/i.test(
        matchText,
      )
    )
      return null;
    const localLink = url?.origin === location.origin,
      authPath =
        /\/oauth2?\/(?:v[\d.]+\/)?(?:authorize|auth)(?:\/|$)/i.test(hrefPath) ||
        (localLink &&
          /^\/(?:api\/(?:v\d+\/)?)?(?:oauth2?|auth|sso|login|sign-?in|connect)(?:\/|$)/i.test(
            hrefPath,
          )),
      providers = [
        [`github`, `GitHub`, /git\s*hub/i],
        [`google`, `Google`, /google|谷歌/i],
        [`linuxdo`, `Linux DO`, /linux[\s_-]*do|connect\.linux\.do/i],
        [`discord`, `Discord`, /discord/i],
        [`microsoft`, `Microsoft`, /microsoft|微软|azure|live\.com|office\s*365/i],
        [`apple`, `Apple`, /apple|苹果/i],
        [`telegram`, `Telegram`, /telegram|电报/i],
        [`wechat`, `微信`, /wechat|weixin|微信/i],
        [`qq`, `QQ`, /(?:^|[\s/._-])qq(?:$|[\s/._-])/i],
        [`gitlab`, `GitLab`, /gitlab/i],
        [`facebook`, `Facebook`, /facebook/i],
        [`twitter`, `X / Twitter`, /twitter|(?:^|\s)x(?:\s|$)/i],
      ];
    const loginButton = !url && isProviderLoginPage(site);
    const passkeyLabel = /^(?:passkey|webauthn|security\s*key|通行密钥|安全密钥|生物识别)$/i;
    if (
      /passkey|webauthn|security\s*key|通行密钥|安全密钥|生物识别/i.test(semantic) &&
      (authPath ||
        (loginButton && passkeyLabel.test(matchText)) ||
        /^(?:(?:使用|通过|用)?\s*(?:passkey|webauthn|security\s*key|通行密钥|安全密钥|生物识别)\s*(?:登录|登陆|登入|继续)|(?:sign[\s-]?in|log[\s-]?in|continue|authenticate)\s+(?:with|using)\s+(?:a\s+)?(?:passkey|webauthn|security\s*key))[.!。！›»>→]*$/i.test(
          matchText,
        ))
    ) {
      return {
        key: `passkey:passkey`,
        method: `passkey`,
        provider: `passkey`,
        label: `Passkey / 通行密钥`,
        matchText,
        ...(hrefPath ? { hrefPath } : {}),
      };
    }
    const code =
        /验证码登录|校验码登录|动态码登录|邮箱验证码|邮件验证码|短信验证码|邮箱.*(?:验证码|链接)|email.*(?:code|magic\s*link)|(?:sign[\s-]?in|log[\s-]?in).*(?:code|magic\s*link)|one[\s-]?time\s*(?:code|password)|magic\s*link/i.test(
          matchText,
        ),
      qr = /扫码登录|二维码登录|scan.*(?:qr|log[\s-]?in)|qr.*(?:sign[\s-]?in|log[\s-]?in)/i.test(
        matchText,
      );
    if (code || qr) {
      const provider = qr
          ? `qrcode`
          : /短信|手机|sms|phone/i.test(matchText)
            ? `sms-code`
            : `email-code`,
        label = qr ? `扫码登录` : provider === `sms-code` ? `短信验证码` : `邮箱验证码 / 登录链接`;
      return {
        key: `manual:${provider}`,
        method: `manual`,
        provider,
        label,
        matchText,
        ...(hrefPath ? { hrefPath } : {}),
      };
    }
    const authorizationAction =
      (loginButton && /^(?:oauth|openid|oidc|sso)$/i.test(matchText)) ||
      /^(?:第三方(?:账号)?登录|授权(?:登录|并登录)?|(?:使用|通过|用).+(?:登录|登陆|登入|授权|继续)|(?:登录|登陆|登入|授权|继续)(?:使用|通过|用).{1,32}|(?:sign[\s-]?in|log[\s-]?in|continue)\s+(?:with|using)\s+.+|(?:oauth|openid|oidc|sso)\s+(?:login|sign[\s-]?in))[.!。！›»>→]*$/i.test(
        matchText,
      );
    const provider = providers.find(([, , pattern]) => pattern.test(semantic));
    if (provider) {
      const [name, label, pattern] = provider,
        action = /(?:登录|登陆|登入|授权|继续|log[\s-]?in|sign[\s-]?in)[.!。！›»>→]*$/i,
        brand = matchText
          .replace(action, ``)
          .trim()
          .replace(/(?:账号|账户|account)$/i, ``)
          .trim(),
        brandLabel = pattern.exec(brand)?.[0] === brand,
        routeProvider = hrefPath.match(
          /\/(?:oauth2?|auth|sso|login|sign-?in|connect)\/([^/]+)\/?$/i,
        )?.[1],
        method = name === `github` ? `github` : `oauth`,
        providerLogin =
          brandLabel &&
          (action.test(matchText) ||
            loginButton ||
            (routeProvider && pattern.exec(routeProvider)?.[0] === routeProvider));
      if (!authPath && !authorizationAction && !providerLogin) return null;
      return {
        key: `${method}:${name}`,
        method,
        provider: name,
        label,
        matchText,
        ...(hrefPath ? { hrefPath } : {}),
      };
    }
    if (
      !authorizationAction &&
      (!authPath || (localLink && /^\/(?:login|sign-?in)\/?$/i.test(hrefPath)))
    )
      return null;
    let hash = 2166136261;
    for (const char of `${matchText}|${hrefPath}`)
      hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return {
      key: `oauth:oauth:${(hash >>> 0).toString(36)}`,
      method: `oauth`,
      provider: `oauth`,
      label: matchText || `第三方授权`,
      ...(matchText ? { matchText } : {}),
      ...(hrefPath ? { hrefPath } : {}),
    };
  }

  function findSelectedLoginControl(entry, method = entry?.method, site) {
    if (!entry || entry.method !== method) return null;
    const matches = [...document.querySelectorAll(loginControlSelector)]
      .map((control) => ({
        control,
        candidate: (0, __contentScope.describeLoginControl)(control, site),
      }))
      .filter(
        ({ candidate }) => candidate?.method === method && candidate.provider === entry.provider,
      )
      .filter(({ candidate }) => {
        if (entry.provider !== `oauth`) return true;
        if (entry.matchText) return candidate.matchText === entry.matchText;
        return !!entry.hrefPath && candidate.hrefPath === entry.hrefPath && !candidate.matchText;
      })
      .sort((left, right) => {
        const score = ({ control, candidate }) =>
          (entry.matchText && candidate.matchText === entry.matchText ? 4 : 0) +
          (entry.hrefPath && candidate.hrefPath === entry.hrefPath ? 2 : 0) -
          ((0, __contentScope.H)(control) ? 16 : 0);
        return score(right) - score(left);
      });
    if (entry.provider === `oauth` && !entry.matchText && matches.length !== 1) return null;
    return matches[0]?.control ?? null;
  }

  function collectLoginEntries(site) {
    const entries = new Map();
    for (const control of document.querySelectorAll(loginControlSelector)) {
      const entry = (0, __contentScope.describeLoginControl)(control, site);
      if (entry && !entries.has(entry.key)) entries.set(entry.key, entry);
    }
    return [...entries.values()];
  }

  function findAutomaticLoginControl(method, selector, site) {
    const controls = selector
      ? (0, __contentScope.xe)(selector)
      : document.querySelectorAll(loginControlSelector);
    const explicitSelector = selector && !selector.includes(`text=`);
    let disabledControl = null;
    for (const match of controls) {
      const control = match.closest(`a[href]`) ?? match.closest(loginControlSelector) ?? match;
      const entry = (0, __contentScope.describeLoginControl)(control, site);
      const unlabelledButton =
        explicitSelector &&
        !entry &&
        !(control instanceof HTMLAnchorElement) &&
        !(0, __contentScope.Rn)(control);
      if (
        !unlabelledButton &&
        entry?.method !== method &&
        !(method === `oauth` && entry?.method === `github`)
      )
        continue;
      if (!(0, __contentScope.H)(control)) return control;
      disabledControl ??= control;
    }
    return disabledControl;
  }

  function providerLoginLookup(site, method) {
    const selected = site.loginEntry?.method === method ? site.loginEntry : null;
    const selector = selected ? `` : site.oauthButtonSelector?.trim();
    return {
      automatic: !selector,
      selected: !!selected,
      find() {
        if (selected) return (0, __contentScope.findSelectedLoginControl)(selected, method, site);
        return (0, __contentScope.Kn)(method, selector, site);
      },
    };
  }

  async function waitForProviderButton(site, timeoutMs, method) {
    const deadline = Date.now() + timeoutMs;
    const { find, automatic, selected } = providerLoginLookup(site, method);
    let disabled = null;
    while (Date.now() < deadline) {
      const element = find();
      if (element) {
        const match = { element, automatic, selected };
        if (!(0, __contentScope.H)(element)) return match;
        disabled = match;
      }
      await (0, __contentScope.w)(200);
    }
    return disabled;
  }

  function readCheckboxLabel(e) {
    let t = [...(e.labels ?? [])].map((e) => e.textContent ?? ``),
      n = (e.getAttribute(`aria-labelledby`) ?? ``)
        .split(/\s+/)
        .filter(Boolean)
        .map((e) => document.getElementById(e)?.textContent ?? ``);
    return [
      e.id,
      e.name,
      e.getAttribute(`aria-label`),
      e.closest(`label`)?.textContent,
      e.closest(`.semi-checkbox`)?.textContent,
      e.parentElement?.textContent,
      ...t,
      ...n,
    ]
      .filter(Boolean)
      .join(` `)
      .replace(/\s+/g, ` `)
      .trim();
  }

  function findVisibleCheckbox(e) {
    return (0, __contentScope.O)(e)
      ? e
      : ([
          e.closest(`label`),
          e.closest(`[role="checkbox"]`),
          e.closest(`.semi-checkbox`),
          e.parentElement,
        ].find((e) => !!e && (0, __contentScope.O)(e)) ?? null);
  }

  function isAgreementCheckbox(e) {
    return __contentScope.mn.test((0, __contentScope.Jn)(e));
  }

  function readAgreementText(e) {
    return [
      (0, __contentScope.Rn)(e),
      e.id,
      e.closest(`label`)?.textContent,
      e.parentElement?.textContent,
    ]
      .filter(Boolean)
      .join(` `)
      .replace(/\s+/g, ` `)
      .trim();
  }

  function hasPendingAgreement(e) {
    return [...e.querySelectorAll(`input[type="checkbox"]`)].some(
      (e) =>
        !e.disabled &&
        !e.checked &&
        !!(0, __contentScope.Yn)(e) &&
        __contentScope.pn.test((0, __contentScope.Jn)(e)) &&
        !(0, __contentScope.Xn)(e),
    )
      ? true
      : [...e.querySelectorAll(`[role="checkbox"]`)].some(
          (e) =>
            (0, __contentScope.O)(e) &&
            e.getAttribute(`aria-checked`) !== `true` &&
            !(0, __contentScope.H)(e) &&
            __contentScope.pn.test((0, __contentScope.Zn)(e)) &&
            !__contentScope.mn.test((0, __contentScope.Zn)(e)),
        );
  }

  async function acceptLoginAgreement(e, t) {
    let n = [...e.querySelectorAll(`input[type="checkbox"]`)].find((e) => {
      if (e.disabled || e.checked || !(0, __contentScope.Yn)(e)) return false;
      let t = (0, __contentScope.Jn)(e);
      return __contentScope.pn.test(t) && !__contentScope.mn.test(t);
    });
    if (!n) {
      let n = [...e.querySelectorAll(`[role="checkbox"]`)].find((e) => {
        if (
          !(0, __contentScope.O)(e) ||
          e.getAttribute(`aria-checked`) === `true` ||
          (0, __contentScope.H)(e)
        )
          return false;
        let t = (0, __contentScope.Zn)(e);
        return __contentScope.pn.test(t) && !__contentScope.mn.test(t);
      });
      return !n ||
        (await (0, __contentScope.M)(n),
        await (0, __contentScope.w)(100),
        !(
          n.getAttribute(`aria-checked`) === `true` ||
          n.querySelector(`input[type="checkbox"]:checked`)
        ))
        ? false
        : (t.push(`已勾选登录协议与隐私政策`), true);
    }
    if (((0, __contentScope.Me)(n), !n.checked)) {
      let e = (0, __contentScope.Yn)(n);
      e && e !== n && (await (0, __contentScope.M)(e));
    }
    return !n.checked && n.getAttribute(`aria-checked`) !== `true`
      ? false
      : (t.push(`已勾选登录协议与隐私政策`), true);
  }

  function findSubmitButton(e, t) {
    let n = (0, __contentScope.D)(e),
      r = [...t.querySelectorAll(`button, input[type="submit"], [role="button"]`)]
        .filter((e) => (0, __contentScope.O)(e))
        .map((t) => {
          let r = (0, __contentScope.Rn)(t),
            i = t.getAttribute(`type`)?.toLowerCase(),
            a = 0;
          return (
            (t === n || (0, __contentScope.bn)(t, e)) && (a += 180),
            i === `submit` && (a += 90),
            __contentScope.un.test(r) && (a += 90),
            __contentScope.dn.test(r) && (a += 60),
            __contentScope.fn.test(r) && (a -= 200),
            __contentScope.ln.test(r) && (a -= 120),
            t.hasAttribute(`aria-expanded`) && (a -= 100),
            {
              element: t,
              score: a,
              fallback: t !== n && !(0, __contentScope.bn)(t, e),
            }
          );
        })
        .sort((e, t) => t.score - e.score)[0];
    return r && r.score >= 80 ? { element: r.element, fallback: r.fallback } : null;
  }

  async function waitForSubmitButton(e, t, n) {
    let r = Date.now() + n;
    for (; Date.now() < r;) {
      let n = (0, __contentScope.er)(e, t);
      if (n) return n;
      await (0, __contentScope.w)(200);
    }
    return null;
  }

  function detectOneTimeCode() {
    return (0, __contentScope.D)(__contentScope.$t) ||
      (typeof __contentScope.zp === `function` && (0, __contentScope.zp)())
      ? `一次性验证码`
      : null;
  }

  function isSignedIn(e) {
    return (0, __contentScope.ar)(e);
  }

  function hasAuthenticatedPage(site, includeAccountShell = false) {
    const state = classifyPageLoginState((0, __contentScope.readLoginSnapshot)(site));
    return (
      state.status === 'authenticated' ||
      (includeAccountShell && state.reason === 'account_shell_unverified')
    );
  }

  function readLoginSnapshot(site) {
    const visible = (selector) => {
        if (!selector) return false;
        const control = (0, __contentScope.D)(selector);
        return !!control && (0, __contentScope.O)(control);
      },
      authenticationRoute = /(?:^|\/)(?:login|sign-?in|auth|oauth|callback)(?:\/|$)/i.test(
        `${location.pathname}${location.hash.replace(/^#/, `/`)}`,
      ),
      profileEditorContext =
        /(?:^|\/)(?:profile|personal|settings|account(?:-settings)?|security-password)(?:\/|$)/i.test(
          location.pathname,
        ),
      siteEvidence = readSiteLoginEvidence(site, document, location, (node) =>
        (0, __contentScope.O)(node),
      ),
      logoutControl = (0, __contentScope.hasVisibleLogoutControl)(site, siteEvidence),
      authenticationFormHeading = [
        ...(document.querySelectorAll?.(`form, [role="dialog"]`) ?? []),
      ].some((region) => {
        if (!(0, __contentScope.O)(region)) return false;
        const heading = region.querySelector?.(`h1, h2, h3, [role="heading"]`),
          title = [region.getAttribute?.(`aria-label`), heading?.innerText ?? heading?.textContent]
            .filter(Boolean)
            .join(` `);
        return (
          /登录|登入|sign\s*in|log\s*in/i.test(title) &&
          !/修改|重置|change|reset|update/i.test(title)
        );
      }),
      requireLoginSubmit =
        profileEditorContext && !authenticationRoute && !authenticationFormHeading,
      loginForm = (0, __contentScope.On)(site, requireLoginSubmit),
      providerEntry = [...document.querySelectorAll(loginControlSelector)].find(
        (control) =>
          !control.closest?.(`footer, [role="contentinfo"]`) &&
          !!(0, __contentScope.describeLoginControl)(control, site),
      ),
      loginLink = (0, __contentScope.Nn)(),
      loginButton = (0, __contentScope.In)(),
      loginControl =
        providerEntry ||
        (loginButton && !loginButton.closest?.(`footer, [role="contentinfo"]`)
          ? loginButton
          : null) ||
        (loginLink && !loginLink.closest?.(`footer, [role="contentinfo"]`) ? loginLink : null),
      loginEntry = !!loginControl,
      loginEntrySource = loginControl
        ? [
            loginControl.innerText ||
              loginControl.textContent ||
              loginControl.getAttribute(`aria-label`) ||
              loginControl.value ||
              `未命名控件`,
            loginControl instanceof HTMLAnchorElement
              ? new URL(loginControl.href, location.href).pathname
              : ``,
          ]
            .filter(Boolean)
            .join(` `)
            .replace(/\s+/g, ` `)
            .trim()
            .slice(0, 160)
        : undefined,
      profileNavigation =
        !authenticationRoute &&
        !loginForm &&
        resolveIdentityPage({ ...site, identitySource: undefined }, document, location),
      secondFactor = (0, __contentScope.nr)(),
      challenge = typeof __contentScope.Nu === `function` ? (0, __contentScope.Nu)(false) : null,
      completionRequired = [
        ...(document.querySelectorAll?.(`form, [role="dialog"], main`) ?? []),
      ].some((region) => {
        if (!(0, __contentScope.O)(region)) return false;
        const heading = region.querySelector?.(`h1, h2, h3, [role="heading"]`),
          title = heading?.innerText ?? heading?.textContent ?? ``;
        return (
          /^(?:完成(?:注册|资料|账号设置)|补充(?:资料|信息)|绑定(?:邮箱|手机)|注册|创建(?:新)?账号|complete\s+(?:your\s+)?(?:profile|account|registration)|finish\s+(?:registration|setup)|create\s+(?:an?\s+)?account|sign\s*up)/i.test(
            title.trim(),
          ) &&
          [...(region.querySelectorAll?.(`input, select, textarea`) ?? [])].some(
            (input) =>
              !input.disabled &&
              !input.readOnly &&
              input.type !== `hidden` &&
              (0, __contentScope.O)(input),
          )
        );
      }),
      failureNodes = document.querySelectorAll?.(
        `[role="alert"], [aria-live="assertive"], .error-message, .semi-toast-content, .semi-notification-content, .ant-message-notice-content, .ant-notification-notice-message`,
      ),
      authenticationContext =
        loginForm ||
        authenticationRoute ||
        (loginEntry && !logoutControl && !siteEvidence.accountShellVisible),
      loginError = [
        (0, __contentScope.Un)(),
        ...[...(failureNodes ?? [])]
          .filter((node) => (0, __contentScope.O)(node))
          .map((node) => node.innerText || node.textContent || ``),
      ]
        .filter(Boolean)
        .map((text) => text.replace(/\s+/g, ` `).trim())
        .find((text) => {
          if (
            /公告|故障通知|点击查看详情|可能会|由于.{0,16}版本|\b(?:announcement|release\s+note|may\s+experience)\b/i.test(
              text,
            )
          )
            return false;
          if (
            /登录(?:状态|会话)?.{0,16}(?:已失效|已过期|过期)|(?:当前|登录)?会话.{0,16}(?:过期|失效)|请重新登录|\b(?:your\s+)?(?:login\s+)?session\s+(?:has\s+)?expired\b|(?:log|sign)\s*in\s+again/i.test(
              text,
            )
          )
            return true;
          if (
            profileEditorContext &&
            !authenticationContext &&
            /密码|password|绑定|解绑|\bbind\b|\bunlink\b|\bconnect\b/i.test(text)
          )
            return false;
          if (authenticationContext) return __contentScope.Hn.test(text);
          if (
            /签到|打卡|抽奖|余额|额度|领取|兑换|check[\s-]?in|daily\s+(?:bonus|reward)|balance|quota|points|credits|claim/i.test(
              text,
            )
          )
            return false;
          return /(?:用户名|账号|邮箱|密码|凭据).{0,16}(?:错误|不正确|无效|不存在|锁定)|(?:invalid|incorrect|wrong|bad).{0,16}(?:password|credentials?)|(?:password|credentials?).{0,16}(?:invalid|incorrect|wrong)|(?:登录|authentication|authorization|oauth).{0,24}(?:失败|拒绝|failed|denied|rejected)/i.test(
            text,
          );
        })
        ?.slice(0, 160);
    return {
      sameOrigin: location.origin === (0, __contentScope.Dr)(site),
      loginForm,
      loginEntry,
      loginEntrySource,
      secondFactor,
      challenge,
      completionRequired,
      loginError,
      successIndicator: visible(site.successIndicator),
      logoutControl,
      logoutSource: siteEvidence.logoutSource,
      accountShellVisible:
        siteEvidence.accountShellVisible ?? (profileNavigation ? true : undefined),
      accountShellSource:
        siteEvidence.accountShellSource || (profileNavigation ? `本站个人资料导航` : undefined),
      checkinControl:
        site.checkin?.method === `button` &&
        (visible(site.checkin.buttonSelector) || visible(site.checkin.alreadySelector)),
    };
  }

  async function readLoginState(site, options = {}) {
    const resolver = new LoginStateResolver({
      readPage: (selected) => (0, __contentScope.readLoginSnapshot)(selected),
      readIdentity: (selected, readOptions) =>
        (0, __contentScope.qi)(selected, void 0, readOptions),
      sleep: (ms) => (0, __contentScope.w)(ms),
    });
    return resolver.wait(withSiteIdentityRecipe(site), options);
  }

  async function closeLoginNotices(site, logs, options) {
    if (!options?.waitForAppear && !document.querySelector(__contentScope.Mt)) return;
    await (0, __contentScope.Qt)(site, logs, options);
  }

  async function dismissLoginDialog(steps, options = {}) {
    if (!__contentScope.sr.test(document.body?.innerText ?? ``)) return false;
    for (const button of document.querySelectorAll(`button, [role="button"]`)) {
      if (!(0, __contentScope.It)(button)) continue;
      const label = (button.innerText || button.textContent || ``).trim(),
        normalizedLabel = label.replace(/\s+/g, ``).toLowerCase();
      let dialog = button.closest(__contentScope.Mt) ?? (0, __contentScope.vt)(button);
      for (
        let parent = button.parentElement;
        !dialog && parent && parent !== document.body;
        parent = parent.parentElement
      )
        if (__contentScope.sr.test(parent.innerText)) dialog = parent;
      if (
        normalizedLabel &&
        !__contentScope.cr.test(normalizedLabel) &&
        __contentScope.or.some((text) =>
          normalizedLabel.includes(text.replace(/\s+/g, ``).toLowerCase()),
        ) &&
        __contentScope.sr.test(dialog?.innerText ?? document.body.innerText)
      ) {
        const beforeClick = options.beforeAuxiliaryClick ?? options.beforeClick;
        if (beforeClick && !(await beforeClick()))
          throw Error(`处理登录协议前的人机验证未完成，已停止页面操作`);
        try {
          await (0, __contentScope.M)(button);
        } catch {
          (0, __contentScope.Me)(button);
        }
        steps.push(`已点击「${label.slice(0, 20)}」同意必需条款，等待条款弹窗消失`);
        if (!(await (0, __contentScope.Jt)(dialog ?? button, void 0, __contentScope.Tt)))
          throw Error(
            `条款更新通知尚未完成：点击「${label.slice(0, 20)}」后条款弹窗仍未消失，已停止当前账号登录`,
          );
        steps.push(`已确认必需条款弹窗消失，继续登录`);
        return true;
      }
    }
    return false;
  }

  async function prepareLoginPage(e, t = document, n = {}) {
    let r = await (0, __contentScope.lr)(e, n);
    if ((0, __contentScope.Qn)(t) || (t !== document && (0, __contentScope.Qn)(document))) {
      let e = n.beforeAuxiliaryClick ?? n.beforeClick;
      if (e && !(await e())) throw Error(`勾选登录协议前的人机验证未完成，已停止页面操作`);
    }
    let i =
      (await (0, __contentScope.$n)(t, e)) ||
      (t !== document && (await (0, __contentScope.$n)(document, e)));
    return (i && (await (0, __contentScope.w)(200)), r || i);
  }

  async function clickLoginEntry(
    e,
    t,
    n,
    r = `账密表单入口`,
    findEntry = () => (0, __contentScope.In)(),
  ) {
    if ((await (0, __contentScope.lr)(n)) && !e.isConnected) {
      e = findEntry();
      if (!e) throw Error(`处理条款后${r}已不存在，已停止当前账号登录`);
    }
    let i = await (0, __contentScope.B)(e, t, n, r);
    if (i)
      throw Error(
        `登录入口被弹窗遮挡：${r}仍被 ${(0, __contentScope.N)(i)} 遮挡，已停止当前账号登录`,
      );
    try {
      await (0, __contentScope.M)(e);
    } catch (error) {
      i = (0, __contentScope.qe)(e);
      if (i)
        throw Error(
          `登录入口被弹窗遮挡：${r}仍被 ${(0, __contentScope.N)(i)} 遮挡，已停止当前账号登录`,
        );
      n.push(
        `可信点击${r}失败（${error instanceof Error ? error.message : String(error)}），改用 DOM 点击`,
      );
      (0, __contentScope.Me)(e);
    }
  }

  function readPreLoginSelectors(e) {
    let t = (e.preLoginClickSelectors ?? []).map((e) => e.trim()).filter(Boolean),
      n = e.preLoginClickSelector?.trim();
    return (n && t.at(-1) !== n && t.push(n), t);
  }

  async function openPasswordForm(e, t, n = {}) {
    if ((await (0, __contentScope.ur)(t, document, n), (0, __contentScope.Dn)(e))) {
      t.push(`账密表单已可见，无需前置点击`);
      return;
    }
    let r = (0, __contentScope.fr)(e);
    for (let [i, a] of r.entries()) {
      let o = await (0, __contentScope.k)(a, 6e3);
      if (o) {
        if (
          (await (0, __contentScope.tn)(n, `展开账密表单`),
          (o = await (0, __contentScope.k)(a, 6e3)),
          !o)
        )
          throw Error(`完成人机验证后账密表单入口已不存在`);
        if (
          (await (0, __contentScope.dr)(o, e, t, `账密表单入口`, () => (0, __contentScope.D)(a)),
          t.push(`已点击「${o.textContent?.trim().slice(0, 20)}」展开账密表单`),
          i === r.length - 1 ? await (0, __contentScope.jn)(e, 5e3) : (0, __contentScope.Dn)(e))
        )
          return;
      } else t.push(`未找到前置按钮(${a})，继续查找登录页入口`);
    }
    let i = (0, __contentScope.In)();
    if (((i &&= (await (0, __contentScope.tn)(n, `展开账密表单`), (0, __contentScope.In)())), i)) {
      let n = (i.innerText || i.textContent || ``).trim().slice(0, 20);
      if (
        (await (0, __contentScope.dr)(i, e, t),
        t.push(`已点击「${n}」展开账密表单`),
        await (0, __contentScope.jn)(e, 5e3))
      )
        return;
    }
    let a = (0, __contentScope.Nn)();
    if (!a) return;
    if ((await (0, __contentScope.tn)(n, `进入登录页`), (a = (0, __contentScope.Nn)()), !a))
      throw Error(`完成人机验证后登录页入口已不存在`);
    let o = new URL(a.href, location.href);
    t.push(`当前页没有账密表单，已进入登录页: ${o.pathname}`);
    let s = await (0, __contentScope.B)(a, e, t, `登录页入口`);
    if (s)
      throw Error(
        `登录入口被弹窗遮挡：登录页入口仍被 ${(0, __contentScope.N)(s)} 遮挡，已停止当前账号登录`,
      );
    if (((a = (0, __contentScope.Nn)()), !a)) throw Error(`关闭遮挡后登录页入口已不存在`);
    (await (0, __contentScope.M)(a, { mayNavigate: true }), await (0, __contentScope.jn)(e, 5e3));
  }

  async function openProviderEntry(e, t, n, r = {}) {
    await (0, __contentScope.ur)(t, document, r);
    const lookup = providerLoginLookup(e, n);
    if (lookup.find()) {
      t.push(`第三方登录入口已可见，无需展开账密表单`);
      return;
    }
    let s = (0, __contentScope.fr)(e);
    for (let n of lookup.automatic ? [] : s) {
      let i = await (0, __contentScope.k)(n, 6e3);
      if (i && (0, __contentScope.O)(i)) {
        if (
          (await (0, __contentScope.tn)(r, `展开第三方登录入口`),
          (i = await (0, __contentScope.k)(n, 6e3)),
          !i)
        )
          throw Error(`完成人机验证后第三方登录入口已不存在`);
        let o = (i.innerText || i.textContent || ``).replace(/\s+/g, ` `).trim().slice(0, 20);
        (await (0, __contentScope.dr)(i, e, t, `第三方登录入口`, () => (0, __contentScope.D)(n)),
          t.push(`已点击「${o}」展开第三方登录入口`));
        if (lookup.find()) return;
        t.push(`点击第三方登录入口后 OAuth 按钮仍未出现，继续查找登录页入口`);
      }
    }
    let c = (0, __contentScope.Nn)();
    if (!c) return;
    if ((await (0, __contentScope.tn)(r, `进入第三方登录页`), (c = (0, __contentScope.Nn)()), !c))
      throw Error(`完成人机验证后第三方登录页入口已不存在`);
    let l = new URL(c.href, location.href);
    t.push(`当前页没有第三方登录入口，已进入登录页: ${l.pathname}`);
    let u = await (0, __contentScope.B)(c, e, t, `第三方登录页入口`);
    if (u)
      throw Error(
        `登录入口被弹窗遮挡：第三方登录页入口仍被 ${(0, __contentScope.N)(u)} 遮挡，已停止当前账号登录`,
      );
    if (((c = (0, __contentScope.Nn)()), !c)) throw Error(`关闭遮挡后第三方登录页入口已不存在`);
    await (0, __contentScope.M)(c, { mayNavigate: true });
  }

  async function fillLoginForm(e, t, n, r, i, a) {
    let o = Date.now() + 1e4,
      s = null,
      c = null;
    for (
      ;
      Date.now() < o &&
      ((s = (0, __contentScope.V)(e.selectors.password, document)),
      !(s || ((c = (0, __contentScope.Tn)(e.selectors.username, document)), c)));
    )
      await (0, __contentScope.w)(200);
    if (
      ((s = (0, __contentScope.V)(e.selectors.password, document)),
      (c = s
        ? (0, __contentScope.Tn)(e.selectors.username, s.element.form ?? document, s.element)
        : (0, __contentScope.Tn)(e.selectors.username, document)),
      s)
    ) {
      if ((s.element.form, c)) {
        if (
          (c.fallback && r.push(`已通过页面语义识别用户名输入框: ${(0, __contentScope.Mn)(c)}`),
          (0, __contentScope.A)(c.element, t),
          r.push(`已填写用户名`),
          await (0, __contentScope.w)(120),
          (s = (0, __contentScope.V)(e.selectors.password, document)),
          !s)
        )
          return (r.push(`填写用户名后密码输入框已不存在`), false);
      } else r.push(`当前是密码步骤，页面未要求再次填写用户名`);
      return (
        s.fallback && r.push(`已通过页面语义识别密码输入框: ${(0, __contentScope.Mn)(s)}`),
        (0, __contentScope.A)(s.element, n),
        r.push(`已填写密码`),
        true
      );
    }
    if (!c) return (r.push(`页面能力扫描未找到可用的用户名或密码输入框`), false);
    if (
      (c.fallback && r.push(`已通过页面语义识别用户名输入框: ${(0, __contentScope.Mn)(c)}`),
      (0, __contentScope.A)(c.element, t),
      r.push(`已填写用户名，等待页面显示密码步骤`),
      await (0, __contentScope.w)(250),
      (s = (0, __contentScope.V)(e.selectors.password, document)),
      !s)
    ) {
      let t = c.element.form ?? document,
        n = await (0, __contentScope.tr)(e.selectors.submit, t, 5e3);
      if (!n) return (r.push(`用户名步骤后未找到语义明确的「继续/下一步」控件`), false);
      if ((await (0, __contentScope.ur)(r, t, { beforeClick: a ?? i }), (await i?.()) === false))
        return (r.push(`用户名步骤前的安全验证未完成`), false);
      let o = (0, __contentScope.Tn)(e.selectors.username, document)?.element.form ?? document,
        l = await (0, __contentScope.tr)(e.selectors.submit, o, 5e3);
      if (!l) return (r.push(`安全验证完成后用户名步骤的继续按钮已不存在`), false);
      n = l;
      let u = Date.now() + 3e3;
      for (; (0, __contentScope.H)(n.element) && Date.now() < u;)
        (await (0, __contentScope.w)(150),
          (n = (0, __contentScope.er)(e.selectors.submit, o) ?? n));
      if ((0, __contentScope.H)(n.element))
        return (r.push(`用户名步骤的继续按钮仍处于禁用状态`), false);
      let d = await (0, __contentScope.B)(n.element, e, r, `用户名步骤控件`);
      if (d)
        return (r.push(`用户名步骤控件被${(0, __contentScope.N)(d)}遮挡，已停止继续操作`), false);
      let f = (0, __contentScope.Tn)(e.selectors.username, document),
        p = (0, __contentScope.er)(e.selectors.submit, f?.element.form ?? document);
      if (!p || (0, __contentScope.H)(p.element))
        return (r.push(`关闭遮挡后用户名步骤的继续按钮已不存在或不可用`), false);
      ((n = p),
        r.push(`已识别并点击用户名步骤控件: ${(0, __contentScope.Bn)(n.element).slice(0, 30)}`),
        await (0, __contentScope.M)(n.element, { mayNavigate: true }),
        (s = await (0, __contentScope.En)(e.selectors.password, 8e3)));
    }
    return s
      ? ((s = (0, __contentScope.V)(e.selectors.password, document)),
        s
          ? (s.fallback && r.push(`已通过页面语义识别密码输入框: ${(0, __contentScope.Mn)(s)}`),
            (0, __contentScope.A)(s.element, n),
            r.push(`已填写密码`),
            true)
          : (r.push(`密码输入框已不存在`), false))
      : (r.push(`完成用户名步骤后仍未出现可识别的密码输入框`), false);
  }

  async function submitLoginForm(e, t, n = {}) {
    await (0, __contentScope.w)(200);
    let r = (0, __contentScope.V)(e.selectors.password, document),
      i = r?.element.form ?? document,
      a = await (0, __contentScope.tr)(e.selectors.submit, i, 5e3);
    if (a) {
      if ((await (0, __contentScope.ur)(t, i, n), n.beforeClick && !(await n.beforeClick())))
        return (t.push(`登录提交前的安全验证未完成，已停止点击`), false);
      if (
        ((r = (0, __contentScope.V)(e.selectors.password, document)),
        (i = r?.element.form ?? document),
        (a = await (0, __contentScope.tr)(e.selectors.submit, i, 5e3)),
        !a)
      )
        return (t.push(`安全验证完成后找不到登录按钮`), false);
      let o = a.element,
        s = Date.now() + 3e3;
      for (; (0, __contentScope.H)(o) && Date.now() < s;)
        (await (0, __contentScope.w)(150),
          (a = (0, __contentScope.er)(e.selectors.submit, i) ?? a),
          (o = a.element));
      if ((0, __contentScope.H)(o))
        return (t.push(`登录按钮仍处于禁用状态，页面可能还有未满足的校验项`), false);
      let c = await (0, __contentScope.B)(a.element, e, t, `登录按钮`);
      if (c) return (t.push(`登录按钮被${(0, __contentScope.N)(c)}遮挡，停止本次提交`), false);
      if (
        ((r = (0, __contentScope.V)(e.selectors.password, document)),
        (i = r?.element.form ?? document),
        (a = await (0, __contentScope.tr)(e.selectors.submit, i, 1500)),
        !a)
      )
        return (t.push(`关闭遮挡后找不到登录按钮`), false);
      if (((o = a.element), (0, __contentScope.H)(o)))
        return (t.push(`关闭遮挡后登录按钮变为禁用状态，未执行提交`), false);
      let l = await (0, __contentScope.B)(a.element, e, t, `登录按钮`);
      if (l) return (t.push(`登录按钮被${(0, __contentScope.N)(l)}遮挡，停止本次提交`), false);
      if (
        ((r = (0, __contentScope.V)(e.selectors.password, document)),
        (i = r?.element.form ?? document),
        (a = await (0, __contentScope.tr)(e.selectors.submit, i, 1500)),
        !a)
      )
        return (t.push(`最终点击前找不到登录按钮`), false);
      if (((o = a.element), (0, __contentScope.H)(o)))
        return (t.push(`最终点击前登录按钮变为禁用状态，未执行提交`), false);
      (a.fallback && t.push(`配置的登录按钮选择器未命中，已通过表单语义识别`),
        t.push(`已点击登录按钮`),
        await n.beforeNavigate?.());
      let u = await (0, __contentScope.M)(a.element, { mayNavigate: true });
      if (
        (t.push(
          u === `trusted`
            ? `登录按钮已收到浏览器可信点击`
            : `登录按钮已通过 DOM 点击（未使用浏览器可信指针）`,
        ),
        n.afterClick && !(await n.afterClick()))
      )
        return (t.push(`登录提交后的安全验证未完成`), false);
      await (0, __contentScope.w)(450);
      let d = (0, __contentScope.Vn)();
      return (
        d && t.push(`登录页面反馈：${d}`),
        t.push((0, __contentScope.Wn)() ? `页面已发起登录接口请求` : `页面未发起登录接口请求`),
        true
      );
    }
    if (r) {
      if (
        (await (0, __contentScope.ur)(t, r.element.form ?? document, n),
        n.beforeClick && !(await n.beforeClick()))
      )
        return (t.push(`回车提交前的安全验证未完成，已停止提交`), false);
      if (((r = (0, __contentScope.V)(e.selectors.password, document)), !r))
        return (t.push(`安全验证完成后密码输入框已不存在，未执行回车提交`), false);
      let i = await (0, __contentScope.B)(r.element, e, t, `密码输入框`);
      return i
        ? (t.push(`密码输入框被${(0, __contentScope.N)(i)}遮挡，未执行回车提交`), false)
        : (t.push(`未找到登录按钮，已在密码框回车提交`),
          await n.beforeNavigate?.(),
          (0, __contentScope.Je)(r.element),
          n.afterClick && !(await n.afterClick())
            ? (t.push(`回车提交后的安全验证未完成`), false)
            : true);
    }
    return (t.push(`找不到登录按钮: ${e.selectors.submit}`), false);
  }

  async function retryAfterChallenge(e, t, n = {}) {
    if ((await (0, __contentScope.w)(900), (0, __contentScope.Wn)()))
      return (t.push(`滑块通过后已观察到登录请求，无需再次点击登录按钮`), `not-needed`);
    let r = (0, __contentScope.Un)();
    if (r) return (t.push(`登录页面已明确返回失败，不重复提交：${r}`), `blocked`);
    let i = (0, __contentScope.V)(e.selectors.password, document);
    if (!i) return (t.push(`滑块通过后账密表单已离开，无需再次点击登录按钮`), `not-needed`);
    if (!i.element.value)
      return (t.push(`滑块通过后密码输入框已被页面清空，已停止重复提交`), `blocked`);
    let a = i.element.form ?? document,
      o = await (0, __contentScope.tr)(e.selectors.submit, a, 2e3);
    if (!o) return (t.push(`滑块通过后登录按钮已不存在，无需再次点击`), `not-needed`);
    let s = Date.now() + 2e3;
    for (; (0, __contentScope.H)(o.element) && Date.now() < s;) {
      if (
        (await (0, __contentScope.w)(150),
        (i = (0, __contentScope.V)(e.selectors.password, document)),
        !i)
      )
        return `not-needed`;
      ((a = i.element.form ?? document), (o = (0, __contentScope.er)(e.selectors.submit, a) ?? o));
    }
    if ((0, __contentScope.H)(o.element))
      return (t.push(`滑块通过后登录按钮仍未恢复可用，未执行重复点击`), `blocked`);
    if ((0, __contentScope.Wn)())
      return (t.push(`重新定位登录按钮期间页面已发起登录请求，无需再次点击`), `not-needed`);
    let c = (0, __contentScope.Un)();
    if (c) return (t.push(`重新点击前页面已明确返回登录失败：${c}`), `blocked`);
    if (((i = (0, __contentScope.V)(e.selectors.password, document)), !i?.element.value))
      return i ? `blocked` : `not-needed`;
    if (
      ((a = i.element.form ?? document),
      (o = (0, __contentScope.er)(e.selectors.submit, a)),
      !o || (0, __contentScope.H)(o.element))
    )
      return `blocked`;
    let l = await (0, __contentScope.B)(o.element, e, t, `滑块通过后的登录按钮`);
    if (l)
      return (
        t.push(`滑块通过后的登录按钮被${(0, __contentScope.N)(l)}遮挡，未重复提交`),
        `blocked`
      );
    if (((i = (0, __contentScope.V)(e.selectors.password, document)), !i?.element.value))
      return i ? `blocked` : `not-needed`;
    if (
      ((a = i.element.form ?? document),
      (o = (0, __contentScope.er)(e.selectors.submit, a)),
      !o || (0, __contentScope.H)(o.element))
    )
      return `blocked`;
    let u = await (0, __contentScope.B)(o.element, e, t, `滑块通过后的登录按钮`);
    if (u)
      return (
        t.push(`滑块通过后的登录按钮被${(0, __contentScope.N)(u)}遮挡，未重复提交`),
        `blocked`
      );
    if (((i = (0, __contentScope.V)(e.selectors.password, document)), !i?.element.value))
      return i ? `blocked` : `not-needed`;
    if (
      ((a = i.element.form ?? document),
      (o = (0, __contentScope.er)(e.selectors.submit, a)),
      !o || (0, __contentScope.H)(o.element))
    )
      return `blocked`;
    (t.push(`滑块已确认通过但登录表单仍在，重新点击登录按钮（仅一次）`),
      await n.beforeNavigate?.());
    let d = await (0, __contentScope.M)(o.element, { mayNavigate: true });
    if (
      (t.push(
        d === `trusted`
          ? `滑块通过后的登录按钮已收到浏览器可信点击`
          : `滑块通过后的登录按钮已通过 DOM 点击（未使用浏览器可信指针）`,
      ),
      n.afterClick && !(await n.afterClick()))
    )
      return (t.push(`重新提交登录后的安全验证未完成`), `blocked`);
    await (0, __contentScope.w)(450);
    let f = (0, __contentScope.Vn)();
    return (
      f && t.push(`重新提交后的登录页面反馈：${f}`),
      t.push(
        (0, __contentScope.Wn)()
          ? `重新提交后页面已发起登录接口请求`
          : `重新提交后暂未观察到登录接口请求，继续核对登录结果`,
      ),
      `submitted`
    );
  }

  async function submitProviderLogin(e, t, n = {}, r = `oauth`) {
    (await (0, __contentScope.U)(e, t), await (0, __contentScope.ur)(t, document, n));
    let i = await (0, __contentScope.qn)(e, 12e3, r);
    if (!i)
      return (
        t.push(
          e.loginEntry?.method === r
            ? `当前页面未找到账号选定的「${e.loginEntry.label}」登录入口，请手动更新本站登录方式`
            : e.oauthButtonSelector?.trim()
              ? `找不到${r === `passkey` ? ` Passkey` : r === `github` ? ` GitHub` : ` OAuth`} 按钮: ${e.oauthButtonSelector}`
              : `未能自动识别${r === `passkey` ? ` Passkey` : r === `github` ? ` GitHub OAuth` : ` OAuth`} 登录按钮，请填写按钮选择器`,
        ),
        false
      );
    if (n.beforeClick && !(await n.beforeClick()))
      return (
        t.push(
          `${r === `passkey` ? `Passkey` : r === `github` ? `GitHub` : `OAuth`} 点击前的安全验证未完成`,
        ),
        false
      );
    if (((i = await (0, __contentScope.qn)(e, 12e3, r)), !i))
      return (t.push(`安全验证完成后第三方登录按钮已不存在`), false);
    if ((0, __contentScope.H)(i.element))
      return (
        t.push(
          `${r === `passkey` ? `Passkey` : r === `github` ? `GitHub` : `OAuth`} 登录按钮仍处于禁用状态，页面还有未满足的登录条件`,
        ),
        false
      );
    let a = await (0, __contentScope.B)(i.element, e, t, `第三方登录按钮`);
    if (a) return (t.push(`第三方登录按钮被${(0, __contentScope.N)(a)}遮挡，已停止点击`), false);
    if (((i = await (0, __contentScope.qn)(e, 2e3, r)), !i))
      return (t.push(`关闭遮挡后第三方登录按钮已不存在`), false);
    if ((0, __contentScope.H)(i.element))
      return (
        t.push(
          `${r === `passkey` ? `Passkey` : r === `github` ? `GitHub` : `OAuth`} 登录按钮在关闭遮挡后变为禁用状态`,
        ),
        false
      );
    let o = i.element,
      s = (0, __contentScope.Bn)(o).slice(0, 30);
    return (
      t.push(
        i.selected
          ? `已按账号选择点击「${e.loginEntry.label}」登录入口: ${s}`
          : i.automatic
            ? `已自动识别并点击 OAuth 按钮: ${s}`
            : `已点击 OAuth 按钮: ${s}`,
      ),
      await n.beforeNavigate?.(),
      await (0, __contentScope.M)(o, { mayNavigate: true }),
      n.afterClick && !(await n.afterClick())
        ? (t.push(
            `${r === `passkey` ? `Passkey` : r === `github` ? `GitHub` : `OAuth`} 点击后的安全验证未完成`,
          ),
          false)
        : true
    );
  }

  async function waitForLoginOutcome(e, t, n = 12e4) {
    let r = location.href,
      i = Date.now() + n,
      nextIdentityRead = Date.now(),
      identityReadDelay = 1e3,
      reportedIdentityDiagnostics = new Set(),
      diagnostics = {
        push(message) {
          if (!reportedIdentityDiagnostics.has(message)) {
            reportedIdentityDiagnostics.add(message);
            t.push(message);
          }
        },
      };
    for (; Date.now() < i;) {
      if (location.href !== r)
        return (t.push(`已离开登录页，等待授权流程返回本站(${location.pathname})`), true);

      const page = (0, __contentScope.readLoginSnapshot)(e);
      if (classifyPageLoginState(page).status === 'authenticated') return false;
      if (page.sameOrigin && Date.now() >= nextIdentityRead) {
        const state = await (0, __contentScope.readLoginState)(e, {
          timeoutMs: Math.min(3000, Math.max(1, i - Date.now())),
          diagnostics,
        });
        if (location.href !== r)
          return (t.push(`已离开登录页，等待授权流程返回本站(${location.pathname})`), true);
        if (state.status === `authenticated`) {
          t.push(`OAuth 授权期间已确认当前页面登录状态，继续核对账号身份`);
          return false;
        }
        nextIdentityRead = Date.now() + identityReadDelay;
        identityReadDelay = Math.min(Math.round(identityReadDelay * 1.5), 5e3);
      }
      await (0, __contentScope.w)(250);
    }
    return false;
  }

  function isLogoutControlVisible(control) {
    if (
      !(0, __contentScope.O)(control) ||
      control.disabled ||
      control.hasAttribute?.(`disabled`) ||
      control.getAttribute?.(`aria-disabled`) === `true` ||
      (control.hasAttribute?.(`data-disabled`) &&
        control.getAttribute?.(`data-disabled`) !== `false`)
    )
      return false;
    for (let parent = control; parent; parent = parent.parentElement)
      if (
        parent.hidden ||
        parent.getAttribute?.(`aria-hidden`) === `true` ||
        parent.hasAttribute?.(`inert`)
      )
        return false;
    return true;
  }

  function findVisibleLogoutControl(site, forClick) {
    const controls = [
      ...document.querySelectorAll(`button, a, [role="button"]`),
      ...document.querySelectorAll(
        `[role="menuitem"], [role="treeitem"], [data-slot="sidebar-menu-item"]`,
      ),
    ];
    for (const control of new Set(controls)) {
      if (!isLogoutControlVisible(control)) continue;
      if (forClick && control.href && !(0, __contentScope.W)(site, control.href)) continue;
      const referenced = [`aria-labelledby`, `aria-describedby`].flatMap((attribute) =>
          (control.getAttribute?.(attribute) ?? ``)
            .split(/\s+/)
            .filter(Boolean)
            .map((id) => document.getElementById?.(id)?.textContent),
        ),
        labels = [
          control.innerText,
          control.textContent,
          control.getAttribute?.(`aria-label`),
          control.getAttribute?.(`title`),
          control.getAttribute?.(`data-tooltip`),
          control.getAttribute?.(`data-tip`),
          ...referenced,
        ];
      const normalizedLabels = labels
          .filter((label) => typeof label === `string`)
          .map((label) => label.replace(/\s+/g, ` `).trim()),
        menu = control.closest?.(`[role="menu"], [role="tree"], [role="treegrid"]`),
        accountMenu =
          menu &&
          [...menu.querySelectorAll(`a[href], [role="menuitem"], [role="treeitem"]`)].some((item) =>
            /个人(?:资料|设置|中心)|(?:账号|账户)(?:资料|设置)|(?:my\s+)?profile|account\s+(?:settings|profile)|personal\s+(?:settings|information)/i.test(
              (0, __contentScope.Rn)(item),
            ),
          );
      if (
        normalizedLabels.some((label) =>
          /^(?:退出\s*(?:当前\s*)?(?:登录|账号|账户)|注销\s*登录|登出|log[\s-]?out|sign[\s-]?out)[.!。！]?$/i.test(
            label,
          ),
        ) ||
        (!forClick &&
          accountMenu &&
          normalizedLabels.some((label) => /^(?:退出|注销|exit)[.!。！]?$/i.test(label)))
      )
        return control;
    }
    return null;
  }

  function hasVisibleLogoutControl(site, siteEvidence) {
    if (findVisibleLogoutControl(site, false)) return true;
    return (
      (
        siteEvidence ??
        readSiteLoginEvidence(
          site ?? { loginUrl: location.origin },
          document,
          location,
          isLogoutControlVisible,
        )
      ).logoutControl === true
    );
  }

  function detectPageLogin(site, account = {}, enumerate = false) {
    function registrationStep(input) {
      const region = input?.form ?? input?.closest?.(`form, [role="dialog"], main, section`),
        heading = region?.querySelector?.(`h1, h2, h3, [role="heading"]`),
        title = heading?.innerText || heading?.textContent || ``;
      return (
        /注册|创建(?:新)?账号|sign\s*up|create\s+(?:an?\s+)?account/i.test(title) ||
        /^(?:注册|创建(?:新)?账号|sign\s*up|create\s+(?:an?\s+)?account)/i.test(
          input ? (0, __contentScope.Sn)(input) : ``,
        )
      );
    }
    const selectors = site.selectors ?? {},
      password = (0, __contentScope.V)(selectors.password ?? ``, document),
      username = password
        ? (0, __contentScope.Tn)(
            selectors.username ?? ``,
            password.element.form ?? document,
            password.element,
          )
        : null,
      form =
        !!password && !!username && (0, __contentScope.kn)() && !registrationStep(password.element),
      discovered = (0, __contentScope.collectLoginEntries)(site),
      manual = discovered.find((entry) => entry.method === `manual`),
      entry = [
        ...document.querySelectorAll(`button, [role="button"], a[href], input[type="button"]`),
      ].find(
        (control) =>
          (0, __contentScope.O)(control) &&
          !isLoginHelpControl(control) &&
          !registrationStep(control) &&
          isPasswordLoginControl(control),
      ),
      passwordEntry = !!entry,
      usernameStep =
        !manual &&
        /\/(?:login|sign-?in)(?:\/|$)/i.test(location.pathname) &&
        (0, __contentScope.kn)() &&
        !registrationStep((0, __contentScope.Tn)(selectors.username ?? ``, document)?.element) &&
        (0, __contentScope.On)({ ...site, selectors }) &&
        [...document.querySelectorAll(`button, [role="button"], input[type="submit"]`)].some(
          (control) =>
            (0, __contentScope.O)(control) &&
            /登录|登入|sign\s*in|log\s*in|下一步|next/i.test(
              control.innerText || control.textContent || control.value || ``,
            ) &&
            !/注册|订阅|sign\s*up|register|subscribe/i.test(
              control.innerText || control.textContent || control.value || ``,
            ),
        ),
      native = form
        ? { method: `form`, evidence: `页面可见站内用户名和密码表单` }
        : passwordEntry
          ? { method: `form`, evidence: `页面可见站内账密登录入口`, entry }
          : usernameStep
            ? { method: `form`, evidence: `登录页可见账号输入步骤` }
            : null;
    const nativeEntry = native
        ? {
            key: `form:site-password`,
            method: `form`,
            provider: `site-password`,
            label: `站内账号密码`,
            ...(entry
              ? {
                  matchText: (0, __contentScope.Rn)(entry)
                    .replace(/\s+/g, ` `)
                    .trim()
                    .slice(0, 120),
                }
              : {}),
          }
        : null,
      options = [
        ...(nativeEntry ? [{ ...nativeEntry, evidence: native.evidence }] : []),
        ...discovered.map((entry) => ({
          ...entry,
          evidence: `页面可见「${entry.label}」登录入口`,
        })),
      ];
    if (enumerate) return options;
    if (account.loginEntry) {
      const selected = options.find((option) => option.key === account.loginEntry.key);
      if (!selected) return null;
      return {
        ...selected,
        loginEntry: selected,
        ...(selected.method === `form` && native?.entry ? { entry: native.entry } : {}),
      };
    }
    const github = options.find((option) => option.method === `github`),
      choose = (option) => (option ? { ...option, loginEntry: option } : null);
    if (native && (account.password || !github)) return { ...native, loginEntry: nativeEntry };
    if (github && account.githubUsername && account.githubPassword) return choose(github);
    if (native) return { ...native, loginEntry: nativeEntry };
    if (options.length === 1) return choose(options[0]);

    return null;
  }

  function readLoginOptions(site) {
    const result = {
      siteId: site?.id,
      status: `unknown`,
      methods: [],
      entries: [],
      evidence: [],
      pageUrl: `${location.origin}${location.pathname}`,
      checkedAt: Date.now(),
    };
    try {
      if (new URL(site.loginUrl).origin !== location.origin)
        return { ...result, status: `unavailable`, evidence: [`当前页面已离开本站登录地址`] };
      const options = (0, __contentScope.detectPageLogin)(site, {}, true);
      if (options.length)
        return {
          ...result,
          status: options.length === 1 ? `detected` : `multiple`,
          methods: [...new Set(options.map((option) => option.method))],
          entries: options.map(({ evidence, ...entry }) => entry),
          evidence: options.map((option) => option.evidence),
        };
      const loginState = classifyPageLoginState((0, __contentScope.readLoginSnapshot)(site));
      if (loginState.status === `authenticated`)
        return {
          ...result,
          status: `already-logged-in`,
          evidence: [`当前浏览器已登录，页面没有展示登录入口；请选择你使用的账号类型`],
        };
      return {
        ...result,
        evidence: [
          loginState.reason === `challenge_pending`
            ? `网站验证尚未完成，暂时无法读取登录入口`
            : loginState.status === `blocked` || loginState.status === `failed`
              ? loginState.detail
              : `当前页面尚未展示可识别的登录入口`,
        ],
      };
    } catch {
      return {
        ...result,
        status: `unavailable`,
        evidence: [`登录页面尚未就绪，暂时无法读取登录方式`],
      };
    }
  }
  Object.assign(operations, {
    tn: prepareLoginClick,
    bn: matchesSelector,
    xn: matchesAnySelector,
    Sn: readFormText,
    Cn: readInputHints,
    wn: rankLoginFields,
    Tn: findUsernameField,
    En: waitForLoginField,
    Dn: findLoginField,
    On: hasLoginForm,
    kn: hasNoExcludedPasswordField,
    An: hasLoginChallenge,
    jn: waitForLoginForm,
    Mn: describeInputSelector,
    Nn: findLoginLink,
    In: findPasswordLoginButton,
    Ln: hasLoginLink,
    Rn: readLoginLabel,
    zn: readLoginAttributes,
    Bn: describeLoginTrigger,
    Vn: readLoginAlert,
    Un: readLoginError,
    Wn: hasLoginRequest,
    Kn: findAutomaticLoginControl,
    qn: waitForProviderButton,
    Jn: readCheckboxLabel,
    Yn: findVisibleCheckbox,
    Xn: isAgreementCheckbox,
    Zn: readAgreementText,
    Qn: hasPendingAgreement,
    $n: acceptLoginAgreement,
    er: findSubmitButton,
    tr: waitForSubmitButton,
    nr: detectOneTimeCode,
    ir: isSignedIn,
    ar: hasAuthenticatedPage,
    U: closeLoginNotices,
    lr: dismissLoginDialog,
    ur: prepareLoginPage,
    dr: clickLoginEntry,
    fr: readPreLoginSelectors,
    pr: openPasswordForm,
    mr: openProviderEntry,
    hr: fillLoginForm,
    gr: submitLoginForm,
    _r: retryAfterChallenge,
    vr: submitProviderLogin,
    yr: waitForLoginOutcome,
    detectPageLogin,
    readLoginOptions,
    readLoginSnapshot,
    readLoginState,
    hasVisibleLogoutControl,
    describeLoginControl,
    findSelectedLoginControl,
    collectLoginEntries,
  });
  return { isLoginHelpControl, isLoginNoticeControl, findVisibleLogoutControl };
}
