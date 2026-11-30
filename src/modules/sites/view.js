import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';
import { readIdentitySource } from '../../shared/account-identity.js';

export const sharedUiRuntime = createUiModuleRuntime({
  bindingNames: ['td', 'nd', 'Ed', 'Dd'],

  register(scope) {
    scope.Ed = function Ed(classValue) {
      var itemIndex,
        className,
        classNames = ``;
      if (typeof classValue == `string` || typeof classValue == `number`) classNames += classValue;
      else if (typeof classValue == `object`) {
        if (Array.isArray(classValue)) {
          var itemCount = classValue.length;
          for (itemIndex = 0; itemIndex < itemCount; itemIndex++)
            classValue[itemIndex] &&
              (className = (0, scope.Ed)(classValue[itemIndex])) &&
              (classNames && (classNames += ` `), (classNames += className));
        } else
          for (className in classValue)
            classValue[className] && (classNames && (classNames += ` `), (classNames += className));
      }
      return classNames;
    };
    scope.Dd = function Dd() {
      for (
        var classValue,
          className,
          argumentIndex = 0,
          classNames = ``,
          argumentCount = arguments.length;
        argumentIndex < argumentCount;
        argumentIndex++
      )
        (classValue = arguments[argumentIndex]) &&
          (className = (0, scope.Ed)(classValue)) &&
          (classNames && (classNames += ` `), (classNames += className));
      return classNames;
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 0: {
        scope.td = {
          NEW_API: `new-api`,
          ONE_API: `one-api`,
          VELOERA: `veloera`,
          ONE_HUB: `one-hub`,
          DONE_HUB: `done-hub`,
          V_API: `v-api`,
          VO_API: `voapi`,
          VO_API_V2: `voapi-v2`,
          SUPER_API: `super-api`,
          RIX_API: `rix-api`,
          NEO_API: `neo-api`,
          SUB2API: `sub2api`,
          ANYROUTER: `anyrouter`,
          UNKNOWN: `unknown`,
        };
        break;
      }
      case 1: {
        scope.nd = {
          NEW_API: `new-api`,
          SUB2API: `sub2api`,
          VO_API_V2: `voapi-v2`,
          UNSUPPORTED: `unsupported`,
        };
        break;
      }
    }
  },
  storeProperties: {},
});

export let SiteCard,
  SiteEditor,
  BookmarkImportPanel,
  parseChromeBookmarkJson,
  parseBookmarkHtml,
  builtinSites;
export const appRuntime = createUiModuleRuntime({
  bindingNames: [
    'Rt',
    'zt',
    'Bt',
    'Vt',
    'Ht',
    'Ut',
    'Wt',
    'Gt',
    'Kt',
    'qt',
    'Jt',
    'Yt',
    'Xt',
    'Zt',
    'Qt',
    '$t',
    'en',
    'tn',
    'J',
    'nn',
    'rn',
    'an',
    'on',
    'sn',
    'cn',
    'ln',
    'un',
    'dn',
    'fn',
    'pn',
    'mn',
    'hn',
    'gn',
    '_n',
    'vn',
    'yn',
    'bn',
    'xn',
    'Sn',
    'Zn',
    'Qn',
    '$n',
    'er',
    'tr',
    'nr',
    'rr',
    'ir',
    'ar',
    'or',
    'Vr',
    'Hr',
    'Ur',
    'Wr',
    'Gr',
    'Kr',
    'qr',
    'Y',
    'Jr',
    'Yr',
    'Xr',
    'Zr',
    'Qr',
    '$r',
    'ei',
    'ti',
    'ni',
    'ri',
    'ii',
    'ai',
    'oi',
    'si',
    'ci',
    'li',
    'ui',
    'di',
    'fi',
    'pi',
    'mi',
    'hi',
    'gi',
    '_i',
    'vi',
    'yi',
    'bi',
    'xi',
    'Si',
    'Ci',
    'wi',
    'Ti',
    'Ei',
    'Di',
    'Oi',
    'ki',
    'Ai',
    'ji',
    'Mi',
    'to',
    'no',
    'ro',
    'io',
    'ao',
    'oo',
    'so',
    'co',
    'lo',
    '$',
    'fo',
    'po',
    'mo',
    'ho',
    'go',
    '_o',
    'vo',
    'yo',
    'bo',
    'xo',
    'So',
    'Co',
    'wo',
    'To',
    'Eo',
    'Do',
    'Oo',
    'Po',
    'Fo',
    'Io',
    'Lo',
    'Ro',
    'zo',
    'Bo',
    'Vo',
    'Bl',
    'Vl',
    'Hl',
    'Ul',
    'Wl',
    'Gl',
    'Kl',
    'ql',
    'Jl',
    'Yl',
  ],
  publish(name, value) {
    switch (name) {
      case 'ro':
        SiteCard = value;
        break;
      case 'Vo':
        SiteEditor = value;
        break;
      case 'Oo':
        BookmarkImportPanel = value;
        break;
      case 'ho':
        parseChromeBookmarkJson = value;
        break;
      case 'vo':
        parseBookmarkHtml = value;
        break;
      case 'pn':
        builtinSites = value;
        break;
    }
  },
  register(scope) {
    scope.Vt = function Vt(value) {
      return typeof value == `object` && !!value && !Array.isArray(value);
    };
    scope.fn = function fn(siteId, siteName, loginUrl, preset) {
      return {
        id: siteId,
        name: siteName,
        loginUrl: loginUrl,
        favicon: new URL(`/favicon.ico`, loginUrl).href,
        builtin: !0,
        ...preset,
        selectors: { ...preset.selectors },
        closeModalSelectors: [...preset.closeModalSelectors],
        checkin: preset.checkin ? { ...preset.checkin } : void 0,
        adapter: preset.adapter ? { ...preset.adapter } : void 0,
      };
    };
    scope.mn = function mn(site) {
      return site.checkin?.method === `workflow`;
    };
    scope.hn = function hn(site) {
      return site.checkin?.method === `none` && site.checkin.learnedLoginAsCheckin === !0;
    };
    scope.gn = function gn(site) {
      return (0, scope.mn)(site) || (0, scope.hn)(site);
    };
    scope._n = function _n(loginUrl, siteTemplate = (0, scope.vn)(loginUrl)) {
      try {
        let url = new URL(loginUrl);
        return (
          siteTemplate?.id === `hvoy`
            ? ((url.pathname = `/`), (url.search = ``), (url.hash = ``))
            : (siteTemplate?.id === `vsllm` ||
                siteTemplate?.id === `monkeycode` ||
                siteTemplate?.id === `anyrouter` ||
                siteTemplate?.id === `denxio` ||
                siteTemplate?.id === `agentrouter`) &&
              ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          (siteTemplate?.id === `new-api-next` ||
            siteTemplate?.id === `tabiai` ||
            siteTemplate?.id === `leilei`) &&
            ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `baibei` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `linxi` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `linux-sb` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          url.href
        );
      } catch {
        return loginUrl;
      }
    };
    scope.vn = function vn(siteText) {
      let hostname = ``;
      try {
        hostname = new URL(siteText).hostname.toLowerCase();
      } catch {}
      if (hostname) {
        for (let siteTemplate of scope.dn)
          if (
            (siteTemplate.fingerprints.hostnames ?? []).some(
              (templateHostname) => templateHostname.toLowerCase() === hostname,
            )
          )
            return siteTemplate;
      }
      let normalizedSiteText = siteText.toLowerCase();
      for (let siteTemplate of scope.dn)
        for (let titleWord of siteTemplate.fingerprints.titleWords ?? [])
          if (normalizedSiteText.includes(titleWord.toLowerCase())) return siteTemplate;
      return null;
    };
    scope.yn = function yn(builtinSite, savedSite) {
      let checkin = savedSite.checkin;
      return (
        builtinSite.id === `builtin-futurehub` &&
        checkin?.method === `auto` &&
        checkin.workflow === void 0 &&
        (!checkin.url || checkin.url === `/console/personal`) &&
        !checkin.buttonSelector &&
        !checkin.alreadySelector &&
        !checkin.successSelector
      );
    };
    scope.bn = function bn(builtinSite, savedSite) {
      let checkin = savedSite.checkin;
      return (
        builtinSite.id === `builtin-anyrouter` &&
        checkin?.method === `auto` &&
        checkin.workflow === void 0 &&
        (!checkin.url || checkin.url === `/console/personal`) &&
        !checkin.buttonSelector &&
        !checkin.alreadySelector &&
        !checkin.successSelector
      );
    };
    scope.xn = function xn(builtinSite, savedSite) {
      if (!savedSite) return { ...builtinSite, builtin: !0 };
      let usesLegacyFuturehubCheckin = (0, scope.yn)(builtinSite, savedSite),
        usesLegacyAnyrouterCheckin = (0, scope.bn)(builtinSite, savedSite),
        useBuiltinCheckin = usesLegacyFuturehubCheckin || usesLegacyAnyrouterCheckin,
        usesLearnedLoginAsCheckin = !!savedSite.checkin && (0, scope.hn)(savedSite);
      return {
        ...builtinSite,
        ...savedSite,
        selectors: { ...builtinSite.selectors, ...savedSite.selectors },
        closeModalSelectors: savedSite.closeModalSelectors?.length
          ? savedSite.closeModalSelectors
          : builtinSite.closeModalSelectors,
        ...(builtinSite.checkin || savedSite.checkin
          ? {
              checkin: usesLearnedLoginAsCheckin
                ? { ...savedSite.checkin, method: `none` }
                : useBuiltinCheckin
                  ? { ...builtinSite.checkin, method: builtinSite.checkin?.method ?? `auto` }
                  : {
                      ...builtinSite.checkin,
                      ...savedSite.checkin,
                      method: savedSite.checkin?.method ?? builtinSite.checkin?.method ?? `auto`,
                    },
            }
          : {}),
        ...(builtinSite.adapter || savedSite.adapter
          ? { adapter: { ...builtinSite.adapter, ...savedSite.adapter } }
          : {}),
        ...(builtinSite.tokenConfig || savedSite.tokenConfig
          ? { tokenConfig: { ...builtinSite.tokenConfig, ...savedSite.tokenConfig } }
          : {}),
        builtin: !0,
      };
    };
    scope.Sn = function Sn() {
      return {
        name: ``,
        loginUrl: ``,
        loginMethod: `form`,
        selectors: {
          username: scope.zt.join(`, `),
          password: scope.Bt.join(`, `),
          submit: `button[type="submit"]`,
        },
        closeModalSelectors: [...scope.Rt],
        checkin: { method: `auto` },
      };
    };
    scope.Zn = function Zn(loginUrl) {
      try {
        let url = new URL(loginUrl.trim());
        return (0, scope.$n)(url) ? url.href : null;
      } catch {
        return null;
      }
    };
    scope.Qn = function Qn(loginUrl) {
      return (0, scope.Zn)(loginUrl) !== null;
    };
    scope.$n = function $n(url) {
      let isLocalhost =
        url.hostname === `localhost` || url.hostname === `127.0.0.1` || url.hostname === `[::1]`;
      return url.protocol === `https:` || (url.protocol === `http:` && isLocalhost);
    };
    scope.er = function er(site, resourceUrl) {
      if (!resourceUrl) return !0;
      let siteOrigin = (0, scope.Xn)(site);
      if (!siteOrigin) return !1;
      try {
        return new URL(resourceUrl, site.loginUrl).origin === siteOrigin;
      } catch {
        return !1;
      }
    };
    scope.tr = function tr(storageType) {
      return storageType === `localStorage` || storageType === `sessionStorage`
        ? storageType
        : void 0;
    };
    scope.nr = function nr(value) {
      return typeof value == `string` && value.trim() ? value.trim() : void 0;
    };
    scope.rr = function rr(site) {
      return readIdentitySource(site);
    };
    scope.ir = function ir(site, endpoint) {
      if (!endpoint) return !1;
      let siteOrigin = (0, scope.Xn)(site);
      if (!siteOrigin) return !1;
      let endpointUrl, siteHostname;
      try {
        ((endpointUrl = new URL(endpoint)),
          (siteHostname = new URL(siteOrigin).hostname.toLowerCase()));
      } catch {
        return !1;
      }
      if (endpointUrl.protocol !== `https:`) return !1;
      let endpointHostname = endpointUrl.hostname.toLowerCase();
      return endpointHostname.includes(`.`)
        ? endpointHostname === siteHostname ||
            endpointHostname.endsWith(`.${siteHostname}`) ||
            siteHostname.endsWith(`.${endpointHostname}`)
        : !1;
    };
    scope.ar = function ar(site) {
      let errors = [];
      (0, scope.Xn)(site) || errors.push(`登录页必须使用 HTTPS（本机测试可使用 localhost HTTP）`);
      let loginMethod = site.loginMethod ?? `form`;
      if (loginMethod === `token`) {
        let tokenConfig = site.tokenConfig;
        (tokenConfig?.storageKey?.trim() ||
          errors.push(`Token 认证需要填写存储键名（如 auth_token）`),
          tokenConfig?.headerName?.trim() ||
            errors.push(`Token 认证需要填写请求头名称（如 Authorization）`),
          tokenConfig?.identityEndpoint &&
            !(0, scope.er)(site, tokenConfig.identityEndpoint) &&
            errors.push(`身份接口必须与登录站点同源`));
      }
      loginMethod !== `oauth` &&
        loginMethod !== `github` &&
        loginMethod !== `passkey` &&
        loginMethod !== `manual` &&
        loginMethod !== `auto` &&
        loginMethod !== `token` &&
        (site.selectors?.username?.trim() || errors.push(`缺少用户名输入框选择器`),
        site.selectors?.password?.trim() || errors.push(`缺少密码输入框选择器`),
        site.selectors?.submit?.trim() || errors.push(`缺少登录按钮选择器`));
      let identitySource = (0, scope.rr)(site);
      (identitySource?.endpoint &&
        !(0, scope.er)(site, identitySource.endpoint) &&
        !(0, scope.ir)(site, identitySource.endpoint) &&
        errors.push(`跨域身份接口必须使用 HTTPS，且主机必须是登录站点域名的自身或子域`),
        identitySource?.endpoint &&
          !(0, scope.er)(site, identitySource.endpoint) &&
          !identitySource.tokenKey &&
          errors.push(`跨域身份接口需要同时填写 token 存储键（tokenKey）`),
        identitySource?.pagePath &&
          !(0, scope.er)(site, identitySource.pagePath) &&
          errors.push(`身份资料页必须与登录站点同源`),
        site.logoutApiUrl &&
          !(0, scope.er)(site, site.logoutApiUrl) &&
          errors.push(`退出接口必须与登录站点同源`));
      let authBootstrapEndpoint = site.authBootstrap?.endpoint?.trim();
      if (authBootstrapEndpoint) {
        let authBootstrapUrl = null;
        try {
          authBootstrapUrl = new URL(authBootstrapEndpoint, site.loginUrl).href;
        } catch {
          authBootstrapUrl = null;
        }
        (!authBootstrapUrl || !(0, scope.er)(site, authBootstrapUrl)) &&
          errors.push(`令牌引导接口必须是登录站点同源的地址`);
      }
      let checkin = site.checkin,
        workflowHasNoRoute = checkin?.method === `workflow` && !checkin.workflow?.route?.length;
      if (checkin?.entry && (!(0, scope.mn)(site) || workflowHasNoRoute)) {
        if (
          (checkin.entry.readySelector?.trim() || errors.push(`签到入口需要填写页面就绪选择器`),
          !Array.isArray(checkin.entry.steps) || checkin.entry.steps.length === 0)
        )
          errors.push(`签到入口至少需要一个站内点击步骤`);
        else
          for (let [stepIndex, entryStep] of checkin.entry.steps.entries())
            entryStep?.selector?.trim() ||
              errors.push(`签到入口第 ${stepIndex + 1} 步缺少点击选择器`);
      }
      if (
        (checkin?.method === `api` &&
          (checkin.apiUrl?.trim()
            ? (0, scope.er)(site, checkin.apiUrl) || errors.push(`签到接口必须与登录站点同源`)
            : errors.push(`API 签到需要填写接口地址`)),
        checkin?.method === `button` &&
          (checkin.buttonSelector?.trim() || errors.push(`按钮签到需要填写按钮选择器`),
          checkin.url &&
            !(0, scope.er)(site, checkin.url) &&
            errors.push(`签到页面必须与登录站点同源`)),
        checkin?.method === `claim`)
      ) {
        (checkin.claimEntrySelector?.trim() || errors.push(`领取签到需要填写领取入口选择器`),
          checkin.claimInputSelector?.trim() || errors.push(`领取签到需要填写输入框选择器`),
          checkin.claimSubmitSelector?.trim() || errors.push(`领取签到需要填写提交按钮选择器`));
        let minimumClaimLength = checkin.claimMinLength ?? 10,
          claimText = checkin.claimText?.trim();
        (claimText &&
          claimText.length < minimumClaimLength &&
          errors.push(`领取文本至少需要 ${minimumClaimLength} 字，当前 ${claimText.length} 字`),
          checkin.url &&
            !(0, scope.er)(site, checkin.url) &&
            errors.push(`领取页面必须与登录站点同源`));
      }
      return (
        checkin?.method === `relogin` &&
          (!checkin.logoutApiUrl?.trim() &&
            !checkin.logoutSelector?.trim() &&
            errors.push(`退出重登需要填写退出接口或退出按钮选择器`),
          checkin.logoutApiUrl &&
            !(0, scope.er)(site, checkin.logoutApiUrl) &&
            errors.push(`退出接口必须与登录站点同源`)),
        (0, scope.mn)(site) && errors.push(...(0, scope.Yn)(site, checkin?.workflow)),
        errors
      );
    };
    scope.or = function or(site) {
      let errors = (0, scope.ar)(site);
      if (errors.length) throw Error(errors[0]);
    };
    scope.Vr = function Vr(site) {
      let loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })(),
        usesDefaultSuccessIndicator =
          !site.successIndicator ||
          site.successIndicator === `a[href="/console/token"], a[href="/console/topup"]`,
        checkin =
          site.checkin?.method === `relogin`
            ? {
                ...scope.Ht.checkin,
                ...site.checkin,
                logoutStorageKeys: [
                  ...new Set([
                    ...(site.checkin.logoutStorageKeys ?? []),
                    ...(scope.Ht.checkin?.logoutStorageKeys ?? []),
                  ]),
                ],
              }
            : site.checkin;
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? scope.Ht.pointerMode,
        successIndicator: usesDefaultSuccessIndicator
          ? scope.Ht.successIndicator
          : site.successIndicator,
        closeModalSelectors: [
          ...new Set([
            `button >> text=今日关闭`,
            `button >> text=关闭公告`,
            ...(site.closeModalSelectors ?? []).filter(
              (selector) =>
                selector !== `button >> text=今日关闭` && selector !== `button >> text=关闭公告`,
            ),
          ]),
        ],
        ...(checkin ? { checkin: checkin } : {}),
      };
    };
    scope.Hr = function Hr(site) {
      if ((0, scope.zr)(site) !== `api.futureppo.top` || (0, scope.hn)(site)) return !1;
      let checkin = site.checkin;
      return (
        !checkin ||
        ((checkin.method === `auto` || checkin.method === `none`) &&
          checkin.workflow === void 0 &&
          !checkin.buttonSelector &&
          !checkin.alreadySelector &&
          !checkin.successSelector)
      );
    };
    scope.Ur = function Ur(site) {
      if ((0, scope.zr)(site) !== `anyrouter.top` || (0, scope.hn)(site)) return !1;
      let checkin = site.checkin;
      return (
        !checkin ||
        ((checkin.method === `auto` || checkin.method === `none`) &&
          checkin.workflow === void 0 &&
          !checkin.buttonSelector &&
          !checkin.alreadySelector &&
          !checkin.successSelector)
      );
    };
    scope.Wr = function Wr(site) {
      if ((0, scope.zr)(site) !== `linux.sb`) return !1;
      let checkin = site.checkin;
      return checkin
        ? checkin.method !== `auto` && checkin.method !== `button`
          ? !1
          : !checkin.url &&
            !checkin.apiUrl &&
            !checkin.entry &&
            !checkin.claimEntrySelector &&
            !checkin.claimConfirmSelector &&
            !checkin.logoutSelector &&
            !checkin.logoutApiUrl &&
            !checkin.workflow
        : !0;
    };
    scope.Gr = function Gr(site) {
      if ((0, scope.zr)(site) !== `linux.sb`) return !1;
      try {
        return new URL(site.loginUrl).pathname.replace(/\/+$/, ``) === ``;
      } catch {
        return !1;
      }
    };
    scope.Kr = function Kr(site) {
      if (!(0, scope.Gr)(site)) return site;
      try {
        let url = new URL(site.loginUrl);
        return (
          (url.pathname = `/login`),
          (url.search = ``),
          (url.hash = ``),
          { ...site, loginUrl: url.href }
        );
      } catch {
        return site;
      }
    };
    scope.qr = function qr(site) {
      let presetCheckin = scope.en.checkin,
        presetAdapter = scope.en.adapter,
        savedCheckin = site.checkin,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? scope.en.pointerMode,
        loginMethod: site.loginMethod || scope.en.loginMethod || `form`,
        selectors: { ...scope.en.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...scope.en.closeModalSelectors],
        successIndicator: site.successIndicator ?? scope.en.successIndicator,
        checkin: {
          ...presetCheckin,
          ...savedCheckin,
          url: presetCheckin.url,
          successText: savedCheckin?.successText
            ? [...savedCheckin.successText]
            : [...(presetCheckin.successText ?? [])],
          alreadyText: savedCheckin?.alreadyText
            ? [...savedCheckin.alreadyText]
            : [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...site.adapter?.checkin,
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope.Y = function Y(site, pageUrl, expectedPath) {
      if (!pageUrl) return !1;
      try {
        let normalizePath = (pathname) => pathname.replace(/\/+$/, ``) || `/`;
        return (
          normalizePath(new URL(pageUrl, site.loginUrl).pathname) === normalizePath(expectedPath)
        );
      } catch {
        return !1;
      }
    };
    scope.Jr = function Jr(values, expectedValues) {
      return (
        !!values &&
        values.length === expectedValues.length &&
        values.every((value, valueIndex) => value === expectedValues[valueIndex])
      );
    };
    scope.Xr = function Xr(site) {
      if ((0, scope.zr)(site) !== scope.Yr) return !1;
      try {
        let url = new URL(site.loginUrl),
          pathname = url.pathname.replace(/\/+$/, ``) || `/`;
        if (
          url.protocol !== `https:` ||
          url.hostname.toLowerCase() !== scope.Yr ||
          url.port ||
          !new Set([
            `/`,
            `/login`,
            `/user/login`,
            `/console`,
            `/console/personal`,
            `/dashboard`,
          ]).has(pathname)
        )
          return !1;
      } catch {
        return !1;
      }
      let checkin = site.checkin;
      if (
        !checkin ||
        checkin.method !== `auto` ||
        !Object.keys(checkin).every((propertyName) =>
          [`method`, `url`, `apiUrl`].includes(propertyName),
        ) ||
        (checkin.url &&
          !(0, scope.Y)(site, checkin.url, `/`) &&
          !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
        (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
      )
        return !1;
      let adapter = site.adapter;
      return !(
        (adapter?.family && adapter.family !== scope.N.NEW_API) ||
        (adapter?.siteType && adapter.siteType !== scope.V.NEW_API) ||
        (adapter?.checkinPath && !(0, scope.Y)(site, adapter.checkinPath, `/console/personal`)) ||
        (adapter?.quotaPerUnit != null && adapter.quotaPerUnit !== 5e5) ||
        (adapter?.checkin?.pathPatterns &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/console/personal*`, `/dashboard*`])) ||
        (adapter?.checkin?.titleWords &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `daily check-in`]))
      );
    };
    scope.Zr = function Zr(site) {
      let preset = scope.un,
        presetCheckin = preset.checkin,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``) || `/`;
            return new Set([
              `/`,
              `/login`,
              `/user/login`,
              `/console`,
              `/console/personal`,
              `/dashboard`,
            ]).has(pathname)
              ? ((url.pathname = `/`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        preLoginClickSelector: site.preLoginClickSelector ?? preset.preLoginClickSelector,
        loginMethod:
          site.loginMethod === `auto`
            ? (preset.loginMethod ?? `form`)
            : site.loginMethod || preset.loginMethod || `form`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          checkinPath: presetAdapter.checkinPath,
          checkin: {
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
          quotaPerUnit: presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.Qr = function Qr(site) {
      if ((0, scope.zr)(site) !== `vsllm.com`) return !1;
      let checkin = site.checkin;
      return (
        !checkin ||
        !(
          checkin.method !== `auto` ||
          !Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ) ||
          (checkin.url && !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
          (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
        )
      );
    };
    scope.$r = function $r(site) {
      let preset = scope.cn,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return new Set([``, `/login`, `/console`, `/console/personal`, `/console/topup`]).has(
              pathname,
            )
              ? ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        checkin: {
          ...preset.checkin,
          successText: [...(preset.checkin?.successText ?? [])],
          alreadyText: [...(preset.checkin?.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          checkinPath: presetAdapter.checkinPath,
          checkin: {
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.ei = function ei(site) {
      if ((0, scope.zr)(site) !== `vsllm.com`) return site;
      let workflowSteps = site.checkin?.workflow?.steps;
      if (
        !Array.isArray(workflowSteps) ||
        !workflowSteps.some((workflowStep) => workflowStep?.type === `vsllm-daily`)
      )
        return site;
      let presetCheckin = scope.cn.checkin;
      return {
        ...site,
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
      };
    };
    scope.ni = function ni(site) {
      let checkin = site.checkin;
      if (
        checkin?.method !== `none` ||
        !checkin.learnedLoginAsCheckin ||
        checkin.learnedLoginAsCheckinSource === `explicit` ||
        (checkin.workflow?.steps.length ?? 0) > 0
      )
        return site;
      try {
        let url = new URL(site.loginUrl);
        if (url.protocol !== `https:` || url.hostname !== scope.ti || url.port) return site;
      } catch {
        return site;
      }
      return {
        ...site,
        checkin: { method: `workflow`, workflow: { steps: [{ type: `leilei-daily` }] } },
      };
    };
    scope.ri = function ri(site) {
      if ((0, scope.zr)(site) !== scope.ti) return !1;
      try {
        let url = new URL(site.loginUrl);
        if (url.protocol !== `https:` || url.hostname.toLowerCase() !== scope.ti || url.port)
          return !1;
        let pathname = url.pathname.replace(/\/+$/, ``) || `/`;
        if (
          !new Set([`/`, `/login`, `/sign-in`, `/profile`, `/console`, `/console/personal`]).has(
            pathname,
          )
        )
          return !1;
      } catch {
        return !1;
      }
      let checkin = site.checkin;
      if (
        checkin?.method === `workflow` ||
        (checkin && checkin.method !== `auto` && checkin.method !== `button`) ||
        (checkin?.method === `button` &&
          (!(0, scope.Y)(site, checkin.url, `/profile`) ||
            checkin.buttonSelector !== `button >> text=立即签到, button >> text=签到` ||
            checkin.alreadySelector !== `button >> text=已签到` ||
            (checkin.successText && !(0, scope.Jr)(checkin.successText, [`签到成功`, `今天 +`])) ||
            (checkin.alreadyText &&
              !(0, scope.Jr)(checkin.alreadyText, [`已签到`, `今日已签到`])) ||
            !Object.keys(checkin).every((propertyName) =>
              [
                `method`,
                `url`,
                `buttonSelector`,
                `alreadySelector`,
                `successText`,
                `alreadyText`,
              ].includes(propertyName),
            ))) ||
        (checkin?.method === `auto` &&
          (!Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ) ||
            (checkin.url &&
              !(0, scope.Y)(site, checkin.url, `/profile`) &&
              !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
            (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))))
      )
        return !1;
      let adapter = site.adapter;
      return !(
        (adapter?.family && adapter.family !== scope.N.NEW_API) ||
        (adapter?.siteType && adapter.siteType !== scope.V.NEW_API) ||
        (adapter?.checkinPath &&
          !(0, scope.Y)(site, adapter.checkinPath, `/profile`) &&
          !(0, scope.Y)(site, adapter.checkinPath, `/console/personal`)) ||
        (adapter?.checkin?.pathPatterns &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/profile*`]) &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/profile*`, `/lottery*`]) &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/console/personal*`])) ||
        (adapter?.checkin?.titleWords &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`]) &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `浮梦引光`, `抽奖`]) &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `daily check-in`]))
      );
    };
    scope.ii = function ii(site) {
      let preset = scope.on,
        presetAdapter = preset.adapter,
        presetWorkflow = preset.checkin?.workflow,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: { ...preset.selectors, ...site.selectors },
        successIndicator: site.successIndicator || preset.successIndicator,
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        checkin: {
          method: `workflow`,
          workflow: {
            steps: (presetWorkflow?.steps ?? []).map((workflowStep) => ({ ...workflowStep })),
          },
        },
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          checkinPath: presetAdapter.checkinPath,
          checkin: {
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
        ...(preset.authBootstrap ? { authBootstrap: { ...preset.authBootstrap } } : {}),
      };
    };
    scope.ai = function ai(site) {
      if (
        (0, scope.zr)(site) !== scope.ti ||
        site.checkin?.method !== `workflow` ||
        !(site.checkin.workflow?.steps ?? []).some(
          (workflowStep) => workflowStep.type === `leilei-daily`,
        )
      )
        return !1;
      let checkinPath = site.adapter?.checkinPath,
        pathPatterns = site.adapter?.checkin?.pathPatterns ?? [];
      return (
        checkinPath === `/profile` ||
        !pathPatterns.some((pathPattern) => pathPattern.startsWith(`/lottery`))
      );
    };
    scope.oi = function oi(site) {
      return (0, scope.zr)(site) !== scope.ti || site.checkin?.method !== `workflow`
        ? !1
        : !site.authBootstrap?.endpoint;
    };
    scope.si = function si(site) {
      let authBootstrap = scope.on.authBootstrap;
      return authBootstrap ? { ...site, authBootstrap: { ...authBootstrap } } : site;
    };
    scope.ci = function ci(site) {
      let presetAdapter = scope.on.adapter;
      return {
        ...site,
        adapter: {
          ...site.adapter,
          siteType: site.adapter?.siteType ?? presetAdapter.siteType,
          family: site.adapter?.family ?? presetAdapter.family,
          checkinPath: presetAdapter.checkinPath,
          checkin: {
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.ui = function ui(site) {
      if ((0, scope.zr)(site) !== `sub.100xlabs.space`) return !1;
      let checkin = site.checkin;
      if (!checkin) return !0;
      if ((0, scope.hn)(site)) return !1;
      if (checkin.method === `none`)
        return (
          Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName)) &&
          (!checkin.url ||
            (0, scope.Y)(site, checkin.url, `/check-in`) ||
            (0, scope.Y)(site, checkin.url, `/console/personal`))
        );
      if (
        checkin.method !== `auto` ||
        !Object.keys(checkin).every((propertyName) =>
          [`method`, `url`, `apiUrl`].includes(propertyName),
        )
      )
        return !1;
      let usesSub2apiCheckin = (0, scope.Y)(site, checkin.url, `/check-in`) && !checkin.apiUrl,
        usesNewApiCheckin =
          (0, scope.Y)(site, checkin.url, `/console/personal`) &&
          (0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`);
      return usesSub2apiCheckin || usesNewApiCheckin;
    };
    scope.di = function di(site) {
      let preset = scope.Yt,
        presetCheckin = preset.checkin,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return [``, `/check-in`, `/dashboard`, `/console/personal`].includes(pathname)
              ? ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        loginMethod: site.loginMethod || preset.loginMethod || `form`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        ...(preset.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...preset.tokenConfig, ...site.tokenConfig } }
          : {}),
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope.fi = function fi(site) {
      return scope.li.has((0, scope.zr)(site));
    };
    scope.pi = function pi(site) {
      let checkin = site.checkin;
      return (
        !checkin ||
        !(
          (0, scope.hn)(site) ||
          (checkin.method !== `auto` && checkin.method !== `none`) ||
          !Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ) ||
          (checkin.url &&
            !(0, scope.Y)(site, checkin.url, `/console/personal`) &&
            !(0, scope.Y)(site, checkin.url, `/profile`)) ||
          (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
        )
      );
    };
    scope.mi = function mi(site) {
      let preset = scope.nn,
        usePresetCheckin = (0, scope.pi)(site),
        useProfileCheckin = usePresetCheckin || (0, scope.Y)(site, site.checkin?.url, `/profile`),
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return new Set([
              ``,
              `/login`,
              `/profile`,
              `/console`,
              `/console/personal`,
              `/keys`,
              `/wallet`,
            ]).has(pathname)
              ? ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })(),
        presetCheckin = preset.checkin,
        presetAdapter = preset.adapter,
        usesDefaultSubmitSelector = site.selectors.submit === `button[type="submit"]`,
        usesDefaultSuccessIndicator =
          site.successIndicator === `a[href="/console/token"], a[href="/console/topup"]`;
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: {
          ...preset.selectors,
          ...site.selectors,
          ...(usesDefaultSubmitSelector ? { submit: preset.selectors.submit } : {}),
        },
        successIndicator:
          !site.successIndicator || usesDefaultSuccessIndicator
            ? preset.successIndicator
            : site.successIndicator,
        ...(usePresetCheckin
          ? {
              checkin: {
                ...presetCheckin,
                successText: [...(presetCheckin.successText ?? [])],
                alreadyText: [...(presetCheckin.alreadyText ?? [])],
              },
            }
          : {}),
        adapter: {
          ...site.adapter,
          siteType: scope.V.NEW_API,
          family: scope.N.NEW_API,
          ...(useProfileCheckin
            ? {
                checkinPath: `/profile`,
                checkin: site.adapter?.checkin ?? {
                  pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
                  titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
                },
              }
            : {}),
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.hi = function hi(site) {
      if ((0, scope.zr)(site) !== `k40.shengqainbang.cn`) return !1;
      let checkin = site.checkin;
      if (!checkin) return !0;
      if ((0, scope.hn)(site)) return !1;
      if (
        checkin.method === `none` ||
        (checkin.method === `button` &&
          (0, scope.Y)(site, checkin.url, `/profile`) &&
          checkin.buttonSelector ===
            `button >> text=立即签到, button >> text=立即簽到, button >> text=Check in now` &&
          checkin.alreadySelector ===
            `button >> text=已签到, button >> text=已簽到, button >> text=Checked in` &&
          (0, scope.Jr)(checkin.successText, [`签到成功`, `簽到成功`, `Check-in successful`]) &&
          (0, scope.Jr)(checkin.alreadyText, [
            `已签到`,
            `今日已签到`,
            `已簽到`,
            `今日已簽到`,
            `Checked in`,
          ]) &&
          Object.keys(checkin).every((propertyName) =>
            [
              `method`,
              `url`,
              `buttonSelector`,
              `alreadySelector`,
              `successText`,
              `alreadyText`,
            ].includes(propertyName),
          ) &&
          site.adapter?.family === scope.N.NEW_API &&
          site.adapter?.checkinPath === `/profile` &&
          site.adapter?.quotaPerUnit === 5e5)
      )
        return !0;
      if (checkin.method !== `auto`) return !1;
      let usesNewApiCheckin =
          (0, scope.Y)(site, checkin.url, `/console/personal`) &&
          (0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`) &&
          Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ),
        usesSub2apiCheckin =
          (0, scope.Y)(site, checkin.url, `/check-in`) &&
          Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName));
      return usesNewApiCheckin || usesSub2apiCheckin;
    };
    scope.gi = function gi(site) {
      let presetCheckin = scope.Yt.checkin,
        presetAdapter = scope.Yt.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        selectors: { ...site.selectors, ...scope.Yt.selectors },
        loginMethod: scope.Yt.loginMethod || `form`,
        ...(scope.Yt.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...site.tokenConfig, ...scope.Yt.tokenConfig } }
          : {}),
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...site.adapter?.checkin,
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope._i = function _i(site) {
      if ((0, scope.zr)(site) !== `api.denxio.top`) return !1;
      let checkin = site.checkin;
      return (0, scope.hn)(site)
        ? !1
        : !checkin || checkin.method === `none`
          ? !0
          : checkin.method !== `auto` ||
              checkin.buttonSelector ||
              checkin.alreadySelector ||
              checkin.successSelector ||
              checkin.claimConfirmSelector ||
              checkin.workflow ||
              checkin.claimEntrySelector ||
              checkin.logoutSelector ||
              (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
            ? !1
            : !checkin.url ||
              (0, scope.Y)(site, checkin.url, `/check-in`) ||
              (0, scope.Y)(site, checkin.url, `/console/personal`) ||
              (0, scope.Y)(site, checkin.url, `/checkin`);
    };
    scope.vi = function vi(site) {
      let presetCheckin = scope.Qt.checkin,
        presetAdapter = scope.Qt.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        selectors: { ...scope.Qt.selectors, ...site.selectors },
        loginMethod: site.loginMethod || scope.Qt.loginMethod || `form`,
        ...(scope.Qt.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...scope.Qt.tokenConfig, ...site.tokenConfig } }
          : {}),
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...site.adapter?.checkin,
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope.yi = function yi(site) {
      if ((0, scope.zr)(site) !== `tabitoken.com`) return !1;
      let checkin = site.checkin,
        usesDefaultCheckin =
          !checkin ||
          (checkin.method === `auto` &&
            (!checkin.url || checkin.url === `/console/personal`) &&
            !checkin.buttonSelector &&
            !checkin.alreadySelector &&
            !checkin.successSelector &&
            Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName))),
        usesProfileButtonCheckin =
          checkin?.method === `button` &&
          (0, scope.Y)(site, checkin.url, `/profile`) &&
          checkin.buttonSelector === `button >> text=立即签到, button >> text=签到` &&
          checkin.alreadySelector === `button >> text=已签到` &&
          !checkin.entry;
      return usesDefaultCheckin || usesProfileButtonCheckin;
    };
    scope.bi = function bi(originalSite, updatedSite) {
      return JSON.stringify(originalSite) === JSON.stringify(updatedSite)
        ? originalSite
        : updatedSite;
    };
    scope.xi = function xi(site) {
      let checkin = site.checkin,
        workflow = checkin?.workflow;
      return !checkin ||
        checkin.method !== `auto` ||
        checkin.workflowReplayDisabled === !0 ||
        !workflow ||
        typeof workflow.identityPath != `string` ||
        !workflow.identityPath.trim() ||
        (0, scope.Yn)(site, workflow).length > 0
        ? site
        : { ...site, checkin: { ...checkin, method: `workflow` } };
    };
    scope.wi = function wi(site) {
      return site.successIndicator === scope.Si ? { ...site, successIndicator: scope.Ci } : site;
    };
    scope.Ti = function Ti(site) {
      let updatedSite = (0, scope.Kr)(site);
      if (
        ((updatedSite = (0, scope.wi)(updatedSite)),
        (updatedSite = (0, scope.xi)(updatedSite)),
        (updatedSite = (0, scope.ei)(updatedSite)),
        (updatedSite = (0, scope.ni)(updatedSite)),
        (0, scope.ai)(updatedSite) && (updatedSite = (0, scope.ci)(updatedSite)),
        (0, scope.oi)(updatedSite) && (updatedSite = (0, scope.si)(updatedSite)),
        (0, scope.Xr)(updatedSite))
      )
        updatedSite = (0, scope.Zr)(updatedSite);
      else if ((0, scope.Qr)(updatedSite)) updatedSite = (0, scope.$r)(updatedSite);
      else if ((0, scope.ri)(updatedSite)) updatedSite = (0, scope.ii)(updatedSite);
      else if ((0, scope.ui)(updatedSite)) updatedSite = (0, scope.di)(updatedSite);
      else if ((0, scope.fi)(updatedSite)) updatedSite = (0, scope.mi)(updatedSite);
      else if ((0, scope.Br)(updatedSite)) updatedSite = (0, scope.Vr)(updatedSite);
      else if ((0, scope.Wr)(updatedSite)) updatedSite = (0, scope.qr)(updatedSite);
      else if ((0, scope._i)(updatedSite)) updatedSite = (0, scope.vi)(updatedSite);
      else if ((0, scope.hi)(updatedSite)) updatedSite = (0, scope.gi)(updatedSite);
      else if ((0, scope.yi)(updatedSite)) updatedSite = (0, scope.Di)(updatedSite);
      else if ((0, scope.Ur)(updatedSite)) updatedSite = (0, scope.Oi)(updatedSite);
      else if ((0, scope.Hr)(updatedSite))
        updatedSite = {
          ...updatedSite,
          loginUrl: `https://api.futureppo.top/login`,
          loginMethod: site.loginMethod || `auto`,
          checkin: {
            method: `button`,
            url: `/console/personal`,
            buttonSelector: `button >> text=立即签到`,
            alreadySelector: `button >> text=今日已签到`,
            alreadyText: [`今日已签到`],
          },
          adapter: {
            ...site.adapter,
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            checkinPath: `/console/personal`,
            checkin: { pathPatterns: [`/console/personal*`], titleWords: [`每日签到`] },
            quotaPerUnit: 5e5,
          },
        };
      else return (0, scope.bi)(site, updatedSite);
      return (0, scope.bi)(site, updatedSite);
    };
    scope.Ei = function Ei(sites) {
      return sites.map(scope.Ti);
    };
    scope.Di = function Di(site) {
      let usesDefaultCheckin =
          !site.checkin ||
          (site.checkin.method === `auto` &&
            (!site.checkin.url || site.checkin.url === `/console/personal`) &&
            !site.checkin.buttonSelector &&
            !site.checkin.alreadySelector &&
            !site.checkin.successSelector &&
            Object.keys(site.checkin).every((propertyName) =>
              [`method`, `url`].includes(propertyName),
            )),
        usesProfileButtonCheckin =
          site.checkin?.method === `button` &&
          (0, scope.Y)(site, site.checkin.url, `/profile`) &&
          site.checkin.buttonSelector === `button >> text=立即签到, button >> text=签到` &&
          site.checkin.alreadySelector === `button >> text=已签到` &&
          !site.checkin.entry,
        presetCheckin = scope.rn.checkin,
        checkinEntry = presetCheckin.entry
          ? {
              ...presetCheckin.entry,
              steps: presetCheckin.entry.steps.map((entryStep) => ({ ...entryStep })),
            }
          : void 0,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return url.pathname.replace(/\/+$/, ``) === `/login`
              ? ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        loginMethod: site.loginMethod || `auto`,
        pointerMode: site.pointerMode ?? `trusted`,
        successIndicator: site.successIndicator ?? scope.rn.successIndicator,
        ...(usesDefaultCheckin
          ? {
              checkin: {
                ...presetCheckin,
                successText: [...(presetCheckin.successText ?? [])],
                alreadyText: [...(presetCheckin.alreadyText ?? [])],
                ...(checkinEntry ? { entry: checkinEntry } : {}),
              },
            }
          : usesProfileButtonCheckin && checkinEntry
            ? { checkin: { ...site.checkin, entry: checkinEntry } }
            : {}),
        adapter: {
          ...site.adapter,
          siteType: scope.V.NEW_API,
          family: scope.N.NEW_API,
          ...(usesDefaultCheckin || usesProfileButtonCheckin
            ? {
                checkinPath: `/profile`,
                checkin: { pathPatterns: [`/profile*`], titleWords: [`每日签到`] },
              }
            : {}),
          quotaPerUnit: site.adapter?.quotaPerUnit ?? 5e5,
        },
      };
    };
    scope.Oi = function Oi(site) {
      return {
        ...site,
        loginMethod: site.loginMethod || `auto`,
        checkin: { method: `none` },
        adapter: {
          ...site.adapter,
          siteType: scope.V.ANYROUTER,
          family: scope.N.NEW_API,
          checkinPath: ``,
          checkin: { pathPatterns: [], titleWords: [] },
          quotaPerUnit: site.adapter?.quotaPerUnit ?? 5e5,
        },
      };
    };
    scope.ki = function ki(originalItems, updatedItems) {
      return (
        originalItems.length !== updatedItems.length ||
        originalItems.some((item, itemIndex) => item !== updatedItems[itemIndex])
      );
    };
    scope.Ai = function Ai(siteIds, accounts) {
      let accountSiteIds = new Set(accounts.map((account) => account.siteId));
      return siteIds.filter((siteId) => !accountSiteIds.has(siteId));
    };
    scope.ji = async function ji(userSites, accounts) {
      let legacySites = userSites.filter(scope.Fr);
      if (!(
        legacySites.length > 0 || accounts.some((account) => account.siteId === `real-sharedchat`)
      ))
        return { userSites: userSites, accounts: accounts };
      let builtinClaimSite = scope.pn.find((site) => site.id === scope.Pr);
      if (!builtinClaimSite) return { userSites: userSites, accounts: accounts };
      let savedClaimSite = userSites.find((site) => site.id === scope.Pr),
        usedClaimTexts = new Set([
          ...(builtinClaimSite.checkin?.claimUsedTexts ?? []),
          ...(savedClaimSite?.checkin?.claimUsedTexts ?? []),
          ...legacySites.flatMap((site) => site.checkin?.claimUsedTexts ?? []),
        ]),
        mergedClaimSite = {
          ...(savedClaimSite ?? builtinClaimSite),
          id: scope.Pr,
          builtin: !0,
          checkin: {
            method: `claim`,
            ...(savedClaimSite ?? builtinClaimSite).checkin,
            claimUsedTexts: [...usedClaimTexts],
          },
        },
        updatedSites = userSites
          .filter((site) => !(0, scope.Fr)(site) && site.id !== scope.Pr)
          .concat(mergedClaimSite),
        legacySiteIds = new Set(legacySites.map((site) => site.id).concat(`real-sharedchat`)),
        updatedAccounts = accounts.map((account) =>
          legacySiteIds.has(account.siteId) ? { ...account, siteId: scope.Pr } : account,
        );
      return (
        await scope.z.setMany({
          [scope.M.sites]: updatedSites,
          [scope.M.accounts]: updatedAccounts,
        }),
        { userSites: updatedSites, accounts: updatedAccounts }
      );
    };
    scope.Mi = async function Mi(userSites, accounts) {
      let builtinSiteIds = new Set(scope.pn.map((site) => site.id)),
        removedBuiltinSites = userSites.filter(
          (site) =>
            site.id.startsWith(`builtin-`) && site.builtin !== !1 && !builtinSiteIds.has(site.id),
        );
      if (removedBuiltinSites.length === 0) return { userSites: userSites, accounts: accounts };
      let removedBuiltinSiteIds = new Set(removedBuiltinSites.map((site) => site.id)),
        accountSiteIds = new Set(accounts.map((account) => account.siteId)),
        updatedSites = userSites.flatMap((site) =>
          removedBuiltinSiteIds.has(site.id)
            ? accountSiteIds.has(site.id)
              ? [{ ...site, builtin: !1 }]
              : []
            : [site],
        );
      return (
        await scope.z.set(scope.M.sites, updatedSites),
        { userSites: updatedSites, accounts: accounts }
      );
    };
    scope.to = function to(url) {
      return (
        (url.hostname === `google.com` || url.hostname.endsWith(`.google.com`)) &&
        url.pathname === `/s2/favicons`
      );
    };
    scope.no = function no({ site: site, className: className, fallback: fallback }) {
      let faviconUrls = (0, scope.Xa)(site),
        faviconKey = faviconUrls.join(`\0`),
        [failedFavicon, setFailedFavicon] = (0, scope.G.useState)(null),
        faviconIndex = failedFavicon?.key === faviconKey ? failedFavicon.index : 0,
        faviconUrl = faviconUrls[faviconIndex],
        advanceFavicon = () =>
          setFailedFavicon((previousFailure) =>
            (previousFailure?.key === faviconKey ? previousFailure.index : 0) === faviconIndex
              ? { key: faviconKey, index: faviconIndex + 1 }
              : previousFailure,
          );
      return faviconUrl
        ? (0, scope.W.jsx)(`img`, {
            src: faviconUrl,
            alt: ``,
            className: className,
            onError: advanceFavicon,
            onLoad: (event) => {
              event.currentTarget.naturalWidth === 0 && advanceFavicon();
            },
          })
        : (0, scope.W.jsx)(`span`, {
            role: `img`,
            'aria-label': `${site.name || `站点`}暂无可用的原生图标`,
            title: `站点未提供可读取的原生图标`,
            children: fallback,
          });
    };
    scope.ro = function ro({
      site: site,
      sharedFlowFrom: sharedFlowFrom,
      accounts: accounts,
      proxy: proxy,
      proxies: proxies,
      proxyUsage: proxyUsage,
      statusOf: statusOf,
      resultOf: resultOf,
      liveOf: liveOf,
      balanceOf: balanceOf,
      refreshingBalanceIds: refreshingBalanceIds,
      onRefreshBalances: onRefreshBalances,
      isQueued: isQueued,
      onRun: onRun,
      onRunAll: onRunAll,
      onStopAll: onStopAll,
      onResetAccount: onResetAccount,
      onStopAccount: onStopAccount,
      onRetryAccount: onRetryAccount,
      onMarkAccountDone: onMarkAccountDone,
      onCaptureSession: onCaptureSession,
      onLearnAccount: onLearnAccount,
      onSetCheckinType: onSetCheckinType,
      checkinTypeSaving: checkinTypeSaving,
      learningAccounts: learningAccounts,
      learningNotices: learningNotices,
      learnedSteps: learnedSteps,
      onCancelLearnAccount: onCancelLearnAccount,
      onEditAccount: onEditAccount,
      onSetAccountProxy: onSetAccountProxy,
      onRemoveAccount: onRemoveAccount,
      onAddAccount: onAddAccount,
      onEditSite: onEditSite,
      onRemoveSite: onRemoveSite,
      canMoveUp: canMoveUp = !1,
      canMoveDown: canMoveDown = !1,
      onMove: onMove,
      searchActive: searchActive = !1,
      selectionMode: selectionMode,
      siteSelected: siteSelected,
      selectedAccountIds: selectedAccountIds,
      onToggleSite: onToggleSite,
      onToggleAccount: onToggleAccount,
      ref: siteRef,
    }) {
      let [accountsCollapsed, setAccountsCollapsed] = (0, scope.G.useState)(
          () => accounts.length > 0 && accounts.every((account) => statusOf(account.id) === `done`),
        ),
        statusCounts = accounts.reduce(
          (counts, account) => ({
            ...counts,
            [statusOf(account.id)]: counts[statusOf(account.id)] + 1,
          }),
          {
            pending: 0,
            running: 0,
            attention: 0,
            done: 0,
            failed: 0,
          },
        ),
        runnableAccountCount = statusCounts.pending + statusCounts.failed,
        activeAccountCount =
          statusCounts.running +
          statusCounts.attention +
          accounts.filter((account) => statusOf(account.id) === `pending` && isQueued(account.id))
            .length,
        siteStatus = statusCounts.failed
          ? `failed`
          : statusCounts.attention
            ? `attention`
            : statusCounts.running
              ? `running`
              : accounts.length && statusCounts.done === accounts.length
                ? `done`
                : `pending`,
        allAccountsDone = accounts.length > 0 && statusCounts.done === accounts.length,
        completionPercent = accounts.length
          ? Math.round((statusCounts.done / accounts.length) * 100)
          : 0,
        checkinMethod = site.checkin?.method ?? `auto`,
        checkinTypeEditingDisabled = accounts.some((account) => learningAccounts?.has(account.id)),
        siteAdapter = (0, scope.se)(site),
        checkinDescription = (0, scope.io)(site),
        siteBalance = (0, scope.F)(
          accounts.map((account) => ({
            balance: (0, scope.te)(balanceOf(account.id), resultOf(account.id)).balance,
            scale: { quotaPerUnit: site.adapter?.quotaPerUnit, family: siteAdapter.family },
          })),
        ),
        balanceRefreshing = accounts.some((account) => refreshingBalanceIds?.has(account.id));
      (0, scope.G.useEffect)(() => {
        allAccountsDone && setAccountsCollapsed(!0);
      }, [allAccountsDone]);
      let collapseDisabledReason = selectionMode
          ? `批量选择期间不能收起账号`
          : searchActive
            ? `搜索命中期间保持展开`
            : statusCounts.running + statusCounts.attention > 0
              ? `有账号正在执行或待处理`
              : null,
        accountsExpanded = !!collapseDisabledReason || !accountsCollapsed,
        failedAccount = accounts.find((account) => statusOf(account.id) === `failed`),
        failedResult = failedAccount ? resultOf(failedAccount.id) : void 0,
        failureDiagnosis =
          failedResult && !failedResult.ok
            ? (0, scope.ua)(failedResult.message, failedResult.steps)
            : null;
      return (0, scope.W.jsxs)(scope.w.section, {
        ref: siteRef,
        'data-site-status': siteStatus,
        layout: `position`,
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
        transition: { type: `spring`, stiffness: 320, damping: 30 },
        className: (0, scope.R)(
          `aah-academic-site relative overflow-hidden rounded-xl border bg-white dark:bg-slate-950`,
          (0, scope.co)(siteStatus),
          siteSelected && `ring-2 ring-rose-500/30`,
        ),
        children: [
          (0, scope.W.jsxs)(`header`, {
            className: `aah-academic-site-header border-b border-slate-100 px-4 py-3 dark:border-slate-800`,
            children: [
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-heading flex flex-wrap items-center gap-3`,
                children: [
                  selectionMode &&
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      disabled: site.builtin,
                      onClick: () => onToggleSite(site.id),
                      'aria-label': site.builtin
                        ? `内置站点 ${site.name} 不可删除`
                        : `${siteSelected ? `取消选择` : `选择`}站点 ${site.name}`,
                      title: site.builtin ? `内置站点不可删除` : void 0,
                      className: (0, scope.R)(
                        `mt-1 grid size-7 place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-40`,
                        siteSelected
                          ? `bg-rose-500 text-white`
                          : `bg-slate-100 text-slate-500 dark:bg-slate-900`,
                      ),
                      children: siteSelected
                        ? (0, scope.W.jsx)(scope.o, { className: `size-4` })
                        : (0, scope.W.jsx)(scope.ve, { className: `size-4` }),
                    }),
                  (0, scope.W.jsx)(scope.ao, { site: site }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `aah-academic-site-identity min-w-[160px] flex-1`,
                    children: [
                      (0, scope.W.jsxs)(`div`, {
                        className: `aah-academic-site-meta flex flex-wrap items-center gap-2`,
                        children: [
                          (0, scope.W.jsx)(`a`, {
                            href: site.loginUrl,
                            target: `_blank`,
                            rel: `noreferrer noopener`,
                            title: `打开 ${site.name}`,
                            className: `aah-academic-site-title truncate text-sm font-semibold text-slate-950 hover:text-blue-600 dark:text-white dark:hover:text-blue-400`,
                            children: site.name,
                          }),
                          (0, scope.W.jsx)(`span`, {
                            className: `rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300`,
                            children:
                              (0, scope.mn)(site) || sharedFlowFrom
                                ? `学习流程回放`
                                : checkinMethod === `none`
                                  ? `登录即签到`
                                  : checkinMethod === `relogin`
                                    ? `退出再登录`
                                    : checkinMethod === `auto`
                                      ? `自动识别`
                                      : `本站适配`,
                          }),
                          proxy &&
                            (0, scope.W.jsxs)(`span`, {
                              className: `inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-950/40 dark:text-violet-300`,
                              children: [
                                (0, scope.W.jsx)(scope.x, { className: `size-2.5` }),
                                proxy.name,
                              ],
                            }),
                          (0, scope.W.jsxs)(`span`, {
                            className: `inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`,
                            children: [
                              (0, scope.W.jsx)(scope.a, { className: `size-2.5` }),
                              `本站余额 `,
                              (0, scope.ce)(siteBalance),
                              siteBalance.missing > 0 && ` · ${siteBalance.missing} 个未获取`,
                            ],
                          }),
                        ],
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `mt-0.5 truncate text-[11px] text-slate-500`,
                        children: (0, scope.Lt)(site.loginUrl),
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `aah-academic-site-description mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300`,
                        children: checkinDescription,
                      }),
                    ],
                  }),
                  !selectionMode &&
                    (0, scope.W.jsxs)(`div`, {
                      className: `aah-academic-site-actions flex flex-wrap items-center gap-1.5`,
                      children: [
                        runnableAccountCount > 0 &&
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => onRunAll(site.id),
                            className: `aah-academic-button aah-academic-site-run inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700`,
                            children: [
                              (0, scope.W.jsx)(scope.m, { className: `size-3 fill-current` }),
                              `执行 `,
                              runnableAccountCount,
                            ],
                          }),
                        activeAccountCount > 0 &&
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => onStopAll(site.id),
                            title: `停止本站正在执行和排队中的任务`,
                            className: `aah-academic-button aah-academic-site-stop inline-flex h-8 items-center gap-1 rounded-md bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700`,
                            children: [
                              (0, scope.W.jsx)(scope.me, { className: `size-3` }),
                              `停止 `,
                              activeAccountCount,
                            ],
                          }),
                        onRefreshBalances &&
                          (0, scope.W.jsx)(scope.oo, {
                            title: balanceRefreshing ? `正在刷新本站余额` : `刷新本站余额`,
                            disabled: balanceRefreshing || accounts.length === 0,
                            onClick: () => onRefreshBalances(accounts.map((account) => account.id)),
                            children: balanceRefreshing
                              ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                              : (0, scope.W.jsx)(scope.a, { className: `size-4` }),
                          }),
                        (0, scope.W.jsxs)(`button`, {
                          type: `button`,
                          title: `添加账号`,
                          onClick: () => onAddAccount(site.id),
                          className: `aah-academic-button aah-academic-site-add-account inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`,
                          children: [
                            (0, scope.W.jsx)(scope._, { className: `size-3.5` }),
                            `添加账号`,
                          ],
                        }),
                        onMove &&
                          (0, scope.W.jsxs)(scope.W.Fragment, {
                            children: [
                              (0, scope.W.jsx)(scope.oo, {
                                title: `上移站点`,
                                disabled: !canMoveUp,
                                onClick: () => onMove(site.id, `up`),
                                children: (0, scope.W.jsx)(scope.be, { className: `size-4` }),
                              }),
                              (0, scope.W.jsx)(scope.oo, {
                                title: `下移站点`,
                                disabled: !canMoveDown,
                                onClick: () => onMove(site.id, `down`),
                                children: (0, scope.W.jsx)(scope._e, { className: `size-4` }),
                              }),
                            ],
                          }),
                        (0, scope.W.jsx)(scope.oo, {
                          title: `编辑站点`,
                          onClick: () => onEditSite(site),
                          children: (0, scope.W.jsx)(scope.he, { className: `size-4` }),
                        }),
                        !site.builtin &&
                          (0, scope.W.jsx)(scope.oo, {
                            title: `删除站点`,
                            danger: !0,
                            onClick: () => onRemoveSite(site.id),
                            children: (0, scope.W.jsx)(scope.v, { className: `size-4` }),
                          }),
                      ],
                    }),
                ],
              }),
              failureDiagnosis &&
                !accountsExpanded &&
                (0, scope.W.jsxs)(`div`, {
                  'data-site-diagnosis': failureDiagnosis.code,
                  className: `mt-3 rounded-lg bg-amber-500/[0.07] px-2.5 py-2 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/[0.06]`,
                  children: [
                    (0, scope.W.jsx)(`p`, {
                      'data-diagnosis-title': !0,
                      className: `text-[11px] font-semibold text-amber-900 dark:text-amber-100`,
                      children: failureDiagnosis.title,
                    }),
                    (0, scope.W.jsxs)(`p`, {
                      className: `mt-0.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                      children: [`下一步：`, failureDiagnosis.nextActions[0]],
                    }),
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      onClick: () => setAccountsCollapsed(!1),
                      className: `mt-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400`,
                      children: `展开账号查看完整排查步骤`,
                    }),
                  ],
                }),
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-progress mt-3 flex items-center gap-3`,
                children: [
                  (0, scope.W.jsx)(`div`, {
                    className: `h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800`,
                    children: (0, scope.W.jsx)(scope.w.span, {
                      className: (0, scope.R)(
                        `block h-full origin-left rounded-full`,
                        (0, scope.lo)(siteStatus),
                      ),
                      initial: !1,
                      animate: { scaleX: completionPercent / 100 },
                    }),
                  }),
                  (0, scope.W.jsxs)(`span`, {
                    className: `text-[11px] font-semibold tabular-nums text-slate-500`,
                    children: [statusCounts.done, `/`, accounts.length],
                  }),
                ],
              }),
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-counts mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-medium`,
                children: [
                  (0, scope.W.jsx)(scope.so, {
                    icon: (0, scope.W.jsx)(scope.t, {}),
                    label: `完成`,
                    value: statusCounts.done,
                    tone: `text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40`,
                  }),
                  (0, scope.W.jsx)(scope.so, {
                    icon: (0, scope.W.jsx)(scope.ye, {}),
                    label: `待签`,
                    value: statusCounts.pending,
                    tone: `text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40`,
                  }),
                  statusCounts.running > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.u, { className: `animate-spin` }),
                      label: `执行中`,
                      value: statusCounts.running,
                      tone: `text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40`,
                    }),
                  statusCounts.attention > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.g, {}),
                      label: `需处理`,
                      value: statusCounts.attention,
                      tone: `text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-950/40`,
                    }),
                  statusCounts.failed > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.g, {}),
                      label: `失败`,
                      value: statusCounts.failed,
                      tone: `text-rose-700 bg-rose-50 dark:text-rose-300 dark:bg-rose-950/40`,
                    }),
                  !selectionMode &&
                    accounts.length > 0 &&
                    (0, scope.W.jsxs)(`button`, {
                      type: `button`,
                      title: collapseDisabledReason ?? void 0,
                      'aria-label': `${accountsExpanded ? `收起` : `展开`}账号 ${site.name}`,
                      'aria-expanded': accountsExpanded,
                      disabled: !!collapseDisabledReason,
                      onClick: () => setAccountsCollapsed((collapsed) => !collapsed),
                      className: `aah-academic-site-toggle ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-900 dark:hover:text-white`,
                      children: [
                        (0, scope.W.jsx)(scope.w.span, {
                          animate: { rotate: accountsExpanded ? 180 : 0 },
                          className: `block`,
                          children: (0, scope.W.jsx)(scope.b, { className: `size-3` }),
                        }),
                        accountsExpanded ? `收起` : `展开`,
                        ` `,
                        accounts.length,
                        ` 个账号`,
                      ],
                    }),
                ],
              }),
            ],
          }),
          (0, scope.W.jsx)(scope.O, {
            initial: !1,
            children:
              accountsExpanded &&
              (0, scope.W.jsx)(scope.w.div, {
                initial: { height: 0, opacity: 0 },
                animate: { height: `auto`, opacity: 1 },
                exit: { height: 0, opacity: 0 },
                className: `overflow-hidden`,
                children: (0, scope.W.jsxs)(`div`, {
                  className: `aah-academic-site-accounts divide-y divide-slate-100 dark:divide-slate-800`,
                  children: [
                    (0, scope.W.jsx)(scope.O, {
                      mode: `popLayout`,
                      children: accounts.map((account) => {
                        let accountStatus = statusOf(account.id),
                          accountQueued = isQueued(account.id),
                          learningState = learningAccounts?.get(account.id),
                          learningDetails =
                            typeof learningState == `number`
                              ? { eventCount: learningState, kind: `checkin` }
                              : learningState;
                        return (0, scope.W.jsx)(
                          scope.Aa,
                          {
                            account: account,
                            status: accountStatus,
                            result: resultOf(account.id),
                            siteCheckinMethod: checkinMethod,
                            siteName: site.name,
                            quotaPerUnit: site.adapter?.quotaPerUnit,
                            adapterFamily: siteAdapter.family,
                            balance: balanceOf(account.id),
                            balanceRefreshing: refreshingBalanceIds?.has(account.id),
                            onRefreshBalance: onRefreshBalances
                              ? () => onRefreshBalances([account.id])
                              : void 0,
                            liveTask: liveOf(account.id),
                            queued: accountQueued,
                            proxyLabel: (0, scope.P)(account, site, proxies),
                            proxyEndpoint: (0, scope.L)(account, site, proxies),
                            proxies: proxies,
                            proxyUsage: proxyUsage,
                            siteProxyName: proxy?.name,
                            onSetProxy: onSetAccountProxy,
                            onRun: onRun,
                            onReset: onResetAccount,
                            onStop: onStopAccount,
                            onRetry: onRetryAccount,
                            onMarkDone: onMarkAccountDone,
                            onLearn: onLearnAccount,
                            onSetCheckinType: onSetCheckinType,
                            checkinTypeSaving: checkinTypeSaving,
                            checkinTypeEditingDisabled: checkinTypeEditingDisabled,
                            learning: learningDetails,
                            learningNotice: learningNotices?.get(account.id),
                            learnedSteps: learnedSteps?.get(account.id),
                            onCancelLearn: onCancelLearnAccount,
                            onCaptureSession: (0, scope.Ya)(
                              (0, scope.Ja)(account, site).loginMethod,
                            ).sessionCounts
                              ? onCaptureSession
                              : void 0,
                            onEdit: onEditAccount,
                            onRemove: onRemoveAccount,
                            selectionMode: selectionMode,
                            selected: siteSelected || selectedAccountIds.has(account.id),
                            selectionDisabled: siteSelected,
                            onToggleSelect: onToggleAccount,
                          },
                          account.id,
                        );
                      }),
                    }),
                    !accounts.length &&
                      !selectionMode &&
                      (0, scope.W.jsxs)(`button`, {
                        type: `button`,
                        onClick: () => onAddAccount(site.id),
                        className: `aah-academic-site-empty m-3 flex w-[calc(100%-1.5rem)] items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-3 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700`,
                        children: [
                          (0, scope.W.jsx)(scope._, { className: `size-3.5` }),
                          `添加本站账号`,
                        ],
                      }),
                  ],
                }),
              }),
          }),
        ],
      });
    };
    scope.io = function io(site) {
      return (0, scope.mn)(site)
        ? `登录并确认账号后，执行本站已保存流程。`
        : site.checkin?.method === `none`
          ? `登录成功即完成签到。`
          : site.checkin?.method === `relogin`
            ? `先退出当前登录，再用本账号登录并确认身份。`
            : site.checkin?.method && site.checkin.method !== `auto`
              ? `登录并确认账号后，使用本站签到方式。`
              : `登录并确认账号后，自动查找签到入口。`;
    };
    scope.ao = function ao({ site: site }) {
      let siteInitial = site.name.trim().slice(0, 1).toUpperCase();
      return (0, scope.W.jsx)(`span`, {
        className: `aah-academic-site-icon grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-sm font-bold text-slate-600 dark:bg-slate-900 dark:text-slate-300`,
        children: (0, scope.W.jsx)(scope.no, {
          site: site,
          className: `size-5 rounded`,
          fallback: siteInitial,
        }),
      });
    };
    scope.oo = function oo({
      title: title,
      onClick: onClick,
      children: children,
      danger: danger = !1,
      disabled: disabled = !1,
    }) {
      return (0, scope.W.jsx)(`button`, {
        type: `button`,
        title: title,
        disabled: disabled,
        onClick: onClick,
        className: (0, scope.R)(
          `grid size-8 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white`,
          danger &&
            `hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400`,
        ),
        children: children,
      });
    };
    scope.so = function so({ icon: icon, label: label, value: value, tone: tone }) {
      return (0, scope.W.jsxs)(`span`, {
        className: (0, scope.R)(`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5`, tone),
        children: [icon, label, ` `, value],
      });
    };
    scope.co = function co(status) {
      return status === `failed`
        ? `border-rose-200 dark:border-rose-950`
        : status === `attention`
          ? `border-cyan-200 dark:border-cyan-950`
          : status === `running`
            ? `border-blue-200 dark:border-blue-950`
            : `border-slate-200 dark:border-slate-800`;
    };
    scope.lo = function lo(status) {
      return status === `done`
        ? `bg-emerald-500`
        : status === `running`
          ? `bg-blue-500`
          : status === `attention`
            ? `bg-cyan-500`
            : status === `failed`
              ? `bg-rose-500`
              : `bg-amber-400`;
    };
    scope.mo = function mo(bookmarkText) {
      let trimmedText = bookmarkText.trim();
      if (!trimmedText) throw Error(`书签文件是空的`);
      return trimmedText.startsWith(`{`) ? (0, scope.ho)(trimmedText) : (0, scope.vo)(bookmarkText);
    };
    scope.ho = function ho(bookmarkJson) {
      let bookmarkTree;
      try {
        bookmarkTree = JSON.parse(bookmarkJson);
      } catch {
        throw Error(`无法解析 Chrome Bookmarks JSON`);
      }
      if (!bookmarkTree.roots) throw Error(`没有找到 Chrome 书签根节点`);
      let collector = (0, scope.yo)(),
        rootEntries = Object.entries(bookmarkTree.roots);
      for (let [rootId, rootNode] of rootEntries) {
        let folderPath = [scope.po[rootId] || rootNode.name?.trim() || rootId];
        collector.rememberFolder(folderPath);
        for (let bookmarkNode of rootNode.children ?? [])
          (0, scope._o)(bookmarkNode, folderPath, collector);
      }
      return { source: `chrome-json`, folders: collector.folders(), links: collector.links };
    };
    scope.go = function go(bookmarkRoots) {
      let collector = (0, scope.yo)();
      for (let rootNode of bookmarkRoots)
        for (let bookmarkNode of rootNode.children ?? []) {
          let folderName = (bookmarkNode.title ?? ``).trim() || `未命名`;
          if (bookmarkNode.url) collector.addLink([], bookmarkNode.title ?? ``, bookmarkNode.url);
          else {
            collector.rememberFolder([folderName]);
            for (let childNode of bookmarkNode.children ?? [])
              (0, scope._o)(childNode, [folderName], collector);
          }
        }
      if (collector.links.length === 0) throw Error(`浏览器书签里还没有任何网址书签`);
      return { source: `browser`, folders: collector.folders(), links: collector.links };
    };
    scope._o = function _o(bookmarkNode, folderPath, collector) {
      let bookmarkName = (bookmarkNode.name ?? bookmarkNode.title ?? ``).trim();
      if (bookmarkNode.url) {
        collector.addLink(folderPath, bookmarkName, bookmarkNode.url);
        return;
      }
      let childFolderPath = bookmarkName ? [...folderPath, bookmarkName] : folderPath;
      collector.rememberFolder(childFolderPath);
      for (let childNode of bookmarkNode.children ?? [])
        (0, scope._o)(childNode, childFolderPath, collector);
    };
    scope.vo = function vo(bookmarkHtml) {
      let collector = (0, scope.yo)(),
        folderPath = [],
        pendingFolderName = null,
        hasLinks = !1;
      for (let tagMatch of bookmarkHtml.matchAll(
        /<(\/?DL)\b[^>]*>|<H3\b[^>]*>([\s\S]*?)<\/H3>|<A\b([^>]*)>([\s\S]*?)<\/A>/gi,
      )) {
        let listTag = tagMatch[1]?.toUpperCase();
        if (listTag === `DL`) {
          pendingFolderName &&=
            (folderPath.push(pendingFolderName), collector.rememberFolder(folderPath), null);
          continue;
        }
        if (listTag === `/DL`) {
          (folderPath.length > 0 && folderPath.pop(), (pendingFolderName = null));
          continue;
        }
        if (tagMatch[2] != null) {
          pendingFolderName = (0, scope.xo)(tagMatch[2]);
          continue;
        }
        let linkAttributes = tagMatch[3],
          linkHtml = tagMatch[4],
          linkUrl = linkAttributes ? (0, scope.bo)(linkAttributes, `href`) : ``;
        linkUrl &&
          (collector.addLink(folderPath, (0, scope.xo)(linkHtml ?? ``), (0, scope.So)(linkUrl)),
          (hasLinks = !0));
      }
      if (!hasLinks) throw Error(`没有找到 Google/Chrome 书签链接`);
      return { source: `chrome-html`, folders: collector.folders(), links: collector.links };
    };
    scope.yo = function yo() {
      let foldersByPath = new Map(),
        links = [];
      function n(folderPath) {
        if (folderPath.length === 0) return;
        let folderId = folderPath.join(` / `);
        foldersByPath.has(folderId) ||
          foldersByPath.set(folderId, {
            id: folderId,
            name: folderPath[folderPath.length - 1] ?? folderId,
            path: folderId,
            depth: folderPath.length,
            count: 0,
          });
      }
      function r(folderPath, bookmarkName, bookmarkUrl) {
        let normalizedUrl = (0, scope.Co)(bookmarkUrl);
        if (!normalizedUrl) return;
        for (let folderDepth = 1; folderDepth <= folderPath.length; folderDepth += 1) {
          let parentFolderPath = folderPath.slice(0, folderDepth);
          n(parentFolderPath);
          let folder = foldersByPath.get(parentFolderPath.join(` / `));
          folder && (folder.count += 1);
        }
        let folderId = folderPath.join(` / `);
        links.push({
          id: `bookmark-${links.length + 1}`,
          name: bookmarkName.trim() || normalizedUrl,
          url: normalizedUrl,
          folderId: folderId || `__all_bookmarks__`,
          folderPath: folderId,
          depth: folderPath.length,
        });
      }
      return {
        rememberFolder: n,
        addLink: r,
        get links() {
          return links;
        },
        folders() {
          return Array.from(foldersByPath.values());
        },
      };
    };
    scope.bo = function bo(attributes, attributeName) {
      let attributeMatch = attributes.match(
        RegExp(`\\s${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, `i`),
      );
      return (0, scope.So)(attributeMatch?.[1] || attributeMatch?.[2] || attributeMatch?.[3] || ``);
    };
    scope.xo = function xo(html) {
      return (0, scope.So)(
        html
          .replace(/<[^>]+>/g, ` `)
          .replace(/\s+/g, ` `)
          .trim(),
      );
    };
    scope.So = function So(text) {
      let namedEntities = {
        amp: `&`,
        lt: `<`,
        gt: `>`,
        quot: `"`,
        apos: `'`,
        '#39': `'`,
        nbsp: ` `,
      };
      return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entityMatch, entityName) => {
        let normalizedEntityName = entityName.toLowerCase();
        return normalizedEntityName.startsWith(`#x`)
          ? String.fromCodePoint(Number.parseInt(normalizedEntityName.slice(2), 16))
          : normalizedEntityName.startsWith(`#`)
            ? String.fromCodePoint(Number.parseInt(normalizedEntityName.slice(1), 10))
            : (namedEntities[normalizedEntityName] ?? entityMatch);
      });
    };
    scope.Co = function Co(bookmarkUrl) {
      try {
        let url = new URL(bookmarkUrl);
        return url.protocol !== `http:` && url.protocol !== `https:`
          ? ``
          : ((url.hash = ``), url.toString());
      } catch {
        return ``;
      }
    };
    scope.wo = function wo(siteUrl) {
      try {
        let url = new URL(siteUrl);
        if (url.protocol !== `http:` && url.protocol !== `https:`) return null;
        let port = url.port || (url.protocol === `https:` ? `443` : `80`);
        return `${url.hostname.toLowerCase()}:${port}`;
      } catch {
        return null;
      }
    };
    scope.To = function To(loginUrl, sites) {
      let siteAddress = (0, scope.wo)(loginUrl);
      if (siteAddress === null) return { kind: `none` };
      let matchingSites = sites.filter((site) => (0, scope.wo)(site.loginUrl) === siteAddress);
      return matchingSites.length === 1
        ? matchingSites[0].loginUrl === loginUrl
          ? { kind: `exact`, site: matchingSites[0] }
          : { kind: `normalized`, site: matchingSites[0] }
        : matchingSites.length > 1
          ? {
              kind: `ambiguous`,
              matchKind: matchingSites.every((site) => site.loginUrl === loginUrl)
                ? `exact`
                : `normalized`,
              sites: matchingSites,
            }
          : { kind: `none` };
    };
    scope.Eo = function Eo(bookmark) {
      let loginUrl = (0, scope.Zn)(bookmark.url);
      if (!loginUrl) return null;
      let defaultSite = (0, scope.Sn)(),
        siteTemplate = (0, scope.vn)(loginUrl) ?? (0, scope.vn)(bookmark.name);
      return siteTemplate
        ? {
            ...defaultSite,
            ...siteTemplate.preset,
            name: bookmark.name.trim() || (0, scope.Lt)(loginUrl),
            loginUrl: (0, scope._n)(loginUrl, siteTemplate),
          }
        : {
            ...defaultSite,
            name: bookmark.name.trim() || (0, scope.Lt)(loginUrl),
            loginUrl: loginUrl,
          };
    };
    scope.Do = function Do(siteInputs, sites, options = {}) {
      let importPlan = {
          additions: [],
          updates: [],
          ambiguous: 0,
          duplicates: 0,
          invalid: 0,
          alreadyExists: 0,
        },
        seenAddresses = new Set(),
        updatesBySiteId = new Map();
      for (let siteInput of siteInputs) {
        let siteAddress = (0, scope.wo)(siteInput.loginUrl);
        if (!siteAddress) {
          importPlan.invalid += 1;
          continue;
        }
        if (seenAddresses.has(siteAddress)) {
          importPlan.duplicates += 1;
          continue;
        }
        seenAddresses.add(siteAddress);
        let siteMatch = (0, scope.To)(siteInput.loginUrl, sites);
        siteMatch.kind === `ambiguous`
          ? (importPlan.ambiguous += 1)
          : siteMatch.kind === `none`
            ? importPlan.additions.push(siteInput)
            : options.overwriteExisting
              ? updatesBySiteId.set(siteMatch.site.id, {
                  name: siteInput.name,
                  loginUrl: siteInput.loginUrl,
                })
              : (importPlan.alreadyExists += 1);
      }
      return (
        (importPlan.updates = [...updatesBySiteId].map(([siteId, patch]) => ({
          siteId: siteId,
          patch: patch,
        }))),
        importPlan
      );
    };
    scope.Oo = function Oo({ sites: sites, disabled: disabled, onImport: onImport }) {
      let fileInputRef = (0, scope.G.useRef)(null),
        [bookmarkData, setBookmarkData] = (0, scope.G.useState)(null),
        [loading, setLoading] = (0, scope.G.useState)(!0),
        [errorMessage, setErrorMessage] = (0, scope.G.useState)(``),
        [currentFolderPath, setCurrentFolderPath] = (0, scope.G.useState)(``),
        [searchText, setSearchText] = (0, scope.G.useState)(``),
        [selectedBookmarkIds, setSelectedBookmarkIds] = (0, scope.G.useState)(new Set()),
        [duplicateMode, setDuplicateMode] = (0, scope.G.useState)(`skip`),
        [folderDirection, setFolderDirection] = (0, scope.G.useState)(1),
        [importing, setImporting] = (0, scope.G.useState)(!1);
      function E(nextBookmarkData) {
        (setBookmarkData(nextBookmarkData),
          setCurrentFolderPath(``),
          setSearchText(``),
          setSelectedBookmarkIds(new Set()),
          setFolderDirection(1),
          setErrorMessage(``));
      }
      async function D() {
        (setLoading(!0), setErrorMessage(``));
        try {
          if (typeof chrome > `u` || !chrome.bookmarks?.getTree)
            throw Error(`当前环境读不到浏览器书签，请改用书签文件导入`);
          E({ ...(0, scope.go)(await chrome.bookmarks.getTree()), label: `浏览器书签` });
        } catch (error) {
          (setBookmarkData(null),
            setErrorMessage(error instanceof Error ? error.message : `读取浏览器书签失败`));
        } finally {
          setLoading(!1);
        }
      }
      (0, scope.G.useEffect)(() => {
        D();
      }, []);
      async function k(bookmarkFile) {
        if (bookmarkFile) {
          setLoading(!0);
          try {
            E({ ...(0, scope.mo)(await bookmarkFile.text()), label: bookmarkFile.name });
          } catch (error) {
            (setBookmarkData(null),
              setErrorMessage(error instanceof Error ? error.message : `无法读取书签文件`));
          } finally {
            setLoading(!1);
          }
        }
      }
      let folderSegments = currentFolderPath ? currentFolderPath.split(` / `) : [],
        folderDepth = folderSegments.length,
        searchActive = searchText.trim().length > 0,
        visibleFolders = (0, scope.G.useMemo)(
          () =>
            bookmarkData
              ? bookmarkData.folders.filter(
                  (folder) =>
                    folder.depth === folderDepth + 1 &&
                    (!currentFolderPath || folder.path.startsWith(`${currentFolderPath} / `)),
                )
              : [],
          [bookmarkData, folderDepth, currentFolderPath],
        ),
        visibleLinks = (0, scope.G.useMemo)(() => {
          if (!bookmarkData) return [];
          let normalizedSearchText = searchText.trim().toLowerCase();
          return normalizedSearchText
            ? bookmarkData.links.filter(
                (bookmark) =>
                  bookmark.name.toLowerCase().includes(normalizedSearchText) ||
                  bookmark.url.toLowerCase().includes(normalizedSearchText) ||
                  bookmark.folderPath.toLowerCase().includes(normalizedSearchText),
              )
            : bookmarkData.links.filter((bookmark) => bookmark.folderPath === currentFolderPath);
        }, [bookmarkData, searchText, currentFolderPath]),
        validLinks = (0, scope.G.useMemo)(
          () => bookmarkData?.links.filter((bookmark) => (0, scope.Qn)(bookmark.url)) ?? [],
          [bookmarkData],
        ),
        siteMatchesByBookmarkId = (0, scope.G.useMemo)(
          () =>
            new Map(
              validLinks.map((bookmark) => [bookmark.id, (0, scope.To)(bookmark.url, sites)]),
            ),
          [validLinks, sites],
        ),
        selectableLinks = (0, scope.G.useMemo)(
          () =>
            validLinks.filter((bookmark) => {
              let siteMatch = siteMatchesByBookmarkId.get(bookmark.id);
              return !siteMatch || siteMatch.kind === `ambiguous`
                ? !1
                : duplicateMode === `overwrite` || siteMatch.kind === `none`;
            }),
          [validLinks, siteMatchesByBookmarkId, duplicateMode],
        ),
        selectableBookmarkIds = (0, scope.G.useMemo)(
          () => new Set(selectableLinks.map((bookmark) => bookmark.id)),
          [selectableLinks],
        ),
        visibleSelectableLinks = (0, scope.G.useMemo)(
          () => visibleLinks.filter((bookmark) => selectableBookmarkIds.has(bookmark.id)),
          [visibleLinks, selectableBookmarkIds],
        ),
        selectedLinks = (0, scope.G.useMemo)(
          () => selectableLinks.filter((bookmark) => selectedBookmarkIds.has(bookmark.id)),
          [selectableLinks, selectedBookmarkIds],
        ),
        visibleSelectedCount = visibleSelectableLinks.filter((bookmark) =>
          selectedBookmarkIds.has(bookmark.id),
        ).length,
        allVisibleSelected =
          visibleSelectableLinks.length > 0 &&
          visibleSelectedCount === visibleSelectableLinks.length,
        allSelectableSelected =
          selectableLinks.length > 0 && selectedLinks.length === selectableLinks.length,
        invalidLinkCount = (bookmarkData?.links.length ?? 0) - validLinks.length,
        existingSiteCount = validLinks.filter((bookmark) => {
          let siteMatch = siteMatchesByBookmarkId.get(bookmark.id);
          return siteMatch && siteMatch.kind !== `none` && siteMatch.kind !== `ambiguous`;
        }).length,
        ambiguousLinkCount = validLinks.filter(
          (bookmark) => siteMatchesByBookmarkId.get(bookmark.id)?.kind === `ambiguous`,
        ).length;
      function le(folderPath, direction) {
        (setFolderDirection(direction), setCurrentFolderPath(folderPath), setSearchText(``));
      }
      function ue(bookmarkId) {
        selectableBookmarkIds.has(bookmarkId) &&
          setSelectedBookmarkIds((previousSelection) => {
            let nextSelection = new Set(previousSelection);
            return (
              nextSelection.has(bookmarkId)
                ? nextSelection.delete(bookmarkId)
                : nextSelection.add(bookmarkId),
              nextSelection
            );
          });
      }
      function de() {
        setSelectedBookmarkIds((previousSelection) => {
          let nextSelection = new Set(previousSelection);
          for (let bookmark of visibleSelectableLinks)
            allVisibleSelected ? nextSelection.delete(bookmark.id) : nextSelection.add(bookmark.id);
          return nextSelection;
        });
      }
      function z() {
        setSelectedBookmarkIds((previousSelection) =>
          selectableLinks.length > 0 &&
          selectableLinks.every((bookmark) => previousSelection.has(bookmark.id))
            ? new Set()
            : new Set(selectableLinks.map((bookmark) => bookmark.id)),
        );
      }
      async function V() {
        if (!(selectedLinks.length === 0 || importing || disabled)) {
          (setImporting(!0), setErrorMessage(``));
          try {
            let siteInputs = [];
            for (let bookmark of selectedLinks) {
              let siteInput = (0, scope.Eo)(bookmark);
              siteInput && siteInputs.push(siteInput);
            }
            if (siteInputs.length === 0)
              throw Error(`所选书签没有可导入的 HTTPS 或本机 localhost HTTP 地址`);
            await onImport(siteInputs, { overwriteExisting: duplicateMode === `overwrite` });
          } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : `书签导入失败`);
          } finally {
            setImporting(!1);
          }
        }
      }
      let listKey = searchActive ? `q:${searchText.trim()}` : currentFolderPath || `__root__`;
      return (0, scope.W.jsxs)(`section`, {
        className: `overflow-hidden rounded-xl bg-ink-50 ring-1 ring-black/5 dark:bg-ink-900/60 dark:ring-white/10`,
        children: [
          (0, scope.W.jsxs)(`div`, {
            className: `flex items-center justify-between gap-2 px-3 pt-3`,
            children: [
              (0, scope.W.jsxs)(`div`, {
                className: `flex min-w-0 items-center gap-2`,
                children: [
                  (0, scope.W.jsx)(scope.w.span, {
                    initial: { rotate: -12, scale: 0.8 },
                    animate: { rotate: 0, scale: 1 },
                    transition: { type: `spring`, stiffness: 300, damping: 18 },
                    className: `flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400`,
                    children: (0, scope.W.jsx)(scope.we, { className: `size-4` }),
                  }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `min-w-0`,
                    children: [
                      (0, scope.W.jsx)(`h4`, {
                        className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
                        children: `从书签导入`,
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `truncate text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                        children: bookmarkData
                          ? `${bookmarkData.label} · ${bookmarkData.links.length} 个链接`
                          : `与 Chrome 书签管理器结构一致`,
                      }),
                    ],
                  }),
                ],
              }),
              (0, scope.W.jsxs)(`div`, {
                className: `flex shrink-0 items-center gap-1`,
                children: [
                  (0, scope.W.jsx)(`input`, {
                    ref: fileInputRef,
                    type: `file`,
                    accept: `.html,.htm,.json`,
                    className: `hidden`,
                    onChange: (event) => {
                      (k(event.target.files?.[0]), (event.target.value = ``));
                    },
                  }),
                  (0, scope.W.jsx)(scope.w.button, {
                    whileTap: { scale: 0.9, rotate: -30 },
                    type: `button`,
                    title: `重新读取浏览器书签`,
                    disabled: disabled || importing || loading,
                    onClick: () => void D(),
                    className: `rounded-lg p-2 text-ink-800/55 hover:bg-black/5 disabled:opacity-40 dark:text-ink-100/55 dark:hover:bg-white/10`,
                    children: (0, scope.W.jsx)(scope.dt, {
                      className: (0, scope.R)(`size-4`, loading && `animate-spin`),
                    }),
                  }),
                  (0, scope.W.jsx)(scope.w.button, {
                    whileTap: { scale: 0.9 },
                    type: `button`,
                    title: `从导出的书签文件导入（HTML / JSON）`,
                    disabled: disabled || importing,
                    onClick: () => fileInputRef.current?.click(),
                    className: `rounded-lg p-2 text-ink-800/55 hover:bg-black/5 disabled:opacity-40 dark:text-ink-100/55 dark:hover:bg-white/10`,
                    children: (0, scope.W.jsx)(scope.B, { className: `size-4` }),
                  }),
                ],
              }),
            ],
          }),
          (0, scope.W.jsxs)(`div`, {
            className: `space-y-2.5 p-3`,
            children: [
              errorMessage &&
                (0, scope.W.jsxs)(scope.w.div, {
                  initial: { opacity: 0, y: -6 },
                  animate: { opacity: 1, y: 0 },
                  className: `flex items-center justify-between gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-700 dark:text-rose-300`,
                  children: [
                    (0, scope.W.jsx)(`span`, { children: errorMessage }),
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      onClick: () => void D(),
                      className: `shrink-0 font-medium hover:underline`,
                      children: `重试`,
                    }),
                  ],
                }),
              loading &&
                !bookmarkData &&
                (0, scope.W.jsxs)(`div`, {
                  className: `flex items-center justify-center gap-2 py-10 text-xs text-ink-800/45 dark:text-ink-100/35`,
                  children: [
                    (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` }),
                    `正在读取浏览器书签...`,
                  ],
                }),
              bookmarkData &&
                (0, scope.W.jsxs)(scope.W.Fragment, {
                  children: [
                    invalidLinkCount > 0 &&
                      (0, scope.W.jsxs)(`p`, {
                        className: `rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300`,
                        children: [
                          invalidLinkCount,
                          ` 个地址不符合导入安全规则，已从选择中排除（HTTPS 和本机 localhost HTTP 可导入）。`,
                        ],
                      }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-black/5 dark:bg-ink-950/40 dark:ring-white/10`,
                      children: [
                        (0, scope.W.jsxs)(`div`, {
                          className: `flex items-center gap-2 text-[11px]`,
                          children: [
                            (0, scope.W.jsx)(`span`, {
                              className: `font-medium text-ink-800/65 dark:text-ink-100/55`,
                              children: `重复站点`,
                            }),
                            (0, scope.W.jsx)(`button`, {
                              type: `button`,
                              'aria-pressed': duplicateMode === `skip`,
                              onClick: () => setDuplicateMode(`skip`),
                              className: (0, scope.R)(
                                `rounded-md px-2 py-1 transition-colors`,
                                duplicateMode === `skip`
                                  ? `bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300`
                                  : `text-ink-800/50 hover:bg-ink-50 dark:text-ink-100/40 dark:hover:bg-white/5`,
                              ),
                              children: `跳过已有`,
                            }),
                            (0, scope.W.jsx)(`button`, {
                              type: `button`,
                              'aria-pressed': duplicateMode === `overwrite`,
                              onClick: () => setDuplicateMode(`overwrite`),
                              className: (0, scope.R)(
                                `rounded-md px-2 py-1 transition-colors`,
                                duplicateMode === `overwrite`
                                  ? `bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300`
                                  : `text-ink-800/50 hover:bg-ink-50 dark:text-ink-100/40 dark:hover:bg-white/5`,
                              ),
                              children: `更新已有站点`,
                            }),
                          ],
                        }),
                        (0, scope.W.jsxs)(`span`, {
                          className: `text-[10px] text-ink-800/40 dark:text-ink-100/30`,
                          children: [
                            `更新只替换名称和登录地址，保留原配置 · 已匹配 `,
                            existingSiteCount,
                            ` · 歧义 `,
                            ambiguousLinkCount,
                          ],
                        }),
                      ],
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `relative`,
                      children: [
                        (0, scope.W.jsx)(scope.l, {
                          className: `pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-800/30 dark:text-ink-100/25`,
                        }),
                        (0, scope.W.jsx)(`input`, {
                          className: `h-9 w-full rounded-lg bg-white pl-8 pr-2.5 text-xs text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/45 dark:bg-ink-950/40 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                          value: searchText,
                          onChange: (event) => setSearchText(event.target.value),
                          placeholder: `搜索全部书签：站点名 / 域名 / 文件夹`,
                        }),
                      ],
                    }),
                    !searchActive &&
                      (0, scope.W.jsxs)(`div`, {
                        className: `flex items-center gap-1 overflow-x-auto whitespace-nowrap text-[11px]`,
                        children: [
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => le(``, -1),
                            className: (0, scope.R)(
                              `flex items-center gap-1 rounded-md px-1.5 py-1 font-medium transition-colors`,
                              folderSegments.length === 0
                                ? `text-ink-900 dark:text-ink-50`
                                : `text-brand-600 hover:bg-brand-500/10 dark:text-brand-400`,
                            ),
                            children: [
                              (0, scope.W.jsx)(scope.Ve, { className: `size-3` }),
                              `全部书签`,
                            ],
                          }),
                          folderSegments.map((folderName, segmentIndex) =>
                            (0, scope.W.jsxs)(
                              scope.G.Fragment,
                              {
                                children: [
                                  (0, scope.W.jsx)(scope.ke, {
                                    className: `size-3 shrink-0 text-ink-800/25 dark:text-ink-100/20`,
                                  }),
                                  segmentIndex === folderSegments.length - 1
                                    ? (0, scope.W.jsx)(`span`, {
                                        className: `px-1.5 py-1 font-medium text-ink-900 dark:text-ink-50`,
                                        children: folderName,
                                      })
                                    : (0, scope.W.jsx)(`button`, {
                                        type: `button`,
                                        onClick: () =>
                                          le(
                                            folderSegments.slice(0, segmentIndex + 1).join(` / `),
                                            -1,
                                          ),
                                        className: `rounded-md px-1.5 py-1 font-medium text-brand-600 transition-colors hover:bg-brand-500/10 dark:text-brand-400`,
                                        children: folderName,
                                      }),
                                ],
                              },
                              segmentIndex,
                            ),
                          ),
                        ],
                      }),
                    (0, scope.W.jsx)(`div`, {
                      className: `overflow-hidden rounded-lg bg-white ring-1 ring-black/5 dark:bg-ink-950/40 dark:ring-white/10`,
                      children: (0, scope.W.jsx)(scope.O, {
                        mode: `wait`,
                        initial: !1,
                        children: (0, scope.W.jsxs)(
                          scope.w.div,
                          {
                            initial: { opacity: 0, x: 26 * folderDirection },
                            animate: { opacity: 1, x: 0 },
                            exit: { opacity: 0, x: -26 * folderDirection },
                            transition: { duration: 0.16, ease: `easeOut` },
                            className: `max-h-56 overflow-y-auto`,
                            children: [
                              !searchActive &&
                                visibleFolders.map((folder, folderIndex) =>
                                  (0, scope.W.jsxs)(
                                    scope.w.button,
                                    {
                                      type: `button`,
                                      initial: { opacity: 0, y: 6 },
                                      animate: { opacity: 1, y: 0 },
                                      transition: { delay: Math.min(folderIndex * 0.03, 0.24) },
                                      onClick: () => le(folder.path, 1),
                                      className: `flex w-full items-center gap-2.5 border-b border-black/5 px-3 py-2 text-left transition-colors hover:bg-ink-50 dark:border-white/5 dark:hover:bg-white/[0.04]`,
                                      children: [
                                        (0, scope.W.jsx)(`span`, {
                                          className: `flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400`,
                                          children: (0, scope.W.jsx)(scope.Le, {
                                            className: `size-3.5`,
                                          }),
                                        }),
                                        (0, scope.W.jsx)(`span`, {
                                          className: `min-w-0 flex-1 truncate text-xs font-medium text-ink-900 dark:text-ink-50`,
                                          children: folder.name,
                                        }),
                                        (0, scope.W.jsxs)(`span`, {
                                          className: `shrink-0 text-[10px] text-ink-800/35 dark:text-ink-100/25`,
                                          children: [folder.count, ` 个链接`],
                                        }),
                                        (0, scope.W.jsx)(scope.ke, {
                                          className: `size-3.5 shrink-0 text-ink-800/25 dark:text-ink-100/20`,
                                        }),
                                      ],
                                    },
                                    folder.id,
                                  ),
                                ),
                              visibleLinks.map((bookmark, bookmarkIndex) => {
                                let siteMatch = siteMatchesByBookmarkId.get(bookmark.id),
                                  isValidUrl = (0, scope.Qn)(bookmark.url),
                                  isAmbiguous = siteMatch?.kind === `ambiguous`,
                                  siteExists =
                                    !!siteMatch && siteMatch.kind !== `none` && !isAmbiguous,
                                  selectable =
                                    isValidUrl &&
                                    !isAmbiguous &&
                                    (duplicateMode === `overwrite` || !siteExists),
                                  detail = isValidUrl
                                    ? isAmbiguous
                                      ? `匹配到 ${siteMatch.sites.length} 个相同地址的站点，请先整理重复项`
                                      : siteExists
                                        ? duplicateMode === `overwrite`
                                          ? `将更新「${siteMatch.site.name}」的名称和登录地址`
                                          : `站点已存在；选择“更新已有站点”可覆盖名称和登录地址`
                                        : `将新建站点`
                                    : `请使用 HTTPS（本机 localhost 可使用 HTTP）`;
                                return (0, scope.W.jsx)(
                                  scope.w.div,
                                  {
                                    initial: { opacity: 0, y: 6 },
                                    animate: { opacity: 1, y: 0 },
                                    transition: {
                                      delay: Math.min(
                                        (visibleFolders.length + bookmarkIndex) * 0.03,
                                        0.3,
                                      ),
                                    },
                                    children: (0, scope.W.jsx)(scope.ko, {
                                      link: bookmark,
                                      checked: selectedBookmarkIds.has(bookmark.id),
                                      selectable: selectable,
                                      detail: detail,
                                      onToggle: () => ue(bookmark.id),
                                    }),
                                  },
                                  bookmark.id,
                                );
                              }),
                              !searchActive &&
                                visibleFolders.length === 0 &&
                                visibleLinks.length === 0 &&
                                (0, scope.W.jsx)(`div`, {
                                  className: `px-3 py-8 text-center text-xs text-ink-800/40 dark:text-ink-100/30`,
                                  children: `这个文件夹是空的`,
                                }),
                              searchActive &&
                                visibleLinks.length === 0 &&
                                (0, scope.W.jsx)(`div`, {
                                  className: `px-3 py-8 text-center text-xs text-ink-800/40 dark:text-ink-100/30`,
                                  children: `没有匹配的书签`,
                                }),
                            ],
                          },
                          listKey,
                        ),
                      }),
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5`,
                      children: [
                        (0, scope.W.jsxs)(`div`, {
                          className: `flex flex-wrap items-center gap-x-3 gap-y-1`,
                          children: [
                            (0, scope.W.jsxs)(`button`, {
                              type: `button`,
                              onClick: z,
                              disabled: !selectableLinks.length || importing || disabled,
                              className: `inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400`,
                              children: [
                                allSelectableSelected
                                  ? (0, scope.W.jsx)(scope.o, { className: `size-3.5` })
                                  : (0, scope.W.jsx)(scope.ve, { className: `size-3.5` }),
                                allSelectableSelected ? `取消全选` : `全选全部书签`,
                              ],
                            }),
                            (0, scope.W.jsxs)(`button`, {
                              type: `button`,
                              onClick: de,
                              disabled:
                                visibleSelectableLinks.length === 0 || importing || disabled,
                              className: `inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400`,
                              children: [
                                allVisibleSelected
                                  ? (0, scope.W.jsx)(scope.o, { className: `size-3.5` })
                                  : (0, scope.W.jsx)(scope.ve, { className: `size-3.5` }),
                                allVisibleSelected ? `取消当前列表` : `选择当前列表`,
                              ],
                            }),
                          ],
                        }),
                        (0, scope.W.jsxs)(`span`, {
                          className: `text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                          children: [
                            `已选 `,
                            selectedLinks.length,
                            ` / 可选择 `,
                            selectableLinks.length,
                            ` · 共 `,
                            bookmarkData.links.length,
                          ],
                        }),
                      ],
                    }),
                    (0, scope.W.jsxs)(scope.w.button, {
                      whileTap: { scale: 0.98 },
                      type: `button`,
                      disabled: selectedLinks.length === 0 || importing || disabled,
                      onClick: V,
                      className: `inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-brand-500/20 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`,
                      children: [
                        (0, scope.W.jsx)(scope.B, { className: `size-4` }),
                        importing ? `导入中...` : `导入选中站点 (${selectedLinks.length})`,
                      ],
                    }),
                  ],
                }),
            ],
          }),
        ],
      });
    };
    scope.Io = function Io(loginMethod) {
      return [`form`, `github`, `oauth`, `passkey`, `manual`].includes(loginMethod);
    };
    scope.Ro = function Ro({ form: form, onChange: onChange }) {
      let loginMethod = form.loginMethod ?? `form`,
        legacyLoginMethod = (0, scope.Io)(loginMethod) ? null : loginMethod;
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
            hint: `可选。只在登录后才出现的元素（控制台导航、头像菜单等）。打开站点时用它判断是否已经登录、提交登录后用它确认成功；留空则看登录表单是否消失、是否离开登录页`,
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
                children: `所有站点共用同一套身份核验。默认读取当前用户接口和明确的个人资料字段；接口读不到时，可自动进入本站资料页。这里只补充本站的读取位置，用户 ID、完整登录名和邮箱保存在每个账号中。`,
              }),
              (0, scope.W.jsx)(scope.Q, {
                label: `身份资料页`,
                hint: `可选。填写本站显示当前用户 ID 或登录名的页面；接口字段不足时自动进入这里核对。也会识别页面导航中的「个人资料 / 个人设置」入口`,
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
                          placeholder:
                            field === `userId` ? `#profile-user-id` : `#profile-${field}`,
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
            hint: `强烈建议填。同站多账号切换时，只有调它才能清掉服务端 cookie；不填则改用重载登录页，部分站点会失败`,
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
    };
    scope.zo = function zo({
      form: form,
      advanced: advanced,
      onToggle: onToggle,
      onChange: onChange,
    }) {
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
    };
    scope.Bo = function Bo({
      form: form,
      proxies: proxies,
      onChange: onChange,
      onUrlSettled: onUrlSettled,
    }) {
      let availableProxies = proxies.filter((proxy) => proxy.nameOnly !== !0);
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
                    disabled: !0,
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
    };
    scope.Vo = function Vo({
      open: open,
      mode: mode,
      editing: editing,
      checkinTypeEditingDisabled: checkinTypeEditingDisabled = !1,
      accountSetupRequested: accountSetupRequested,
      sites: sites,
      proxies: proxies,
      onClose: onClose,
      onSubmit: onSubmit,
      onSubmitAndAddAccount: onSubmitAndAddAccount,
      onSubmitMany: onSubmitMany,
    }) {
      let [form, setForm] = (0, scope.G.useState)((0, scope.Sn)()),
        [advanced, setAdvanced] = (0, scope.G.useState)(!1),
        [saving, setSaving] = (0, scope.G.useState)(!1),
        [errorMessage, setErrorMessage] = (0, scope.G.useState)(``),
        [templateLabel, setTemplateLabel] = (0, scope.G.useState)(null),
        [probeEvidence, setProbeEvidence] = (0, scope.G.useState)(null),
        [probingSite, setProbingSite] = (0, scope.G.useState)(!1),
        lastProbedUrlRef = (0, scope.G.useRef)(``);
      (0, scope.G.useEffect)(() => {
        open &&
          (setForm(editing ? { ...editing } : (0, scope.Sn)()),
          setAdvanced(!!editing),
          setErrorMessage(``),
          setTemplateLabel(null),
          setProbeEvidence(null),
          setProbingSite(!1),
          (lastProbedUrlRef.current = ``));
      }, [open, editing]);
      let probeSite = async (loginUrl) => {
          let trimmedLoginUrl = loginUrl.trim();
          if (trimmedLoginUrl && !editing && trimmedLoginUrl !== lastProbedUrlRef.current) {
            ((lastProbedUrlRef.current = trimmedLoginUrl), setProbingSite(!0));
            try {
              let probeResponse = await (0, scope.H)({ type: `PROBE_SITE`, url: trimmedLoginUrl }),
                siteProbe = probeResponse.ok ? probeResponse.feature?.probe : void 0;
              if (!siteProbe || !siteProbe.preset) {
                setProbeEvidence(null);
                return;
              }
              (setTemplateLabel(siteProbe.templateLabel ?? null),
                setProbeEvidence(siteProbe.evidence));
              let normalizedLoginUrl = (0, scope._n)(
                trimmedLoginUrl,
                (siteProbe.templateId
                  ? scope.dn.find((siteTemplate) => siteTemplate.id === siteProbe.templateId)
                  : void 0) ?? (0, scope.vn)(trimmedLoginUrl),
              );
              setForm((previousForm) => ({
                ...previousForm,
                ...siteProbe.preset,
                name: previousForm.name,
                loginUrl: normalizedLoginUrl,
              }));
            } finally {
              setProbingSite(!1);
            }
          }
        },
        hasLoginUrl = form.loginUrl.trim().length > 0,
        updateForm = (patch) => {
          let updatedForm = { ...form, ...patch };
          if (!editing && patch.loginUrl !== void 0 && !templateLabel) {
            let siteTemplate = (0, scope.vn)(patch.loginUrl);
            if (siteTemplate) {
              let normalizedLoginUrl = (0, scope._n)(patch.loginUrl, siteTemplate);
              (setTemplateLabel(siteTemplate.label),
                setForm({
                  ...updatedForm,
                  ...siteTemplate.preset,
                  name: updatedForm.name,
                  loginUrl: normalizedLoginUrl,
                }));
              return;
            }
          }
          setForm(updatedForm);
        },
        updateCheckin = (checkinPatch) =>
          setForm({
            ...form,
            checkin: { ...(form.checkin ?? { method: `auto` }), ...checkinPatch },
          });
      async function M(addAccountAfterSave = !1) {
        if (!(!hasLoginUrl || saving || probingSite)) {
          (setSaving(!0), setErrorMessage(``));
          try {
            let siteInput = { ...form, name: form.name.trim() || (0, scope.Lt)(form.loginUrl) };
            (addAccountAfterSave && onSubmitAndAddAccount
              ? await onSubmitAndAddAccount(siteInput)
              : await onSubmit(siteInput),
              onClose());
          } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : `站点保存失败`);
          } finally {
            setSaving(!1);
          }
        }
      }
      async function N(siteInputs, options) {
        if (!(siteInputs.length === 0 || saving)) {
          (setSaving(!0), setErrorMessage(``));
          try {
            if (!onSubmitMany) throw Error(`批量书签导入不可用`);
            (await onSubmitMany(siteInputs, options), onClose());
          } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : `书签导入失败`);
          } finally {
            setSaving(!1);
          }
        }
      }
      return (0, scope.W.jsx)(scope.uo, {
        open: open,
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
                    (0, scope.W.jsx)(scope.Oo, { sites: sites, disabled: saving, onImport: N }),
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
                    (0, scope.W.jsx)(scope.Bo, {
                      form: form,
                      proxies: proxies,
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
                              `， 已自动填好本站适配设置。自动识别与学习流程回放可在下方独立选择。`,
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
                      form: form,
                      onChange: updateCheckin,
                      checkinTypeEditingDisabled: checkinTypeEditingDisabled,
                    }),
                    (0, scope.W.jsx)(scope.Ro, { form: form, onChange: updateForm }),
                    (0, scope.W.jsx)(scope.zo, {
                      form: form,
                      advanced: advanced,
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
                          onClick: () => void M(),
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
                              onClick: () => void M(),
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
                              onClick: () => void M(!0),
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
    };
    scope.Vl = function Vl({
      value: siteSortMode,
      onChange: onSiteSortChange,
      accountSortMode: accountSortMode,
      onAccountSortChange: onAccountSortChange,
    }) {
      let sortMenuId = (0, scope.G.useId)(),
        sortMenuRef = (0, scope.G.useRef)(null),
        sortButtonRef = (0, scope.G.useRef)(null),
        [sortMenuOpen, setSortMenuOpen] = (0, scope.G.useState)(!1),
        [menuRightOffset, setMenuRightOffset] = (0, scope.G.useState)(0);
      return (
        (0, scope.G.useEffect)(() => {
          if (!sortMenuOpen) return;
          let handleOutsideInteraction = (event) => {
              event.target instanceof Node &&
                !sortMenuRef.current?.contains(event.target) &&
                setSortMenuOpen(!1);
            },
            handleEscape = (event) => {
              event.key === `Escape` && (setSortMenuOpen(!1), sortButtonRef.current?.focus());
            },
            closeMenu = () => setSortMenuOpen(!1);
          return (
            document.addEventListener(`pointerdown`, handleOutsideInteraction),
            document.addEventListener(`focusin`, handleOutsideInteraction),
            document.addEventListener(`keydown`, handleEscape),
            window.addEventListener(`resize`, closeMenu),
            () => {
              (document.removeEventListener(`pointerdown`, handleOutsideInteraction),
                document.removeEventListener(`focusin`, handleOutsideInteraction),
                document.removeEventListener(`keydown`, handleEscape),
                window.removeEventListener(`resize`, closeMenu));
            }
          );
        }, [sortMenuOpen]),
        (0, scope.W.jsxs)(`div`, {
          ref: sortMenuRef,
          className: `relative shrink-0`,
          children: [
            (0, scope.W.jsx)(scope.w.button, {
              ref: sortButtonRef,
              type: `button`,
              'aria-label': `排序设置`,
              'aria-expanded': sortMenuOpen,
              'aria-controls': sortMenuOpen ? sortMenuId : void 0,
              title: `排序设置 · 站点：${scope.Bl.find((sortOption) => sortOption.value === siteSortMode)?.name ?? `已微调`}`,
              onClick: () => {
                let buttonRight = sortButtonRef.current?.getBoundingClientRect().right ?? 0;
                (setMenuRightOffset(
                  Math.min(0, buttonRight - Math.min(224, window.innerWidth - 16) - 8),
                ),
                  setSortMenuOpen((wasOpen) => !wasOpen));
              },
              whileTap: { scale: 0.94 },
              className: (0, scope.R)(
                `grid size-8 place-items-center rounded-md border shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 motion-reduce:transition-none dark:focus-visible:ring-offset-slate-950`,
                sortMenuOpen
                  ? `border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500`
                  : `border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-blue-300`,
              ),
              children: (0, scope.W.jsx)(scope.De, { className: `size-4`, 'aria-hidden': `true` }),
            }),
            sortMenuOpen &&
              (0, scope.W.jsxs)(scope.w.div, {
                id: sortMenuId,
                initial: { opacity: 0, y: -4 },
                animate: { opacity: 1, y: 0 },
                transition: { duration: 0.16 },
                style: { right: menuRightOffset },
                className: `absolute top-full z-50 mt-2 w-56 max-w-[calc(100vw-16px)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/30`,
                children: [
                  (0, scope.W.jsxs)(`div`, {
                    role: `group`,
                    'aria-label': `站点排序`,
                    children: [
                      (0, scope.W.jsx)(`p`, {
                        className: `mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300`,
                        children: `站点排序`,
                      }),
                      (0, scope.W.jsx)(`div`, {
                        className: `isolate flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950`,
                        children: scope.Bl.map((sortOption) =>
                          (0, scope.W.jsxs)(
                            scope.w.button,
                            {
                              type: `button`,
                              'aria-label': sortOption.name,
                              'aria-pressed': siteSortMode === sortOption.value,
                              title: sortOption.hint,
                              onClick: () => onSiteSortChange(sortOption.value),
                              whileTap: { scale: 0.96 },
                              className: (0, scope.R)(
                                `relative flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 motion-reduce:transition-none`,
                                siteSortMode === sortOption.value
                                  ? `text-white`
                                  : `text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100`,
                              ),
                              children: [
                                siteSortMode === sortOption.value &&
                                  (0, scope.W.jsx)(scope.w.span, {
                                    layoutId: `${sortMenuId}-selection`,
                                    className: `absolute inset-0 -z-10 rounded-md bg-blue-600 shadow-sm dark:bg-blue-500`,
                                    transition: { type: `spring`, stiffness: 430, damping: 34 },
                                    'aria-hidden': `true`,
                                  }),
                                sortOption.label,
                              ],
                            },
                            sortOption.value,
                          ),
                        ),
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400`,
                        children:
                          siteSortMode === `manual`
                            ? `当前是手动微调后的顺序（可继续用卡片箭头调整）· 选字母排序可恢复`
                            : `中文按拼音，1、2、10 按数值 · 卡片箭头可随时微调`,
                      }),
                    ],
                  }),
                  (0, scope.W.jsx)(`div`, {
                    className: `mt-3 border-t border-slate-100 pt-3 dark:border-slate-800`,
                    children: (0, scope.W.jsx)(scope.zl, {
                      value: accountSortMode,
                      onChange: onAccountSortChange,
                    }),
                  }),
                ],
              }),
          ],
        })
      );
    };
    scope.Wl = function Wl() {
      let [siteSortMode, setSiteSortMode] = (0, scope.G.useState)(scope.Pl),
        storageChangeVersionRef = (0, scope.G.useRef)(0);
      return (
        (0, scope.G.useEffect)(() => {
          let disposed = !1,
            initialChangeVersion = storageChangeVersionRef.current,
            handleStorageChange = (changes, storageArea) => {
              storageArea === `local` &&
                `siteSortMode` in changes &&
                ((storageChangeVersionRef.current += 1),
                setSiteSortMode((0, scope.Fl)(changes[scope.Hl].newValue)));
            };
          return (
            chrome.storage.onChanged.addListener(handleStorageChange),
            chrome.storage.local
              .get(scope.Hl)
              .then((storedValues) => {
                !disposed &&
                  storageChangeVersionRef.current === initialChangeVersion &&
                  setSiteSortMode((0, scope.Fl)(storedValues[scope.Hl]));
              })
              .catch(() => {}),
            () => {
              ((disposed = !0), chrome.storage.onChanged.removeListener(handleStorageChange));
            }
          );
        }, []),
        [
          siteSortMode,
          (0, scope.G.useCallback)((requestedSortMode) => {
            let nextSortMode = (0, scope.Fl)(requestedSortMode);
            ((storageChangeVersionRef.current += 1), setSiteSortMode(nextSortMode));
            let savePromise = scope.Ul.then(() =>
              chrome.storage.local.set({ [scope.Hl]: nextSortMode }),
            );
            return ((scope.Ul = savePromise.catch(() => {})), savePromise);
          }, []),
        ]
      );
    };
    scope.ql = function ql() {
      let [accountSortMode, setAccountSortMode] = (0, scope.G.useState)(scope.Qs),
        storageChangeVersionRef = (0, scope.G.useRef)(0);
      return (
        (0, scope.G.useEffect)(() => {
          let disposed = !1,
            initialChangeVersion = storageChangeVersionRef.current,
            handleStorageChange = (changes, storageArea) => {
              storageArea === `local` &&
                `accountSortMode` in changes &&
                ((storageChangeVersionRef.current += 1),
                setAccountSortMode((0, scope.$s)(changes[scope.Gl].newValue)));
            };
          return (
            chrome.storage.onChanged.addListener(handleStorageChange),
            chrome.storage.local
              .get(scope.Gl)
              .then((storedValues) => {
                !disposed &&
                  storageChangeVersionRef.current === initialChangeVersion &&
                  setAccountSortMode((0, scope.$s)(storedValues[scope.Gl]));
              })
              .catch(() => {}),
            () => {
              ((disposed = !0), chrome.storage.onChanged.removeListener(handleStorageChange));
            }
          );
        }, []),
        [
          accountSortMode,
          (0, scope.G.useCallback)((requestedSortMode) => {
            let nextSortMode = (0, scope.$s)(requestedSortMode);
            ((storageChangeVersionRef.current += 1), setAccountSortMode(nextSortMode));
            let savePromise = scope.Kl.then(() =>
              chrome.storage.local.set({ [scope.Gl]: nextSortMode }),
            );
            return ((scope.Kl = savePromise.catch(() => {})), savePromise);
          }, []),
        ]
      );
    };
    scope.Jl = function Jl({
      icon: icon,
      label: label,
      onClick: onClick,
      primary: primary,
      accent: accent,
      danger: danger,
      compact: compact,
      disabled: disabled,
    }) {
      return (0, scope.W.jsxs)(scope.w.button, {
        whileHover: { scale: disabled ? 1 : 1.04, y: disabled ? 0 : -1 },
        whileTap: { scale: disabled ? 1 : 0.97 },
        type: `button`,
        onClick: onClick,
        disabled: disabled,
        title: label,
        'aria-label': label,
        className: (0, scope.R)(
          `action-btn inline-flex h-9 items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40`,
          compact ? `w-9 justify-center px-0` : `px-3`,
          primary &&
            `action-btn-primary bg-mint-600 text-white shadow-lg shadow-mint-600/20 hover:bg-mint-700`,
          accent &&
            `action-btn-accent bg-coral-500 text-white shadow-lg shadow-coral-500/20 hover:bg-coral-600`,
          danger &&
            `action-btn-danger bg-rose-500 text-white shadow-lg shadow-rose-500/20 hover:bg-rose-600`,
          !primary &&
            !accent &&
            !danger &&
            `bg-white text-ink-800 ring-1 ring-black/5 hover:bg-sun-100 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/10`,
        ),
        children: [
          (0, scope.W.jsx)(`span`, { className: `action-btn-energy`, 'aria-hidden': `true` }),
          (0, scope.W.jsx)(`span`, {
            className: `action-btn-icon`,
            'aria-hidden': `true`,
            children: icon,
          }),
          (0, scope.W.jsx)(`span`, {
            className: (0, scope.R)(`action-label relative z-[2]`, compact && `sr-only`),
            children: label,
          }),
        ],
      });
    };
    scope.Yl = function Yl({ onAdd: onAdd, onImport: onImport }) {
      return (0, scope.W.jsxs)(scope.w.div, {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        className: `flex flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-black/10 bg-white px-4 py-10 dark:border-white/10 dark:bg-white/[0.03]`,
        children: [
          (0, scope.W.jsx)(`h3`, { className: `text-sm font-semibold`, children: `还没有站点` }),
          (0, scope.W.jsx)(`p`, {
            className: `mt-1 mb-4 text-xs text-ink-800/50 dark:text-ink-100/40`,
            children: `手动添加一个站点，或从 Chrome 书签中批量导入`,
          }),
          (0, scope.W.jsxs)(`div`, {
            className: `flex flex-wrap items-center justify-center gap-2`,
            children: [
              (0, scope.W.jsxs)(scope.w.button, {
                whileHover: { scale: 1.04 },
                whileTap: { scale: 0.97 },
                type: `button`,
                onClick: onAdd,
                className: `inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-brand-500/25`,
                children: [(0, scope.W.jsx)(scope.yt, { className: `size-4` }), `添加第一个站点`],
              }),
              (0, scope.W.jsxs)(scope.w.button, {
                whileHover: { scale: 1.04 },
                whileTap: { scale: 0.97 },
                type: `button`,
                onClick: onImport,
                className: `inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-medium text-ink-800 ring-1 ring-black/10 hover:bg-ink-50 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/10`,
                children: [(0, scope.W.jsx)(scope.Ue, { className: `size-4` }), `从书签导入`],
              }),
            ],
          }),
        ],
      });
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 0: {
        scope.Rt = [
          `.semi-modal-close`,
          `.semi-modal-footer button.semi-button-tertiary`,
          `[aria-label="close" i]`,
          `[aria-label*="关闭"]`,
          `.ant-modal-close`,
          `.ant-modal-close-x`,
          `.modal-close`,
          `button.close`,
          `.close-btn`,
          `[data-slot="dialog-close"]`,
          `[data-radix-dialog-close]`,
          `[data-radix-collection-item][aria-label*="Close" i]`,
          `[role="dialog"] > button:has(> svg)`,
          `[role="alertdialog"] > button:has(> svg)`,
          `[role="dialog"] header button:has(> svg)`,
        ];
        break;
      }
      case 1: {
        scope.zt = [
          `input[autocomplete="username"]`,
          `input[autocomplete="email"]`,
          `input[type="email"]`,
          `#username`,
          `#email`,
          `input[name="username"]`,
          `input[name="email"]`,
          `input[placeholder*="用户名"]`,
          `input[placeholder*="账号"]`,
          `input[placeholder*="邮箱"]`,
        ];
        break;
      }
      case 2: {
        scope.Bt = [
          `input[autocomplete="current-password"]`,
          `#password`,
          `input[name="password"]`,
          `input[type="password"]`,
        ];
        break;
      }
      case 3: {
        [
          `button:has(> span:only-child)`,
          `.checkin-btn`,
          `#checkin`,
          `[data-testid="checkin"]`,
        ].join(`, `);
        break;
      }
      case 4: {
        scope.Ht = {
          pointerMode: `trusted`,
          loginMethod: `github`,
          oauthButtonSelector: `text=GitHub`,
          selectors: {
            username: `#username, input[name="username"]`,
            password: `#password, input[name="password"]`,
            submit: `button[type="submit"]`,
          },
          closeModalSelectors: [`button >> text=今日关闭`, `button >> text=关闭公告`, ...scope.Rt],
          successIndicator: `div >> text=账户数据, div >> text=Account Data, a[href="/console/token"], a[href="/console/topup"]`,
          identitySource: {
            storageKey: `user`,
            storageType: `localStorage`,
            pagePath: `/console/personal`,
          },
          checkin: {
            method: `relogin`,
            url: `/console`,
            logoutApiUrl: `/api/user/logout`,
            logoutStorageKeys: [`user`, `token`, `access_token`],
            logoutMenuSelector: `.semi-navigation-footer .semi-avatar, .semi-navigation-footer .semi-dropdown`,
            logoutSelector: `text=退出`,
          },
          adapter: {
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            checkinPath: `/console`,
            checkin: { pathPatterns: [`/console*`], titleWords: [`每日签到`, `daily check-in`] },
            quotaPerUnit: 5e5,
          },
        };
        break;
      }
      case 5: {
        scope.Ut = {
          id: `agentrouter`,
          label: `Agent Router`,
          siteType: scope.V.NEW_API,
          fingerprints: {
            hostnames: [`agentrouter.org`, `ps.air-outer.com`],
            titleWords: [`agent router`, `agentrouter`],
          },
          preset: scope.Ht,
        };
        break;
      }
      case 6: {
        scope.Wt = {
          id: `kid1412`,
          label: `1412's API`,
          siteType: scope.V.NEW_API,
          fingerprints: {
            hostnames: [`napi.kid1412.qzz.io`],
            titleWords: [`1412's api`, `kid1412`],
          },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `github`,
            oauthButtonSelector: `text=GitHub`,
            selectors: {
              username: `input[name="username"]`,
              password: `input[name="password"]`,
              submit: `button[type="submit"]`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `a[href="/keys"], a[href="/wallet"]`,
            checkin: {
              method: `button`,
              url: `/profile`,
              buttonSelector: `button >> text=立即签到, button >> text=签到`,
              alreadySelector: `button >> text=已签到`,
              successText: [`签到成功`, `今天 +`],
              alreadyText: [`已签到`, `今日已签到`],
            },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/profile`,
              checkin: { pathPatterns: [`/profile*`], titleWords: [`每日签到`] },
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 7: {
        scope.Gt = {
          id: `sharedchat`,
          label: `SharedChat 权益领取`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`new.sharedchat.cc`], titleWords: [`sharedchat`, `chatai`] },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `auto`,
            selectors: {
              username: `input[placeholder*="用户名"], input[placeholder*="邮箱"]`,
              password: `input[type="password"]`,
              submit: `button.submit-btn, button >> text=用户登录`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `button.refresh-btn, button.invite-entry-button`,
            checkin: {
              method: `claim`,
              url: `/list/#/vibe-code/dashboard?activeMenu=dashboard&service=codex`,
              claimEntrySelector: `button >> text=领取 Codex 权益`,
              claimInputSelector: `textarea, .modal textarea, [role="dialog"] textarea`,
              claimSubmitSelector: `button >> text=领取`,
              claimMinLength: 10,
              claimUniqueText: !0,
              successText: [`领取成功`, `权益已领取`, `已生效`, `生效中`],
              alreadyText: [`已领取`, `今日已领取`],
            },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/list/`,
              checkin: { pathPatterns: [`/list*`], titleWords: [`权益`, `benefit`] },
            },
          },
        };
        break;
      }
      case 8: {
        scope.Kt = {
          id: `monkeycode`,
          label: `MonkeyCode`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`monkeycode-ai.com`] },
          preset: {
            selectors: {
              username: scope.zt.join(`, `),
              password: scope.Bt.join(`, `),
              submit: `button[type="submit"]`,
            },
            loginMethod: `auto`,
            closeModalSelectors: scope.Rt,
            checkin: { method: `auto`, url: `/console/tasks` },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/console/tasks`,
              checkin: { pathPatterns: [`/console/tasks*`], titleWords: [`签到`, `任务`, `task`] },
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 9: {
        scope.qt = {
          id: `futurehub`,
          label: `Future Hub`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`api.futureppo.top`] },
          preset: {
            selectors: {
              username: scope.zt.join(`, `),
              password: scope.Bt.join(`, `),
              submit: `button[type="submit"], button.semi-button-primary`,
            },
            loginMethod: `auto`,
            closeModalSelectors: scope.Rt,
            checkin: {
              method: `button`,
              url: `/console/personal`,
              buttonSelector: `button >> text=立即签到`,
              alreadySelector: `button >> text=今日已签到`,
              alreadyText: [`今日已签到`],
            },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/console/personal`,
              checkin: { pathPatterns: [`/console/personal*`], titleWords: [`每日签到`] },
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 10: {
        scope.Jt = {
          id: `anyrouter`,
          label: `AnyRouter（登录即签到）`,
          siteType: scope.V.ANYROUTER,
          fingerprints: { hostnames: [`anyrouter.top`], titleWords: [`any router`, `anyrouter`] },
          preset: {
            selectors: {
              username: scope.zt.join(`, `),
              password: scope.Bt.join(`, `),
              submit: `button[type="submit"], button.semi-button-primary`,
            },
            loginMethod: `auto`,
            closeModalSelectors: scope.Rt,
            checkin: { method: `none` },
            adapter: {
              siteType: scope.V.ANYROUTER,
              family: scope.N.NEW_API,
              checkinPath: ``,
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 11: {
        scope.Yt = {
          selectors: {
            username: `#email`,
            password: `#password`,
            submit: `button[type="submit"], .btn.btn-primary`,
          },
          loginMethod: `form`,
          tokenConfig: {
            storageKey: `auth_token`,
            headerName: `Authorization`,
            headerPrefix: `Bearer `,
            identityEndpoint: `/api/v1/auth/me`,
          },
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `button`,
            url: `/check-in`,
            buttonSelector: `button >> text=立即签到, button >> text=Check in`,
            alreadySelector: `button >> text=今日已签到, button >> text=Already checked in today`,
            successText: [`签到成功`, `Checked in — got`],
            alreadyText: [`今日已签到`, `今天已经签过了`, `Already checked in today`],
          },
          adapter: {
            siteType: scope.V.SUB2API,
            family: scope.N.SUB2API,
            checkinPath: `/check-in`,
            checkin: { pathPatterns: [`/check-in*`], titleWords: [`每日签到`, `daily check-in`] },
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 12: {
        scope.Xt = {
          id: `linxi`,
          label: `林夕`,
          siteType: scope.V.SUB2API,
          fingerprints: { hostnames: [`k40.shengqainbang.cn`], titleWords: [`林夕`] },
          preset: scope.Yt,
        };
        break;
      }
      case 13: {
        scope.Zt = {
          id: `baibei`,
          label: `百倍`,
          siteType: scope.V.SUB2API,
          fingerprints: { hostnames: [`sub.100xlabs.space`] },
          preset: scope.Yt,
        };
        break;
      }
      case 14: {
        scope.Qt = {
          selectors: {
            username: `input[type="email"], #email, input[name="email"]`,
            password: `#password, input[type="password"]`,
            submit: `button[type="submit"]`,
          },
          loginMethod: `form`,
          tokenConfig: {
            storageKey: `auth_token`,
            headerName: `Authorization`,
            headerPrefix: `Bearer `,
            identityEndpoint: `/api/v1/auth/me`,
          },
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `auto`,
            url: `/checkin`,
            buttonSelector: `button >> text=立即签到`,
            alreadySelector: `button >> text=今日已签到, button >> text=今天已签到, button >> text=已签到`,
            claimConfirmSelector: `button >> text=领取奖励`,
            successText: [`签到成功`, `领取成功`, `领取完成`],
            alreadyText: [`今日已签到`, `今天已签到`, `已签到`],
          },
          adapter: {
            siteType: scope.V.SUB2API,
            family: scope.N.SUB2API,
            checkinPath: `/checkin`,
            checkin: { pathPatterns: [`/checkin*`], titleWords: [`每日签到`, `daily check-in`] },
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 15: {
        scope.$t = {
          id: `denxio`,
          label: `登仙公益站`,
          siteType: scope.V.SUB2API,
          fingerprints: {
            hostnames: [`api.denxio.top`],
            titleWords: [`登仙公益站`, `登仙`, `denxio`],
          },
          preset: scope.Qt,
        };
        break;
      }
      case 16: {
        scope.en = {
          pointerMode: `trusted`,
          loginMethod: `form`,
          selectors: {
            username: [
              `input[name="username"]`,
              `input[name="email"]`,
              `input[autocomplete="username"]`,
              `input[autocomplete="email"]`,
              `input[type="email"]`,
              `input[type="text"]`,
            ].join(`, `),
            password: `input[name="password"], input[autocomplete="current-password"], input[type="password"]`,
            submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
          },
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `button`,
            url: `/daily_checkin`,
            buttonSelector: [
              `.daily-checkin-page-action button:not([disabled])`,
              `.daily-checkin-action button:not([disabled])`,
              `button >> text=立即签到`,
              `button >> text=签到`,
              `input[type="submit"][value*="签到"]`,
              `input[type="button"][value*="签到"]`,
            ].join(`, `),
            alreadySelector: [
              `.daily-checkin-page-action .daily-checkin-done`,
              `.daily-checkin-done`,
              `button >> text=今天已签到`,
              `button >> text=今日已签到`,
              `button >> text=已完成`,
              `input[value="今天已签到"]`,
              `input[value="今日已签到"]`,
              `input[value="已完成"]`,
            ].join(`, `),
            successText: [`签到成功`, `签到完成`, `今天已签到`, `今日已签到`, `已完成`],
            alreadyText: [`今天已签到`, `今日已签到`, `已完成`],
          },
          adapter: {
            siteType: scope.V.UNKNOWN,
            family: scope.N.UNSUPPORTED,
            checkinPath: `/daily_checkin`,
            checkin: { pathPatterns: [`/daily_checkin*`], titleWords: [`每日签到`] },
          },
        };
        break;
      }
      case 17: {
        scope.tn = {
          id: `linux-sb`,
          label: `Linux.SB`,
          siteType: scope.V.UNKNOWN,
          fingerprints: { hostnames: [`linux.sb`] },
          preset: scope.en,
        };
        break;
      }
      case 18: {
        scope.J = {
          id: `new-api-next`,
          label: `已识别 new-api 中转站（新版界面）`,
          siteType: scope.V.NEW_API,
          fingerprints: {
            hostnames: [
              `gy.leyanshi.me`,
              `kapibala.asia`,
              `nova.vcrauo.com`,
              `api.gemai.cc`,
              `seekai.cc`,
              `htai91.com`,
            ],
          },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `auto`,
            selectors: {
              username: `input[name="username"]`,
              password: `input[name="password"]`,
              submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `a[href="/keys"], a[href="/wallet"]`,
            checkin: {
              method: `button`,
              url: `/profile`,
              buttonSelector: `button >> text=立即签到, button >> text=签到`,
              alreadySelector: `button >> text=已签到`,
              successText: [`签到成功`, `今天 +`],
              alreadyText: [`已签到`, `今日已签到`],
            },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/profile`,
              checkin: { pathPatterns: [`/profile*`], titleWords: [`每日签到`] },
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 19: {
        scope.nn = scope.J.preset;
        break;
      }
      case 20: {
        scope.rn = {
          ...scope.J.preset,
          selectors: { ...scope.J.preset.selectors },
          closeModalSelectors: [...scope.J.preset.closeModalSelectors],
          oauthButtonSelector: `text=GitHub`,
          checkin: {
            ...scope.J.preset.checkin,
            entry: {
              readySelector: [
                `button >> text=立即签到`,
                `button >> text=已签到`,
                `button >> text=Check in now`,
                `button >> text=Checked in`,
              ].join(`, `),
              readyTimeoutMs: 15e3,
              fallbackToUrl: !1,
              steps: [
                {
                  selector: [
                    `button[aria-haspopup="menu"][data-testid*="avatar" i]`,
                    `header button[aria-haspopup="menu"]:has([class*="avatar" i])`,
                    `header button[aria-haspopup="menu"]:has(img)`,
                    `button[aria-haspopup="menu"]:has([class*="avatar" i])`,
                    `[role="button"][aria-haspopup="menu"]:has([class*="avatar" i])`,
                    `button[aria-haspopup="menu"]:has(img)`,
                    `button[aria-label*="account" i][aria-haspopup="menu"]`,
                    `button[aria-label*="profile" i][aria-haspopup="menu"]`,
                    `button[aria-label*="用户"][aria-haspopup="menu"]`,
                    `button[aria-label*="账号"][aria-haspopup="menu"]`,
                    `button[aria-haspopup="menu"]:has([data-slot="avatar"])`,
                    `button[aria-haspopup="menu"]:has([class*="rounded-full" i])`,
                    `button[aria-haspopup="menu"]:has([class*="user-avatar" i])`,
                    `header button[data-slot="dropdown-menu-trigger"]:has(img)`,
                    `header button[data-slot="dropdown-menu-trigger"]:has([data-slot="avatar"])`,
                    `header button[data-slot="dropdown-menu-trigger"]:has([class*="avatar" i])`,
                    `header button[data-slot="dropdown-menu-trigger"]:has([class*="rounded-full" i])`,
                    `header [data-radix-dropdown-menu-trigger]:has(img)`,
                    `header [data-radix-dropdown-menu-trigger]:has([data-slot="avatar"])`,
                    `header [data-radix-dropdown-menu-trigger]:has([class*="avatar" i])`,
                    `header [data-radix-dropdown-menu-trigger]:has([class*="rounded-full" i])`,
                  ].join(`, `),
                  waitFor: [
                    `[role="menuitem"] >> text=个人资料`,
                    `[role="menuitem"] >> text=个人中心`,
                    `[role="menuitem"] >> text=Profile`,
                    `[role="menuitem"] >> text=My profile`,
                    `a[href="/profile"]`,
                    `a[href^="/profile?"]`,
                    `a >> text=个人资料`,
                    `a >> text=个人中心`,
                    `a >> text=Profile`,
                  ].join(`, `),
                  timeoutMs: 12e3,
                },
                {
                  selector: [
                    `a[href="/profile"]`,
                    `a[href^="/profile?"]`,
                    `[role="menuitem"] >> text=个人资料`,
                    `[role="menuitem"] >> text=个人中心`,
                    `[role="menuitem"] >> text=Profile`,
                    `[role="menuitem"] >> text=My profile`,
                    `a >> text=个人资料`,
                    `a >> text=个人中心`,
                    `a >> text=Profile`,
                    `button >> text=个人资料`,
                    `button >> text=个人中心`,
                    `button >> text=Profile`,
                  ].join(`, `),
                  waitFor: [
                    `button >> text=立即签到`,
                    `button >> text=已签到`,
                    `button >> text=Check in now`,
                    `button >> text=Checked in`,
                  ].join(`, `),
                  timeoutMs: 15e3,
                  mayNavigate: !0,
                },
              ],
            },
          },
          adapter: {
            ...scope.J.preset.adapter,
            checkin: {
              ...scope.J.preset.adapter?.checkin,
              pathPatterns: [...(scope.J.preset.adapter?.checkin?.pathPatterns ?? [])],
              titleWords: [...(scope.J.preset.adapter?.checkin?.titleWords ?? [])],
            },
          },
        };
        break;
      }
      case 21: {
        scope.an = {
          id: `tabiai`,
          label: `TaBiAI`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`tabitoken.com`], titleWords: [`tabiai`, `tabitoken`] },
          preset: scope.rn,
        };
        break;
      }
      case 22: {
        scope.on = {
          pointerMode: `trusted`,
          loginMethod: `auto`,
          selectors: {
            username: `input[name="username"]`,
            password: `input[name="password"]`,
            submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
          },
          successIndicator: `a[href="/keys"], a[href="/wallet"], text=浮梦引光, a[href="/lottery"]`,
          closeModalSelectors: scope.Rt,
          checkin: { method: `workflow`, workflow: { steps: [{ type: `leilei-daily` }] } },
          adapter: {
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            checkinPath: `/lottery`,
            checkin: {
              pathPatterns: [`/lottery*`, `/profile*`],
              titleWords: [`浮梦引光`, `抽奖`, `每日签到`],
            },
            quotaPerUnit: 5e5,
          },
          authBootstrap: { endpoint: `/api/user/auth/refresh` },
        };
        break;
      }
      case 23: {
        scope.sn = {
          id: `leilei`,
          label: `一梦五千年`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`fapi.leileihog.top`] },
          preset: scope.on,
        };
        break;
      }
      case 24: {
        scope.cn = {
          selectors: {
            username: scope.zt.join(`, `),
            password: scope.Bt.join(`, `),
            submit: `button[type="submit"], button.semi-button-primary`,
          },
          pointerMode: `trusted`,
          loginMethod: `auto`,
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `button`,
            url: `/console/personal`,
            buttonSelector: `button >> text=立即签到`,
            alreadySelector: `button >> text=今日已签到, button >> text=已签到`,
            successText: [`签到成功`, `今日已签到`],
            alreadyText: [`今日已签到`, `已签到`],
          },
          adapter: {
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            checkinPath: `/console/personal`,
            checkin: { pathPatterns: [`/console/personal*`], titleWords: [`每日签到`, `试试手气`] },
            quotaPerUnit: 5e5,
          },
        };
        break;
      }
      case 25: {
        scope.ln = {
          id: `vsllm`,
          label: `VSLLM`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`vsllm.com`] },
          preset: scope.cn,
        };
        break;
      }
      case 26: {
        scope.un = {
          pointerMode: `trusted`,
          loginMethod: `form`,
          selectors: {
            username: `input[type="email"], input[name="email"], input[id="email"], input[autocomplete="email"], input[autocomplete="username"]`,
            password: `input[type="password"], input[name="password"], input[autocomplete="current-password"], #password`,
            submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
          },
          preLoginClickSelector: [
            `header a[href="/login"]`,
            `nav a[href="/login"]`,
            `a[href="/login"]`,
            `header button >> text=登录`,
            `nav button >> text=登录`,
            `header a >> text=登录`,
            `nav a >> text=登录`,
          ].join(`, `),
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `button`,
            url: `/`,
            apiUrl: `/api/user/clock_in`,
            buttonSelector: `button >> text=每日签到, a >> text=每日签到`,
            alreadySelector: `button >> text=今日已签到, button >> text=今天已签到, button >> text=已签到`,
            successText: [`签到成功`, `恭喜获取`, `恭喜获得`],
            alreadyText: [`今日已签到`, `今天已签到`, `已经签到`, `已签到`],
          },
          adapter: {
            siteType: scope.V.UNKNOWN,
            family: scope.N.UNSUPPORTED,
            checkinPath: `/`,
            checkin: { pathPatterns: [`/`], titleWords: [`每日签到`] },
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 27: {
        scope.dn = [
          scope.Ut,
          scope.Wt,
          scope.Gt,
          scope.Kt,
          scope.qt,
          scope.Jt,
          scope.Xt,
          scope.Zt,
          scope.$t,
          scope.tn,
          scope.an,
          scope.sn,
          scope.J,
          scope.ln,
          {
            id: `hvoy`,
            label: `Hvoy AI`,
            siteType: scope.V.UNKNOWN,
            fingerprints: { hostnames: [`www.hvoy.ai`] },
            preset: scope.un,
          },
          {
            id: `sub2api`,
            label: `Sub2API 系`,
            siteType: scope.V.SUB2API,
            fingerprints: {
              titleWords: [`sub2api`],
              selectors: [`#email + *, input#email`],
              endpoint: {
                path: `/api/v1/auth/me`,
                match: (response) => (0, scope.Vt)(response) && typeof response.code == `string`,
              },
            },
            preset: {
              selectors: {
                username: `#email`,
                password: `#password`,
                submit: `button[type="submit"], .btn.btn-primary`,
              },
              loginMethod: `token`,
              tokenConfig: {
                storageKey: `auth_token`,
                headerName: `Authorization`,
                headerPrefix: `Bearer `,
                identityEndpoint: `/api/v1/auth/me`,
              },
              closeModalSelectors: scope.Rt,
              checkin: { method: `auto`, url: `/check-in` },
              adapter: {
                siteType: scope.V.SUB2API,
                family: scope.N.SUB2API,
                checkinPath: `/check-in`,
                checkin: {
                  pathPatterns: [`/check-in*`],
                  titleWords: [`每日签到`, `daily check-in`],
                },
                quotaPerUnit: 1,
              },
            },
          },
          {
            id: `new-api`,
            label: `new-api / one-api 系`,
            siteType: scope.V.NEW_API,
            fingerprints: {
              titleWords: [`new-api`, `one-api`, `veloera`, `voapi`],
              selectors: [`.semi-modal-close`, `.semi-button`, `#username`],
              endpoint: {
                path: `/api/user/self`,
                match: (response) => (0, scope.Vt)(response) && response.success === !1,
              },
            },
            preset: {
              selectors: {
                username: `#username`,
                password: `#password`,
                submit: `button[type="submit"]`,
              },
              loginMethod: `auto`,
              closeModalSelectors: scope.Rt,
              successIndicator: `a[href="/console/token"], a[href="/console/topup"]`,
              checkin: { method: `auto`, url: `/console/personal`, apiUrl: `/api/user/checkin` },
              adapter: {
                siteType: scope.V.NEW_API,
                family: scope.N.NEW_API,
                checkinPath: `/console/personal`,
                checkin: {
                  pathPatterns: [`/console/personal*`],
                  titleWords: [`每日签到`, `daily check-in`],
                },
                quotaPerUnit: 5e5,
              },
            },
          },
        ];
        break;
      }
      case 28: {
        scope.pn = [];
        break;
      }
      case 29: {
        scope.Yr = `www.hvoy.ai`;
        break;
      }
      case 30: {
        scope.ti = `fapi.leileihog.top`;
        break;
      }
      case 31: {
        scope.li = new Set(
          (scope.J.fingerprints.hostnames ?? []).map((hostname) => hostname.toLowerCase()),
        );
        break;
      }
      case 32: {
        scope.Si = `button.refresh-btn, button.invite-entry-button, button.el-button--primary.el-button--large`;
        break;
      }
      case 33: {
        scope.Ci = `button.refresh-btn, button.invite-entry-button`;
        break;
      }
      case 34: {
        scope.$ = `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`;
        break;
      }
      case 35: {
        scope.fo = `w-full rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-brand-500/25 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`;
        break;
      }
      case 36: {
        scope.po = { bookmark_bar: `书签栏`, other: `其他书签`, synced: `移动设备书签` };
        break;
      }
      case 37: {
        scope.Po = [
          { value: `form`, label: `站点账号密码`, description: `填站点用户名密码并提交，最常见` },
          {
            value: `github`,
            label: `GitHub 账号密码`,
            description: `点站点 OAuth 按钮，跳到 GitHub 后自动填 GitHub 账密`,
          },
          {
            value: `oauth`,
            label: `第三方授权登录`,
            description: `在提供方页面完成授权；添加账号时选择本站检测到的具体入口`,
          },
          {
            value: `passkey`,
            label: `Passkey / 通行密钥`,
            description: `在浏览器或系统提示中确认登录`,
          },
          {
            value: `manual`,
            label: `验证码 / 页面登录`,
            description: `在站点页面完成验证码或扫码，并核验本站账号身份`,
          },
        ];
        break;
      }
      case 38: {
        scope.Fo = {
          form: `站点账号密码`,
          github: `GitHub 账号密码`,
          passkey: `Passkey 登录`,
          oauth: `其他 OAuth 授权`,
          manual: `验证码 / 页面登录`,
          token: `API 通行令牌`,
          auto: `自动检测`,
        };
        break;
      }
      case 39: {
        scope.Lo = { storageKey: ``, headerName: `Authorization`, headerPrefix: `Bearer ` };
        break;
      }
      case 40: {
        scope.Bl = [
          {
            value: `name-asc`,
            label: `A → Z`,
            name: `名称 A→Z`,
            hint: `中文按全拼与字母混排；1、2、10 按数值排列`,
          },
          {
            value: `name-desc`,
            label: `Z → A`,
            name: `名称 Z→A`,
            hint: `按名称降序；一、壹等汉字按拼音，不当数字`,
          },
        ];
        break;
      }
      case 41: {
        scope.Hl = `siteSortMode`;
        break;
      }
      case 42: {
        scope.Ul = Promise.resolve();
        break;
      }
      case 43: {
        scope.Gl = `accountSortMode`;
        break;
      }
      case 44: {
        scope.Kl = Promise.resolve();
        break;
      }
    }
  },
  storeProperties: {
    store_Li_moveSite(scope) {
      return {
        async moveSite(siteId, direction, orderedIds) {
          return (0, scope.X)(async () => {
            let savedSites = await scope.z.get(scope.M.sites, []),
              unsavedBuiltinSites = scope.pn.filter(
                (builtinSite) => !savedSites.some((savedSite) => savedSite.id === builtinSite.id),
              ),
              sites = [...savedSites, ...unsavedBuiltinSites],
              orderedSites;
            if (orderedIds?.length) {
              let orderBySiteId = new Map();
              for (let [orderIndex, orderedSiteId] of orderedIds.entries())
                orderBySiteId.has(orderedSiteId) || orderBySiteId.set(orderedSiteId, orderIndex);
              orderedSites = sites
                .map((site, siteIndex) => ({
                  site: site,
                  key: orderBySiteId.get(site.id) ?? orderedIds.length + siteIndex,
                }))
                .sort((leftEntry, rightEntry) => leftEntry.key - rightEntry.key)
                .map(({ site: site }) => site);
            } else {
              orderedSites = sites
                .map((site, siteIndex) => ({ ...site, sortOrder: site.sortOrder ?? siteIndex }))
                .sort(
                  (leftSite, rightSite) =>
                    leftSite.sortOrder - rightSite.sortOrder ||
                    leftSite.name.localeCompare(rightSite.name),
                );
              let siteIndex = orderedSites.findIndex((site) => site.id === siteId),
                targetIndex = direction === `up` ? siteIndex - 1 : siteIndex + 1;
              if (siteIndex < 0 || targetIndex < 0 || targetIndex >= orderedSites.length) return;
              [orderedSites[siteIndex], orderedSites[targetIndex]] = [
                orderedSites[targetIndex],
                orderedSites[siteIndex],
              ];
            }
            await scope.z.set(
              scope.M.sites,
              orderedSites.map((site, sortOrder) => ({ ...site, sortOrder: sortOrder })),
            );
          });
        },
      };
    },
    store_Li_addSite(scope) {
      return {
        addSite(siteInput) {
          return (0, scope.X)(async () => {
            (0, scope.or)(siteInput);
            let [savedSites, proxies] = await Promise.all([
              scope.z.get(scope.M.sites, []),
              scope.z.get(scope.M.proxies, []),
            ]);
            ((0, scope.Fi)(siteInput.proxyId, (0, scope.Ni)(proxies)),
              await scope.z.set(
                scope.M.sites,
                savedSites.concat({ ...siteInput, id: (0, scope.Ft)(`site`) }),
              ));
          });
        },
      };
    },
    store_Li_addSites(scope) {
      return {
        addSites(siteInputs, knownLoginUrls, preserveDuplicates = !1) {
          return (0, scope.X)(async () => {
            siteInputs.forEach(scope.or);
            let [savedSites, proxies] = await Promise.all([
                scope.z.get(scope.M.sites, []),
                scope.z.get(scope.M.proxies, []),
              ]),
              availableProxyIds = (0, scope.Ni)(proxies),
              existingLoginUrls = new Set(knownLoginUrls);
            savedSites.forEach((site) => existingLoginUrls.add(site.loginUrl.trim()));
            let addedSites = [];
            for (let siteInput of siteInputs) {
              let loginUrl = siteInput.loginUrl.trim();
              !loginUrl ||
                (!preserveDuplicates && existingLoginUrls.has(loginUrl)) ||
                (siteInput.proxyId && !availableProxyIds.has(siteInput.proxyId)) ||
                (existingLoginUrls.add(loginUrl),
                addedSites.push({ ...siteInput, id: (0, scope.Ft)(`site`) }));
            }
            return (
              addedSites.length &&
                (await scope.z.set(scope.M.sites, savedSites.concat(addedSites))),
              addedSites.length
            );
          });
        },
      };
    },
    store_Li_updateSite(scope) {
      return {
        updateSite(siteId, patch) {
          return (0, scope.X)(async () => {
            let [savedSites, proxies] = await Promise.all([
                scope.z.get(scope.M.sites, []),
                scope.z.get(scope.M.proxies, []),
              ]),
              builtinSite = scope.pn.find((site) => site.id === siteId),
              currentSite = savedSites.find((site) => site.id === siteId) ?? builtinSite;
            `proxyId` in patch &&
              patch.proxyId !== currentSite?.proxyId &&
              (0, scope.Fi)(patch.proxyId, (0, scope.Ni)(proxies));
            let siteFound = !1,
              updatedSites = savedSites.map((site) => {
                if (site.id !== siteId) return site;
                siteFound = !0;
                let updatedSite = { ...site, ...patch, ...(builtinSite ? { builtin: !0 } : {}) };
                return ((0, scope.or)(updatedSite), updatedSite);
              });
            if (!siteFound && builtinSite) {
              let updatedSite = { ...builtinSite, ...patch, builtin: !0 };
              ((0, scope.or)(updatedSite), updatedSites.push(updatedSite));
            }
            await scope.z.set(scope.M.sites, updatedSites);
          });
        },
      };
    },
    store_Ui_addSite(scope, setState, getState) {
      return {
        async addSite(siteInput) {
          (await (0, scope.Vi)({ action: `add-site`, input: siteInput }), await getState().load());
        },
      };
    },
    store_Ui_addSites(scope, setState, getState) {
      return {
        async addSites(siteInputs, preserveDuplicates = !1) {
          siteInputs.length !== 0 &&
            (
              await (0, scope.Vi)({
                action: `add-sites`,
                inputs: siteInputs,
                preserveDuplicates: preserveDuplicates,
              })
            ).added &&
            (await getState().load());
        },
      };
    },
    store_Ui_updateSite(scope, setState, getState) {
      return {
        async updateSite(siteId, patch) {
          (await (0, scope.Vi)({ action: `update-site`, siteId: siteId, patch: patch }),
            await getState().load());
        },
      };
    },
    store_Ui_moveSite(scope, setState, getState) {
      return {
        async moveSite(siteId, direction, orderedIds) {
          (await (0, scope.Vi)({
            action: `move-site`,
            siteId: siteId,
            direction: direction,
            orderedIds: orderedIds,
          }),
            await getState().load());
        },
      };
    },
    store_Ui_removeSite(scope, setState, getState) {
      return {
        async removeSite(siteId) {
          await getState().removeMany([siteId], []);
        },
      };
    },
  },
});

export function saveSiteConfiguration(input, siteId) {
  const actions = appRuntime.scope.Ui.getState();
  return siteId ? actions.updateSite(siteId, input) : actions.addSite(input);
}
export function importSiteBatch(inputs, preserveDuplicates = false) {
  return appRuntime.scope.Ui.getState().addSites(inputs, preserveDuplicates);
}
