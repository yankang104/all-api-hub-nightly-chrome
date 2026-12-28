function hasAssignedProxy(account) {
  let proxyMode = account.proxyMode ?? `inherit`;
  return proxyMode === `pool`
    ? !!account.proxyId && account.proxyPinned === true
    : proxyMode === `custom` || proxyMode === `none`;
}

function planProxyAssignments(accounts, proxyIds, assignmentMode = `unassigned`) {
  if (!proxyIds.length) return { assignments: [], skipped: 0, unusedProxies: 0 };
  let eligibleAccounts =
    assignmentMode === `all`
      ? [...accounts]
      : accounts.filter((account) => !hasAssignedProxy(account));
  return {
    assignments: eligibleAccounts.map((account, accountIndex) => ({
      accountId: account.id,
      proxyId: proxyIds[accountIndex % proxyIds.length],
    })),
    skipped: accounts.length - eligibleAccounts.length,
    unusedProxies: Math.max(0, proxyIds.length - eligibleAccounts.length),
  };
}

function findLeastUsedProxy(candidates) {
  return candidates.reduce(
    (leastUsedCandidate, candidate) =>
      !leastUsedCandidate ||
      candidate.used < leastUsedCandidate.used ||
      (candidate.used === leastUsedCandidate.used && candidate.order < leastUsedCandidate.order)
        ? candidate
        : leastUsedCandidate,
    void 0,
  );
}

function selectReplacementProxy(candidatePool, regionKey, allowCrossRegion) {
  let regionCandidate = findLeastUsedProxy(candidatePool.byRegion.get(regionKey) ?? []);
  if (regionCandidate) return { candidate: regionCandidate, crossRegion: false };
  if (!allowCrossRegion) return;
  let fallbackCandidate = findLeastUsedProxy(candidatePool.all);
  return fallbackCandidate ? { candidate: fallbackCandidate, crossRegion: true } : void 0;
}

export function registerAccountAssignment(scope) {
  function AccountProxyEditor({
    open,
    initialProxyId,
    proxies,
    accounts,
    sites,
    onAssign,
    onSetAccountProxy,
    onShowImport,
    disabled: disabled = false,
    onBusyChange,
    onProxyChange,
  }) {
    let availableProxies = (0, scope.k.useMemo)(
        () => proxies.filter((proxy) => !(0, scope.xd)(proxy)),
        [proxies],
      ),
      [selectedProxyId, setSelectedProxyId] = (0, scope.k.useState)(initialProxyId ?? ``),
      [selectedAccountIds, setSelectedAccountIds] = (0, scope.k.useState)(new Set()),
      [searchText, setSearchText] = (0, scope.k.useState)(``),
      [isAssigning, setIsAssigning] = (0, scope.k.useState)(false),
      [releasingAccountId, setReleasingAccountId] = (0, scope.k.useState)(null),
      [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
      operationActiveRef = (0, scope.k.useRef)(false),
      isBusy = disabled || isAssigning || releasingAccountId !== null;
    ((0, scope.k.useEffect)(() => {
      open && setSelectedProxyId(initialProxyId ?? ``);
    }, [open, initialProxyId]),
      (0, scope.k.useEffect)(() => {
        open && (setSelectedAccountIds(new Set()), setSearchText(``), setStatusMessage(null));
      }, [open]),
      (0, scope.k.useEffect)(() => {
        setStatusMessage(null);
      }, [selectedProxyId]));
    let selectedProxy = availableProxies.find((proxy) => proxy.id === selectedProxyId),
      sitesById = (0, scope.k.useMemo)(
        () => new Map(sites.map((site) => [site.id, site])),
        [sites],
      ),
      visibleAccounts = accounts.filter((account) => {
        let site = sitesById.get(account.siteId);
        return (
          !searchText.trim() ||
          `${account.username} ${account.label ?? ``} ${site?.name ?? ``}`
            .toLowerCase()
            .includes(searchText.trim().toLowerCase())
        );
      }),
      selectedAccounts = accounts.filter((account) => selectedAccountIds.has(account.id)),
      allVisibleSelected =
        visibleAccounts.length > 0 &&
        visibleAccounts.every((account) => selectedAccountIds.has(account.id)),
      accountsBySite = new Map();
    for (let account of visibleAccounts) {
      let siteGroup = accountsBySite.get(account.siteId) ?? {
        siteId: account.siteId,
        siteName: sitesById.get(account.siteId)?.name ?? `未知站点`,
        accounts: [],
      };
      (siteGroup.accounts.push(account), accountsBySite.set(account.siteId, siteGroup));
    }
    let siteGroups = [...accountsBySite.values()];
    function toggleAccount(accountId) {
      (setStatusMessage(null),
        setSelectedAccountIds((previousAccountIds) => {
          let nextAccountIds = new Set(previousAccountIds);
          return (
            nextAccountIds.has(accountId)
              ? nextAccountIds.delete(accountId)
              : nextAccountIds.add(accountId),
            nextAccountIds
          );
        }));
    }
    function toggleVisibleAccounts() {
      (setStatusMessage(null),
        setSelectedAccountIds((previousAccountIds) => {
          let nextAccountIds = new Set(previousAccountIds);
          for (let account of visibleAccounts)
            allVisibleSelected ? nextAccountIds.delete(account.id) : nextAccountIds.add(account.id);
          return nextAccountIds;
        }));
    }
    async function assignSelectedAccounts() {
      if (disabled || !selectedProxy || operationActiveRef.current || !selectedAccountIds.size)
        return;
      let assignments = selectedAccounts.map((account) => ({
        accountId: account.id,
        proxyId: selectedProxy.id,
        pinned: true,
      }));
      if (assignments.length) {
        ((operationActiveRef.current = true),
          setIsAssigning(true),
          onBusyChange?.(true),
          setStatusMessage(null));
        try {
          let assignedCount = await onAssign(assignments);
          (setSelectedAccountIds(new Set()),
            setStatusMessage({
              text: `已为 ${assignedCount} 个账号绑定到“${selectedProxy.name}”。`,
            }));
        } catch (error) {
          setStatusMessage({
            text: error instanceof Error ? error.message : `保存失败，请重试。`,
            error: true,
          });
        } finally {
          ((operationActiveRef.current = false), setIsAssigning(false), onBusyChange?.(false));
        }
      }
    }
    async function releaseAccount(account) {
      if (!(disabled || operationActiveRef.current)) {
        ((operationActiveRef.current = true),
          setReleasingAccountId(account.id),
          onBusyChange?.(true),
          setStatusMessage(null));
        try {
          (await onSetAccountProxy(account.id, { proxyMode: `inherit` }),
            setStatusMessage({
              text: `${account.label || account.username} 已取消绑定，将跟随站点设置。`,
            }));
        } catch (error) {
          setStatusMessage({
            text: error instanceof Error ? error.message : `取消绑定失败，请重试。`,
            error: true,
          });
        } finally {
          ((operationActiveRef.current = false),
            setReleasingAccountId(null),
            onBusyChange?.(false));
        }
      }
    }
    return accounts.length
      ? (0, scope.O.jsxs)(`div`, {
          children: [
            (0, scope.O.jsxs)(`div`, {
              className: `grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]`,
              children: [
                (0, scope.O.jsxs)(`label`, {
                  className: `block min-w-0 space-y-1.5`,
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      className: `text-xs font-medium text-slate-600 dark:text-slate-300`,
                      children: `绑定到`,
                    }),
                    (0, scope.O.jsxs)(`select`, {
                      value: selectedProxy?.id ?? ``,
                      onChange: (event) => {
                        (setSelectedProxyId(event.target.value),
                          onProxyChange?.(event.target.value));
                      },
                      disabled: isBusy || !availableProxies.length,
                      'aria-label': `选择绑定代理`,
                      className: `h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[13px] outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900`,
                      children: [
                        (0, scope.O.jsx)(`option`, {
                          value: ``,
                          children: availableProxies.length ? `选择代理` : `暂无代理`,
                        }),
                        availableProxies.map((proxy) =>
                          (0, scope.O.jsxs)(
                            `option`,
                            {
                              value: proxy.id,
                              children: [
                                proxy.name,
                                ` · `,
                                (0, scope.Cd)(proxy),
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
                  ],
                }),
                (0, scope.O.jsxs)(`label`, {
                  className: `block min-w-0 space-y-1.5`,
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      className: `text-xs font-medium text-slate-600 dark:text-slate-300`,
                      children: `查找账号`,
                    }),
                    (0, scope.O.jsxs)(`span`, {
                      className: `relative block`,
                      children: [
                        (0, scope.O.jsx)(scope.d, {
                          className: `pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400`,
                        }),
                        (0, scope.O.jsx)(`input`, {
                          value: searchText,
                          onChange: (event) => setSearchText(event.target.value),
                          disabled: isBusy,
                          'aria-label': `搜索绑定账号`,
                          placeholder: `账号或站点名称`,
                          className: `h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] outline-none placeholder:text-slate-400 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900`,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            !availableProxies.length &&
              (0, scope.O.jsxs)(`p`, {
                className: `px-4 pb-3 text-xs text-slate-500 dark:text-slate-400`,
                children: [
                  `尚无可绑定的代理。`,
                  (0, scope.O.jsx)(`button`, {
                    type: `button`,
                    onClick: onShowImport,
                    disabled: isBusy,
                    className: `ml-1 font-medium text-blue-600 hover:underline disabled:opacity-40 dark:text-blue-400`,
                    children: `去添加代理`,
                  }),
                ],
              }),
            (0, scope.O.jsxs)(`div`, {
              className: `grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_2.5rem] items-center gap-2 border-y border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400`,
              children: [
                (0, scope.O.jsxs)(`label`, {
                  className: `flex cursor-pointer items-center gap-2.5`,
                  children: [
                    (0, scope.O.jsx)(`input`, {
                      type: `checkbox`,
                      'aria-label': `全选当前结果`,
                      className: `size-4 shrink-0 accent-blue-600`,
                      checked: allVisibleSelected,
                      onChange: toggleVisibleAccounts,
                      disabled: isBusy || !visibleAccounts.length,
                    }),
                    `账号`,
                  ],
                }),
                (0, scope.O.jsx)(`span`, { children: `当前代理` }),
                (0, scope.O.jsx)(`span`, { className: `text-right`, children: `操作` }),
              ],
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `max-h-[28rem] overflow-y-auto xl:max-h-[clamp(12rem,calc(100dvh_-_42rem),28rem)]`,
              children: [
                siteGroups.map((siteGroup) =>
                  (0, scope.O.jsxs)(
                    `section`,
                    {
                      'aria-label': siteGroup.siteName,
                      children: [
                        (0, scope.O.jsxs)(`header`, {
                          className: `sticky top-0 z-10 flex items-center gap-1.5 border-b border-slate-100 bg-slate-50/95 px-4 py-2 text-xs text-slate-500 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400`,
                          children: [
                            (0, scope.O.jsx)(scope.te, { className: `size-3.5 shrink-0` }),
                            (0, scope.O.jsx)(`strong`, {
                              className: `min-w-0 flex-1 truncate font-medium`,
                              children: siteGroup.siteName,
                            }),
                            (0, scope.O.jsxs)(`span`, {
                              children: [siteGroup.accounts.length, ` 个账号`],
                            }),
                          ],
                        }),
                        siteGroup.accounts.map((account) => {
                          let proxySummary = (0, scope.wd)(
                              account,
                              sitesById.get(account.siteId) ?? {},
                              proxies,
                            ),
                            proxyLabel =
                              proxySummary.kind === `direct`
                                ? `直连`
                                : proxySummary.kind === `name-only`
                                  ? `${proxySummary.label}（缺少地址）`
                                  : proxySummary.label,
                            assignmentLabel =
                              proxySummary.kind === `proxy` && proxySummary.inherited
                                ? `跟随站点`
                                : account.proxyMode === `pool`
                                  ? account.proxyPinned
                                    ? `手动绑定`
                                    : `自动分配`
                                  : ``,
                            isSelected = selectedAccountIds.has(account.id),
                            isReleasing = releasingAccountId === account.id;
                          return (0, scope.O.jsxs)(
                            `div`,
                            {
                              className: `grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_2.5rem] items-center gap-2 border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-slate-800 ${isSelected ? `bg-blue-50/70 dark:bg-blue-950/25` : `hover:bg-slate-50/70 dark:hover:bg-slate-900/40`}`,
                              children: [
                                (0, scope.O.jsxs)(`label`, {
                                  className: `flex min-w-0 cursor-pointer items-center gap-2.5`,
                                  children: [
                                    (0, scope.O.jsx)(`input`, {
                                      type: `checkbox`,
                                      className: `size-4 shrink-0 accent-blue-600`,
                                      checked: isSelected,
                                      onChange: () => toggleAccount(account.id),
                                      disabled: isBusy,
                                      'aria-label': `选择 ${account.label || account.username}`,
                                    }),
                                    (0, scope.O.jsxs)(`span`, {
                                      className: `min-w-0`,
                                      children: [
                                        (0, scope.O.jsx)(`strong`, {
                                          title: account.label || account.username,
                                          className: `block truncate text-[13px] font-medium`,
                                          children: account.label || account.username,
                                        }),
                                        account.label &&
                                          (0, scope.O.jsx)(`span`, {
                                            title: account.username,
                                            className: `mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400`,
                                            children: account.username,
                                          }),
                                      ],
                                    }),
                                  ],
                                }),
                                (0, scope.O.jsxs)(`span`, {
                                  className: `min-w-0`,
                                  children: [
                                    (0, scope.O.jsx)(`span`, {
                                      title: proxyLabel,
                                      className: `block truncate text-[13px] ${proxySummary.kind === `invalid` || proxySummary.kind === `name-only` ? `text-amber-700 dark:text-amber-300` : `text-slate-600 dark:text-slate-300`}`,
                                      children: proxyLabel,
                                    }),
                                    assignmentLabel &&
                                      (0, scope.O.jsx)(`span`, {
                                        className: `mt-0.5 block text-xs text-slate-500 dark:text-slate-400`,
                                        children: assignmentLabel,
                                      }),
                                  ],
                                }),
                                account.proxyMode === `pool` && account.proxyId
                                  ? (0, scope.O.jsx)(`button`, {
                                      type: `button`,
                                      onClick: () => void releaseAccount(account),
                                      disabled: isBusy,
                                      'aria-label': `取消 ${account.label || account.username} 的绑定`,
                                      className: `h-8 rounded-md text-right text-xs text-slate-500 hover:text-blue-600 disabled:opacity-40 dark:text-slate-400 dark:hover:text-blue-300`,
                                      children: isReleasing
                                        ? (0, scope.O.jsx)(scope.m, {
                                            className: `ml-auto size-3.5 animate-spin`,
                                          })
                                        : `解绑`,
                                    })
                                  : (0, scope.O.jsx)(`span`, {
                                      className: `text-right text-xs text-slate-300 dark:text-slate-600`,
                                      children: `—`,
                                    }),
                              ],
                            },
                            account.id,
                          );
                        }),
                      ],
                    },
                    siteGroup.siteId,
                  ),
                ),
                !siteGroups.length &&
                  (0, scope.O.jsx)(`p`, {
                    className: `px-4 py-10 text-center text-[13px] text-slate-500 dark:text-slate-400`,
                    children: `没有匹配的账号。`,
                  }),
              ],
            }),
            (0, scope.O.jsxs)(`footer`, {
              className: `flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/40`,
              children: [
                (0, scope.O.jsxs)(`div`, {
                  className: `min-w-0 text-xs text-slate-500 dark:text-slate-400`,
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      children: selectedAccounts.length
                        ? `已选 ${selectedAccounts.length} 个账号`
                        : `勾选要绑定的账号`,
                    }),
                    selectedAccounts.length > 0 &&
                      !selectedProxy &&
                      (0, scope.O.jsx)(`span`, {
                        className: `ml-2 text-amber-700 dark:text-amber-300`,
                        children: `请选择目标代理`,
                      }),
                  ],
                }),
                (0, scope.O.jsxs)(`button`, {
                  type: `button`,
                  disabled: isBusy || !selectedProxy || !selectedAccounts.length,
                  onClick: () => void assignSelectedAccounts(),
                  className: `inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-40`,
                  children: [
                    isAssigning
                      ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                      : (0, scope.O.jsx)(scope.h, { className: `size-3.5` }),
                    isAssigning ? `保存中…` : `保存绑定`,
                  ],
                }),
              ],
            }),
            statusMessage &&
              (0, scope.O.jsx)(`p`, {
                role: statusMessage.error ? `alert` : `status`,
                className: `border-t border-slate-100 px-4 py-3 text-[13px] dark:border-slate-800 ${statusMessage.error ? `text-rose-600 dark:text-rose-400` : `text-emerald-700 dark:text-emerald-400`}`,
                children: statusMessage.text,
              }),
          ],
        })
      : (0, scope.O.jsx)(`p`, {
          className: `px-4 py-12 text-center text-[13px] text-slate-500 dark:text-slate-400`,
          children: `还没有账号，添加账号后即可分配代理。`,
        });
  }

  function readNodeRegion(nodeName) {
    let trimmedName = nodeName.trim();
    if (!trimmedName) return { ...scope.xp };
    for (let patternIndex of [0, 1])
      for (let region of scope.bp) {
        let regionPattern = region.patterns[patternIndex];
        if (regionPattern && regionPattern.test(trimmedName))
          return { key: region.key, label: region.label };
      }
    return { ...scope.xp };
  }

  function groupNodesByRegion(items, getNodeName) {
    let groupsByRegion = new Map();
    for (let item of items) {
      let region = readNodeRegion(getNodeName(item)),
        regionGroup = groupsByRegion.get(region.key);
      regionGroup
        ? regionGroup.items.push(item)
        : groupsByRegion.set(region.key, { key: region.key, label: region.label, items: [item] });
    }
    return [...groupsByRegion.values()].sort((leftGroup, rightGroup) =>
      leftGroup.key === scope.xp.key
        ? 1
        : rightGroup.key === scope.xp.key
          ? -1
          : rightGroup.items.length - leftGroup.items.length ||
            leftGroup.label.localeCompare(rightGroup.label, `zh-Hans-CN`),
    );
  }

  function buildProxyCandidates(proxies, accounts, excludedAccountIds) {
    let usageByProxyId = new Map();
    for (let account of accounts)
      excludedAccountIds.has(account.id) ||
        ((account.proxyMode ?? `inherit`) === `pool` &&
          account.proxyId &&
          usageByProxyId.set(account.proxyId, (usageByProxyId.get(account.proxyId) ?? 0) + 1));
    let candidatesByRegion = new Map(),
      allCandidates = [];
    return (
      proxies
        .filter((proxy) => !(0, scope.xd)(proxy))
        .forEach((proxy, proxyIndex) => {
          let candidate = {
            id: proxy.id,
            used: usageByProxyId.get(proxy.id) ?? 0,
            order: proxyIndex,
          };
          allCandidates.push(candidate);
          let regionKey = readNodeRegion(proxy.name).key,
            regionCandidates = candidatesByRegion.get(regionKey);
          regionCandidates
            ? regionCandidates.push(candidate)
            : candidatesByRegion.set(regionKey, [candidate]);
        }),
      { byRegion: candidatesByRegion, all: allCandidates }
    );
  }

  function findNameOnlyAccounts(accounts, proxies) {
    let proxiesById = new Map(proxies.map((proxy) => [proxy.id, proxy]));
    return accounts.filter((account) => {
      if ((account.proxyMode ?? `inherit`) !== `pool` || !account.proxyId) return false;
      let proxy = proxiesById.get(account.proxyId);
      return !!proxy && (0, scope.xd)(proxy);
    });
  }

  function planProxyReplacements(accounts, proxies, allowCrossRegion = true) {
    let proxiesById = new Map(proxies.map((proxy) => [proxy.id, proxy])),
      nameOnlyAccounts = findNameOnlyAccounts(accounts, proxies);
    if (!nameOnlyAccounts.length) return { assignments: [], crossRegion: 0, unresolved: [] };
    let candidatePool = buildProxyCandidates(
        proxies,
        accounts,
        new Set(nameOnlyAccounts.map((account) => account.id)),
      ),
      assignments = [],
      unresolvedAccounts = [],
      crossRegionCount = 0;
    for (let account of nameOnlyAccounts) {
      let currentProxy = proxiesById.get(account.proxyId),
        replacement = selectReplacementProxy(
          candidatePool,
          readNodeRegion(currentProxy.name).key,
          allowCrossRegion,
        );
      replacement
        ? (replacement.crossRegion && (crossRegionCount += 1),
          (replacement.candidate.used += 1),
          assignments.push({ accountId: account.id, proxyId: replacement.candidate.id }))
        : unresolvedAccounts.push({ accountId: account.id, proxyName: currentProxy.name });
    }
    return {
      assignments,
      crossRegion: crossRegionCount,
      unresolved: unresolvedAccounts,
    };
  }

  function BatchProxyAssignment({
    proxies,
    pool,
    accounts,
    onAssign,
    disabled: disabled = false,
    onBusyChange,
    onTestProxy,
  }) {
    let proxyPool = pool ?? proxies,
      availableProxies = (0, scope.k.useMemo)(
        () => proxies.filter((proxy) => !(0, scope.xd)(proxy)),
        [proxies],
      ),
      operationActiveRef = (0, scope.k.useRef)(false),
      [assignmentMode, setAssignmentMode] = (0, scope.k.useState)(`unassigned`),
      [isAssigning, setIsAssigning] = (0, scope.k.useState)(false),
      [testProgress, setTestProgress] = (0, scope.k.useState)(null),
      [assignmentMessage, setAssignmentMessage] = (0, scope.k.useState)(null),
      [isRepairing, setIsRepairing] = (0, scope.k.useState)(false),
      [repairMessage, setRepairMessage] = (0, scope.k.useState)(null),
      eligibleAccountCount = planProxyAssignments(
        accounts,
        availableProxies.map((proxy) => proxy.id),
        assignmentMode,
      ).assignments.length,
      nameOnlyAccounts = (0, scope.k.useMemo)(
        () => findNameOnlyAccounts(accounts, proxyPool),
        [accounts, proxyPool],
      );
    async function repairAssignments() {
      if (disabled || operationActiveRef.current) return;
      let repairPlan = planProxyReplacements(accounts, proxyPool);
      if (!repairPlan.assignments.length)
        setRepairMessage(
          repairPlan.unresolved.length
            ? `没有可匹配的代理，${repairPlan.unresolved.length} 个账号尚未换绑。请先添加代理。`
            : `没有需要换绑的账号。`,
        );
      else {
        ((operationActiveRef.current = true),
          setIsRepairing(true),
          onBusyChange?.(true),
          setRepairMessage(null));
        try {
          let assignedCount = await onAssign(repairPlan.assignments);
          setRepairMessage(
            [
              `已把 ${assignedCount} 个账号换到真实出口`,
              repairPlan.crossRegion
                ? `其中 ${repairPlan.crossRegion} 个只能跨区顶上（同地区没有可用出口），出口国家已改变`
                : ``,
              repairPlan.unresolved.length
                ? `${repairPlan.unresolved.length} 个账号尚未找到可匹配的代理`
                : ``,
            ]
              .filter(Boolean)
              .join(` · `),
          );
        } catch (error) {
          setRepairMessage(
            error instanceof Error ? `换绑失败：${error.message}` : `换绑失败，请重试。`,
          );
        } finally {
          ((operationActiveRef.current = false), setIsRepairing(false), onBusyChange?.(false));
        }
      }
    }
    async function assignAccounts() {
      if (!(disabled || !eligibleAccountCount || operationActiveRef.current)) {
        ((operationActiveRef.current = true),
          setIsAssigning(true),
          onBusyChange?.(true),
          setAssignmentMessage(null));
        try {
          let workingProxyIds = [];
          for (let [proxyIndex, proxy] of availableProxies.entries())
            (setTestProgress(`测活 ${proxyIndex + 1}/${availableProxies.length} · ${proxy.name}`),
              (onTestProxy
                ? await onTestProxy(proxy)
                : await (0, scope.cd)({ type: `TEST_PROXY`, proxy }).then(
                    (response) => response.ok && response.test?.ok === true,
                  )) && workingProxyIds.push(proxy.id));
          if ((setTestProgress(null), !workingProxyIds.length)) {
            setAssignmentMessage(
              `池里 ${availableProxies.length} 个已配置出口全部不通，没有写入任何绑定`,
            );
            return;
          }
          let assignmentPlan = planProxyAssignments(accounts, workingProxyIds, assignmentMode);
          if (!assignmentPlan.assignments.length) {
            setAssignmentMessage(`所有账号均有手动代理设置，没有需要分配的账号`);
            return;
          }
          let assignedCount = await onAssign(assignmentPlan.assignments);
          setAssignmentMessage(
            [
              `已为 ${assignedCount} 个账号绑定节点`,
              workingProxyIds.length < availableProxies.length
                ? `排除不通节点 ${availableProxies.length - workingProxyIds.length} 个`
                : ``,
              assignmentPlan.skipped ? `保留手动设置 ${assignmentPlan.skipped} 个` : ``,
              assignmentPlan.unusedProxies
                ? `剩余未使用节点 ${assignmentPlan.unusedProxies} 个`
                : ``,
            ]
              .filter(Boolean)
              .join(` · `),
          );
        } catch (error) {
          setAssignmentMessage(
            error instanceof Error
              ? `测活或分配失败：${error.message}`
              : `测活或分配失败，请重试。`,
          );
        } finally {
          ((operationActiveRef.current = false),
            setTestProgress(null),
            setIsAssigning(false),
            onBusyChange?.(false));
        }
      }
    }
    return (0, scope.O.jsxs)(`section`, {
      'aria-labelledby': `bulk-assign-heading`,
      className: `space-y-4 rounded-xl border border-blue-200 bg-white p-4 sm:p-5 dark:border-blue-900 dark:bg-slate-950`,
      children: [
        (0, scope.O.jsxs)(`div`, {
          className: `flex flex-wrap items-center justify-between gap-2`,
          children: [
            (0, scope.O.jsxs)(`h2`, {
              id: `bulk-assign-heading`,
              className: `flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100`,
              children: [
                (0, scope.O.jsx)(scope.u, {
                  className: `size-4 text-blue-600 dark:text-blue-400`,
                }),
                `批量分配`,
              ],
            }),
            (0, scope.O.jsxs)(`span`, {
              className: `text-xs text-slate-500 dark:text-slate-400`,
              children: [availableProxies.length, ` 个代理 · `, accounts.length, ` 个账号`],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_12rem]`,
          children: [
            (0, scope.O.jsxs)(`fieldset`, {
              className: `min-w-0`,
              disabled: disabled || isAssigning || isRepairing,
              children: [
                (0, scope.O.jsx)(`legend`, {
                  className: `mb-2 text-xs font-medium text-slate-600 dark:text-slate-300`,
                  children: `分配方式`,
                }),
                (0, scope.O.jsx)(`div`, {
                  className: `grid grid-cols-2 gap-2`,
                  children: scope.kp.map((assignmentOption) =>
                    (0, scope.O.jsxs)(
                      `label`,
                      {
                        className: (0, scope.$)(
                          `flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] transition-colors`,
                          assignmentMode === assignmentOption.value
                            ? `border-blue-400 bg-blue-50/70 text-blue-800 dark:border-blue-500 dark:bg-blue-950/30 dark:text-blue-200`
                            : `border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900`,
                        ),
                        children: [
                          (0, scope.O.jsx)(`input`, {
                            type: `radio`,
                            name: `assign-mode`,
                            className: `mt-0.5 size-4 shrink-0 accent-blue-600`,
                            'aria-label': assignmentOption.label,
                            value: assignmentOption.value,
                            checked: assignmentMode === assignmentOption.value,
                            disabled: disabled || isAssigning || isRepairing,
                            onChange: () => setAssignmentMode(assignmentOption.value),
                          }),
                          (0, scope.O.jsxs)(`span`, {
                            children: [
                              (0, scope.O.jsx)(`span`, {
                                className: `block font-medium`,
                                children: assignmentOption.label,
                              }),
                              (0, scope.O.jsx)(`span`, {
                                className: `mt-0.5 hidden text-xs leading-relaxed text-slate-500 sm:block dark:text-slate-400`,
                                children: assignmentOption.hint,
                              }),
                            ],
                          }),
                        ],
                      },
                      assignmentOption.value,
                    ),
                  ),
                }),
                (0, scope.O.jsx)(`p`, {
                  className: `mt-2 text-xs leading-relaxed text-slate-500 sm:hidden dark:text-slate-400`,
                  children: scope.kp.find(
                    (assignmentOption) => assignmentOption.value === assignmentMode,
                  )?.hint,
                }),
              ],
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `space-y-2 lg:pt-6`,
              children: [
                (0, scope.O.jsxs)(scope.Mu.button, {
                  whileTap: { scale: 0.98 },
                  type: `button`,
                  disabled: disabled || !eligibleAccountCount || isAssigning || isRepairing,
                  onClick: assignAccounts,
                  className: `flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-45`,
                  children: [
                    isAssigning
                      ? (0, scope.O.jsx)(scope.m, { className: `size-4 animate-spin` })
                      : (0, scope.O.jsx)(scope.u, { className: `size-4` }),
                    isAssigning ? `正在测活并分配…` : `测活并分配`,
                  ],
                }),
                (0, scope.O.jsxs)(`p`, {
                  className: `text-center text-xs text-slate-500 dark:text-slate-400`,
                  children: [`本次分配 `, eligibleAccountCount, ` 个账号`],
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsx)(`p`, {
          className: `text-xs leading-relaxed text-slate-500 dark:text-slate-400`,
          children: `先检查连接，再把通过测活的代理按顺序分给账号；代理不足时循环使用。`,
        }),
        testProgress &&
          (0, scope.O.jsx)(`p`, {
            role: `status`,
            className: `break-words rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`,
            children: testProgress,
          }),
        !availableProxies.length &&
          (0, scope.O.jsx)(`p`, {
            className: `text-xs text-amber-700 dark:text-amber-300`,
            children: `请先添加代理。`,
          }),
        !!availableProxies.length &&
          !eligibleAccountCount &&
          (0, scope.O.jsx)(`p`, {
            className: `text-xs text-slate-500 dark:text-slate-400`,
            children: accounts.length
              ? `当前账号均有手动设置。如需覆盖，请选择“全部重新分配”。`
              : `请先添加账号。`,
          }),
        assignmentMessage &&
          (0, scope.O.jsx)(`p`, {
            role: `status`,
            className: `rounded-lg bg-slate-50 px-3 py-2.5 text-[13px] leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-200`,
            children: assignmentMessage,
          }),
        nameOnlyAccounts.length > 0 &&
          (0, scope.O.jsxs)(`div`, {
            className: `space-y-2 rounded-lg bg-amber-50 p-2.5 ring-1 ring-amber-500/20 dark:bg-amber-950/30`,
            children: [
              (0, scope.O.jsxs)(`p`, {
                className: `text-[11px] leading-relaxed text-amber-800 dark:text-amber-200`,
                children: [
                  nameOnlyAccounts.length,
                  ` 个账号绑定的节点缺少代理地址，可尝试匹配同地区的代理。`,
                ],
              }),
              (0, scope.O.jsxs)(scope.Mu.button, {
                whileTap: { scale: 0.98 },
                type: `button`,
                disabled: disabled || isAssigning || isRepairing,
                onClick: repairAssignments,
                className: `flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-medium text-white transition-colors hover:bg-amber-600 disabled:opacity-40`,
                children: [
                  isRepairing
                    ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                    : (0, scope.O.jsx)(scope.ed, { className: `size-3.5` }),
                  isRepairing
                    ? `换绑中...`
                    : `换到同地区的真实出口（${nameOnlyAccounts.length} 个）`,
                ],
              }),
            ],
          }),
        repairMessage &&
          (0, scope.O.jsx)(`p`, {
            className: `rounded-lg bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-800 ring-1 ring-amber-500/20 dark:bg-amber-950/30 dark:text-amber-200`,
            children: repairMessage,
          }),
      ],
    });
  }

  Object.assign(scope, {
    _p: AccountProxyEditor,
    vp: hasAssignedProxy,
    yp: planProxyAssignments,
    Sp: readNodeRegion,
    Cp: groupNodesByRegion,
    wp: buildProxyCandidates,
    Tp: findLeastUsedProxy,
    Ep: selectReplacementProxy,
    Dp: findNameOnlyAccounts,
    Op: planProxyReplacements,
    Ap: BatchProxyAssignment,
  });
}
