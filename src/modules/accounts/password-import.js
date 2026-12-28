function parsePasswordCsv(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) throw Error(`CSV 中没有可导入的密码记录`);
  const [header] = rows;
  const columnNames = header.map((column, index) =>
      (index === 0 ? column.replace(/^\uFEFF/, ``) : column).trim().toLowerCase(),
    ),
    requiredColumns = [`name`, `url`, `username`, `password`],
    columnIndex = Object.fromEntries(
      requiredColumns.map((column) => [column, columnNames.indexOf(column)]),
    ),
    missingColumns = requiredColumns.filter((column) => columnIndex[column] < 0);
  if (missingColumns.length > 0)
    throw Error(`不是 Chrome 密码 CSV，缺少列：${missingColumns.join(`, `)}`);
  return rows
    .slice(1)
    .filter((row) => row.some((field) => field.trim().length > 0))
    .map((row, index) => {
      const url = row[columnIndex.url]?.trim() ?? ``;
      return {
        id: `password-${index + 1}`,
        name: row[columnIndex.name]?.trim() ?? ``,
        url,
        username: row[columnIndex.username]?.trim() ?? ``,
        password: row[columnIndex.password] ?? ``,
        host: normalizeLoginHost(url),
      };
    });
}

function matchImportedAccounts(credentials, sites, accounts) {
  const siteIdsByHost = new Map();
  for (const site of sites) {
    const host = normalizeLoginHost(site.loginUrl);
    if (!host) continue;
    if (!siteIdsByHost.has(host)) siteIdsByHost.set(host, []);
    siteIdsByHost.get(host).push(site.id);
  }
  const existingKeys = new Set(
    accounts.map((account) => accountKey(account.siteId, account.username)),
  );
  const importedKeys = new Set();
  return credentials.map((credential) => {
    if (!credential.host || !credential.username || !credential.password)
      return { credential, kind: 'invalid', candidateSiteIds: [] };
    const candidateSiteIds = [...(siteIdsByHost.get(credential.host) ?? [])];
    if (!candidateSiteIds.length) return { credential, kind: 'unmatched', candidateSiteIds };
    if (candidateSiteIds.length > 1) return { credential, kind: 'ambiguous', candidateSiteIds };
    const [siteId] = candidateSiteIds;
    const key = accountKey(siteId, credential.username);
    const match = { credential, siteId, candidateSiteIds };
    if (existingKeys.has(key)) return { ...match, kind: 'existing' };
    if (importedKeys.has(key)) return { ...match, kind: 'duplicate' };
    importedKeys.add(key);
    return { ...match, kind: 'matched' };
  });
}

function accountKey(siteId, username) {
  return `${siteId}\u0000${username.trim().toLowerCase()}`;
}

function normalizeLoginHost(loginUrl) {
  try {
    let url = new URL(loginUrl);
    if (url.protocol !== `http:` && url.protocol !== `https:`) return ``;
    let host = url.hostname.toLowerCase().replace(/\.$/, ``);
    return host.startsWith(`www.`) ? host.slice(4) : host;
  } catch {
    return ``;
  }
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < csvText.length; index += 1) {
    const character = csvText[index];
    if (quoted) {
      if (character !== '"') field += character;
      else if (csvText[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
      continue;
    }
    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (character === '\r' && csvText[index + 1] === '\n') index += 1;
    } else field += character;
  }
  if (quoted) throw Error('CSV 中存在未闭合的引号');
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function isExistingAccount(match, existingKeys) {
  return !!match.siteId && existingKeys.has(accountKey(match.siteId, match.credential.username));
}

export function registerPasswordImport(scope) {
  function PasswordImportDialog({ open, sites, accounts, onClose, onImport }) {
    let fileInputRef = (0, scope.G.useRef)(null),
      [matches, setMatches] = (0, scope.G.useState)([]),
      [selectedIds, setSelectedIds] = (0, scope.G.useState)(new Set()),
      [fileName, setFileName] = (0, scope.G.useState)(``),
      [search, setSearch] = (0, scope.G.useState)(``),
      [filter, setFilter] = (0, scope.G.useState)(`all`),
      [errorMessage, setErrorMessage] = (0, scope.G.useState)(``),
      [importing, setImporting] = (0, scope.G.useState)(false);
    (0, scope.G.useEffect)(() => {
      (setMatches([]),
        setSelectedIds(new Set()),
        setFileName(``),
        setSearch(``),
        setFilter(`all`),
        setErrorMessage(``));
    }, [open]);
    let existingKeys = (0, scope.G.useMemo)(
        () => new Set(accounts.map((account) => accountKey(account.siteId, account.username))),
        [accounts],
      ),
      matchCounts = (0, scope.G.useMemo)(() => {
        let totals = new Map();
        for (let match of matches) {
          if (!match.siteId || !match.credential.username) continue;
          let key = accountKey(match.siteId, match.credential.username);
          totals.set(key, (totals.get(key) ?? 0) + 1);
        }
        return totals;
      }, [matches]),
      counts = (0, scope.G.useMemo)(() => {
        let matched = 0,
          unmatched = 0,
          existing = 0,
          invalid = 0;
        for (let match of matches)
          match.kind === `invalid`
            ? (invalid += 1)
            : match.siteId && existingKeys.has(accountKey(match.siteId, match.credential.username))
              ? (existing += 1)
              : match.siteId
                ? (matched += 1)
                : (unmatched += 1);
        return {
          all: matches.length,
          matched,
          unmatched,
          existing,
          invalid,
        };
      }, [existingKeys, matches]),
      visibleMatches = (0, scope.G.useMemo)(() => {
        let query = search.trim().toLocaleLowerCase();
        return matches.filter((match) => {
          let status = isExistingAccount(match, existingKeys)
            ? `existing`
            : match.siteId
              ? `matched`
              : `unmatched`;
          if (filter !== `all` && status !== filter) return false;
          if (!query) return true;
          let siteName = sites.find((site) => site.id === match.siteId)?.name ?? ``;
          return [
            match.credential.host,
            match.credential.username,
            match.credential.name,
            siteName,
          ].some((text) => text.toLocaleLowerCase().includes(query));
        });
      }, [existingKeys, filter, matches, search, sites]);
    async function readPasswordFile(file) {
      if (file) {
        setErrorMessage(``);
        try {
          let importedMatches = matchImportedAccounts(
            parsePasswordCsv(await file.text()),
            sites,
            accounts,
          );
          (setMatches(importedMatches),
            setSelectedIds(
              new Set(
                importedMatches
                  .filter((match) => match.kind === `matched`)
                  .map((match) => match.credential.id),
              ),
            ),
            setFileName(file.name),
            setFilter(`all`),
            setSearch(``));
        } catch (error) {
          (setMatches([]),
            setSelectedIds(new Set()),
            setFileName(file.name),
            setErrorMessage(error instanceof Error ? error.message : `无法读取 Chrome 密码 CSV`));
        }
      }
    }
    function selectSite(credentialId, siteId) {
      let match = matches.find((candidate) => candidate.credential.id === credentialId);
      if (!match) return;
      let kind = siteId
        ? existingKeys.has(accountKey(siteId, match.credential.username))
          ? `existing`
          : `manual`
        : match.candidateSiteIds.length > 1
          ? `ambiguous`
          : `unmatched`;
      (setMatches((previous) =>
        previous.map((candidate) =>
          candidate.credential.id === credentialId
            ? { ...candidate, siteId: siteId || void 0, kind }
            : candidate,
        ),
      ),
        setSelectedIds((previous) => {
          let next = new Set(previous);
          if ((next.delete(credentialId), siteId && kind !== `existing`)) {
            let key = accountKey(siteId, match.credential.username);
            for (let candidate of matches)
              candidate.siteId &&
                accountKey(candidate.siteId, candidate.credential.username) === key &&
                next.delete(candidate.credential.id);
            next.add(credentialId);
          }
          return next;
        }));
    }
    function toggleMatch(match) {
      match.siteId &&
        match.kind !== `invalid` &&
        !isExistingAccount(match, existingKeys) &&
        setSelectedIds((previous) => {
          let next = new Set(previous);
          if (next.has(match.credential.id)) return (next.delete(match.credential.id), next);
          let key = accountKey(match.siteId, match.credential.username);
          for (let candidate of matches)
            candidate.siteId &&
              accountKey(candidate.siteId, candidate.credential.username) === key &&
              next.delete(candidate.credential.id);
          return (next.add(match.credential.id), next);
        });
    }
    async function importSelectedAccounts() {
      if (selectedIds.size === 0 || importing) return;
      let selectedAccounts = matches.flatMap((match) =>
        !selectedIds.has(match.credential.id) ||
        !match.siteId ||
        isExistingAccount(match, existingKeys)
          ? []
          : [
              {
                siteId: match.siteId,
                username: match.credential.username.trim(),
                password: match.credential.password,
              },
            ],
      );
      if (selectedAccounts.length !== 0) {
        setImporting(true);
        try {
          (await onImport(selectedAccounts), onClose());
        } finally {
          setImporting(false);
        }
      }
    }
    return (0, scope.W.jsxs)(scope.uo, {
      open,
      title: `匹配导入账号`,
      onClose: () => !importing && onClose(),
      wide: true,
      children: [
        (0, scope.W.jsx)(`input`, {
          ref: fileInputRef,
          type: `file`,
          accept: `.csv,text/csv`,
          className: `hidden`,
          onChange: (event) => {
            (readPasswordFile(event.target.files?.[0]), (event.target.value = ``));
          },
        }),
        matches.length === 0
          ? (0, scope.W.jsxs)(`div`, {
              className: `space-y-3`,
              children: [
                (0, scope.W.jsxs)(`button`, {
                  type: `button`,
                  onClick: () => fileInputRef.current?.click(),
                  className: `flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-black/10 py-12 text-center transition-colors hover:border-brand-500/40 hover:bg-brand-500/[0.03] dark:border-white/10 dark:hover:bg-brand-500/[0.06]`,
                  children: [
                    (0, scope.W.jsx)(`span`, {
                      className: `mb-3 flex size-12 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400`,
                      children: (0, scope.W.jsx)(scope.Fe, { className: `size-5` }),
                    }),
                    (0, scope.W.jsx)(`span`, {
                      className: `text-sm font-semibold text-ink-900 dark:text-white`,
                      children: `选择 Chrome 密码 CSV`,
                    }),
                    (0, scope.W.jsx)(`span`, {
                      className: `mt-1 text-[11px] text-ink-800/40 dark:text-ink-100/35`,
                      children: `仅自动勾选域名唯一匹配的账号`,
                    }),
                  ],
                }),
                errorMessage &&
                  (0, scope.W.jsx)(`p`, {
                    className: `rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300`,
                    children: errorMessage,
                  }),
              ],
            })
          : (0, scope.W.jsxs)(`div`, {
              className: `space-y-3`,
              children: [
                (0, scope.W.jsxs)(`div`, {
                  className: `flex flex-wrap items-center gap-2`,
                  children: [
                    (0, scope.W.jsx)(`span`, {
                      className: `flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400`,
                      children: (0, scope.W.jsx)(scope.Fe, { className: `size-4` }),
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `min-w-[160px] flex-1`,
                      children: [
                        (0, scope.W.jsx)(`p`, {
                          className: `truncate text-xs font-semibold text-ink-900 dark:text-white`,
                          children: fileName,
                        }),
                        (0, scope.W.jsxs)(`p`, {
                          className: `text-[10px] text-ink-800/40 dark:text-ink-100/35`,
                          children: [`共 `, counts.all, ` 条记录`],
                        }),
                      ],
                    }),
                    (0, scope.W.jsxs)(`button`, {
                      type: `button`,
                      disabled: importing,
                      onClick: () => fileInputRef.current?.click(),
                      className: `inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium text-brand-600 ring-1 ring-brand-500/20 hover:bg-brand-500/10 disabled:opacity-40 dark:text-brand-400`,
                      children: [(0, scope.W.jsx)(scope.B, { className: `size-3.5` }), `更换文件`],
                    }),
                  ],
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `grid grid-cols-2 gap-2 sm:grid-cols-4`,
                  children: [
                    (0, scope.W.jsx)(ImportCount, {
                      label: `已匹配`,
                      value: counts.matched,
                      tone: `emerald`,
                    }),
                    (0, scope.W.jsx)(ImportCount, {
                      label: `待匹配`,
                      value: counts.unmatched,
                      tone: `amber`,
                    }),
                    (0, scope.W.jsx)(ImportCount, {
                      label: `已存在`,
                      value: counts.existing,
                      tone: `ink`,
                    }),
                    (0, scope.W.jsx)(ImportCount, {
                      label: `无效`,
                      value: counts.invalid,
                      tone: `rose`,
                    }),
                  ],
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `flex flex-wrap items-center gap-2`,
                  children: [
                    (0, scope.W.jsxs)(`div`, {
                      className: `relative min-w-[180px] flex-1`,
                      children: [
                        (0, scope.W.jsx)(scope.l, {
                          className: `pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-800/30 dark:text-ink-100/25`,
                        }),
                        (0, scope.W.jsx)(`input`, {
                          value: search,
                          onChange: (event) => setSearch(event.target.value),
                          placeholder: `搜索域名、用户名或站点`,
                          className: `h-9 w-full rounded-lg bg-ink-50 pl-8 pr-3 text-xs outline-none ring-1 ring-black/5 focus:ring-2 focus:ring-brand-500/40 dark:bg-ink-950/50 dark:ring-white/10`,
                        }),
                      ],
                    }),
                    (0, scope.W.jsx)(`div`, {
                      className: `flex rounded-lg bg-ink-50 p-1 ring-1 ring-black/5 dark:bg-ink-950/50 dark:ring-white/10`,
                      children: [
                        [`all`, `全部`],
                        [`matched`, `已匹配`],
                        [`unmatched`, `待匹配`],
                        [`existing`, `已存在`],
                      ].map(([value, label]) =>
                        (0, scope.W.jsx)(
                          `button`,
                          {
                            type: `button`,
                            onClick: () => setFilter(value),
                            className: (0, scope.R)(
                              `h-7 rounded-md px-2 text-[10px] font-medium transition-colors`,
                              filter === value
                                ? `bg-white text-ink-900 shadow-sm dark:bg-ink-800 dark:text-white`
                                : `text-ink-800/45 hover:text-ink-900 dark:text-ink-100/40 dark:hover:text-white`,
                            ),
                            children: label,
                          },
                          value,
                        ),
                      ),
                    }),
                  ],
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `max-h-[360px] overflow-y-auto rounded-lg ring-1 ring-black/5 dark:ring-white/10`,
                  children: [
                    visibleMatches.map((match) => {
                      let existing = isExistingAccount(match, existingKeys),
                        duplicate = match.siteId
                          ? (matchCounts.get(accountKey(match.siteId, match.credential.username)) ??
                              0) > 1
                          : false,
                        selected = selectedIds.has(match.credential.id),
                        selectable = !!match.siteId && match.kind !== `invalid` && !existing,
                        sortedSites = [...sites].sort(
                          (left, right) =>
                            Number(match.candidateSiteIds.includes(right.id)) -
                            Number(match.candidateSiteIds.includes(left.id)),
                        );
                      return (0, scope.W.jsxs)(
                        `div`,
                        {
                          className: (0, scope.R)(
                            `flex flex-wrap items-center gap-2 border-b border-black/5 px-3 py-2.5 last:border-b-0 dark:border-white/5`,
                            selected && `bg-emerald-500/[0.045] dark:bg-emerald-500/[0.06]`,
                          ),
                          children: [
                            (0, scope.W.jsx)(`button`, {
                              type: `button`,
                              disabled: !selectable,
                              onClick: () => toggleMatch(match),
                              'aria-label': `${selected ? `取消选择` : `选择`}账号 ${match.credential.username || match.credential.host}`,
                              className: (0, scope.R)(
                                `flex size-5 shrink-0 items-center justify-center rounded border transition-colors`,
                                selected
                                  ? `border-emerald-500 bg-emerald-500 text-white`
                                  : `border-black/15 text-transparent dark:border-white/20`,
                                !selectable && `cursor-not-allowed opacity-35`,
                              ),
                              children: selected
                                ? (0, scope.W.jsx)(scope.o, { className: `size-3.5 stroke-[3]` })
                                : (0, scope.W.jsx)(scope.ve, { className: `size-3.5` }),
                            }),
                            (0, scope.W.jsx)(`span`, {
                              className: `flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink-800/35 ring-1 ring-black/5 dark:bg-white/5 dark:text-ink-100/35 dark:ring-white/10`,
                              children: (0, scope.W.jsx)(scope.Ge, { className: `size-3.5` }),
                            }),
                            (0, scope.W.jsxs)(`div`, {
                              className: `min-w-[130px] flex-1`,
                              children: [
                                (0, scope.W.jsx)(`p`, {
                                  className: `truncate text-xs font-medium text-ink-900 dark:text-white`,
                                  children: match.credential.username || `缺少用户名`,
                                }),
                                (0, scope.W.jsx)(`p`, {
                                  className: `truncate text-[10px] text-ink-800/40 dark:text-ink-100/35`,
                                  children:
                                    match.credential.host || match.credential.url || `无效地址`,
                                }),
                              ],
                            }),
                            (0, scope.W.jsxs)(`select`, {
                              'aria-label': `匹配站点 ${match.credential.username || match.credential.host}`,
                              value: match.siteId ?? ``,
                              disabled: match.kind === `invalid` || importing,
                              onChange: (event) =>
                                selectSite(match.credential.id, event.target.value),
                              className: `h-8 w-full rounded-lg bg-ink-50 px-2 text-[11px] text-ink-900 outline-none ring-1 ring-black/5 focus:ring-2 focus:ring-brand-500/40 disabled:opacity-40 dark:bg-ink-950/50 dark:text-white dark:ring-white/10 sm:w-44`,
                              children: [
                                (0, scope.W.jsx)(`option`, { value: ``, children: `未匹配站点` }),
                                sortedSites.map((site) =>
                                  (0, scope.W.jsx)(
                                    `option`,
                                    { value: site.id, children: site.name },
                                    site.id,
                                  ),
                                ),
                              ],
                            }),
                            (0, scope.W.jsx)(ImportStatus, {
                              match,
                              existing,
                              duplicate,
                            }),
                          ],
                        },
                        match.credential.id,
                      );
                    }),
                    visibleMatches.length === 0 &&
                      (0, scope.W.jsx)(`div`, {
                        className: `py-10 text-center text-xs text-ink-800/40 dark:text-ink-100/35`,
                        children: `没有符合当前条件的记录`,
                      }),
                  ],
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `flex flex-wrap items-center justify-between gap-2`,
                  children: [
                    (0, scope.W.jsxs)(`span`, {
                      className: `text-xs text-ink-800/50 dark:text-ink-100/40`,
                      children: [`已选择 `, selectedIds.size, ` 个账号`],
                    }),
                    (0, scope.W.jsxs)(scope.w.button, {
                      whileTap: { scale: selectedIds.size ? 0.98 : 1 },
                      type: `button`,
                      disabled: selectedIds.size === 0 || importing,
                      onClick: () => void importSelectedAccounts(),
                      className: `inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-500 px-4 text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`,
                      children: [
                        importing
                          ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                          : (0, scope.W.jsx)(scope.Fe, { className: `size-4` }),
                        importing ? `导入中` : `导入匹配账号 (${selectedIds.size})`,
                      ],
                    }),
                  ],
                }),
              ],
            }),
      ],
    });
  }

  function ImportCount({ label, value, tone }) {
    return (0, scope.W.jsxs)(`div`, {
      className: (0, scope.R)(
        `flex items-center justify-between rounded-lg px-3 py-2`,
        {
          emerald: `bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`,
          amber: `bg-amber-500/10 text-amber-700 dark:text-amber-300`,
          ink: `bg-black/5 text-ink-800/60 dark:bg-white/10 dark:text-ink-100/55`,
          rose: `bg-rose-500/10 text-rose-700 dark:text-rose-300`,
        }[tone],
      ),
      children: [
        (0, scope.W.jsx)(`span`, { className: `text-[10px] font-medium`, children: label }),
        (0, scope.W.jsx)(`span`, { className: `text-sm font-bold tabular-nums`, children: value }),
      ],
    });
  }

  function ImportStatus({ match, existing, duplicate }) {
    return match.kind === `invalid`
      ? (0, scope.W.jsx)(ImportBadge, {
          label: `无效`,
          className: `bg-rose-500/10 text-rose-700 dark:text-rose-300`,
        })
      : existing
        ? (0, scope.W.jsx)(ImportBadge, {
            label: `已存在`,
            className: `bg-black/5 text-ink-800/55 dark:bg-white/10 dark:text-ink-100/50`,
          })
        : !match.siteId && match.kind === `ambiguous`
          ? (0, scope.W.jsx)(ImportBadge, {
              label: `多个候选`,
              className: `bg-amber-500/10 text-amber-700 dark:text-amber-300`,
            })
          : match.siteId
            ? duplicate || match.kind === `duplicate`
              ? (0, scope.W.jsx)(ImportBadge, {
                  label: `同账号多条`,
                  className: `bg-amber-500/10 text-amber-700 dark:text-amber-300`,
                })
              : match.kind === `manual`
                ? (0, scope.W.jsx)(ImportBadge, {
                    label: `手动匹配`,
                    className: `bg-brand-500/10 text-brand-700 dark:text-brand-300`,
                  })
                : (0, scope.W.jsx)(ImportBadge, {
                    label: `域名匹配`,
                    className: `bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`,
                  })
            : (0, scope.W.jsx)(ImportBadge, {
                label: `未匹配`,
                className: `bg-amber-500/10 text-amber-700 dark:text-amber-300`,
              });
  }

  function ImportBadge({ label, className }) {
    return (0, scope.W.jsx)(`span`, {
      className: (0, scope.R)(`shrink-0 rounded-md px-1.5 py-1 text-[10px] font-medium`, className),
      children: label,
    });
  }

  Object.assign(scope, {
    hs: parsePasswordCsv,
    gs: matchImportedAccounts,
    _s: accountKey,
    vs: normalizeLoginHost,
    ys: parseCsvRows,
    bs: PasswordImportDialog,
    xs: isExistingAccount,
    Ss: ImportCount,
    Cs: ImportStatus,
    ws: ImportBadge,
  });
}
