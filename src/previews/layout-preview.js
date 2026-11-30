import { A as e, O as t, j as n, k as r } from '../vendor/react-dom-and-shared-icons.js';
import { i, n as a, r as o, t as s } from '../shared/ui-components.js';
var c = r(),
  l = n(e(), 1),
  u = t(),
  d = [],
  f = [],
  p = new Map(),
  m = new Map(),
  h = (e) => `pending`,
  g = (e) => m.get(e),
  _ = (e) => ({ quota: e, usedQuota: 0, at: Date.now(), symbol: `$` });
(p.set(`demo-1`, _(16092350)), p.set(`demo-2`, _(2660500)));
var v = (e) => p.get(e),
  y = { version: `0.2.2-preview`, running: 1, attention: 1, total: 9, done: 6 };
function LayoutPreviewApp() {
  let [e, t] = (0, l.useState)(`accounts`),
    [n, r] = (0, l.useState)(``),
    [c, p] = (0, l.useState)([]),
    [m, _] = (0, l.useState)(f);
  return (0, u.jsxs)(o, {
    view: e,
    onViewChange: (e) => t(e),
    search: n,
    onSearchChange: r,
    status: y,
    children: [
      e === `accounts` &&
        (0, u.jsx)(s, {
          sites: d,
          accounts: f,
          statusOf: h,
          balanceOf: v,
          onRunAccount: () => {},
          onRefreshBalance: () => {},
          onToast: () => {},
        }),
      e === `network` &&
        (0, u.jsx)(i, {
          proxies: c,
          accounts: m,
          sites: d,
          onAddMany: async (e) => (
            p((t) => t.concat(e.map((e) => ({ ...e, id: crypto.randomUUID() })))),
            { added: e.length, skipped: 0, upgraded: 0 }
          ),
          onSyncClash: async (e) => (
            p(e.map((e) => ({ ...e, id: crypto.randomUUID() }))),
            { added: e.length, skipped: 0, upgraded: 0, removed: 0, keptInUse: 0 }
          ),
          onRemove: async (e) => p((t) => t.filter((t) => t.id !== e)),
          onAssign: async (e) => {
            let t = new Map(e.map((e) => [e.accountId, e]));
            return (
              _((e) =>
                e.map((e) => {
                  let n = t.get(e.id);
                  return n
                    ? { ...e, proxyMode: `pool`, proxyId: n.proxyId, proxyPinned: n.pinned }
                    : e;
                }),
              ),
              e.length
            );
          },
          onSetAccountProxy: async (e, t) =>
            _((n) => n.map((n) => (n.id === e ? { ...n, ...t } : n))),
        }),
      e === `records` && (0, u.jsx)(a, { sites: d, accounts: f, resultOf: g, statusOf: h }),
      e === `overview` &&
        (0, u.jsx)(`div`, {
          className: `text-sm text-ink-800/60`,
          children: `总览演示位（真实数据在扩展页）`,
        }),
    ],
  });
}
var x = globalThis,
  S = x.__shellPreviewRoot ?? (0, c.createRoot)(document.getElementById(`root`));
((x.__shellPreviewRoot = S), S.render((0, u.jsx)(LayoutPreviewApp, {})));
