export function registerClashSync(scope) {
  function ClashConfigImport({ onSync, onMissingNames }) {
    let fileInputRef = (0, scope.k.useRef)(null),
      [isSyncing, setIsSyncing] = (0, scope.k.useState)(false),
      [syncMessage, setSyncMessage] = (0, scope.k.useState)(null);
    async function readConfigFile(configFile) {
      (setIsSyncing(true), setSyncMessage(null), onMissingNames?.([]));
      try {
        let parsedConfig = (0, scope.sp)(await configFile.text());
        if (!parsedConfig.nodes.length && !parsedConfig.catalog.missingListenerNames.length) {
          let catalogMessage = parsedConfig.catalog.detected
            ? `已读到 ${parsedConfig.catalog.realNodes} 个真实节点，但`
            : ``;
          setSyncMessage({
            ok: false,
            text: `${catalogMessage}没有节点配置独立 HTTP/SOCKS listener`,
          });
          return;
        }
        onMissingNames?.(parsedConfig.catalog.missingListenerNames);
        let nameOnlyProxies = parsedConfig.catalog.missingListenerNames.map((nodeName) => ({
            name: nodeName,
            scheme: `http`,
            host: `-`,
            port: 0,
            nameOnly: true,
            sourceLabel: `Clash Verge`,
          })),
          syncResult = await onSync(parsedConfig.nodes.concat(nameOnlyProxies));
        if (parsedConfig.catalog.detected) {
          let summaryParts = [
            configFile.name ? configFile.name : ``,
            `真实节点 ${parsedConfig.catalog.realNodes}`,
            `可绑定 ${parsedConfig.catalog.fixedNodes}/${parsedConfig.catalog.realNodes}`,
            parsedConfig.catalog.missingListenerNames.length
              ? `缺 listener ${parsedConfig.catalog.missingListenerNames.length}`
              : ``,
            parsedConfig.catalog.groupListeners
              ? `忽略策略组 ${parsedConfig.catalog.groupListeners}`
              : ``,
            parsedConfig.catalog.staleListeners
              ? `忽略失效项 ${parsedConfig.catalog.staleListeners}`
              : ``,
            syncResult.removed ? `清理旧出口 ${syncResult.removed}` : ``,
            syncResult.keptInUse
              ? `保留仍在使用的旧出口 ${syncResult.keptInUse}（账号绑定不受影响）`
              : ``,
          ].filter(Boolean);
          setSyncMessage({
            ok: true,
            text: summaryParts.join(` · `),
            missingNames: parsedConfig.catalog.missingListenerNames,
          });
        } else
          setSyncMessage({
            ok: true,
            text: `同步 ${parsedConfig.nodes.length} 个固定出口${syncResult.keptInUse ? ` · 保留仍在使用的旧出口 ${syncResult.keptInUse}` : ``}`,
          });
      } catch (error) {
        setSyncMessage({
          ok: false,
          text: error instanceof Error ? `读取失败：${error.message}` : `读取 Clash 配置失败`,
        });
      } finally {
        setIsSyncing(false);
      }
    }
    return (0, scope.O.jsxs)(`div`, {
      className: `flex flex-col gap-3 rounded-lg border border-brand-200 bg-brand-50/60 p-3 sm:flex-row sm:items-center dark:border-brand-900/70 dark:bg-brand-950/20`,
      children: [
        (0, scope.O.jsx)(`span`, {
          className: `grid size-9 shrink-0 place-items-center rounded-lg bg-brand-500 text-white`,
          children: (0, scope.O.jsx)(scope.f, {
            className: (0, scope.$)(`size-4`, isSyncing && `animate-spin`),
          }),
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `min-w-0 flex-1`,
          children: [
            (0, scope.O.jsx)(`p`, {
              className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
              children: `Clash Verge 固定节点`,
            }),
            (0, scope.O.jsx)(`p`, {
              className: (0, scope.$)(
                `mt-0.5 text-[10px] leading-relaxed`,
                syncMessage?.ok === false
                  ? `text-rose-600 dark:text-rose-400`
                  : `text-ink-800/55 dark:text-ink-100/45`,
              ),
              children:
                syncMessage?.text ??
                `选择当前运行的 clash-verge.yaml；profiles 配置也能读取，缺少 listener 时会在下方生成配置`,
            }),
            !syncMessage &&
              (0, scope.O.jsx)(`p`, {
                className: `mt-1 break-all font-mono text-[10px] text-ink-800/40 dark:text-ink-100/30`,
                children: `%APPDATA%\\io.github.clash-verge-rev.clash-verge-rev\\clash-verge.yaml`,
              }),
            syncMessage?.missingNames?.length
              ? (0, scope.O.jsxs)(`p`, {
                  className: `mt-0.5 truncate text-[10px] text-amber-700 dark:text-amber-300`,
                  title: syncMessage.missingNames.join(`、`),
                  children: [`无固定端口：`, syncMessage.missingNames.join(`、`)],
                })
              : null,
          ],
        }),
        (0, scope.O.jsxs)(`button`, {
          type: `button`,
          disabled: isSyncing,
          onClick: () => fileInputRef.current?.click(),
          className: `flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-40`,
          children: [
            isSyncing
              ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
              : (0, scope.O.jsx)(scope.Wu, { className: `size-3.5` }),
            isSyncing ? `同步中` : `同步节点`,
          ],
        }),
        (0, scope.O.jsx)(`input`, {
          ref: fileInputRef,
          type: `file`,
          accept: `.yaml,.yml,text/yaml,text/x-yaml,text/plain`,
          'aria-label': `选择 Clash Verge 配置文件`,
          className: `hidden`,
          onChange: (event) => {
            let configFile = event.target.files?.[0];
            (configFile && readConfigFile(configFile), (event.target.value = ``));
          },
        }),
      ],
    });
  }

  function parseControllerAddress(address) {
    if (typeof address != `string` && typeof address != `number`) return null;
    let normalizedAddress = String(address).trim();
    if (!normalizedAddress) return null;
    (/^\d+$/.test(normalizedAddress) && (normalizedAddress = `127.0.0.1:${normalizedAddress}`),
      /^[a-z][a-z\d+.-]*:\/\//i.test(normalizedAddress) ||
        (normalizedAddress = `http://${normalizedAddress}`));
    try {
      let controllerUrl = new URL(normalizedAddress);
      if (
        !scope.Pp.has(controllerUrl.protocol) ||
        !controllerUrl.hostname ||
        controllerUrl.username ||
        controllerUrl.password
      )
        return null;
      let hostname = controllerUrl.hostname.toLowerCase().replace(/^\[|\]$/g, ``);
      return hostname !== `localhost` && hostname !== `127.0.0.1` && hostname !== `::1`
        ? null
        : controllerUrl.origin;
    } catch {
      return null;
    }
  }

  function findAvailablePort(startPort, usedPorts, reservedPorts) {
    let unavailablePorts = new Set([...usedPorts, ...reservedPorts]);
    for (let port = Math.max(1, startPort); port <= scope.Bp; port++)
      if (!unavailablePorts.has(port)) return port;
    return NaN;
  }

  function planListeners(
    nodeNames,
    startPort = scope.Rp,
    reservedPorts = scope.Lp,
    existingEntries = [],
  ) {
    let firstPort =
        Number.isInteger(startPort) && startPort > 0 && startPort <= scope.Bp
          ? startPort
          : scope.Rp,
      uniqueNodeNames = [];
    for (let nodeName of nodeNames) {
      let trimmedName = String(nodeName ?? ``).trim();
      trimmedName && !uniqueNodeNames.includes(trimmedName) && uniqueNodeNames.push(trimmedName);
    }
    if (!uniqueNodeNames.length)
      return { entries: [], yaml: ``, script: ``, poolEntries: [], dropped: 0 };
    let existingPortsByName = new Map(),
      usedPorts = new Set(reservedPorts);
    for (let existingEntry of existingEntries) {
      let nodeName = String(existingEntry?.nodeName ?? ``).trim(),
        port = Number(existingEntry?.port);
      !nodeName ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > scope.Bp ||
        (existingPortsByName.has(nodeName) || existingPortsByName.set(nodeName, port),
        usedPorts.add(port));
    }
    let reservedPortSet = new Set(reservedPorts),
      entries = [],
      droppedCount = 0;
    for (let nodeName of uniqueNodeNames) {
      let existingPort = existingPortsByName.get(nodeName);
      if (existingPort != null && !reservedPortSet.has(existingPort)) {
        entries.push({
          nodeName,
          port: existingPort,
          listenerName: `hub-${existingPort}`,
        });
        continue;
      }
      let port = findAvailablePort(firstPort, usedPorts, reservedPorts);
      !Number.isInteger(port) || port > scope.Bp
        ? (droppedCount += 1)
        : (usedPorts.add(port), entries.push({ nodeName, port, listenerName: `hub-${port}` }));
    }
    return (
      entries.sort((leftEntry, rightEntry) => leftEntry.port - rightEntry.port),
      {
        entries,
        yaml: formatListenerYaml(entries),
        script: formatListenerScript(entries),
        poolEntries: entries.map((entry) => ({
          name: entry.nodeName,
          scheme: `http`,
          host: scope.zp,
          port: entry.port,
        })),
        dropped: droppedCount,
      }
    );
  }

  function formatListenerYaml(entries) {
    if (!entries.length) return ``;
    let yamlLines = [`listeners:`];
    for (let entry of entries)
      yamlLines.push(
        `  - name: ${entry.listenerName}`,
        `    type: mixed`,
        `    port: ${entry.port}`,
        `    listen: ${scope.zp}`,
        `    proxy: ${quoteYamlText(entry.nodeName)}`,
      );
    return yamlLines.join(`
`);
  }

  function formatListenerScript(entries) {
    if (!entries.length) return ``;
    let scriptLines = [
      `// 由「自助签到中转站」扩展生成 —— 一节点一本地端口，按名字锁定端口不漂移。`,
      `// 粘到 Clash Verge 对应订阅的「扩展配置 → Script」里；想完全回滚就清空这个文件再重载。`,
      `function main(config) {`,
      `  if (!config) return config;`,
      `  var map = {`,
    ];
    for (let entry of entries)
      scriptLines.push(`    ${quoteScriptText(entry.nodeName)}: ${entry.port},`);
    return (
      scriptLines.push(
        `  };`,
        `  var listeners = [];`,
        `  for (var key in map) {`,
        `    if (!Object.prototype.hasOwnProperty.call(map, key)) continue;`,
        `    listeners.push({`,
        `      name: 'hub-' + map[key],`,
        `      type: 'mixed',`,
        `      port: map[key],`,
        `      listen: '127.0.0.1',`,
        `      proxy: key,`,
        `    });`,
        `  }`,
        `  config.listeners = listeners;`,
        `  return config;`,
        `}`,
      ),
      scriptLines.join(`
`)
    );
  }

  function quoteYamlText(text) {
    return `"${text
      .replace(/\\/g, `\\\\`)
      .replace(/"/g, `\\"`)
      .replace(/\t/g, `\\t`)
      .replace(/\n/g, `\\n`)
      .replace(/\r/g, `\\r`)
      .replace(scope.Gp, (character) => {
        let characterCode = character.charCodeAt(0);
        return characterCode <= 255
          ? `\\x${characterCode.toString(16).toUpperCase().padStart(2, `0`)}`
          : `\\u${characterCode.toString(16).toUpperCase().padStart(4, `0`)}`;
      })}"`;
  }

  function listenerToProxy(listenerExit) {
    return {
      name: listenerExit.nodeName,
      scheme: listenerExit.listenerType === `socks` ? `socks5` : `http`,
      host: scope.zp,
      port: listenerExit.port,
      sourceLabel: `Clash Verge`,
    };
  }

  function quoteScriptText(text) {
    return (
      `"` +
      text
        .replace(/\\/g, `\\\\`)
        .replace(/"/g, `\\"`)
        .replace(/'/g, `\\'`)
        .replace(/`/g, '\\`')
        .replace(/\t/g, `\\t`)
        .replace(/\n/g, `\\n`)
        .replace(/\r/g, `\\r`)
        .replace(scope.Gp, ``) +
      `"`
    );
  }

  function ClashControllerPanel({ onNamesRead, onUseLocalProxy, onSync }) {
    let [controllerSettings, setControllerSettings] = (0, scope.k.useState)({
        address: scope.Np,
        secret: ``,
      }),
      [showSecret, setShowSecret] = (0, scope.k.useState)(false),
      [activeOperation, setActiveOperation] = (0, scope.k.useState)(null),
      [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
      isControllerAddressValid = !!parseControllerAddress(controllerSettings.address);
    (0, scope.k.useEffect)(() => {
      let isCancelled = false;
      return (
        chrome.storage.local
          .get(scope.Mp)
          .then((storedValues) => {
            if (isCancelled) return;
            let savedSettings = storedValues[scope.Mp];
            if (!savedSettings || typeof savedSettings != `object`) return;
            let savedAddress = savedSettings.address,
              savedSecret = savedSettings.secret;
            setControllerSettings((previousSettings) => ({
              address:
                typeof savedAddress == `string` && savedAddress
                  ? savedAddress
                  : previousSettings.address,
              secret: typeof savedSecret == `string` ? savedSecret : previousSettings.secret,
            }));
          })
          .catch(() => {}),
        () => {
          isCancelled = true;
        }
      );
    }, []);
    let hasMountedRef = (0, scope.k.useRef)(false);
    (0, scope.k.useEffect)(() => {
      hasMountedRef.current
        ? chrome.storage.local.set({ [scope.Mp]: controllerSettings }).catch(() => {})
        : (hasMountedRef.current = true);
    }, [controllerSettings]);
    function readControllerSettings() {
      return {
        address: controllerSettings.address,
        ...(controllerSettings.secret.trim() ? { secret: controllerSettings.secret } : {}),
      };
    }
    async function detectController() {
      if (!activeOperation) {
        (setActiveOperation(`detect`), setStatusMessage(null));
        try {
          let response = await (0, scope.cd)({
            type: `DETECT_CLASH_CONTROLLER`,
            controller: readControllerSettings(),
          });
          if (!response.ok) throw Error(response.error);
          let detectionResult = response.feature?.clashControllerDetect;
          if (!detectionResult || detectionResult.status !== `found`) {
            setStatusMessage({
              tone: `info`,
              text:
                detectionResult?.message ??
                `未连接到本机 HTTP 控制接口，这不代表 Clash Verge / mihomo 未启动。Clash Verge 可能只启用了 Windows 命名管道；如需同步节点，请在 Clash Verge 设置中启用外部控制器（HTTP），例如 127.0.0.1:9097，再填写地址和密钥。仅使用当前代理出口无需控制接口，可检测本机代理端口（Verge 默认 7897）。`,
            });
            return;
          }
          (setControllerSettings((previousSettings) => ({
            address: detectionResult.address,
            secret:
              parseControllerAddress(previousSettings.address) === detectionResult.address
                ? previousSettings.secret
                : ``,
          })),
            setStatusMessage(
              detectionResult.needsSecret
                ? {
                    tone: `info`,
                    text: `该 HTTP 接口要求认证；请核对它是 Clash 控制接口，并填写正确密钥后再检测。接口可达不等于代理节点不可用。`,
                  }
                : { tone: `ok`, text: `已验证 Clash/Mihomo HTTP 控制接口，地址已填入` },
            ));
        } catch (error) {
          setStatusMessage({
            tone: `err`,
            text: error instanceof Error ? error.message : `自动检测失败`,
          });
        } finally {
          setActiveOperation(null);
        }
      }
    }
    async function readNodeNames() {
      let response = await (0, scope.cd)({
        type: `READ_CLASH_PROXIES`,
        controller: readControllerSettings(),
      });
      return response.ok ? (response.feature?.clashController?.names ?? []) : null;
    }
    async function syncController() {
      if (isControllerAddressValid && !activeOperation) {
        (setActiveOperation(`sync`), setStatusMessage(null));
        try {
          let response = await (0, scope.cd)({
            type: `READ_CLASH_LISTENER_EXITS`,
            controller: readControllerSettings(),
          });
          if (!response.ok) throw Error(response.error);
          let listenerExits = response.feature?.clashListenerExits?.exits ?? [],
            nodeNames = await readNodeNames();
          if (nodeNames) {
            let listenerNodeNames = new Set(
              listenerExits.map((listenerExit) => listenerExit.nodeName),
            );
            onNamesRead?.(nodeNames.filter((nodeName) => !listenerNodeNames.has(nodeName)));
          }
          if (!listenerExits.length) {
            setStatusMessage({
              tone: `info`,
              text: `内核里还没有每节点本地端口：请在 Clash Verge 的这份订阅里加一段 listeners（扩展代理管理→导入页可以生成），重载后再点同步`,
            });
            return;
          }
          let proxyEntries = listenerExits.map((listenerExit) => listenerToProxy(listenerExit)),
            syncResult = onSync
              ? await onSync(proxyEntries)
              : await (async () => {
                  let syncResponse = await (0, scope.cd)({
                    type: `SYNC_CLASH_PROXIES`,
                    inputs: proxyEntries,
                  });
                  if (!syncResponse.ok) throw Error(syncResponse.error);
                  return syncResponse.feature?.clashConfigSync;
                })();
          setStatusMessage({
            tone: `ok`,
            text: `已同步 ${listenerExits.length} 个出口（新增 ${syncResult?.added ?? 0} / 补全 ${syncResult?.upgraded ?? 0} / 已存在 ${syncResult?.skipped ?? 0}${syncResult?.keptInUse ? ` / 保留在用旧出口 ${syncResult.keptInUse}` : ``}）`,
          });
        } catch (error) {
          setStatusMessage({
            tone: `err`,
            text: error instanceof Error ? error.message : `同步内核出口失败`,
          });
        } finally {
          setActiveOperation(null);
        }
      }
    }
    return (0, scope.O.jsxs)(`div`, {
      className: `space-y-3 rounded-lg border border-brand-500/25 bg-white p-3 dark:border-brand-500/20 dark:bg-ink-950`,
      children: [
        (0, scope.O.jsxs)(`div`, {
          className: `flex items-start gap-2`,
          children: [
            (0, scope.O.jsx)(scope.Xu, { className: `mt-0.5 size-4 shrink-0 text-brand-500` }),
            (0, scope.O.jsxs)(`div`, {
              className: `min-w-0`,
              children: [
                (0, scope.O.jsx)(`p`, {
                  className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
                  children: `Clash HTTP 控制接口（同步节点用）`,
                }),
                (0, scope.O.jsx)(`p`, {
                  className: `mt-0.5 text-[10px] leading-relaxed text-ink-800/55 dark:text-ink-100/45`,
                  children: `只读读取内核的节点与本地出口，不修改配置或切换节点。这里检测的是 HTTP 控制接口，不是内核进程。 Clash Verge 若仅使用 Windows 命名管道，需要另行启用外部控制器（HTTP）才能同步；代理端口 7897 不等于控制端口 9097。`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`button`, {
          type: `button`,
          disabled: activeOperation !== null,
          onClick: () => void detectController(),
          className: `flex w-full items-center justify-center gap-1.5 rounded-lg bg-ink-100 px-3 py-2 text-[11px] font-semibold text-ink-900 transition-colors hover:bg-ink-200 disabled:opacity-40 dark:bg-ink-900 dark:text-ink-50 dark:hover:bg-ink-800`,
          children: [
            activeOperation === `detect`
              ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
              : (0, scope.O.jsx)(scope.Qu, { className: `size-3.5` }),
            activeOperation === `detect` ? `正在检测...` : `检测 HTTP 控制接口`,
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `grid gap-2 sm:grid-cols-[1fr_1fr]`,
          children: [
            (0, scope.O.jsxs)(`label`, {
              className: `space-y-1`,
              children: [
                (0, scope.O.jsx)(`span`, {
                  className: `block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
                  children: `Controller 地址`,
                }),
                (0, scope.O.jsx)(`input`, {
                  value: controllerSettings.address,
                  onChange: (event) =>
                    setControllerSettings((previousSettings) => ({
                      ...previousSettings,
                      address: event.target.value,
                    })),
                  placeholder: `127.0.0.1:9097`,
                  'aria-label': `Clash controller 地址`,
                  className: `h-8 w-full rounded-md border border-black/8 bg-white px-2 text-[11px] text-ink-900 outline-none focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                }),
              ],
            }),
            (0, scope.O.jsxs)(`label`, {
              className: `space-y-1`,
              children: [
                (0, scope.O.jsx)(`span`, {
                  className: `block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
                  children: `密钥`,
                }),
                (0, scope.O.jsxs)(`span`, {
                  className: `relative block`,
                  children: [
                    (0, scope.O.jsx)(`input`, {
                      type: showSecret ? `text` : `password`,
                      value: controllerSettings.secret,
                      onChange: (event) =>
                        setControllerSettings((previousSettings) => ({
                          ...previousSettings,
                          secret: event.target.value,
                        })),
                      placeholder: `未设置密钥可留空`,
                      'aria-label': `Clash controller 密钥`,
                      className: `h-8 w-full rounded-md border border-black/8 bg-white pl-2 pr-8 text-[11px] text-ink-900 outline-none focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                    }),
                    (0, scope.O.jsx)(`button`, {
                      type: `button`,
                      onClick: () => setShowSecret((wasVisible) => !wasVisible),
                      title: showSecret ? `隐藏密钥` : `显示密钥`,
                      'aria-label': showSecret ? `隐藏 Clash 密钥` : `显示 Clash 密钥`,
                      className: `absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-ink-800/45 hover:bg-black/5 dark:text-ink-100/40 dark:hover:bg-white/5`,
                      children: showSecret
                        ? (0, scope.O.jsx)(scope.Bu, { className: `size-3.5` })
                        : (0, scope.O.jsx)(scope.Hu, { className: `size-3.5` }),
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        !isControllerAddressValid &&
          controllerSettings.address.trim() &&
          (0, scope.O.jsx)(`p`, {
            className: `text-[10px] text-rose-600 dark:text-rose-400`,
            children: `地址格式无效，请填写端口、主机:端口或 http(s) 地址`,
          }),
        (0, scope.O.jsxs)(`button`, {
          type: `button`,
          disabled: !isControllerAddressValid || activeOperation !== null,
          onClick: () => void syncController(),
          className: `flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-40`,
          children: [
            activeOperation === `sync`
              ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
              : (0, scope.O.jsx)(scope.l, { className: `size-3.5` }),
            activeOperation === `sync` ? `正在同步...` : `同步内核出口到代理池`,
          ],
        }),
        onUseLocalProxy &&
          (0, scope.O.jsx)(`button`, {
            type: `button`,
            onClick: onUseLocalProxy,
            className: `text-[11px] font-medium text-brand-600 underline dark:text-brand-300`,
            children: `只使用当前 Clash 出口（无需控制接口）`,
          }),
        statusMessage &&
          (0, scope.O.jsx)(`p`, {
            role: `status`,
            className: (0, scope.$)(
              `text-[10px] leading-relaxed`,
              statusMessage.tone === `ok` && `text-emerald-600 dark:text-emerald-400`,
              statusMessage.tone === `info` && `text-amber-700 dark:text-amber-400`,
              statusMessage.tone === `err` && `text-rose-600 dark:text-rose-400`,
            ),
            children: statusMessage.text,
          }),
      ],
    });
  }

  function NodeSelection({ names, selected: selectedNames, onChange, noteOf }) {
    let [searchText, setSearchText] = (0, scope.k.useState)(``),
      [selectionText, setSelectionText] = (0, scope.k.useState)(``),
      [collapsedRegionKeys, setCollapsedRegionKeys] = (0, scope.k.useState)(new Set()),
      visibleNames = (0, scope.k.useMemo)(() => {
        let searchQuery = searchText.trim().toLowerCase();
        return searchQuery
          ? names.filter((nodeName) => nodeName.toLowerCase().includes(searchQuery))
          : [...names];
      }, [names, searchText]),
      regionGroups = (0, scope.k.useMemo)(
        () => (0, scope.Cp)(visibleNames, (nodeName) => nodeName),
        [visibleNames],
      ),
      nameIndices = (0, scope.k.useMemo)(
        () => new Map(names.map((nodeName, nodeIndex) => [nodeName, nodeIndex])),
        [names],
      );
    function updateSelection(updateSelection) {
      let nextSelectedNames = new Set(selectedNames);
      (updateSelection(nextSelectedNames), onChange(nextSelectedNames));
    }
    function toggleNode(nodeName) {
      updateSelection((nextSelectedNames) => {
        nextSelectedNames.has(nodeName)
          ? nextSelectedNames.delete(nodeName)
          : nextSelectedNames.add(nodeName);
      });
    }
    function toggleGroup(groupNames) {
      let allGroupNamesSelected = groupNames.every((nodeName) => selectedNames.has(nodeName));
      updateSelection((nextSelectedNames) => {
        for (let nodeName of groupNames)
          allGroupNamesSelected
            ? nextSelectedNames.delete(nodeName)
            : nextSelectedNames.add(nodeName);
      });
    }
    function selectMatchingNodes() {
      let selectionQuery = selectionText.trim().toLowerCase();
      selectionQuery &&
        updateSelection((nextSelectedNames) => {
          for (let nodeName of visibleNames)
            nodeName.toLowerCase().includes(selectionQuery) && nextSelectedNames.add(nodeName);
        });
    }
    function toggleRegion(regionKey) {
      setCollapsedRegionKeys((previousRegionKeys) => {
        let nextRegionKeys = new Set(previousRegionKeys);
        return (
          nextRegionKeys.has(regionKey)
            ? nextRegionKeys.delete(regionKey)
            : nextRegionKeys.add(regionKey),
          nextRegionKeys
        );
      });
    }
    let selectedVisibleCount = visibleNames.filter((nodeName) =>
      selectedNames.has(nodeName),
    ).length;
    return (0, scope.O.jsxs)(`div`, {
      className: `space-y-2`,
      children: [
        (0, scope.O.jsxs)(`div`, {
          className: `flex flex-wrap items-center gap-2`,
          children: [
            (0, scope.O.jsxs)(`label`, {
              className: `relative min-w-[150px] flex-1`,
              children: [
                (0, scope.O.jsx)(scope.d, {
                  className: `pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-ink-800/35 dark:text-ink-100/35`,
                }),
                (0, scope.O.jsx)(`input`, {
                  value: searchText,
                  onChange: (event) => setSearchText(event.target.value),
                  placeholder: `搜索节点，如 日本`,
                  'aria-label': `搜索节点`,
                  className: `h-7 w-full rounded-md border border-black/8 bg-white pl-7 pr-6 text-[11px] text-ink-900 outline-none placeholder:text-ink-800/35 focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                }),
                searchText &&
                  (0, scope.O.jsx)(`button`, {
                    type: `button`,
                    onClick: () => setSearchText(``),
                    'aria-label': `清空节点搜索`,
                    className: `absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-800/40 hover:bg-black/5 dark:text-ink-100/40`,
                    children: (0, scope.O.jsx)(scope.y, { className: `size-3` }),
                  }),
              ],
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `flex items-center gap-1`,
              children: [
                (0, scope.O.jsx)(`input`, {
                  value: selectionText,
                  onChange: (event) => setSelectionText(event.target.value),
                  onKeyDown: (event) => {
                    event.key === `Enter` && (event.preventDefault(), selectMatchingNodes());
                  },
                  placeholder: `关键词，如 优化`,
                  'aria-label': `按关键词批量勾选`,
                  className: `h-7 w-28 rounded-md border border-black/8 bg-white px-2 text-[11px] text-ink-900 outline-none placeholder:text-ink-800/35 focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                }),
                (0, scope.O.jsx)(`button`, {
                  type: `button`,
                  disabled: !selectionText.trim(),
                  onClick: selectMatchingNodes,
                  className: `h-7 shrink-0 rounded-md bg-ink-100 px-2 text-[11px] font-medium text-ink-900 disabled:opacity-40 dark:bg-white/10 dark:text-ink-50`,
                  children: `勾选含此词`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `flex items-center justify-between rounded-md bg-white px-2 py-1.5 text-[10px] ring-1 ring-black/5 dark:bg-ink-900 dark:ring-white/10`,
          children: [
            (0, scope.O.jsx)(`span`, {
              className: `text-ink-800/60 dark:text-ink-100/50`,
              children: searchText
                ? `筛出 ${visibleNames.length} 个 · 其中已选 ${selectedVisibleCount} 个`
                : `共 ${names.length} 个节点 · 已选 ${selectedNames.size} 个`,
            }),
            (0, scope.O.jsxs)(`span`, {
              className: `flex items-center gap-2`,
              children: [
                (0, scope.O.jsx)(`button`, {
                  type: `button`,
                  onClick: () => toggleGroup(visibleNames),
                  className: `font-medium text-brand-600 hover:underline dark:text-brand-400`,
                  children:
                    visibleNames.length > 0 &&
                    visibleNames.every((nodeName) => selectedNames.has(nodeName))
                      ? `取消当前结果`
                      : `选中当前结果`,
                }),
                (0, scope.O.jsx)(`button`, {
                  type: `button`,
                  onClick: () => onChange(new Set()),
                  className: `text-ink-800/50 hover:underline dark:text-ink-100/40`,
                  children: `清空`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `max-h-72 space-y-1.5 overflow-y-auto`,
          children: [
            regionGroups.map((regionGroup) => {
              let isCollapsed = collapsedRegionKeys.has(regionGroup.key),
                selectedGroupCount = regionGroup.items.filter((nodeName) =>
                  selectedNames.has(nodeName),
                ).length,
                allGroupNamesSelected = selectedGroupCount === regionGroup.items.length;
              return (0, scope.O.jsxs)(
                `div`,
                {
                  className: `overflow-hidden rounded-lg ring-1 ring-black/5 dark:ring-white/10`,
                  children: [
                    (0, scope.O.jsxs)(`div`, {
                      className: `flex items-center gap-2 bg-ink-50 px-2 py-1.5 dark:bg-ink-900`,
                      children: [
                        (0, scope.O.jsx)(`input`, {
                          type: `checkbox`,
                          checked: allGroupNamesSelected,
                          onChange: () => toggleGroup(regionGroup.items),
                          'aria-label': `${allGroupNamesSelected ? `取消选择` : `选择`}${regionGroup.label}全部节点`,
                          className: `size-3.5 shrink-0`,
                        }),
                        (0, scope.O.jsxs)(`button`, {
                          type: `button`,
                          onClick: () => toggleRegion(regionGroup.key),
                          className: `flex min-w-0 flex-1 items-center gap-1.5 text-left`,
                          children: [
                            (0, scope.O.jsx)(`span`, {
                              className: `truncate text-[11px] font-semibold text-ink-900 dark:text-ink-50`,
                              children: regionGroup.label,
                            }),
                            (0, scope.O.jsxs)(`span`, {
                              className: `shrink-0 text-[10px] tabular-nums text-ink-800/45 dark:text-ink-100/35`,
                              children: [selectedGroupCount, `/`, regionGroup.items.length],
                            }),
                            (0, scope.O.jsx)(scope.ee, {
                              className: (0, scope.$)(
                                `ml-auto size-3 shrink-0 text-ink-800/40 transition-transform dark:text-ink-100/35`,
                                isCollapsed && `-rotate-90`,
                              ),
                            }),
                          ],
                        }),
                      ],
                    }),
                    !isCollapsed &&
                      (0, scope.O.jsx)(`div`, {
                        className: `divide-y divide-black/5 dark:divide-white/5`,
                        children: regionGroup.items.map((nodeName) => {
                          let nodeIndex = nameIndices.get(nodeName) ?? 0;
                          return (0, scope.O.jsxs)(
                            `label`,
                            {
                              className: `flex cursor-pointer items-center gap-2 bg-white px-2 py-1.5 dark:bg-ink-950`,
                              children: [
                                (0, scope.O.jsx)(`input`, {
                                  type: `checkbox`,
                                  checked: selectedNames.has(nodeName),
                                  onChange: () => toggleNode(nodeName),
                                  'aria-label': `选择节点 ${nodeName}`,
                                  className: `size-3.5 shrink-0`,
                                }),
                                (0, scope.O.jsx)(`span`, {
                                  className: `min-w-0 flex-1 truncate text-[11px] text-ink-900 dark:text-ink-50`,
                                  title: nodeName,
                                  children: nodeName,
                                }),
                                noteOf &&
                                  (0, scope.O.jsx)(`span`, {
                                    className: `shrink-0 text-[10px] text-ink-800/45 dark:text-ink-100/35`,
                                    children: noteOf(nodeName, nodeIndex),
                                  }),
                              ],
                            },
                            nodeName,
                          );
                        }),
                      }),
                  ],
                },
                regionGroup.key,
              );
            }),
            !regionGroups.length &&
              (0, scope.O.jsxs)(`p`, {
                className: `rounded-lg bg-white px-2.5 py-3 text-center text-[11px] text-ink-800/45 ring-1 ring-black/5 dark:bg-ink-900 dark:text-ink-100/35 dark:ring-white/10`,
                children: [`没有匹配「`, searchText, `」的节点`],
              }),
          ],
        }),
      ],
    });
  }

  function ListenerImportPanel({ names, onImport }) {
    let [selectedNames, setSelectedNames] = (0, scope.k.useState)(() => new Set(names)),
      [startPortText, setStartPortText] = (0, scope.k.useState)(String(scope.Ip)),
      [isImporting, setIsImporting] = (0, scope.k.useState)(false),
      [isYamlCopied, setIsYamlCopied] = (0, scope.k.useState)(false),
      [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
      [autoSync, setAutoSync] = (0, scope.k.useState)(true),
      [isCheckingDrift, setIsCheckingDrift] = (0, scope.k.useState)(false),
      [driftResult, setDriftResult] = (0, scope.k.useState)(null),
      [hasSubscriptionSource, setHasSubscriptionSource] = (0, scope.k.useState)(false);
    (0, scope.k.useEffect)(() => {
      setSelectedNames(new Set(names));
    }, [names]);
    let startPort = Number(startPortText),
      isStartPortValid = Number.isInteger(startPort) && startPort > 0 && startPort <= 65535,
      selectedNodeNames = (0, scope.k.useMemo)(
        () => names.filter((nodeName) => selectedNames.has(nodeName)),
        [names, selectedNames],
      ),
      [savedListenerEntries, setSavedListenerEntries] = (0, scope.k.useState)([]);
    ((0, scope.k.useEffect)(() => {
      let isCancelled = false;
      return (
        scope.ld
          .get(scope.ud.listenerPlan, [])
          .then((listenerEntries) => {
            !isCancelled &&
              Array.isArray(listenerEntries) &&
              setSavedListenerEntries(listenerEntries);
          })
          .catch(() => {}),
        () => {
          isCancelled = true;
        }
      );
    }, []),
      (0, scope.k.useEffect)(() => {
        let isCancelled = false;
        return (
          scope.ld
            .get(scope.ud.subscriptionSource, null)
            .then((subscriptionSource) => {
              !isCancelled &&
                subscriptionSource &&
                (setHasSubscriptionSource(
                  typeof subscriptionSource.url == `string` && subscriptionSource.url.length > 0,
                ),
                setAutoSync(subscriptionSource.autoSync !== false));
            })
            .catch(() => {}),
          () => {
            isCancelled = true;
          }
        );
      }, []));
    let listenerPlan = (0, scope.k.useMemo)(
      () =>
        planListeners(
          selectedNodeNames,
          isStartPortValid ? startPort : scope.Ip,
          void 0,
          savedListenerEntries,
        ),
      [selectedNodeNames, startPort, isStartPortValid, savedListenerEntries],
    );
    (0, scope.k.useEffect)(() => {
      listenerPlan.entries.length &&
        scope.ld.set(scope.ud.listenerPlan, listenerPlan.entries).catch(() => {});
    }, [listenerPlan.entries]);
    let portsByNodeName = (0, scope.k.useMemo)(
      () => new Map(listenerPlan.entries.map((entry) => [entry.nodeName, entry.port])),
      [listenerPlan.entries],
    );
    async function copyYaml() {
      if (listenerPlan.yaml)
        try {
          (await navigator.clipboard.writeText(listenerPlan.yaml),
            setIsYamlCopied(true),
            setTimeout(() => setIsYamlCopied(false), 1800));
        } catch {
          setStatusMessage(`复制失败，请手动选中下面的配置文本`);
        }
    }
    let [isScriptCopied, setIsScriptCopied] = (0, scope.k.useState)(false);
    async function copyScript() {
      if (listenerPlan.script)
        try {
          (await navigator.clipboard.writeText(listenerPlan.script),
            setIsScriptCopied(true),
            setTimeout(() => setIsScriptCopied(false), 1800));
        } catch {
          setStatusMessage(`复制失败，请手动选中下面的脚本文本`);
        }
    }
    async function checkListenerDrift() {
      if (!isCheckingDrift) {
        (setIsCheckingDrift(true), setStatusMessage(null));
        try {
          let response = await (0, scope.cd)({ type: `CHECK_LISTENER_DRIFT` });
          if (!response.ok) throw Error(response.error);
          let listenerDrift = response.feature?.listenerDrift;
          if (!listenerDrift) throw Error(`后台没有返回检查结果`);
          (setDriftResult({
            added: listenerDrift.added,
            removed: listenerDrift.removed,
            needsResync: listenerDrift.needsResync,
            checkedAt: listenerDrift.checkedAt,
          }),
            setStatusMessage(
              listenerDrift.needsResync
                ? `订阅里有 ${listenerDrift.added} 个新节点已补进代理池;请重新「复制自动更新脚本」并粘回 Clash Verge,它们才会真正监听`
                : `订阅无新增节点${listenerDrift.removed ? `;${listenerDrift.removed} 个节点已从订阅消失(端口保留不复用)` : ``}`,
            ));
        } catch (error) {
          setStatusMessage(error instanceof Error ? `检查失败:${error.message}` : `检查失败`);
        } finally {
          setIsCheckingDrift(false);
        }
      }
    }
    async function toggleAutoSync() {
      let nextAutoSync = !autoSync;
      setAutoSync(nextAutoSync);
      let subscriptionSource = await scope.ld.get(scope.ud.subscriptionSource, null);
      subscriptionSource &&
        (await scope.ld
          .set(scope.ud.subscriptionSource, { ...subscriptionSource, autoSync: nextAutoSync })
          .catch(() => {}));
    }
    async function importListeners() {
      if (listenerPlan.poolEntries.length && !isImporting) {
        (setIsImporting(true), setStatusMessage(null));
        try {
          let importResult = await onImport(
              listenerPlan.poolEntries.map((proxy) => ({ ...proxy, sourceLabel: `Clash Verge` })),
            ),
            summaryParts = [`已按方案入池 ${listenerPlan.poolEntries.length} 个出口`];
          (importResult.added && summaryParts.push(`新增 ${importResult.added}`),
            importResult.upgraded && summaryParts.push(`补上真实出口 ${importResult.upgraded}`),
            importResult.skipped && summaryParts.push(`已存在 ${importResult.skipped}`),
            setStatusMessage(
              `${summaryParts.join(` · `)}。改完 Clash 配置并重载后，用列表里的测试按钮确认连通性。`,
            ));
        } catch (error) {
          setStatusMessage(error instanceof Error ? `入池失败：${error.message}` : `入池失败`);
        } finally {
          setIsImporting(false);
        }
      }
    }
    return names.length
      ? (0, scope.O.jsxs)(`section`, {
          className: `space-y-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-900/70 dark:bg-brand-950/20`,
          children: [
            (0, scope.O.jsxs)(`div`, {
              className: `flex items-start gap-2`,
              children: [
                (0, scope.O.jsx)(`span`, {
                  className: `grid size-8 shrink-0 place-items-center rounded-lg bg-brand-500 text-white`,
                  children: (0, scope.O.jsx)(scope.Qu, { className: `size-4` }),
                }),
                (0, scope.O.jsxs)(`div`, {
                  className: `min-w-0 flex-1`,
                  children: [
                    (0, scope.O.jsx)(`h4`, {
                      className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
                      children: `生成 listeners 配置（第 1 / 3 步）`,
                    }),
                    (0, scope.O.jsxs)(`p`, {
                      className: `mt-0.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                      children: [
                        `vmess / vless / trojan / hysteria2 这些协议浏览器不能直连，但让 Clash 为每个节点 各开一个本地端口，浏览器就能用了。下面 `,
                        names.length,
                        ` 个节点都还没有自己的端口。`,
                      ],
                    }),
                  ],
                }),
              ],
            }),
            (0, scope.O.jsx)(NodeSelection, {
              names,
              selected: selectedNames,
              onChange: setSelectedNames,
              noteOf: (nodeName) => {
                let port = portsByNodeName.get(nodeName);
                return port ? `:${port}` : ``;
              },
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `flex flex-wrap items-end gap-2`,
              children: [
                (0, scope.O.jsxs)(`label`, {
                  className: `space-y-1`,
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      className: `block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
                      children: `起始端口`,
                    }),
                    (0, scope.O.jsx)(`input`, {
                      value: startPortText,
                      onChange: (event) => setStartPortText(event.target.value.replace(/\D/g, ``)),
                      inputMode: `numeric`,
                      'aria-label': `listener 起始端口`,
                      className: `h-8 w-24 rounded-md border border-black/8 bg-white px-2 text-[11px] tabular-nums text-ink-900 outline-none focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                    }),
                  ],
                }),
                (0, scope.O.jsxs)(`p`, {
                  className: `min-w-0 flex-1 text-[10px] leading-relaxed text-ink-800/50 dark:text-ink-100/40`,
                  children: [
                    `依次递增，避开内核自己占用的 7890 / 7891 / 7897。`,
                    listenerPlan.dropped > 0 &&
                      (0, scope.O.jsxs)(`span`, {
                        className: `text-amber-600 dark:text-amber-400`,
                        children: [`　有 `, listenerPlan.dropped, ` 个节点因端口越界未分配`],
                      }),
                  ],
                }),
              ],
            }),
            (0, scope.O.jsx)(scope.Bc, {
              initial: false,
              children:
                listenerPlan.yaml &&
                (0, scope.O.jsx)(scope.Mu.div, {
                  initial: { opacity: 0, height: 0 },
                  animate: { opacity: 1, height: `auto` },
                  exit: { opacity: 0, height: 0 },
                  className: `overflow-hidden`,
                  children: (0, scope.O.jsxs)(`div`, {
                    className: `space-y-2`,
                    children: [
                      (0, scope.O.jsxs)(`div`, {
                        className: `flex items-center justify-between gap-2`,
                        children: [
                          (0, scope.O.jsxs)(`span`, {
                            className: `min-w-0 text-[10px] font-medium text-ink-800/60 dark:text-ink-100/50`,
                            children: [
                              listenerPlan.entries.length,
                              ` 个 listener · 端口 `,
                              listenerPlan.entries[0].port,
                              `–`,
                              listenerPlan.entries[listenerPlan.entries.length - 1].port,
                            ],
                          }),
                          (0, scope.O.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => void copyYaml(),
                            className: `flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[10px] font-medium text-brand-600 ring-1 ring-black/5 hover:bg-brand-50 dark:bg-ink-900 dark:text-brand-400 dark:ring-white/10`,
                            children: [
                              isYamlCopied
                                ? (0, scope.O.jsx)(scope.o, { className: `size-3` })
                                : (0, scope.O.jsx)(scope.Iu, { className: `size-3` }),
                              isYamlCopied ? `已复制` : `复制配置`,
                            ],
                          }),
                          (0, scope.O.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => void copyScript(),
                            title: `粘进 Clash Verge「扩展配置 → Script」：订阅更新后端口映射自动重建，无需再粘`,
                            className: `flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[10px] font-semibold text-white bg-brand-500 hover:bg-brand-600`,
                            children: [
                              isScriptCopied
                                ? (0, scope.O.jsx)(scope.o, { className: `size-3` })
                                : (0, scope.O.jsx)(scope.Iu, { className: `size-3` }),
                              isScriptCopied ? `脚本已复制` : `复制自动更新脚本`,
                            ],
                          }),
                        ],
                      }),
                      (0, scope.O.jsx)(`pre`, {
                        className: `max-h-40 overflow-auto rounded-lg bg-white px-2.5 py-2 font-mono text-[10px] leading-relaxed text-ink-900 ring-1 ring-black/5 dark:bg-ink-950 dark:text-ink-50 dark:ring-white/10`,
                        children: listenerPlan.yaml,
                      }),
                    ],
                  }),
                }),
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `space-y-2 rounded-lg bg-white/70 px-3 py-2 ring-1 ring-black/5 dark:bg-ink-950/50 dark:ring-white/10`,
              children: [
                (0, scope.O.jsxs)(`div`, {
                  className: `flex flex-wrap items-center gap-2`,
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      className: `text-[10px] font-semibold text-ink-900 dark:text-ink-50`,
                      children: `订阅自动更新`,
                    }),
                    hasSubscriptionSource
                      ? (0, scope.O.jsxs)(scope.O.Fragment, {
                          children: [
                            (0, scope.O.jsx)(`button`, {
                              type: `button`,
                              role: `switch`,
                              'aria-checked': autoSync,
                              onClick: () => void toggleAutoSync(),
                              className: (0, scope.$)(
                                `rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 transition-colors`,
                                autoSync
                                  ? `bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300`
                                  : `bg-ink-100 text-ink-800/50 ring-black/5 dark:bg-ink-900 dark:text-ink-100/40 dark:ring-white/10`,
                              ),
                              children: autoSync ? `已开启 · 每 6 小时检查` : `已关闭`,
                            }),
                            (0, scope.O.jsxs)(`button`, {
                              type: `button`,
                              disabled: isCheckingDrift,
                              onClick: () => void checkListenerDrift(),
                              className: `flex items-center gap-1 rounded-md bg-brand-500 px-2 py-1 text-[10px] font-semibold text-white hover:bg-brand-600 disabled:opacity-40`,
                              children: [
                                isCheckingDrift
                                  ? (0, scope.O.jsx)(scope.m, {
                                      className: `size-3 animate-spin`,
                                    })
                                  : (0, scope.O.jsx)(scope.f, { className: `size-3` }),
                                isCheckingDrift ? `检查中...` : `立即检查`,
                              ],
                            }),
                          ],
                        })
                      : (0, scope.O.jsx)(`span`, {
                          className: `text-[10px] text-ink-800/50 dark:text-ink-100/40`,
                          children: `先在导入页粘一次订阅地址，即可自动跟随更新`,
                        }),
                  ],
                }),
                driftResult &&
                  (0, scope.O.jsx)(`p`, {
                    className: (0, scope.$)(
                      `text-[10px] leading-relaxed`,
                      driftResult.needsResync
                        ? `text-amber-700 dark:text-amber-300`
                        : `text-ink-800/55 dark:text-ink-100/45`,
                    ),
                    children: driftResult.needsResync
                      ? `新增 ${driftResult.added} 个节点 · 需重新复制并粘贴 Script（已自动补进代理池）`
                      : `无新增节点${driftResult.removed ? ` · ${driftResult.removed} 个节点已消失（端口保留，不复用）` : ``}`,
                  }),
              ],
            }),
            (0, scope.O.jsxs)(`p`, {
              className: `text-[10px] leading-relaxed text-brand-700 dark:text-brand-300`,
              children: [
                `推荐:`,
                (0, scope.O.jsx)(`b`, { children: `复制自动更新脚本` }),
                ` → 粘到 Clash Verge 飞鸟云订阅的「右键 → 编辑扩展配置 → Script」并保存。 之后订阅每次更新,Verge 会按这份映射自动重建所有端口,端口由本扩展锁定永不漂移。 想完全回滚:清空那个 Script 文件并重载即可,不留任何痕迹。`,
              ],
            }),
            (0, scope.O.jsxs)(`ol`, {
              className: `space-y-1 rounded-lg bg-white/70 px-3 py-2 text-[10px] leading-relaxed text-ink-800/70 ring-1 ring-black/5 dark:bg-ink-950/50 dark:text-ink-100/60 dark:ring-white/10`,
              children: [
                (0, scope.O.jsxs)(`li`, {
                  children: [
                    (0, scope.O.jsx)(`span`, {
                      className: `font-semibold`,
                      children: `兼容模式`,
                    }),
                    `　复制上面的配置，粘进 Clash Verge 的「扩展配置(Merge)」并保存`,
                    (0, scope.O.jsx)(`span`, {
                      className: `opacity-70`,
                      children: `（不要粘进订阅本身：订阅一更新就被覆盖）`,
                    }),
                  ],
                }),
                (0, scope.O.jsxs)(`li`, {
                  children: [
                    (0, scope.O.jsx)(`span`, { className: `font-semibold`, children: `3 / 3` }),
                    `　在 Clash Verge 里重载 / 重启一次内核，让新端口生效`,
                  ],
                }),
                (0, scope.O.jsx)(`li`, {
                  className: `pt-0.5 opacity-70`,
                  children: `端口已生效后再点下面的按钮入池；之后到「全部节点」逐个测试连通性。`,
                }),
              ],
            }),
            (0, scope.O.jsxs)(`button`, {
              type: `button`,
              disabled: !listenerPlan.poolEntries.length || isImporting,
              onClick: () => void importListeners(),
              className: `flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-40`,
              children: [
                isImporting
                  ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                  : (0, scope.O.jsx)(scope.Xu, { className: `size-3.5` }),
                isImporting
                  ? `入池中...`
                  : `重载完成后，把这 ${listenerPlan.poolEntries.length} 个出口加入代理池`,
              ],
            }),
            statusMessage &&
              (0, scope.O.jsx)(`p`, {
                className: `text-[10px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                children: statusMessage,
              }),
          ],
        })
      : (0, scope.O.jsxs)(`section`, {
          className: `rounded-xl border border-dashed border-ink-200 px-4 py-6 text-center dark:border-ink-700`,
          children: [
            (0, scope.O.jsx)(scope.Xu, {
              className: `mx-auto size-5 text-ink-800/25 dark:text-ink-100/20`,
            }),
            (0, scope.O.jsx)(`p`, {
              className: `mt-2 text-[11px] leading-relaxed text-ink-800/55 dark:text-ink-100/45`,
              children: `先用上面的「读取控制器节点目录」或「从订阅导入」取到节点名， 这里就能替你把每个节点的本地监听端口写出来。`,
            }),
          ],
        });
  }

  Object.assign(scope, {
    jp: ClashConfigImport,
    Fp: parseControllerAddress,
    Vp: findAvailablePort,
    Hp: planListeners,
    Up: formatListenerYaml,
    Wp: formatListenerScript,
    Kp: quoteYamlText,
    qp: listenerToProxy,
    Jp: quoteScriptText,
    Yp: ClashControllerPanel,
    Xp: NodeSelection,
    Zp: ListenerImportPanel,
  });
}
