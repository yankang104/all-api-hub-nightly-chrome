function credentialKey(kind, username, password) {
  return `${kind}:${username.trim().toLowerCase()}\u0000${password}`;
}

function readAccountCredential(account, kind) {
  if (kind === `github`) {
    let githubUsername = account.githubUsername?.trim() ?? ``,
      githubPassword = account.githubPassword ?? ``;
    return githubUsername && githubPassword
      ? { username: githubUsername, password: githubPassword }
      : null;
  }
  let username = account.username.trim();
  return username && account.password ? { username, password: account.password } : null;
}

function credentialError(credential) {
  return credential.kind !== `site` && credential.kind !== `github`
    ? `凭据类型无效`
    : credential.username.trim()
      ? credential.password
        ? null
        : `密码不能为空`
      : `用户名不能为空`;
}

function findRelatedSiteIds(sites, siteId) {
  let selectedSite = sites.find((site) => site.id === siteId);
  if (!selectedSite) return [siteId];
  let host = readCredentialHost(selectedSite.loginUrl);
  return host
    ? sites
        .filter((site) => site.id !== siteId && readCredentialHost(site.loginUrl) === host)
        .map((site) => site.id)
        .concat(siteId)
    : [siteId];
}

function readCredentialHost(loginUrl) {
  try {
    return new URL(loginUrl).hostname.toLowerCase();
  } catch {
    return ``;
  }
}

function collectAccountCredentials(accounts, kind, options = {}) {
  let credentials = [],
    byCredential = new Map();
  for (let accountIndex = accounts.length - 1; accountIndex >= 0; --accountIndex) {
    let account = accounts[accountIndex];
    if (
      account.id === options.excludeAccountId ||
      (options.allowedSiteIds && !options.allowedSiteIds.has(account.siteId))
    )
      continue;
    let credential = readAccountCredential(account, kind);
    if (!credential) continue;
    let key = credentialKey(kind, credential.username, credential.password),
      existing = byCredential.get(key);
    if (existing) {
      ((existing.accountCount = (existing.accountCount ?? 1) + 1),
        (existing.siteId ||= account.siteId),
        existing.label === existing.username &&
          account.label?.trim() &&
          (existing.label = account.label.trim()));
      continue;
    }
    let option = {
        id: `account:${account.id}:${kind}`,
        kind,
        username: credential.username,
        password: credential.password,
        label: account.label?.trim() || credential.username,
        origin: `account`,
        accountId: account.id,
        siteId: account.siteId,
        updatedAt: 0,
        accountCount: 1,
      },
      siteName = options.siteNameOf?.(account.siteId);
    (siteName && (option.siteName = siteName),
      byCredential.set(key, option),
      credentials.push(option));
  }
  return credentials;
}

function mergeCredentialOptions(accountOptions, presets) {
  let options = accountOptions.map((option) => ({ ...option })),
    byCredential = new Map(
      options.map((option) => [
        credentialKey(option.kind, option.username, option.password),
        option,
      ]),
    );
  for (let preset of presets) {
    let key = credentialKey(preset.kind, preset.username, preset.password),
      existing = byCredential.get(key);
    if (existing) {
      ((existing.presetId = preset.id),
        preset.label?.trim() &&
          existing.label === existing.username &&
          (existing.label = preset.label.trim()),
        preset.updatedAt > existing.updatedAt && (existing.updatedAt = preset.updatedAt),
        preset.lastUsedAt &&
          (!existing.lastUsedAt || preset.lastUsedAt > existing.lastUsedAt) &&
          (existing.lastUsedAt = preset.lastUsedAt),
        (existing.useCount = Math.max(existing.useCount ?? 0, preset.useCount ?? 0)));
      continue;
    }
    let option = {
      id: preset.id,
      kind: preset.kind,
      username: preset.username,
      password: preset.password,
      label: preset.label?.trim() || preset.username,
      origin: `manual`,
      presetId: preset.id,
      siteId: preset.siteId,
      updatedAt: preset.updatedAt,
      lastUsedAt: preset.lastUsedAt,
      useCount: preset.useCount,
    };
    (byCredential.set(key, option), options.push(option));
  }
  return options;
}

function sortCredentialOptions(options, siteId) {
  return [...options].sort((left, right) => {
    let leftMatchesSite = siteId ? left.siteId === siteId : false;
    if (leftMatchesSite !== (siteId ? right.siteId === siteId : false))
      return leftMatchesSite ? -1 : 1;
    let leftTime = Math.max(left.lastUsedAt ?? 0, left.updatedAt ?? 0),
      rightTime = Math.max(right.lastUsedAt ?? 0, right.updatedAt ?? 0);
    if (leftTime !== rightTime) return rightTime - leftTime;
    let labelOrder = left.label.localeCompare(right.label);
    return labelOrder === 0 ? (left.id < right.id ? -1 : +(left.id > right.id)) : labelOrder;
  });
}

function saveCredentialPreset(presets, preset) {
  let key = credentialKey(preset.kind, preset.username, preset.password);
  return presets
    .filter(
      (saved) =>
        saved.id !== preset.id && credentialKey(saved.kind, saved.username, saved.password) !== key,
    )
    .concat(preset);
}

function markPresetUsed(presets, presetId, usedAt = Date.now()) {
  return presets.map((preset) =>
    preset.id === presetId
      ? { ...preset, lastUsedAt: usedAt, useCount: (preset.useCount ?? 0) + 1 }
      : preset,
  );
}

function removePreset(presets, presetId) {
  return presets.filter((preset) => preset.id !== presetId);
}

function normalizeCredentialPresets(storedPresets) {
  if (!Array.isArray(storedPresets)) return [];
  let seenIds = new Set(),
    latestByKey = new Map(),
    presets = [];
  for (let candidate of storedPresets) {
    if (!candidate || typeof candidate != `object`) continue;
    let record = candidate,
      id = typeof record.id == `string` ? record.id : ``,
      kind = record.kind === `site` || record.kind === `github` ? record.kind : null,
      username = typeof record.username == `string` ? record.username.trim() : ``,
      password = typeof record.password == `string` ? record.password : ``;
    if (!id || !kind || !username || !password || seenIds.has(id)) continue;
    seenIds.add(id);
    let preset = {
      id,
      kind,
      username,
      password,
      updatedAt: normalizeTimestamp(record.updatedAt),
    };
    (typeof record.label == `string` && record.label.trim() && (preset.label = record.label.trim()),
      typeof record.siteId == `string` && record.siteId && (preset.siteId = record.siteId));
    let lastUsedAt = normalizeTimestamp(record.lastUsedAt);
    lastUsedAt > 0 && (preset.lastUsedAt = lastUsedAt);
    let useCount =
      typeof record.useCount == `number` && Number.isFinite(record.useCount)
        ? Math.max(0, Math.floor(record.useCount))
        : 0;
    (useCount > 0 && (preset.useCount = useCount),
      latestByKey.set(credentialKey(kind, username, password), preset),
      presets.push(preset));
  }
  return presets
    .filter(
      (preset) =>
        latestByKey.get(credentialKey(preset.kind, preset.username, preset.password)) === preset,
    )
    .sort(
      (left, right) =>
        right.updatedAt - left.updatedAt || (left.id < right.id ? -1 : +(left.id > right.id)),
    )
    .slice(0, 200);
}

function normalizeTimestamp(value) {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function formatPresetDate(timestamp) {
  if (!timestamp) return `—`;
  try {
    return new Date(timestamp).toLocaleString(`zh-CN`, {
      month: `numeric`,
      day: `numeric`,
      hour: `2-digit`,
      minute: `2-digit`,
    });
  } catch {
    return `—`;
  }
}

export function registerCredentialPresets(scope) {
  async function readCredentialPresets() {
    return normalizeCredentialPresets((await chrome.storage.local.get(scope.ns))[scope.ns]);
  }

  async function writeCredentialPresets(presets) {
    await chrome.storage.local.set({ [scope.ns]: normalizeCredentialPresets(presets) });
  }

  function subscribeToPresets(onChange) {
    let handleStorageChange = (changes, area) => {
      area === `local` &&
        `credentialPresets` in changes &&
        onChange(normalizeCredentialPresets(changes[scope.ns]?.newValue));
    };
    return (
      chrome.storage.onChanged.addListener(handleStorageChange),
      () => chrome.storage.onChanged.removeListener(handleStorageChange)
    );
  }

  function useCredentialPresets() {
    let [presets, setPresets] = (0, scope.G.useState)([]),
      accounts = (0, scope.Ui)((state) => state.accounts),
      sites = (0, scope.Ui)((state) => state.sites);
    (0, scope.G.useEffect)(() => {
      if (typeof chrome > `u` || !chrome.storage?.local) return;
      let active = true;
      readCredentialPresets().then((loaded) => {
        active && setPresets(loaded);
      });
      let unsubscribe = subscribeToPresets((updated) => {
        active && setPresets(updated);
      });
      return () => {
        ((active = false), unsubscribe());
      };
    }, []);
    async function updatePresets(nextPresets) {
      (setPresets(nextPresets),
        typeof chrome < `u` &&
          chrome.storage?.local &&
          (await writeCredentialPresets(nextPresets)));
    }
    let siteNameOf = (siteId) => sites.find((site) => site.id === siteId)?.name;
    return {
      presets,
      async saveAsPreset(input) {
        let error = credentialError(input);
        if (error) return error;
        let updatedAt = Date.now();
        return (
          await updatePresets(
            saveCredentialPreset(presets, {
              id: (0, scope.Ft)(`cp`),
              kind: input.kind,
              username: input.username.trim(),
              password: input.password,
              updatedAt,
              ...(input.label?.trim() ? { label: input.label.trim() } : {}),
              ...(input.siteId ? { siteId: input.siteId } : {}),
            }),
          ),
          null
        );
      },
      async renamePreset(presetId, label) {
        let updated = presets.map((preset) =>
          preset.id === presetId
            ? { ...preset, ...(label.trim() ? { label: label.trim() } : {}), updatedAt: Date.now() }
            : preset,
        );
        return label.trim() === ``
          ? updatePresets(
              updated.map((preset) => {
                if (preset.id !== presetId) return preset;
                let { label: removedLabel, ...withoutLabel } = preset;
                return withoutLabel;
              }),
            )
          : updatePresets(updated);
      },
      async deletePreset(presetId) {
        return updatePresets(removePreset(presets, presetId));
      },
      markUsed(option) {
        option.presetId &&
          presets.some((preset) => preset.id === option.presetId) &&
          updatePresets(markPresetUsed(presets, option.presetId));
      },
      optionsFor(kind, siteId, options) {
        let allowedSiteIds = kind === `site` ? new Set(findRelatedSiteIds(sites, siteId)) : void 0;
        return sortCredentialOptions(
          mergeCredentialOptions(
            collectAccountCredentials(accounts, kind, {
              excludeAccountId: options?.excludeAccountId,
              allowedSiteIds,
              siteNameOf,
            }),
            presets.filter((preset) => preset.kind === kind),
          ),
          siteId,
        );
      },
    };
  }

  function CredentialPresetDialog({ open, onClose }) {
    let { presets, saveAsPreset, renamePreset, deletePreset } = useCredentialPresets(),
      sites = (0, scope.Ui)((state) => state.sites),
      [visibleIds, setVisibleIds] = (0, scope.G.useState)(new Set()),
      [pendingDeleteId, setPendingDeleteId] = (0, scope.G.useState)(``),
      [editingId, setEditingId] = (0, scope.G.useState)(``),
      [editingLabel, setEditingLabel] = (0, scope.G.useState)(``),
      deleteTimer = (0, scope.G.useRef)(null),
      [kind, setKind] = (0, scope.G.useState)(`site`),
      [username, setUsername] = (0, scope.G.useState)(``),
      [password, setPassword] = (0, scope.G.useState)(``),
      [label, setLabel] = (0, scope.G.useState)(``),
      [siteId, setSiteId] = (0, scope.G.useState)(``),
      [saving, setSaving] = (0, scope.G.useState)(false),
      [errorMessage, setErrorMessage] = (0, scope.G.useState)(null);
    ((0, scope.G.useEffect)(
      () => () => {
        deleteTimer.current && clearTimeout(deleteTimer.current);
      },
      [],
    ),
      (0, scope.G.useEffect)(() => {
        open || (setVisibleIds(new Set()), setPendingDeleteId(``), setEditingId(``));
      }, [open]));
    let groups = scope.ss.map((group) => ({
      ...group,
      presets: presets
        .filter((preset) => preset.kind === group.kind)
        .sort((left, right) => right.updatedAt - left.updatedAt),
    }));
    function toggleVisibility(presetId) {
      setVisibleIds((previous) => {
        let next = new Set(previous);
        return (next.has(presetId) ? next.delete(presetId) : next.add(presetId), next);
      });
    }
    function confirmDelete(presetId) {
      pendingDeleteId === presetId
        ? (deleteTimer.current && clearTimeout(deleteTimer.current),
          setPendingDeleteId(``),
          deletePreset(presetId))
        : (setPendingDeleteId(presetId),
          deleteTimer.current && clearTimeout(deleteTimer.current),
          (deleteTimer.current = setTimeout(() => setPendingDeleteId(``), 3e3)));
    }
    function startRename(preset) {
      (setEditingId(preset.id), setEditingLabel(preset.label ?? ``));
    }
    async function saveRename(presetId) {
      (await renamePreset(presetId, editingLabel), setEditingId(``));
    }
    function cancelRename() {
      (setEditingId(``), setEditingLabel(``));
    }
    async function addPreset() {
      if (saving) return;
      (setSaving(true), setErrorMessage(null));
      let error = await saveAsPreset({
        kind,
        username,
        password,
        ...(label.trim() ? { label } : {}),
        ...(kind === `site` && siteId ? { siteId } : {}),
      });
      (setSaving(false),
        error
          ? setErrorMessage({ type: `error`, text: error })
          : (setUsername(``),
            setPassword(``),
            setLabel(``),
            setErrorMessage({ type: `ok`, text: `已保存到常用凭据` })));
    }
    return (0, scope.W.jsx)(scope.uo, {
      open,
      title: `管理常用凭据`,
      onClose,
      wide: true,
      children: (0, scope.W.jsxs)(`div`, {
        className: `space-y-4`,
        children: [
          presets.length === 0 &&
            (0, scope.W.jsxs)(`div`, {
              className: `rounded-xl border border-dashed border-ink-200 px-4 py-8 text-center dark:border-ink-700`,
              children: [
                (0, scope.W.jsx)(scope.Ge, {
                  className: `mx-auto size-6 text-ink-800/25 dark:text-ink-100/20`,
                }),
                (0, scope.W.jsx)(`p`, {
                  className: `mt-2 text-xs font-medium text-ink-800/65 dark:text-ink-100/55`,
                  children: `还没有保存的常用凭据`,
                }),
                (0, scope.W.jsx)(`p`, {
                  className: `mt-1 text-[11px] text-ink-800/40 dark:text-ink-100/30`,
                  children: `在账号表单里点「将当前输入存为常用」，或直接用下面的表单新增`,
                }),
              ],
            }),
          groups.map(
            (group) =>
              group.presets.length > 0 &&
              (0, scope.W.jsxs)(
                `section`,
                {
                  className: `space-y-1.5`,
                  children: [
                    (0, scope.W.jsx)(`h4`, {
                      className: `text-[11px] font-semibold uppercase tracking-wide text-ink-800/50 dark:text-ink-100/40`,
                      children: group.title,
                    }),
                    group.presets.map((preset) => {
                      let displayName = preset.label || preset.username,
                        visible = visibleIds.has(preset.id),
                        pendingDelete = pendingDeleteId === preset.id,
                        editing = editingId === preset.id;
                      return (0, scope.W.jsxs)(
                        `div`,
                        {
                          'data-kind': preset.kind,
                          className: `rounded-lg bg-ink-50 p-3 ring-1 ring-black/5 dark:bg-ink-900 dark:ring-white/10`,
                          children: [
                            (0, scope.W.jsxs)(`div`, {
                              className: `flex items-center gap-2`,
                              children: [
                                (0, scope.W.jsx)(`span`, {
                                  className: `shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${preset.kind === `github` ? `bg-purple-500/10 text-purple-700 dark:text-purple-300` : `bg-sky-500/10 text-sky-700 dark:text-sky-300`}`,
                                  children: preset.kind === `github` ? `GitHub` : `站点`,
                                }),
                                editing
                                  ? (0, scope.W.jsxs)(`div`, {
                                      className: `flex min-w-0 flex-1 items-center gap-1`,
                                      children: [
                                        (0, scope.W.jsx)(`input`, {
                                          className: `min-w-0 flex-1 rounded-md bg-white px-2 py-1 text-xs text-ink-900 outline-none ring-1 ring-black/10 dark:bg-ink-800 dark:text-ink-50 dark:ring-white/10`,
                                          value: editingLabel,
                                          onChange: (event) => setEditingLabel(event.target.value),
                                          placeholder: `备注（留空清除）`,
                                        }),
                                        (0, scope.W.jsx)(`button`, {
                                          type: `button`,
                                          'aria-label': `确认改名`,
                                          onClick: () => void saveRename(preset.id),
                                          className: `shrink-0 rounded-md px-1.5 py-1 text-[11px] font-semibold text-brand-600 hover:bg-brand-500/10 dark:text-brand-400`,
                                          children: `保存`,
                                        }),
                                        (0, scope.W.jsx)(`button`, {
                                          type: `button`,
                                          'aria-label': `取消改名`,
                                          onClick: cancelRename,
                                          className: `shrink-0 rounded-md px-1.5 py-1 text-[11px] text-ink-800/50 hover:bg-black/5 dark:text-ink-100/50 dark:hover:bg-white/10`,
                                          children: `取消`,
                                        }),
                                      ],
                                    })
                                  : (0, scope.W.jsxs)(`div`, {
                                      className: `min-w-0 flex-1`,
                                      children: [
                                        (0, scope.W.jsx)(`span`, {
                                          className: `block truncate text-xs font-medium text-ink-900 dark:text-ink-50`,
                                          children: displayName,
                                        }),
                                        (0, scope.W.jsx)(`span`, {
                                          className: `block truncate text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                                          children: preset.username,
                                        }),
                                      ],
                                    }),
                                (0, scope.W.jsx)(`time`, {
                                  className: `shrink-0 text-[10px] tabular-nums text-ink-800/40 dark:text-ink-100/30`,
                                  children: formatPresetDate(preset.updatedAt),
                                }),
                                !editing &&
                                  (0, scope.W.jsx)(`button`, {
                                    type: `button`,
                                    'aria-label': `改名 ${displayName}`,
                                    onClick: () => startRename(preset),
                                    className: `shrink-0 rounded-md p-1.5 text-ink-800/50 hover:bg-black/5 dark:text-ink-100/50 dark:hover:bg-white/10`,
                                    children: (0, scope.W.jsx)(scope.he, {
                                      className: `size-3.5`,
                                    }),
                                  }),
                                (0, scope.W.jsx)(`button`, {
                                  type: `button`,
                                  'aria-label': pendingDelete
                                    ? `确认删除 ${displayName}`
                                    : `删除 ${displayName}`,
                                  onClick: () => confirmDelete(preset.id),
                                  className: pendingDelete
                                    ? `shrink-0 rounded-md bg-rose-500 px-2 py-1 text-[10px] font-semibold text-white`
                                    : `shrink-0 rounded-md p-1.5 text-rose-500 hover:bg-rose-500/10`,
                                  children: pendingDelete
                                    ? `确认删除`
                                    : (0, scope.W.jsx)(scope.v, { className: `size-3.5` }),
                                }),
                              ],
                            }),
                            (0, scope.W.jsxs)(`div`, {
                              className: `mt-1.5 flex items-center gap-2`,
                              children: [
                                (0, scope.W.jsx)(`input`, {
                                  readOnly: true,
                                  type: visible ? `text` : `password`,
                                  value: preset.password,
                                  'aria-label': `${displayName} 的密码`,
                                  className: `min-w-0 flex-1 rounded-md bg-white px-2 py-1 font-mono text-[11px] text-ink-800/70 outline-none ring-1 ring-black/5 dark:bg-ink-800 dark:text-ink-100/60 dark:ring-white/10`,
                                }),
                                (0, scope.W.jsx)(`button`, {
                                  type: `button`,
                                  onClick: () => toggleVisibility(preset.id),
                                  'aria-label': visible
                                    ? `隐藏 ${displayName} 的密码`
                                    : `显示 ${displayName} 的密码`,
                                  className: `shrink-0 rounded-md p-1.5 text-ink-800/50 hover:bg-black/5 dark:text-ink-100/50 dark:hover:bg-white/10`,
                                  children: visible
                                    ? (0, scope.W.jsx)(scope.T, { className: `size-3.5` })
                                    : (0, scope.W.jsx)(scope.j, { className: `size-3.5` }),
                                }),
                              ],
                            }),
                          ],
                        },
                        preset.id,
                      );
                    }),
                  ],
                },
                group.kind,
              ),
          ),
          (0, scope.W.jsxs)(`section`, {
            className: `rounded-xl bg-ink-50 p-3 ring-1 ring-black/5 dark:bg-ink-900/60 dark:ring-white/10`,
            children: [
              (0, scope.W.jsxs)(`p`, {
                className: `flex items-center gap-1.5 text-xs font-semibold text-ink-900 dark:text-ink-50`,
                children: [(0, scope.W.jsx)(scope._, { className: `size-3.5` }), `新增凭据`],
              }),
              (0, scope.W.jsxs)(`div`, {
                className: `mt-2 space-y-2`,
                children: [
                  (0, scope.W.jsx)(scope.Q, {
                    label: `类型`,
                    children: (0, scope.W.jsxs)(`select`, {
                      className: scope.$,
                      value: kind,
                      onChange: (event) => setKind(event.target.value),
                      children: [
                        (0, scope.W.jsx)(`option`, { value: `site`, children: `站点账号` }),
                        (0, scope.W.jsx)(`option`, { value: `github`, children: `GitHub 账号` }),
                      ],
                    }),
                  }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `grid grid-cols-2 gap-2`,
                    children: [
                      (0, scope.W.jsx)(scope.Q, {
                        label: `用户名`,
                        children: (0, scope.W.jsx)(`input`, {
                          className: scope.$,
                          value: username,
                          onChange: (event) => setUsername(event.target.value),
                          placeholder: `用户名`,
                        }),
                      }),
                      (0, scope.W.jsx)(scope.Q, {
                        label: `密码`,
                        hint: `仅保存在本机浏览器`,
                        children: (0, scope.W.jsx)(`input`, {
                          type: `password`,
                          className: scope.$,
                          value: password,
                          onChange: (event) => setPassword(event.target.value),
                          placeholder: `密码`,
                        }),
                      }),
                    ],
                  }),
                  (0, scope.W.jsx)(scope.Q, {
                    label: `备注`,
                    hint: `可选，用于区分同站多账号`,
                    children: (0, scope.W.jsx)(`input`, {
                      className: scope.$,
                      value: label,
                      onChange: (event) => setLabel(event.target.value),
                      placeholder: `备注（可选）`,
                    }),
                  }),
                  kind === `site` &&
                    (0, scope.W.jsx)(scope.Q, {
                      label: `来源站点`,
                      hint: `可选；选了之后会在这个站点的候选里排最前`,
                      children: (0, scope.W.jsxs)(`select`, {
                        className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                        value: siteId,
                        onChange: (event) => setSiteId(event.target.value),
                        children: [
                          (0, scope.W.jsx)(`option`, {
                            value: ``,
                            children: `不指定（任意站点可用）`,
                          }),
                          sites.map((site) =>
                            (0, scope.W.jsx)(
                              `option`,
                              { value: site.id, children: site.name },
                              site.id,
                            ),
                          ),
                        ],
                      }),
                    }),
                  (0, scope.W.jsx)(`button`, {
                    type: `button`,
                    className: scope.fo,
                    disabled: saving,
                    onClick: () => void addPreset(),
                    children: saving ? `保存中…` : `保存凭据`,
                  }),
                  errorMessage &&
                    (0, scope.W.jsx)(`p`, {
                      role: `status`,
                      className: `text-[11px] ${errorMessage.type === `error` ? `text-rose-600 dark:text-rose-400` : `text-emerald-600 dark:text-emerald-400`}`,
                      children: errorMessage.text,
                    }),
                ],
              }),
            ],
          }),
        ],
      }),
    });
  }

  Object.assign(scope, {
    Uo: credentialKey,
    Wo: readAccountCredential,
    Go: credentialError,
    Ko: findRelatedSiteIds,
    qo: readCredentialHost,
    Jo: collectAccountCredentials,
    Yo: mergeCredentialOptions,
    Xo: sortCredentialOptions,
    Zo: saveCredentialPreset,
    Qo: markPresetUsed,
    $o: removePreset,
    es: normalizeCredentialPresets,
    ts: normalizeTimestamp,
    rs: readCredentialPresets,
    is: writeCredentialPresets,
    as: subscribeToPresets,
    os: useCredentialPresets,
    cs: formatPresetDate,
    ls: CredentialPresetDialog,
  });
}
