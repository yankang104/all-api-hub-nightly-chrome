export function formatSiteFlowUrl(site, value, fallback, includeOrigin = false) {
  if (typeof value != `string` || !value.trim()) return fallback;
  try {
    const siteUrl = new URL(site.loginUrl);
    const targetUrl = new URL(value, siteUrl);
    const hashPath = targetUrl.hash.split('?')[0];
    const safeHash = hashPath.includes('=') ? '' : hashPath;
    const safePath = `${targetUrl.pathname || `/`}${safeHash}`;
    return !includeOrigin && targetUrl.origin === siteUrl.origin
      ? safePath
      : `${targetUrl.origin}${safePath}`;
  } catch {
    return fallback;
  }
}

export function readSavedWorkflowPaths(site) {
  const checkin = site.checkin;
  const workflow = checkin?.workflow;
  const profile = site.identitySource?.pagePath || workflow?.identityPath;
  const checkinPage =
    checkin?.method === 'workflow'
      ? (workflow?.checkinPath ?? workflow?.route?.at(-1))
      : checkin?.url;
  return { profile, checkin: checkinPage };
}

export function readSavedWorkflowPages(site) {
  const paths = readSavedWorkflowPaths(site);
  return {
    profile: formatSiteFlowUrl(site, paths.profile, undefined, true),
    checkin: formatSiteFlowUrl(site, paths.checkin, undefined, true),
  };
}
