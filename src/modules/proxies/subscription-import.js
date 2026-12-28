function decodeSubscription(text) {
  let compactText = text.replace(/\s+/g, ``);
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(compactText)) return null;
  try {
    let normalizedBase64 = compactText.replace(/-/g, `+`).replace(/_/g, `/`),
      paddedBase64 = normalizedBase64.padEnd(Math.ceil(normalizedBase64.length / 4) * 4, `=`),
      decodedText = decodeUtf8(atob(paddedBase64));
    return decodedText.includes(`://`) ? decodedText : null;
  } catch {
    return null;
  }
}

function decodeUtf8(binaryText) {
  let bytes = Uint8Array.from(binaryText, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function readUnsupportedNodeName(scheme, uriBody) {
  if (scheme === `vmess`) {
    let decodedText = decodeBase64(uriBody.split(/[?#]/)[0] ?? ``);
    if (!decodedText) return null;
    try {
      let nodeConfig = JSON.parse(decodedText),
        nodeName = nodeConfig.ps ?? nodeConfig.remarks;
      return typeof nodeName == `string` && nodeName.trim() ? nodeName.trim() : null;
    } catch {
      return null;
    }
  }
  let fragmentIndex = uriBody.indexOf(`#`);
  return fragmentIndex < 0 ? null : decodeUriText(uriBody.slice(fragmentIndex + 1)).trim() || null;
}

function parseHostAndPort(addressText) {
  if (addressText.startsWith(`[`)) {
    let closingBracketIndex = addressText.indexOf(`]`);
    if (closingBracketIndex < 0) return null;
    let host = addressText.slice(0, closingBracketIndex + 1),
      portSuffix = addressText.slice(closingBracketIndex + 1);
    return portSuffix
      ? portSuffix.startsWith(`:`)
        ? { host, port: parsePort(portSuffix.slice(1)) ?? void 0 }
        : null
      : { host };
  }
  let colonIndex = addressText.lastIndexOf(`:`);
  if (colonIndex < 0) return addressText ? { host: addressText } : null;
  let host = addressText.slice(0, colonIndex),
    port = parsePort(addressText.slice(colonIndex + 1));
  return !host || port == null ? null : { host, port };
}

function parsePort(portText) {
  if (!/^\d+$/.test(portText)) return null;
  let port = Number(portText);
  return port > 0 && port <= 65535 ? port : null;
}

function parseCredentials(credentialText) {
  if (!credentialText) return {};
  let decodedCredentials = decodeUriText(credentialText);
  if (!decodedCredentials.includes(`:`)) {
    let base64Credentials = decodeBase64(decodedCredentials);
    base64Credentials?.includes(`:`) && (decodedCredentials = base64Credentials);
  }
  let colonIndex = decodedCredentials.indexOf(`:`);
  if (colonIndex < 0) return decodedCredentials ? { username: decodedCredentials } : {};
  let username = decodedCredentials.slice(0, colonIndex),
    password = decodedCredentials.slice(colonIndex + 1);
  return {
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  };
}

function decodeBase64(base64Text) {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(base64Text)) return null;
  try {
    let normalizedBase64 = base64Text.replace(/-/g, `+`).replace(/_/g, `/`);
    return decodeUtf8(
      atob(normalizedBase64.padEnd(Math.ceil(normalizedBase64.length / 4) * 4, `=`)),
    );
  } catch {
    return null;
  }
}

function decodeUriText(encodedText) {
  try {
    return decodeURIComponent(encodedText);
  } catch {
    return encodedText;
  }
}

function isClashYaml(text) {
  return /^\s*proxies\s*:/m.test(text);
}

function readYamlProperty(entryText, propertyName) {
  let propertyMatch = RegExp(`(?:^|[\\s{,])${propertyName}\\s*:\\s*([^,}\\n]+)`, `i`).exec(
    entryText,
  );
  if (!propertyMatch) return null;
  let propertyValue = propertyMatch[1]
      .trim()
      .replace(/\s+#.*$/, ``)
      .trim(),
    quotedValueMatch = /^(['"])(.*)\1$/.exec(propertyValue);
  return (quotedValueMatch ? quotedValueMatch[2] : propertyValue).trim() || null;
}

function describeSkippedNodes(skippedEntries, unsupportedCount) {
  let unsupportedSchemes = [
    ...new Set(
      skippedEntries
        .filter(
          (skippedEntry) => skippedEntry.reason === `unsupported-scheme` && skippedEntry.scheme,
        )
        .map((skippedEntry) => skippedEntry.scheme),
    ),
  ];
  return {
    tone: `info`,
    text: `识别到 ${unsupportedCount} 个节点，都是浏览器不能直连的协议${unsupportedSchemes.length ? `（${unsupportedSchemes.join(`、`)}）` : ``}。已在下方列出它们：复制 listeners 配置 → 粘进 Clash Verge 的 Merge / 扩展配置 → 重载 → 回来点「加入代理池」。`,
    hint: `只想先用起来？展开下面的「检测一个本地端口」，默认 7897 就是 Clash 当前选中的出口（所有账号共用同一个出口）。`,
  };
}

export function registerSubscriptionImport(scope) {
  function LocalProxyImport({ onImport, onBusyChange }) {
    let [host, setHost] = (0, scope.k.useState)(`127.0.0.1`),
      [portText, setPortText] = (0, scope.k.useState)(`7897`),
      [scheme, setScheme] = (0, scope.k.useState)(`http`),
      [isTesting, setIsTesting] = (0, scope.k.useState)(false),
      [testResult, setTestResult] = (0, scope.k.useState)(null),
      port = Number(portText),
      isAddressValid = !!host.trim() && Number.isInteger(port) && port > 0 && port <= 65535;
    async function testConnection() {
      if (isAddressValid && !isTesting) {
        (setIsTesting(true), onBusyChange?.(true), setTestResult(null));
        try {
          let trimmedHost = host.trim(),
            response = await (0, scope.cd)({
              type: `SCAN_LOCAL_PORTS`,
              host: trimmedHost,
              ports: [port],
              scheme,
              withExit: true,
            });
          if (!response.ok) {
            setTestResult({ state: `fail`, title: response.error });
            return;
          }
          let portResult = response.feature?.portScan?.entries[0];
          if (!portResult?.ok) {
            setTestResult({
              state: `fail`,
              title: `${scheme.toUpperCase()}://${trimmedHost}:${port} 不可用`,
              detail: portResult?.message ?? `没有检测到可连接的本机代理服务`,
            });
            return;
          }
          let importResult = await onImport([
              {
                name:
                  trimmedHost === `127.0.0.1` && port === 7897
                    ? `Clash 当前出口`
                    : `${trimmedHost}:${port}`,
                sourceLabel: `本机代理`,
                scheme,
                host: trimmedHost,
                port,
              },
            ]),
            importMessage = importResult.added
              ? `已加入代理池`
              : importResult.upgraded
                ? `已更新代理池`
                : `代理池中已存在`,
            exitLocation = [portResult.country, portResult.ip].filter(Boolean).join(` · `);
          setTestResult({
            state: `ok`,
            title: `${importMessage}：${scheme.toUpperCase()}://${trimmedHost}:${port}`,
            detail: exitLocation
              ? `当前出口 ${exitLocation} · ${portResult.ms}ms`
              : `连通正常 · ${portResult.ms}ms`,
          });
        } catch (error) {
          setTestResult({
            state: `fail`,
            title: error instanceof Error ? error.message : `检测本机代理失败`,
          });
        } finally {
          (setIsTesting(false), onBusyChange?.(false));
        }
      }
    }
    return (0, scope.O.jsxs)(`section`, {
      className: `space-y-4`,
      children: [
        (0, scope.O.jsxs)(`div`, {
          className: `flex items-start gap-2.5`,
          children: [
            (0, scope.O.jsx)(`span`, {
              className: `grid size-8 shrink-0 place-items-center rounded-lg bg-brand-500 text-white`,
              children: (0, scope.O.jsx)(scope.Ku, { className: `size-4` }),
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `min-w-0`,
              children: [
                (0, scope.O.jsx)(`h4`, {
                  className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
                  children: `添加 Clash 本机出口`,
                }),
                (0, scope.O.jsx)(`p`, {
                  className: `mt-0.5 text-[11px] leading-relaxed text-ink-800/55 dark:text-ink-100/45`,
                  children: `默认检测 Clash Verge 的 mixed-port 7897。这个端口会跟随 Clash 当前选中的节点，扩展不会切换节点或修改 Clash 配置。`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `grid grid-cols-[minmax(0,1fr)_88px] gap-2`,
          children: [
            (0, scope.O.jsxs)(`label`, {
              className: `col-span-2 space-y-1 sm:col-span-1`,
              children: [
                (0, scope.O.jsx)(`span`, {
                  className: `block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
                  children: `主机`,
                }),
                (0, scope.O.jsx)(`input`, {
                  value: host,
                  onChange: (event) => setHost(event.target.value),
                  'aria-label': `本机代理主机`,
                  autoComplete: `off`,
                  className: `h-9 w-full rounded-lg border border-black/8 bg-white px-2.5 text-xs text-ink-900 outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/15 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                }),
              ],
            }),
            (0, scope.O.jsxs)(`label`, {
              className: `space-y-1`,
              children: [
                (0, scope.O.jsx)(`span`, {
                  className: `block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
                  children: `端口`,
                }),
                (0, scope.O.jsx)(`input`, {
                  value: portText,
                  onChange: (event) => setPortText(event.target.value.replace(/\D/g, ``)),
                  inputMode: `numeric`,
                  'aria-label': `本机代理端口`,
                  className: `h-9 w-full rounded-lg border border-black/8 bg-white px-2.5 text-xs tabular-nums text-ink-900 outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/15 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          children: [
            (0, scope.O.jsx)(`span`, {
              className: `mb-1 block text-[10px] text-ink-800/55 dark:text-ink-100/45`,
              children: `协议`,
            }),
            (0, scope.O.jsx)(`div`, {
              className: `grid grid-cols-2 gap-1 rounded-lg bg-ink-100 p-1 dark:bg-ink-900`,
              children: scope.Qp.map((schemeOption) =>
                (0, scope.O.jsx)(
                  `button`,
                  {
                    type: `button`,
                    onClick: () => setScheme(schemeOption.value),
                    'aria-pressed': scheme === schemeOption.value,
                    className: (0, scope.$)(
                      `h-8 rounded-md text-[11px] font-medium transition-colors`,
                      scheme === schemeOption.value
                        ? `bg-white text-ink-900 shadow-sm dark:bg-ink-800 dark:text-ink-50`
                        : `text-ink-800/50 hover:text-ink-900 dark:text-ink-100/40 dark:hover:text-ink-50`,
                    ),
                    children: schemeOption.label,
                  },
                  schemeOption.value,
                ),
              ),
            }),
          ],
        }),
        (0, scope.O.jsxs)(`button`, {
          type: `button`,
          disabled: !isAddressValid || isTesting,
          onClick: () => void testConnection(),
          className: `flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-40`,
          children: [
            isTesting
              ? (0, scope.O.jsx)(scope.m, { className: `size-4 animate-spin` })
              : (0, scope.O.jsx)(scope.Ku, { className: `size-4` }),
            isTesting ? `正在检测出口...` : `检测并加入代理池`,
          ],
        }),
        testResult &&
          (0, scope.O.jsxs)(`div`, {
            className: (0, scope.$)(
              `flex items-start gap-2 rounded-lg px-3 py-2.5 ring-1`,
              testResult.state === `ok`
                ? `bg-emerald-500/10 text-emerald-800 ring-emerald-500/20 dark:text-emerald-200`
                : `bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300`,
            ),
            children: [
              testResult.state === `ok`
                ? (0, scope.O.jsx)(scope.t, { className: `mt-0.5 size-4 shrink-0` })
                : (0, scope.O.jsx)(scope.Pu, { className: `mt-0.5 size-4 shrink-0` }),
              (0, scope.O.jsxs)(`div`, {
                className: `min-w-0`,
                children: [
                  (0, scope.O.jsx)(`p`, {
                    className: `break-words text-[11px] font-medium`,
                    children: testResult.title,
                  }),
                  testResult.detail &&
                    (0, scope.O.jsx)(`p`, {
                      className: `mt-0.5 break-words text-[10px] opacity-75`,
                      children: testResult.detail,
                    }),
                ],
              }),
            ],
          }),
      ],
    });
  }

  function isSubscriptionNotice(nodeName) {
    let normalizedName = nodeName.trim().toLowerCase();
    return (
      !normalizedName ||
      scope.tm.some((noticeWord) => normalizedName.includes(noticeWord.toLowerCase()))
    );
  }

  function parseSubscription(subscriptionText) {
    let trimmedText = subscriptionText.trim();
    if (!trimmedText)
      return { nodes: [], skipped: [], duplicates: 0, unsupportedNames: [], format: `unknown` };
    if (isClashYaml(trimmedText))
      return collectUniqueNodes(parseClashYaml(trimmedText), `clash-yaml`);
    let decodedText = decodeSubscription(trimmedText);
    if (decodedText !== null) return collectUniqueNodes(parseProxyLines(decodedText), `base64`);
    let parseResult = parseProxyLines(trimmedText);
    return collectUniqueNodes(
      parseResult,
      parseResult.nodes.length > 0 || parseResult.skips.length > 0 ? `uri-list` : `unknown`,
    );
  }

  function collectUniqueNodes(parseResult, format) {
    let seenAddresses = new Set(),
      uniqueNodes = [],
      duplicateCount = 0;
    for (let node of parseResult.nodes) {
      let nodeAddress = `${node.scheme}://${node.host.toLowerCase()}:${node.port}`;
      seenAddresses.has(nodeAddress)
        ? (duplicateCount += 1)
        : (seenAddresses.add(nodeAddress), uniqueNodes.push(node));
    }
    let skipsByReason = new Map(),
      unsupportedNames = [],
      seenUnsupportedNames = new Set();
    for (let skippedEntry of parseResult.skips) {
      let skipKey = `${skippedEntry.reason}:${skippedEntry.scheme ?? ``}`,
        skipGroup = skipsByReason.get(skipKey);
      (skipGroup
        ? (skipGroup.count += 1)
        : skipsByReason.set(skipKey, {
            reason: skippedEntry.reason,
            ...(skippedEntry.scheme ? { scheme: skippedEntry.scheme } : {}),
            count: 1,
          }),
        skippedEntry.reason === `unsupported-scheme` &&
          skippedEntry.name &&
          !seenUnsupportedNames.has(skippedEntry.name) &&
          !isSubscriptionNotice(skippedEntry.name) &&
          (seenUnsupportedNames.add(skippedEntry.name), unsupportedNames.push(skippedEntry.name)));
    }
    return {
      nodes: uniqueNodes,
      skipped: [...skipsByReason.values()].sort(
        (leftGroup, rightGroup) =>
          rightGroup.count - leftGroup.count ||
          (leftGroup.scheme ?? ``).localeCompare(rightGroup.scheme ?? ``),
      ),
      duplicates: duplicateCount,
      unsupportedNames,
      format,
    };
  }

  function parseProxyLines(text) {
    let parseResult = { nodes: [], skips: [] };
    for (let line of text.split(/\r?\n/)) {
      let proxyText = line.trim().replace(/^[-*]\s+/, ``);
      if (!proxyText || proxyText.startsWith(`#`)) continue;
      let uriMatch = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(proxyText);
      if (!uriMatch) {
        let node = parseProxyAddress(proxyText);
        node && parseResult.nodes.push(node);
        continue;
      }
      let inputScheme = uriMatch[1].toLowerCase(),
        scheme = scope.rm[inputScheme];
      if (!scheme || !scope.em.has(scheme)) {
        let nodeName = readUnsupportedNodeName(inputScheme, uriMatch[2]);
        parseResult.skips.push({
          reason: `unsupported-scheme`,
          scheme: inputScheme,
          ...(nodeName ? { name: nodeName } : {}),
        });
        continue;
      }
      let node = parseProxyUri(scheme, uriMatch[2]);
      node
        ? parseResult.nodes.push(node)
        : parseResult.skips.push({ reason: `malformed`, scheme: inputScheme });
    }
    return parseResult;
  }

  function parseProxyAddress(proxyText) {
    let addressMatch =
      /^(?:(https?|socks4|socks5|socks)\s+)?(\[[^\]]+\]|[^\s:@]+)(?::|\s+)(\d{1,5})$/i.exec(
        proxyText,
      );
    if (!addressMatch) return null;
    let scheme = scope.rm[(addressMatch[1] ?? `http`).toLowerCase()],
      host = addressMatch[2],
      port = Number(addressMatch[3]);
    return !scheme || !host || !Number.isInteger(port) || port < 1 || port > 65535
      ? null
      : {
          name: `${host.replace(/^\[|\]$/g, ``)}:${port}`,
          scheme: (0, scope.Cd)({ scheme, host }),
          host: host.replace(/^\[|\]$/g, ``),
          port,
          sourceLabel: `手动导入`,
        };
  }

  function parseProxyUri(scheme, uriBody) {
    let fragmentIndex = uriBody.indexOf(`#`),
      nodeName = fragmentIndex >= 0 ? decodeUriText(uriBody.slice(fragmentIndex + 1)).trim() : ``,
      addressText = fragmentIndex >= 0 ? uriBody.slice(0, fragmentIndex) : uriBody;
    if (((addressText = addressText.split(/[/?]/)[0] ?? ``), !addressText)) return null;
    let credentialText = ``,
      credentialSeparatorIndex = addressText.lastIndexOf(`@`);
    credentialSeparatorIndex >= 0 &&
      ((credentialText = addressText.slice(0, credentialSeparatorIndex)),
      (addressText = addressText.slice(credentialSeparatorIndex + 1)));
    let address = parseHostAndPort(addressText);
    if (!address) return null;
    let port = address.port ?? scope.im[scheme];
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    let { username, password } = parseCredentials(credentialText);
    return {
      name: nodeName || `${address.host}:${port}`,
      scheme: (0, scope.Cd)({ scheme, host: address.host }),
      host: address.host,
      port,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
    };
  }

  function parseClashYaml(yamlText) {
    let parseResult = { nodes: [], skips: [] },
      lines = yamlText.split(/\r?\n/),
      isInProxySection = false,
      entryLines = [],
      appendProxyEntry = () => {
        if (!entryLines.length) return;
        let node = parseClashProxy(
          entryLines.join(`
`),
          parseResult,
        );
        (node && parseResult.nodes.push(node), (entryLines = []));
      };
    for (let line of lines)
      /^\s*proxies\s*:/.test(line)
        ? (isInProxySection = true)
        : isInProxySection &&
          (/^[^\s#-]/.test(line)
            ? (appendProxyEntry(), (isInProxySection = false))
            : /^\s*-\s/.test(line)
              ? (appendProxyEntry(), entryLines.push(line.replace(/^\s*-\s/, ``)))
              : entryLines.length && line.trim() && entryLines.push(line.trim()));
    return (appendProxyEntry(), parseResult);
  }

  function parseClashProxy(entryText, parseResult) {
    let proxyType = readYamlProperty(entryText, `type`)?.toLowerCase();
    if (!proxyType) return null;
    let normalizedScheme = scope.rm[proxyType];
    if (!normalizedScheme || !scope.em.has(normalizedScheme)) {
      let nodeName = readYamlProperty(entryText, `name`);
      return (
        parseResult.skips.push({
          reason: `unsupported-scheme`,
          scheme: proxyType,
          ...(nodeName ? { name: nodeName } : {}),
        }),
        null
      );
    }
    let host = readYamlProperty(entryText, `server`),
      port = parsePort(readYamlProperty(entryText, `port`) ?? ``);
    if (!host || port == null)
      return (parseResult.skips.push({ reason: `malformed`, scheme: proxyType }), null);
    let useTls = readYamlProperty(entryText, `tls`)?.toLowerCase() === `true`,
      scheme = normalizedScheme === `http` && useTls ? `https` : normalizedScheme,
      username = readYamlProperty(entryText, `username`),
      password = readYamlProperty(entryText, `password`);
    return {
      name: readYamlProperty(entryText, `name`) || `${host}:${port}`,
      scheme: (0, scope.Cd)({ scheme, host }),
      host,
      port,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
    };
  }

  function SubscriptionImportPanel({ onImport, onNamesParsed, onBusyChange }) {
    let [subscriptionUrl, setSubscriptionUrl] = (0, scope.k.useState)(``),
      [proxyText, setProxyText] = (0, scope.k.useState)(``),
      [isImporting, setIsImporting] = (0, scope.k.useState)(false),
      [statusMessage, setStatusMessage] = (0, scope.k.useState)(null);
    async function importSubscription(subscriptionText) {
      let parseResult = parseSubscription(subscriptionText);
      if ((onNamesParsed?.(parseResult.unsupportedNames), !parseResult.nodes.length)) {
        if (parseResult.unsupportedNames.length) {
          setStatusMessage(
            describeSkippedNodes(parseResult.skipped, parseResult.unsupportedNames.length),
          );
          return;
        }
        throw Error(`没有识别到代理地址，请使用 host:port 或 http/socks 地址`);
      }
      let importResult = await onImport(
          parseResult.nodes.map((node) =>
            (0, scope.wm)(node.host) ? { ...node, sourceLabel: `Clash Verge` } : node,
          ),
        ),
        summaryParts = [
          importResult.added ? `新增 ${importResult.added} 个` : ``,
          importResult.upgraded ? `补全 ${importResult.upgraded} 个` : ``,
          importResult.skipped ? `已有 ${importResult.skipped} 个` : ``,
          parseResult.unsupportedNames.length
            ? `另有 ${parseResult.unsupportedNames.length} 个节点需要 Clash listener`
            : ``,
        ].filter(Boolean);
      setStatusMessage({
        tone: `ok`,
        text: summaryParts.length ? summaryParts.join(`，`) : `代理已经在列表中`,
      });
    }
    async function importFromUrl() {
      if (subscriptionUrl.trim() && !isImporting) {
        (setIsImporting(true), onBusyChange?.(true), setStatusMessage(null));
        try {
          let response = await (0, scope.cd)({
            type: `FETCH_SUBSCRIPTION`,
            url: subscriptionUrl.trim(),
          });
          if (!response.ok) throw Error(response.error);
          (await scope.ld
            .set(scope.ud.subscriptionSource, {
              url: subscriptionUrl.trim(),
              autoSync: true,
              lastCheckedAt: Date.now(),
            })
            .catch(() => {}),
            await importSubscription(response.feature?.subscription?.text ?? ``));
        } catch (error) {
          setStatusMessage({
            tone: `err`,
            text: error instanceof Error ? error.message : `订阅导入失败`,
          });
        } finally {
          (setIsImporting(false), onBusyChange?.(false));
        }
      }
    }
    async function importFromText() {
      if (proxyText.trim() && !isImporting) {
        (setIsImporting(true), onBusyChange?.(true), setStatusMessage(null));
        try {
          await importSubscription(proxyText);
        } catch (error) {
          setStatusMessage({
            tone: `err`,
            text: error instanceof Error ? error.message : `代理导入失败`,
          });
        } finally {
          (setIsImporting(false), onBusyChange?.(false));
        }
      }
    }
    return (0, scope.O.jsxs)(`div`, {
      className: `space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/40`,
      children: [
        (0, scope.O.jsxs)(`div`, {
          className: `flex items-center gap-2`,
          children: [
            (0, scope.O.jsx)(`span`, {
              className: `grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white`,
              children: (0, scope.O.jsx)(scope.s, { className: `size-4` }),
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `min-w-0`,
              children: [
                (0, scope.O.jsx)(`p`, {
                  className: `text-sm font-semibold text-slate-900 dark:text-slate-100`,
                  children: `订阅地址`,
                }),
                (0, scope.O.jsx)(`p`, {
                  className: `mt-0.5 text-xs text-slate-500 dark:text-slate-400`,
                  children: `粘贴地址后直接导入`,
                }),
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`div`, {
          className: `flex gap-2`,
          children: [
            (0, scope.O.jsx)(`input`, {
              value: subscriptionUrl,
              onChange: (event) => setSubscriptionUrl(event.target.value),
              onKeyDown: (event) => {
                event.key === `Enter` && importFromUrl();
              },
              placeholder: `https://...`,
              'aria-label': `代理订阅地址`,
              className: `h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100`,
            }),
            (0, scope.O.jsxs)(`button`, {
              type: `button`,
              disabled: !subscriptionUrl.trim() || isImporting,
              onClick: () => void importFromUrl(),
              className: `flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-40`,
              children: [
                isImporting
                  ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                  : (0, scope.O.jsx)(scope.l, { className: `size-3.5` }),
                `导入`,
              ],
            }),
          ],
        }),
        (0, scope.O.jsxs)(`details`, {
          className: `group`,
          children: [
            (0, scope.O.jsxs)(`summary`, {
              className: `flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-300`,
              children: [(0, scope.O.jsx)(scope.Ru, { className: `size-3.5` }), `直接粘贴代理地址`],
            }),
            (0, scope.O.jsxs)(`div`, {
              className: `mt-2 space-y-2`,
              children: [
                (0, scope.O.jsx)(`textarea`, {
                  value: proxyText,
                  onChange: (event) => setProxyText(event.target.value),
                  placeholder: `127.0.0.1:7890
socks5://127.0.0.1:7891`,
                  'aria-label': `代理地址列表`,
                  rows: 4,
                  className: `w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[13px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100`,
                }),
                (0, scope.O.jsxs)(`button`, {
                  type: `button`,
                  disabled: !proxyText.trim() || isImporting,
                  onClick: () => void importFromText(),
                  className: `flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-40`,
                  children: [
                    isImporting
                      ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                      : (0, scope.O.jsx)(scope.Ru, { className: `size-3.5` }),
                    `导入这些地址`,
                  ],
                }),
              ],
            }),
          ],
        }),
        statusMessage &&
          (0, scope.O.jsxs)(`div`, {
            role: `status`,
            className: (0, scope.$)(
              `space-y-1 rounded-md px-3 py-2 text-xs leading-relaxed`,
              statusMessage.tone === `ok` &&
                `bg-emerald-50 text-emerald-700 dark:bg-emerald-950/25 dark:text-emerald-300`,
              statusMessage.tone === `info` &&
                `bg-amber-50 text-amber-700 dark:bg-amber-950/25 dark:text-amber-300`,
              statusMessage.tone === `err` &&
                `bg-rose-50 text-rose-700 dark:bg-rose-950/25 dark:text-rose-300`,
            ),
            children: [
              (0, scope.O.jsx)(`p`, { children: statusMessage.text }),
              statusMessage.hint &&
                (0, scope.O.jsx)(`p`, { className: `opacity-75`, children: statusMessage.hint }),
            ],
          }),
      ],
    });
  }

  Object.assign(scope, {
    $p: LocalProxyImport,
    nm: isSubscriptionNotice,
    am: parseSubscription,
    om: collectUniqueNodes,
    sm: decodeSubscription,
    cm: decodeUtf8,
    lm: parseProxyLines,
    um: parseProxyAddress,
    dm: readUnsupportedNodeName,
    fm: parseProxyUri,
    pm: parseHostAndPort,
    mm: parsePort,
    hm: parseCredentials,
    gm: decodeBase64,
    _m: decodeUriText,
    vm: isClashYaml,
    ym: parseClashYaml,
    bm: parseClashProxy,
    xm: readYamlProperty,
    Sm: describeSkippedNodes,
    Cm: SubscriptionImportPanel,
  });
}
