import { checkinRules } from '../../../output/rust/checkin-rules.js';

export function resolveSiteLogout(site) {
  const settings = {
    ...site.checkin,
    logoutApiUrl: site.checkin?.logoutApiUrl || site.logoutApiUrl,
  };
  const method = ['api', 'button', 'browser'][
    checkinRules().site_logout_method(!!settings.logoutApiUrl, !!settings.logoutSelector)
  ];
  return { method, settings };
}

const agentRouter = {
  id: `agentrouter`,
  label: `Agent Router`,
  siteType: `new-api`,
  loginPath: `/login`,
  fingerprints: {
    hostnames: [`agentrouter.org`, `ps.air-outer.com`],
    titleWords: [`agent router`, `agentrouter`],
  },
};

const anyRouter = {
  id: `anyrouter`,
  label: `AnyRouter`,
  siteType: `anyrouter`,
  loginPath: `/sign-in`,
  fingerprints: { hostnames: [`anyrouter.top`], titleWords: [`any router`, `anyrouter`] },
};

const routerLoginUrls = new Map();
for (const router of [agentRouter, anyRouter]) {
  for (const host of router.fingerprints.hostnames) {
    const loginUrl = new URL(router.loginPath, `https://${host}`);
    for (const root of [host, `${host}/`, loginUrl.origin, `${loginUrl.origin}/`])
      routerLoginUrls.set(root, loginUrl.href);
  }
}

const agentRouterModalSelectors = [`button >> text=今日关闭`, `button >> text=关闭公告`];

export function createRouterTemplates({ closeModalSelectors, username, password }) {
  return {
    agentRouter: {
      ...agentRouter,
      preset: {
        pointerMode: `trusted`,
        loginMethod: `github`,
        oauthButtonSelector: `text=GitHub`,
        selectors: {
          username: `#username, input[name="username"]`,
          password: `#password, input[name="password"]`,
          submit: `button[type="submit"]`,
        },
        closeModalSelectors: [...agentRouterModalSelectors, ...closeModalSelectors],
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
          siteType: agentRouter.siteType,
          family: `new-api`,
          checkinPath: `/console`,
          checkin: { pathPatterns: [`/console*`], titleWords: [`每日签到`, `daily check-in`] },
          quotaPerUnit: 5e5,
        },
      },
    },
    anyRouter: {
      ...anyRouter,
      preset: {
        selectors: {
          username: username.join(`, `),
          password: password.join(`, `),
          submit: `button[type="submit"], button.semi-button-primary`,
        },
        loginMethod: `auto`,
        closeModalSelectors,
        adapter: {
          siteType: anyRouter.siteType,
          family: `new-api`,
          quotaPerUnit: 5e5,
        },
      },
    },
  };
}

export function newSiteLoginUrl(loginUrl) {
  return routerLoginUrls.get(loginUrl.trim().toLowerCase()) ?? loginUrl;
}

export function isRouterHostname(hostname) {
  return routerLoginUrls.has(hostname);
}

export function siteTemplateForAddress(address, templates) {
  let hostname;
  try {
    hostname = new URL(newSiteLoginUrl(address)).hostname;
  } catch {
    return null;
  }
  const template = templates.find((candidate) =>
    candidate.fingerprints.hostnames?.some((host) => host.toLowerCase() === hostname),
  );
  return { hostname, template };
}

export function clearSiteAdapterCheckin(site) {
  if (!site.adapter) return site;
  const adapter = { ...site.adapter };
  delete adapter.checkinPath;
  delete adapter.checkin;
  return { ...site, adapter };
}

export function newSiteWithDefaults(input, routers) {
  const loginUrl = newSiteLoginUrl(input.loginUrl);
  const match = siteTemplateForAddress(loginUrl, Object.values(routers));
  const site = {
    checkin: { method: `auto` },
    ...match?.template?.preset,
    ...input,
    loginUrl,
  };
  return site.checkinConfigured === true ? clearSiteAdapterCheckin(site) : site;
}

export function siteLoginPatch(patch) {
  return `loginUrl` in patch ? { ...patch, loginUrl: newSiteLoginUrl(patch.loginUrl) } : patch;
}

export function importLoginUrls(knownLoginUrls = [], savedSites) {
  const urls = new Set(Array.from(knownLoginUrls, (url) => newSiteLoginUrl(url).trim()));
  for (const site of savedSites) urls.add(newSiteLoginUrl(site.loginUrl).trim());
  return urls;
}

function migrateAgentRouter(site, preset) {
  const identitySource = { ...(site.identitySource ?? preset.identitySource) };
  if (
    identitySource.endpoint === `/api/user/self` &&
    identitySource.storageKey === `user` &&
    identitySource.storageType === `localStorage` &&
    identitySource.pagePath === `/console/personal` &&
    Object.keys(identitySource).every((key) =>
      [`endpoint`, `storageKey`, `storageType`, `pagePath`].includes(key),
    )
  )
    delete identitySource.endpoint;
  const useDefaultIndicator =
    !site.successIndicator ||
    site.successIndicator === `a[href="/console/token"], a[href="/console/topup"]`;
  const updated = {
    ...site,
    loginUrl: newSiteLoginUrl(site.loginUrl),
    pointerMode: site.pointerMode ?? preset.pointerMode,
    successIndicator: useDefaultIndicator ? preset.successIndicator : site.successIndicator,
    identitySource,
    closeModalSelectors: [
      ...new Set([...agentRouterModalSelectors, ...(site.closeModalSelectors ?? [])]),
    ],
  };
  if (site.checkinConfigured !== true && site.checkin?.method === `relogin`)
    updated.checkin = {
      ...preset.checkin,
      ...site.checkin,
      logoutStorageKeys: [
        ...new Set([
          ...(site.checkin.logoutStorageKeys ?? []),
          ...preset.checkin.logoutStorageKeys,
        ]),
      ],
    };
  return updated;
}

function usesLegacyCheckinDefaults(checkin) {
  return (
    !checkin ||
    ((checkin.method === `auto` || checkin.method === `none`) &&
      (!checkin.url || checkin.url === `/console/personal`) &&
      (!checkin.apiUrl || checkin.apiUrl === `/api/user/checkin`) &&
      Object.keys(checkin).every((key) => [`method`, `url`, `apiUrl`].includes(key)))
  );
}

export function migrateLegacyCheckin(site, hostname, routers) {
  if (agentRouter.fingerprints.hostnames.includes(hostname))
    return migrateAgentRouter(site, routers.agentRouter.preset);
  if (anyRouter.fingerprints.hostnames.includes(hostname)) {
    const loginUrl = newSiteLoginUrl(site.loginUrl);
    if (!usesLegacyCheckinDefaults(site.checkin)) return { ...site, loginUrl };
    const preset = routers.anyRouter.preset;
    return {
      ...site,
      loginUrl,
      loginMethod: site.loginMethod || preset.loginMethod,
      adapter: {
        ...site.adapter,
        ...preset.adapter,
        quotaPerUnit: site.adapter?.quotaPerUnit ?? preset.adapter.quotaPerUnit,
      },
    };
  }
  if (!usesLegacyCheckinDefaults(site.checkin)) return site;
  if (hostname === `api.futureppo.top`)
    return {
      ...site,
      loginUrl: `https://api.futureppo.top/login`,
      loginMethod: site.loginMethod || `auto`,
      adapter: {
        ...site.adapter,
        siteType: `new-api`,
        family: `new-api`,
        quotaPerUnit: 5e5,
      },
    };
  return site;
}
