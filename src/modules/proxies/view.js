import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';

export let ProxyManagementView, AccountProxyEditor, BatchProxyAssignment, SubscriptionImportPanel;
export const sharedUiRuntime = createUiModuleRuntime({
  bindingNames: [
    'wd',
    'Td',
    '$',
    '$f',
    'ep',
    'tp',
    'np',
    'rp',
    'ip',
    'ap',
    'op',
    'sp',
    'cp',
    'lp',
    'up',
    'dp',
    'fp',
    'pp',
    'mp',
    'hp',
    'gp',
    '_p',
    'vp',
    'yp',
    'bp',
    'xp',
    'Sp',
    'Cp',
    'wp',
    'Tp',
    'Ep',
    'Dp',
    'Op',
    'kp',
    'Ap',
    'jp',
    'Mp',
    'Np',
    'Pp',
    'Fp',
    'Ip',
    'Lp',
    'Rp',
    'zp',
    'Bp',
    'Vp',
    'Hp',
    'Up',
    'Wp',
    'Gp',
    'Kp',
    'qp',
    'Jp',
    'Yp',
    'Xp',
    'Zp',
    'Qp',
    '$p',
    'em',
    'tm',
    'nm',
    'rm',
    'im',
    'am',
    'om',
    'sm',
    'cm',
    'lm',
    'um',
    'dm',
    'fm',
    'pm',
    'mm',
    'hm',
    'gm',
    '_m',
    'vm',
    'ym',
    'bm',
    'xm',
    'Sm',
    'Cm',
    'wm',
    'Tm',
    'Em',
  ],
  publish(name, value) {
    switch (name) {
      case 'Em':
        ProxyManagementView = value;
        break;
      case '_p':
        AccountProxyEditor = value;
        break;
      case 'Ap':
        BatchProxyAssignment = value;
        break;
      case 'Cm':
        SubscriptionImportPanel = value;
        break;
    }
  },
  register(scope) {
    scope.wd = function wd(account, site, proxies) {
      let proxyMode = account.proxyMode ?? `inherit`;
      if (proxyMode === `none`) return { kind: `direct` };
      if (proxyMode === `custom`) {
        let customProxy = account.customProxy;
        return !customProxy?.host || !customProxy.port
          ? { kind: `invalid`, label: `自定义代理未填完` }
          : { kind: `proxy`, label: `${customProxy.host}:${customProxy.port}`, inherited: !1 };
      }
      let proxyId = proxyMode === `pool` ? account.proxyId : site.proxyId;
      if (!proxyId)
        return proxyMode === `pool`
          ? { kind: `invalid`, label: `未选择代理池节点` }
          : { kind: `direct` };
      let proxy = proxies.find((proxy) => proxy.id === proxyId);
      return proxy
        ? (0, scope.xd)(proxy)
          ? { kind: `name-only`, label: proxy.name }
          : {
              kind: `proxy`,
              label: proxy.name || `${proxy.host}:${proxy.port}`,
              inherited: proxyMode === `inherit`,
            }
        : { kind: `invalid`, label: `代理已被删除` };
    };
    scope.Td = function Td(account, site, proxies) {
      let proxyMode = account.proxyMode ?? `inherit`;
      if (proxyMode === `none`) return;
      if (proxyMode === `custom`) {
        let customProxy = account.customProxy;
        return customProxy?.host && customProxy.port
          ? `${(0, scope.Cd)(customProxy)}://${customProxy.host}:${customProxy.port}`
          : void 0;
      }
      let proxyId = proxyMode === `pool` ? account.proxyId : site.proxyId;
      if (!proxyId) return;
      let proxy = proxies.find((proxy) => proxy.id === proxyId);
      if (proxy && !(0, scope.xd)(proxy))
        return `${(0, scope.Cd)(proxy)}://${proxy.host}:${proxy.port}`;
    };
    scope.$ = function $(...classNames) {
      return (0, scope.Qf)((0, scope.Dd)(classNames));
    };
    scope.tp = function tp(adapterFamily) {
      return typeof adapterFamily == `string` && Object.values(scope.nd).includes(adapterFamily);
    };
    scope.np = function np(siteType) {
      return siteType === scope.td.SUB2API
        ? scope.nd.SUB2API
        : siteType === scope.td.VO_API_V2
          ? scope.nd.VO_API_V2
          : siteType && scope.ep.has(siteType)
            ? scope.nd.NEW_API
            : scope.nd.UNSUPPORTED;
    };
    scope.rp = function rp(path) {
      let trimmedPath = path?.trim();
      if (trimmedPath) return trimmedPath.startsWith(`/`) ? trimmedPath : `/${trimmedPath}`;
    };
    scope.ip = function ip(site) {
      let adapter = site.adapter,
        adapterFamily = (0, scope.tp)(adapter?.family)
          ? adapter.family
          : (0, scope.np)(adapter?.siteType),
        checkinPath =
          adapter && Object.prototype.hasOwnProperty.call(adapter, `checkinPath`)
            ? (0, scope.rp)(adapter?.checkinPath)
            : scope.$f[adapterFamily].checkinPath,
        checkinPathPatterns = (adapter?.checkin?.pathPatterns ?? [])
          .map((pathPattern) => (0, scope.rp)(pathPattern.replace(/\*$/, ``)))
          .filter((pathPattern) => !!pathPattern),
        checkinTitleWords = (adapter?.checkin?.titleWords ?? [])
          .map((titleWord) => titleWord.trim())
          .filter(Boolean);
      return {
        family: adapterFamily,
        ...(adapter?.siteType ? { siteType: adapter.siteType } : {}),
        ...(checkinPath ? { checkinPath: checkinPath } : {}),
        checkinPathPatterns: checkinPathPatterns,
        checkinTitleWords: checkinTitleWords,
      };
    };
    scope.sp = function sp(yamlText) {
      let lines = yamlText.replace(/^\uFEFF/, ``).split(/\r?\n/),
        listeners = (0, scope.cp)(lines, `listeners`),
        proxyEntries = (0, scope.cp)(lines, `proxies`),
        proxyGroups = (0, scope.cp)(lines, `proxy-groups`),
        proxyNames = new Set(
          proxyEntries.map((proxyEntry) => proxyEntry.name?.trim()).filter(Boolean),
        ),
        noticeNames = new Set([...proxyNames].filter(scope.fp)),
        realNodeNames = new Set([...proxyNames].filter((proxyName) => !noticeNames.has(proxyName))),
        groupNames = new Set(
          proxyGroups.map((proxyGroup) => proxyGroup.name?.trim()).filter(Boolean),
        ),
        hasProxyCatalog = proxyEntries.length > 0,
        nodes = [],
        boundNodeNames = new Set(),
        listenerAddresses = new Set(),
        skippedCount = 0,
        groupListenerCount = 0,
        staleListenerCount = 0;
      for (let listener of listeners) {
        let scheme = scope.op[listener.type?.toLowerCase() ?? ``],
          port = Number(listener.port),
          nodeName = listener.proxy?.trim();
        if (!scheme || !nodeName || !Number.isInteger(port) || port <= 0 || port > 65535) {
          skippedCount += 1;
          continue;
        }
        let listenerAddress = `${scheme}:${port}`;
        if (listenerAddresses.has(listenerAddress)) skippedCount += 1;
        else {
          if ((listenerAddresses.add(listenerAddress), hasProxyCatalog)) {
            if (noticeNames.has(nodeName)) {
              skippedCount += 1;
              continue;
            }
            if (groupNames.has(nodeName)) {
              ((groupListenerCount += 1), (skippedCount += 1));
              continue;
            }
            if (!realNodeNames.has(nodeName)) {
              ((staleListenerCount += 1), (skippedCount += 1));
              continue;
            }
            if (boundNodeNames.has(nodeName)) {
              skippedCount += 1;
              continue;
            }
            boundNodeNames.add(nodeName);
          }
          nodes.push({
            name: nodeName,
            scheme: scheme,
            host: `127.0.0.1`,
            port: port,
            sourceLabel: `Clash Verge`,
          });
        }
      }
      return {
        nodes: nodes,
        skipped: skippedCount,
        catalog: {
          detected: hasProxyCatalog,
          totalEntries: proxyNames.size,
          realNodes: realNodeNames.size,
          noticeEntries: noticeNames.size,
          fixedNodes: hasProxyCatalog ? boundNodeNames.size : nodes.length,
          missingListenerNames: hasProxyCatalog
            ? [...realNodeNames].filter((nodeName) => !boundNodeNames.has(nodeName))
            : [],
          groupListeners: groupListenerCount,
          staleListeners: staleListenerCount,
        },
      };
    };
    scope.cp = function cp(lines, sectionName) {
      let entries = [],
        currentEntry = null,
        isInSection = !1,
        sectionPattern = RegExp(`^${(0, scope.pp)(sectionName)}\\s*:\\s*(?:#.*)?$`),
        appendCurrentEntry = () => {
          (currentEntry && entries.push(currentEntry), (currentEntry = null));
        };
      for (let line of lines) {
        if (!isInSection) {
          sectionPattern.test(line) && (isInSection = !0);
          continue;
        }
        if (/^[^\s#-][^:]*\s*:/.test(line)) {
          appendCurrentEntry();
          break;
        }
        let listItemMatch = /^\s*-\s*(.*?)\s*$/.exec(line);
        if (listItemMatch) {
          appendCurrentEntry();
          let itemText = listItemMatch[1].trim(),
            propertyMatch = /^([\w-]+)\s*:\s*(.*?)\s*$/.exec(itemText);
          propertyMatch
            ? ((currentEntry = {}),
              (currentEntry[propertyMatch[1]] = (0, scope.mp)(propertyMatch[2])))
            : (currentEntry =
                itemText.startsWith(`{`) && itemText.endsWith(`}`)
                  ? (0, scope.lp)(itemText)
                  : null);
          continue;
        }
        let propertyMatch = /^\s+([\w-]+)\s*:\s*(.*?)\s*$/.exec(line);
        currentEntry &&
          propertyMatch &&
          (currentEntry[propertyMatch[1]] = (0, scope.mp)(propertyMatch[2]));
      }
      return (isInSection && appendCurrentEntry(), entries);
    };
    scope.lp = function lp(inlineObject) {
      let propertyText = inlineObject.trim().slice(1, -1),
        properties = {};
      for (let property of (0, scope.up)(propertyText)) {
        let colonIndex = (0, scope.dp)(property);
        if (colonIndex < 0) continue;
        let propertyName = property.slice(0, colonIndex).trim();
        /^[\w-]+$/.test(propertyName) &&
          (properties[propertyName] = (0, scope.mp)(property.slice(colonIndex + 1)));
      }
      return properties;
    };
    scope.up = function up(text) {
      let parts = [],
        partStartIndex = 0,
        quoteCharacter = ``,
        isEscaped = !1,
        nestingDepth = 0;
      for (let characterIndex = 0; characterIndex < text.length; characterIndex += 1) {
        let character = text[characterIndex];
        if (quoteCharacter) {
          if (quoteCharacter === `"` && character === `\\` && !isEscaped) {
            isEscaped = !0;
            continue;
          }
          (character === quoteCharacter && !isEscaped && (quoteCharacter = ``), (isEscaped = !1));
        } else
          character === `"` || character === `'`
            ? (quoteCharacter = character)
            : character === `{` || character === `[`
              ? (nestingDepth += 1)
              : character === `}` || character === `]`
                ? (nestingDepth = Math.max(0, nestingDepth - 1))
                : character === `,` &&
                  nestingDepth === 0 &&
                  (parts.push(text.slice(partStartIndex, characterIndex)),
                  (partStartIndex = characterIndex + 1));
      }
      return (parts.push(text.slice(partStartIndex)), parts);
    };
    scope.dp = function dp(text) {
      let quoteCharacter = ``,
        isEscaped = !1,
        nestingDepth = 0;
      for (let characterIndex = 0; characterIndex < text.length; characterIndex += 1) {
        let character = text[characterIndex];
        if (quoteCharacter) {
          if (quoteCharacter === `"` && character === `\\` && !isEscaped) {
            isEscaped = !0;
            continue;
          }
          (character === quoteCharacter && !isEscaped && (quoteCharacter = ``), (isEscaped = !1));
        } else if (character === `"` || character === `'`) quoteCharacter = character;
        else if (character === `{` || character === `[`) nestingDepth += 1;
        else if (character === `}` || character === `]`)
          nestingDepth = Math.max(0, nestingDepth - 1);
        else if (character === `:` && nestingDepth === 0) return characterIndex;
      }
      return -1;
    };
    scope.fp = function fp(nodeName) {
      let trimmedName = nodeName.trim();
      return (
        /^(?:剩余流量|距离下次重置|套餐到期|有超过.*节点|每次使用前更新订阅|电报群|防失联)/u.test(
          trimmedName,
        ) ||
        /^(?:remaining\s+traffic|traffic\s+remaining|reset\s+in|expires?\s+(?:in|at|on))/iu.test(
          trimmedName,
        )
      );
    };
    scope.pp = function pp(text) {
      return text.replace(/[.*+?^${}()|[\]\\]/g, `\\$&`);
    };
    scope.mp = function mp(scalarText) {
      let uncommentedText = (0, scope.hp)(scalarText.trim()).trim(),
        quotedValueMatch = /^(['"])([\s\S]*)\1$/.exec(uncommentedText);
      return quotedValueMatch
        ? quotedValueMatch[1] === `'`
          ? quotedValueMatch[2].replace(/''/g, `'`)
          : quotedValueMatch[2].replace(/\\"/g, `"`).replace(/\\\\/g, `\\`)
        : uncommentedText;
    };
    scope.hp = function hp(text) {
      let quoteCharacter = ``;
      for (let characterIndex = 0; characterIndex < text.length; characterIndex += 1) {
        let character = text[characterIndex];
        if ((character === `"` || character === `'`) && text[characterIndex - 1] !== `\\`)
          quoteCharacter = quoteCharacter === character ? `` : quoteCharacter || character;
        else if (
          character === `#` &&
          !quoteCharacter &&
          (characterIndex === 0 || /\s/.test(text[characterIndex - 1]))
        )
          return text.slice(0, characterIndex);
      }
      return text;
    };
    scope.gp = function gp(portResults) {
      let totalCount = portResults.length;
      if (!totalCount)
        return {
          kind: `no-local-ports`,
          title: `代理池里没有本机端口条目`,
          hint: `先在导入页粘贴订阅并生成 listeners 配置。`,
          passed: 0,
          total: 0,
        };
      let passedCount = portResults.filter((portResult) => portResult.test.ok).length;
      if (passedCount === totalCount)
        return {
          kind: `ok`,
          title: `${totalCount} 个端口全部连通`,
          passed: passedCount,
          total: totalCount,
        };
      let closedPorts = portResults.filter((portResult) => portResult.probe === `closed`),
        failedListeningPorts = portResults.filter(
          (portResult) => portResult.probe === `listening` && !portResult.test.ok,
        );
      if (passedCount === 0 && closedPorts.length === totalCount)
        return {
          kind: `listener-missing`,
          title: `${totalCount} 个端口没有一个在监听`,
          hint: `说明 Clash Verge 还没用上这份配置:确认已「复制自动更新脚本」并且粘进了对应订阅的扩展配置 → Script,然后重载内核。若刚重载过,再等几秒。`,
          passed: passedCount,
          total: totalCount,
        };
      if (passedCount === 0 && failedListeningPorts.length === totalCount)
        return {
          kind: `node-mismatch`,
          title: `${totalCount} 个端口都在监听,但全部连不通`,
          hint: `端口本身是好的,失败在节点这一层。最常见的原因是 Clash Verge 当前激活的订阅不是生成脚本时用的那一份(节点名对不上会被内核拒绝),或这些节点确实已失效。先在「全部节点」逐个测活,并确认 Verge 里激活的是飞鸟云订阅。`,
          passed: passedCount,
          total: totalCount,
        };
      let closedPortsMessage = closedPorts.length ? `${closedPorts.length} 个端口没人监听` : ``,
        failedListeningPortsMessage = failedListeningPorts.length
          ? `${failedListeningPorts.length} 个端口在监听但连不通`
          : ``,
        unknownPortCount =
          totalCount - passedCount - closedPorts.length - failedListeningPorts.length;
      return {
        kind: `partial`,
        title: `${passedCount}/${totalCount} 个端口连通`,
        hint:
          [
            closedPortsMessage && `${closedPortsMessage}(脚本可能只生效了一部分,重载一次内核试试)`,
            failedListeningPortsMessage && `${failedListeningPortsMessage}(节点失效或名字对不上)`,
            unknownPortCount > 0 && `${unknownPortCount} 个非本机端口无法用这种方式判断`,
          ]
            .filter(Boolean)
            .join(`;`) || `对失败项逐个排查。`,
        passed: passedCount,
        total: totalCount,
      };
    };
    scope._p = function _p({
      open: open,
      initialProxyId: initialProxyId,
      proxies: proxies,
      accounts: accounts,
      sites: sites,
      onAssign: onAssign,
      onSetAccountProxy: onSetAccountProxy,
      onShowImport: onShowImport,
      disabled: disabled = !1,
      onBusyChange: onBusyChange,
      onProxyChange: onProxyChange,
    }) {
      let availableProxies = (0, scope.k.useMemo)(
          () => proxies.filter((proxy) => !(0, scope.xd)(proxy)),
          [proxies],
        ),
        [selectedProxyId, setSelectedProxyId] = (0, scope.k.useState)(initialProxyId ?? ``),
        [selectedAccountIds, setSelectedAccountIds] = (0, scope.k.useState)(new Set()),
        [searchText, setSearchText] = (0, scope.k.useState)(``),
        [isAssigning, setIsAssigning] = (0, scope.k.useState)(!1),
        [releasingAccountId, setReleasingAccountId] = (0, scope.k.useState)(null),
        [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
        operationActiveRef = (0, scope.k.useRef)(!1),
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
      function ie(accountId) {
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
      function ae() {
        (setStatusMessage(null),
          setSelectedAccountIds((previousAccountIds) => {
            let nextAccountIds = new Set(previousAccountIds);
            for (let account of visibleAccounts)
              allVisibleSelected
                ? nextAccountIds.delete(account.id)
                : nextAccountIds.add(account.id);
            return nextAccountIds;
          }));
      }
      async function F() {
        if (disabled || !selectedProxy || operationActiveRef.current || !selectedAccountIds.size)
          return;
        let assignments = selectedAccounts.map((account) => ({
          accountId: account.id,
          proxyId: selectedProxy.id,
          pinned: !0,
        }));
        if (assignments.length) {
          ((operationActiveRef.current = !0),
            setIsAssigning(!0),
            onBusyChange?.(!0),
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
              error: !0,
            });
          } finally {
            ((operationActiveRef.current = !1), setIsAssigning(!1), onBusyChange?.(!1));
          }
        }
      }
      async function I(account) {
        if (!(disabled || operationActiveRef.current)) {
          ((operationActiveRef.current = !0),
            setReleasingAccountId(account.id),
            onBusyChange?.(!0),
            setStatusMessage(null));
          try {
            (await onSetAccountProxy(account.id, { proxyMode: `inherit` }),
              setStatusMessage({
                text: `${account.label || account.username} 已取消绑定，将跟随站点设置。`,
              }));
          } catch (error) {
            setStatusMessage({
              text: error instanceof Error ? error.message : `取消绑定失败，请重试。`,
              error: !0,
            });
          } finally {
            ((operationActiveRef.current = !1), setReleasingAccountId(null), onBusyChange?.(!1));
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
                        onChange: ae,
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
                                        onChange: () => ie(account.id),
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
                                        onClick: () => void I(account),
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
                    onClick: () => void F(),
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
    };
    scope.vp = function vp(account) {
      let proxyMode = account.proxyMode ?? `inherit`;
      return proxyMode === `pool`
        ? !!account.proxyId && account.proxyPinned === !0
        : proxyMode === `custom` || proxyMode === `none`;
    };
    scope.yp = function yp(accounts, proxyIds, assignmentMode = `unassigned`) {
      if (!proxyIds.length) return { assignments: [], skipped: 0, unusedProxies: 0 };
      let eligibleAccounts =
        assignmentMode === `all`
          ? [...accounts]
          : accounts.filter((account) => !(0, scope.vp)(account));
      return {
        assignments: eligibleAccounts.map((account, accountIndex) => ({
          accountId: account.id,
          proxyId: proxyIds[accountIndex % proxyIds.length],
        })),
        skipped: accounts.length - eligibleAccounts.length,
        unusedProxies: Math.max(0, proxyIds.length - eligibleAccounts.length),
      };
    };
    scope.Sp = function Sp(nodeName) {
      let trimmedName = nodeName.trim();
      if (!trimmedName) return { ...scope.xp };
      for (let patternIndex of [0, 1])
        for (let region of scope.bp) {
          let regionPattern = region.patterns[patternIndex];
          if (regionPattern && regionPattern.test(trimmedName))
            return { key: region.key, label: region.label };
        }
      return { ...scope.xp };
    };
    scope.Cp = function Cp(items, getNodeName) {
      let groupsByRegion = new Map();
      for (let item of items) {
        let region = (0, scope.Sp)(getNodeName(item)),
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
    };
    scope.wp = function wp(proxies, accounts, excludedAccountIds) {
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
            let regionKey = (0, scope.Sp)(proxy.name).key,
              regionCandidates = candidatesByRegion.get(regionKey);
            regionCandidates
              ? regionCandidates.push(candidate)
              : candidatesByRegion.set(regionKey, [candidate]);
          }),
        { byRegion: candidatesByRegion, all: allCandidates }
      );
    };
    scope.Tp = function Tp(candidates) {
      return candidates.reduce(
        (leastUsedCandidate, candidate) =>
          !leastUsedCandidate ||
          candidate.used < leastUsedCandidate.used ||
          (candidate.used === leastUsedCandidate.used && candidate.order < leastUsedCandidate.order)
            ? candidate
            : leastUsedCandidate,
        void 0,
      );
    };
    scope.Ep = function Ep(candidatePool, regionKey, allowCrossRegion) {
      let regionCandidate = (0, scope.Tp)(candidatePool.byRegion.get(regionKey) ?? []);
      if (regionCandidate) return { candidate: regionCandidate, crossRegion: !1 };
      if (!allowCrossRegion) return;
      let fallbackCandidate = (0, scope.Tp)(candidatePool.all);
      return fallbackCandidate ? { candidate: fallbackCandidate, crossRegion: !0 } : void 0;
    };
    scope.Dp = function Dp(accounts, proxies) {
      let proxiesById = new Map(proxies.map((proxy) => [proxy.id, proxy]));
      return accounts.filter((account) => {
        if ((account.proxyMode ?? `inherit`) !== `pool` || !account.proxyId) return !1;
        let proxy = proxiesById.get(account.proxyId);
        return !!proxy && (0, scope.xd)(proxy);
      });
    };
    scope.Op = function Op(accounts, proxies, allowCrossRegion = !0) {
      let proxiesById = new Map(proxies.map((proxy) => [proxy.id, proxy])),
        nameOnlyAccounts = (0, scope.Dp)(accounts, proxies);
      if (!nameOnlyAccounts.length) return { assignments: [], crossRegion: 0, unresolved: [] };
      let candidatePool = (0, scope.wp)(
          proxies,
          accounts,
          new Set(nameOnlyAccounts.map((account) => account.id)),
        ),
        assignments = [],
        unresolvedAccounts = [],
        crossRegionCount = 0;
      for (let account of nameOnlyAccounts) {
        let currentProxy = proxiesById.get(account.proxyId),
          replacement = (0, scope.Ep)(
            candidatePool,
            (0, scope.Sp)(currentProxy.name).key,
            allowCrossRegion,
          );
        replacement
          ? (replacement.crossRegion && (crossRegionCount += 1),
            (replacement.candidate.used += 1),
            assignments.push({ accountId: account.id, proxyId: replacement.candidate.id }))
          : unresolvedAccounts.push({ accountId: account.id, proxyName: currentProxy.name });
      }
      return {
        assignments: assignments,
        crossRegion: crossRegionCount,
        unresolved: unresolvedAccounts,
      };
    };
    scope.Ap = function Ap({
      proxies: proxies,
      pool: pool,
      accounts: accounts,
      onAssign: onAssign,
      disabled: disabled = !1,
      onBusyChange: onBusyChange,
      onTestProxy: onTestProxy,
    }) {
      let proxyPool = pool ?? proxies,
        availableProxies = (0, scope.k.useMemo)(
          () => proxies.filter((proxy) => !(0, scope.xd)(proxy)),
          [proxies],
        ),
        operationActiveRef = (0, scope.k.useRef)(!1),
        [assignmentMode, setAssignmentMode] = (0, scope.k.useState)(`unassigned`),
        [isAssigning, setIsAssigning] = (0, scope.k.useState)(!1),
        [testProgress, setTestProgress] = (0, scope.k.useState)(null),
        [assignmentMessage, setAssignmentMessage] = (0, scope.k.useState)(null),
        [isRepairing, setIsRepairing] = (0, scope.k.useState)(!1),
        [repairMessage, setRepairMessage] = (0, scope.k.useState)(null),
        eligibleAccountCount = (0, scope.yp)(
          accounts,
          availableProxies.map((proxy) => proxy.id),
          assignmentMode,
        ).assignments.length,
        nameOnlyAccounts = (0, scope.k.useMemo)(
          () => (0, scope.Dp)(accounts, proxyPool),
          [accounts, proxyPool],
        );
      async function E() {
        if (disabled || operationActiveRef.current) return;
        let repairPlan = (0, scope.Op)(accounts, proxyPool);
        if (!repairPlan.assignments.length)
          setRepairMessage(
            repairPlan.unresolved.length
              ? `没有可匹配的代理，${repairPlan.unresolved.length} 个账号尚未换绑。请先添加代理。`
              : `没有需要换绑的账号。`,
          );
        else {
          ((operationActiveRef.current = !0),
            setIsRepairing(!0),
            onBusyChange?.(!0),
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
            ((operationActiveRef.current = !1), setIsRepairing(!1), onBusyChange?.(!1));
          }
        }
      }
      async function ee() {
        if (!(disabled || !eligibleAccountCount || operationActiveRef.current)) {
          ((operationActiveRef.current = !0),
            setIsAssigning(!0),
            onBusyChange?.(!0),
            setAssignmentMessage(null));
          try {
            let workingProxyIds = [];
            for (let [proxyIndex, proxy] of availableProxies.entries())
              (setTestProgress(`测活 ${proxyIndex + 1}/${availableProxies.length} · ${proxy.name}`),
                (onTestProxy
                  ? await onTestProxy(proxy)
                  : await (0, scope.cd)({ type: `TEST_PROXY`, proxy: proxy }).then(
                      (response) => response.ok && response.test?.ok === !0,
                    )) && workingProxyIds.push(proxy.id));
            if ((setTestProgress(null), !workingProxyIds.length)) {
              setAssignmentMessage(
                `池里 ${availableProxies.length} 个已配置出口全部不通，没有写入任何绑定`,
              );
              return;
            }
            let assignmentPlan = (0, scope.yp)(accounts, workingProxyIds, assignmentMode);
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
            ((operationActiveRef.current = !1),
              setTestProgress(null),
              setIsAssigning(!1),
              onBusyChange?.(!1));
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
                    onClick: ee,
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
                  onClick: E,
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
    };
    scope.jp = function jp({ onSync: onSync, onMissingNames: onMissingNames }) {
      let fileInputRef = (0, scope.k.useRef)(null),
        [isSyncing, setIsSyncing] = (0, scope.k.useState)(!1),
        [syncMessage, setSyncMessage] = (0, scope.k.useState)(null);
      async function s(configFile) {
        (setIsSyncing(!0), setSyncMessage(null), onMissingNames?.([]));
        try {
          let parsedConfig = (0, scope.sp)(await configFile.text());
          if (!parsedConfig.nodes.length && !parsedConfig.catalog.missingListenerNames.length) {
            let catalogMessage = parsedConfig.catalog.detected
              ? `已读到 ${parsedConfig.catalog.realNodes} 个真实节点，但`
              : ``;
            setSyncMessage({
              ok: !1,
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
              nameOnly: !0,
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
              ok: !0,
              text: summaryParts.join(` · `),
              missingNames: parsedConfig.catalog.missingListenerNames,
            });
          } else
            setSyncMessage({
              ok: !0,
              text: `同步 ${parsedConfig.nodes.length} 个固定出口${syncResult.keptInUse ? ` · 保留仍在使用的旧出口 ${syncResult.keptInUse}` : ``}`,
            });
        } catch (error) {
          setSyncMessage({
            ok: !1,
            text: error instanceof Error ? `读取失败：${error.message}` : `读取 Clash 配置失败`,
          });
        } finally {
          setIsSyncing(!1);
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
                  syncMessage?.ok === !1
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
              (configFile && s(configFile), (event.target.value = ``));
            },
          }),
        ],
      });
    };
    scope.Fp = function Fp(address) {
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
    };
    scope.Vp = function Vp(startPort, usedPorts, reservedPorts) {
      let unavailablePorts = new Set([...usedPorts, ...reservedPorts]);
      for (let port = Math.max(1, startPort); port <= scope.Bp; port++)
        if (!unavailablePorts.has(port)) return port;
      return NaN;
    };
    scope.Hp = function Hp(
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
            nodeName: nodeName,
            port: existingPort,
            listenerName: `hub-${existingPort}`,
          });
          continue;
        }
        let port = (0, scope.Vp)(firstPort, usedPorts, reservedPorts);
        !Number.isInteger(port) || port > scope.Bp
          ? (droppedCount += 1)
          : (usedPorts.add(port),
            entries.push({ nodeName: nodeName, port: port, listenerName: `hub-${port}` }));
      }
      return (
        entries.sort((leftEntry, rightEntry) => leftEntry.port - rightEntry.port),
        {
          entries: entries,
          yaml: (0, scope.Up)(entries),
          script: (0, scope.Wp)(entries),
          poolEntries: entries.map((entry) => ({
            name: entry.nodeName,
            scheme: `http`,
            host: scope.zp,
            port: entry.port,
          })),
          dropped: droppedCount,
        }
      );
    };
    scope.Up = function Up(entries) {
      if (!entries.length) return ``;
      let yamlLines = [`listeners:`];
      for (let entry of entries)
        yamlLines.push(
          `  - name: ${entry.listenerName}`,
          `    type: mixed`,
          `    port: ${entry.port}`,
          `    listen: ${scope.zp}`,
          `    proxy: ${(0, scope.Kp)(entry.nodeName)}`,
        );
      return yamlLines.join(`
`);
    };
    scope.Wp = function Wp(entries) {
      if (!entries.length) return ``;
      let scriptLines = [
        `// 由「自助签到中转站」扩展生成 —— 一节点一本地端口，按名字锁定端口不漂移。`,
        `// 粘到 Clash Verge 对应订阅的「扩展配置 → Script」里；想完全回滚就清空这个文件再重载。`,
        `function main(config) {`,
        `  if (!config) return config;`,
        `  var map = {`,
      ];
      for (let entry of entries)
        scriptLines.push(`    ${(0, scope.Jp)(entry.nodeName)}: ${entry.port},`);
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
    };
    scope.Kp = function Kp(text) {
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
    };
    scope.qp = function qp(listenerExit) {
      return {
        name: listenerExit.nodeName,
        scheme: listenerExit.listenerType === `socks` ? `socks5` : `http`,
        host: scope.zp,
        port: listenerExit.port,
        sourceLabel: `Clash Verge`,
      };
    };
    scope.Jp = function Jp(text) {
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
    };
    scope.Yp = function Yp({
      onNamesRead: onNamesRead,
      onUseLocalProxy: onUseLocalProxy,
      onSync: onSync,
    }) {
      let [controllerSettings, setControllerSettings] = (0, scope.k.useState)({
          address: scope.Np,
          secret: ``,
        }),
        [showSecret, setShowSecret] = (0, scope.k.useState)(!1),
        [activeOperation, setActiveOperation] = (0, scope.k.useState)(null),
        [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
        isControllerAddressValid = !!(0, scope.Fp)(controllerSettings.address);
      (0, scope.k.useEffect)(() => {
        let isCancelled = !1;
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
            isCancelled = !0;
          }
        );
      }, []);
      let hasMountedRef = (0, scope.k.useRef)(!1);
      (0, scope.k.useEffect)(() => {
        hasMountedRef.current
          ? chrome.storage.local.set({ [scope.Mp]: controllerSettings }).catch(() => {})
          : (hasMountedRef.current = !0);
      }, [controllerSettings]);
      function h() {
        return {
          address: controllerSettings.address,
          ...(controllerSettings.secret.trim() ? { secret: controllerSettings.secret } : {}),
        };
      }
      async function g() {
        if (!activeOperation) {
          (setActiveOperation(`detect`), setStatusMessage(null));
          try {
            let response = await (0, scope.cd)({
              type: `DETECT_CLASH_CONTROLLER`,
              controller: h(),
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
                (0, scope.Fp)(previousSettings.address) === detectionResult.address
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
      async function _() {
        let response = await (0, scope.cd)({ type: `READ_CLASH_PROXIES`, controller: h() });
        return response.ok ? (response.feature?.clashController?.names ?? []) : null;
      }
      async function v() {
        if (isControllerAddressValid && !activeOperation) {
          (setActiveOperation(`sync`), setStatusMessage(null));
          try {
            let response = await (0, scope.cd)({
              type: `READ_CLASH_LISTENER_EXITS`,
              controller: h(),
            });
            if (!response.ok) throw Error(response.error);
            let listenerExits = response.feature?.clashListenerExits?.exits ?? [],
              nodeNames = await _();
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
            let proxyEntries = listenerExits.map((listenerExit) => (0, scope.qp)(listenerExit)),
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
            onClick: () => void g(),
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
            onClick: () => void v(),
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
    };
    scope.Xp = function Xp({
      names: names,
      selected: selectedNames,
      onChange: onChange,
      noteOf: noteOf,
    }) {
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
      function m(updateSelection) {
        let nextSelectedNames = new Set(selectedNames);
        (updateSelection(nextSelectedNames), onChange(nextSelectedNames));
      }
      function h(nodeName) {
        m((nextSelectedNames) => {
          nextSelectedNames.has(nodeName)
            ? nextSelectedNames.delete(nodeName)
            : nextSelectedNames.add(nodeName);
        });
      }
      function g(groupNames) {
        let allGroupNamesSelected = groupNames.every((nodeName) => selectedNames.has(nodeName));
        m((nextSelectedNames) => {
          for (let nodeName of groupNames)
            allGroupNamesSelected
              ? nextSelectedNames.delete(nodeName)
              : nextSelectedNames.add(nodeName);
        });
      }
      function _() {
        let selectionQuery = selectionText.trim().toLowerCase();
        selectionQuery &&
          m((nextSelectedNames) => {
            for (let nodeName of visibleNames)
              nodeName.toLowerCase().includes(selectionQuery) && nextSelectedNames.add(nodeName);
          });
      }
      function v(regionKey) {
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
                      event.key === `Enter` && (event.preventDefault(), _());
                    },
                    placeholder: `关键词，如 优化`,
                    'aria-label': `按关键词批量勾选`,
                    className: `h-7 w-28 rounded-md border border-black/8 bg-white px-2 text-[11px] text-ink-900 outline-none placeholder:text-ink-800/35 focus:border-brand-500/50 dark:border-white/10 dark:bg-ink-900 dark:text-ink-50`,
                  }),
                  (0, scope.O.jsx)(`button`, {
                    type: `button`,
                    disabled: !selectionText.trim(),
                    onClick: _,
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
                    onClick: () => g(visibleNames),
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
                            onChange: () => g(regionGroup.items),
                            'aria-label': `${allGroupNamesSelected ? `取消选择` : `选择`}${regionGroup.label}全部节点`,
                            className: `size-3.5 shrink-0`,
                          }),
                          (0, scope.O.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => v(regionGroup.key),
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
                                    onChange: () => h(nodeName),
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
    };
    scope.Zp = function Zp({ names: names, onImport: onImport }) {
      let [selectedNames, setSelectedNames] = (0, scope.k.useState)(() => new Set(names)),
        [startPortText, setStartPortText] = (0, scope.k.useState)(String(scope.Ip)),
        [isImporting, setIsImporting] = (0, scope.k.useState)(!1),
        [isYamlCopied, setIsYamlCopied] = (0, scope.k.useState)(!1),
        [statusMessage, setStatusMessage] = (0, scope.k.useState)(null),
        [autoSync, setAutoSync] = (0, scope.k.useState)(!0),
        [isCheckingDrift, setIsCheckingDrift] = (0, scope.k.useState)(!1),
        [driftResult, setDriftResult] = (0, scope.k.useState)(null),
        [hasSubscriptionSource, setHasSubscriptionSource] = (0, scope.k.useState)(!1);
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
        let isCancelled = !1;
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
            isCancelled = !0;
          }
        );
      }, []),
        (0, scope.k.useEffect)(() => {
          let isCancelled = !1;
          return (
            scope.ld
              .get(scope.ud.subscriptionSource, null)
              .then((subscriptionSource) => {
                !isCancelled &&
                  subscriptionSource &&
                  (setHasSubscriptionSource(
                    typeof subscriptionSource.url == `string` && subscriptionSource.url.length > 0,
                  ),
                  setAutoSync(subscriptionSource.autoSync !== !1));
              })
              .catch(() => {}),
            () => {
              isCancelled = !0;
            }
          );
        }, []));
      let listenerPlan = (0, scope.k.useMemo)(
        () =>
          (0, scope.Hp)(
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
      async function A() {
        if (listenerPlan.yaml)
          try {
            (await navigator.clipboard.writeText(listenerPlan.yaml),
              setIsYamlCopied(!0),
              setTimeout(() => setIsYamlCopied(!1), 1800));
          } catch {
            setStatusMessage(`复制失败，请手动选中下面的配置文本`);
          }
      }
      let [isScriptCopied, setIsScriptCopied] = (0, scope.k.useState)(!1);
      async function N() {
        if (listenerPlan.script)
          try {
            (await navigator.clipboard.writeText(listenerPlan.script),
              setIsScriptCopied(!0),
              setTimeout(() => setIsScriptCopied(!1), 1800));
          } catch {
            setStatusMessage(`复制失败，请手动选中下面的脚本文本`);
          }
      }
      async function P() {
        if (!isCheckingDrift) {
          (setIsCheckingDrift(!0), setStatusMessage(null));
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
            setIsCheckingDrift(!1);
          }
        }
      }
      async function ne() {
        let nextAutoSync = !autoSync;
        setAutoSync(nextAutoSync);
        let subscriptionSource = await scope.ld.get(scope.ud.subscriptionSource, null);
        subscriptionSource &&
          (await scope.ld
            .set(scope.ud.subscriptionSource, { ...subscriptionSource, autoSync: nextAutoSync })
            .catch(() => {}));
      }
      async function re() {
        if (listenerPlan.poolEntries.length && !isImporting) {
          (setIsImporting(!0), setStatusMessage(null));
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
            setIsImporting(!1);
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
              (0, scope.O.jsx)(scope.Xp, {
                names: names,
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
                        onChange: (event) =>
                          setStartPortText(event.target.value.replace(/\D/g, ``)),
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
                initial: !1,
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
                              onClick: () => void A(),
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
                              onClick: () => void N(),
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
                                onClick: () => void ne(),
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
                                onClick: () => void P(),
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
                onClick: () => void re(),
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
    };
    scope.$p = function $p({ onImport: onImport, onBusyChange: onBusyChange }) {
      let [host, setHost] = (0, scope.k.useState)(`127.0.0.1`),
        [portText, setPortText] = (0, scope.k.useState)(`7897`),
        [scheme, setScheme] = (0, scope.k.useState)(`http`),
        [isTesting, setIsTesting] = (0, scope.k.useState)(!1),
        [testResult, setTestResult] = (0, scope.k.useState)(null),
        port = Number(portText),
        isAddressValid = !!host.trim() && Number.isInteger(port) && port > 0 && port <= 65535;
      async function g() {
        if (isAddressValid && !isTesting) {
          (setIsTesting(!0), onBusyChange?.(!0), setTestResult(null));
          try {
            let trimmedHost = host.trim(),
              response = await (0, scope.cd)({
                type: `SCAN_LOCAL_PORTS`,
                host: trimmedHost,
                ports: [port],
                scheme: scheme,
                withExit: !0,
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
                  scheme: scheme,
                  host: trimmedHost,
                  port: port,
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
            (setIsTesting(!1), onBusyChange?.(!1));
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
            onClick: () => void g(),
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
    };
    scope.nm = function nm(nodeName) {
      let normalizedName = nodeName.trim().toLowerCase();
      return (
        !normalizedName ||
        scope.tm.some((noticeWord) => normalizedName.includes(noticeWord.toLowerCase()))
      );
    };
    scope.am = function am(subscriptionText) {
      let trimmedText = subscriptionText.trim();
      if (!trimmedText)
        return { nodes: [], skipped: [], duplicates: 0, unsupportedNames: [], format: `unknown` };
      if ((0, scope.vm)(trimmedText))
        return (0, scope.om)((0, scope.ym)(trimmedText), `clash-yaml`);
      let decodedText = (0, scope.sm)(trimmedText);
      if (decodedText !== null) return (0, scope.om)((0, scope.lm)(decodedText), `base64`);
      let parseResult = (0, scope.lm)(trimmedText);
      return (0, scope.om)(
        parseResult,
        parseResult.nodes.length > 0 || parseResult.skips.length > 0 ? `uri-list` : `unknown`,
      );
    };
    scope.om = function om(parseResult, format) {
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
            !(0, scope.nm)(skippedEntry.name) &&
            (seenUnsupportedNames.add(skippedEntry.name),
            unsupportedNames.push(skippedEntry.name)));
      }
      return {
        nodes: uniqueNodes,
        skipped: [...skipsByReason.values()].sort(
          (leftGroup, rightGroup) =>
            rightGroup.count - leftGroup.count ||
            (leftGroup.scheme ?? ``).localeCompare(rightGroup.scheme ?? ``),
        ),
        duplicates: duplicateCount,
        unsupportedNames: unsupportedNames,
        format: format,
      };
    };
    scope.sm = function sm(text) {
      let compactText = text.replace(/\s+/g, ``);
      if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(compactText)) return null;
      try {
        let normalizedBase64 = compactText.replace(/-/g, `+`).replace(/_/g, `/`),
          paddedBase64 = normalizedBase64.padEnd(Math.ceil(normalizedBase64.length / 4) * 4, `=`),
          decodedText = (0, scope.cm)(atob(paddedBase64));
        return decodedText.includes(`://`) ? decodedText : null;
      } catch {
        return null;
      }
    };
    scope.cm = function cm(binaryText) {
      let bytes = Uint8Array.from(binaryText, (character) => character.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    };
    scope.lm = function lm(text) {
      let parseResult = { nodes: [], skips: [] };
      for (let line of text.split(/\r?\n/)) {
        let proxyText = line.trim().replace(/^[-*]\s+/, ``);
        if (!proxyText || proxyText.startsWith(`#`)) continue;
        let uriMatch = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(proxyText);
        if (!uriMatch) {
          let node = (0, scope.um)(proxyText);
          node && parseResult.nodes.push(node);
          continue;
        }
        let inputScheme = uriMatch[1].toLowerCase(),
          scheme = scope.rm[inputScheme];
        if (!scheme || !scope.em.has(scheme)) {
          let nodeName = (0, scope.dm)(inputScheme, uriMatch[2]);
          parseResult.skips.push({
            reason: `unsupported-scheme`,
            scheme: inputScheme,
            ...(nodeName ? { name: nodeName } : {}),
          });
          continue;
        }
        let node = (0, scope.fm)(scheme, uriMatch[2]);
        node
          ? parseResult.nodes.push(node)
          : parseResult.skips.push({ reason: `malformed`, scheme: inputScheme });
      }
      return parseResult;
    };
    scope.um = function um(proxyText) {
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
            scheme: (0, scope.Cd)({ scheme: scheme, host: host }),
            host: host.replace(/^\[|\]$/g, ``),
            port: port,
            sourceLabel: `手动导入`,
          };
    };
    scope.dm = function dm(scheme, uriBody) {
      if (scheme === `vmess`) {
        let decodedText = (0, scope.gm)(uriBody.split(/[?#]/)[0] ?? ``);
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
      return fragmentIndex < 0
        ? null
        : (0, scope._m)(uriBody.slice(fragmentIndex + 1)).trim() || null;
    };
    scope.fm = function fm(scheme, uriBody) {
      let fragmentIndex = uriBody.indexOf(`#`),
        nodeName = fragmentIndex >= 0 ? (0, scope._m)(uriBody.slice(fragmentIndex + 1)).trim() : ``,
        addressText = fragmentIndex >= 0 ? uriBody.slice(0, fragmentIndex) : uriBody;
      if (((addressText = addressText.split(/[/?]/)[0] ?? ``), !addressText)) return null;
      let credentialText = ``,
        credentialSeparatorIndex = addressText.lastIndexOf(`@`);
      credentialSeparatorIndex >= 0 &&
        ((credentialText = addressText.slice(0, credentialSeparatorIndex)),
        (addressText = addressText.slice(credentialSeparatorIndex + 1)));
      let address = (0, scope.pm)(addressText);
      if (!address) return null;
      let port = address.port ?? scope.im[scheme];
      if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
      let { username: username, password: password } = (0, scope.hm)(credentialText);
      return {
        name: nodeName || `${address.host}:${port}`,
        scheme: (0, scope.Cd)({ scheme: scheme, host: address.host }),
        host: address.host,
        port: port,
        ...(username ? { username: username } : {}),
        ...(password ? { password: password } : {}),
      };
    };
    scope.pm = function pm(addressText) {
      if (addressText.startsWith(`[`)) {
        let closingBracketIndex = addressText.indexOf(`]`);
        if (closingBracketIndex < 0) return null;
        let host = addressText.slice(0, closingBracketIndex + 1),
          portSuffix = addressText.slice(closingBracketIndex + 1);
        return portSuffix
          ? portSuffix.startsWith(`:`)
            ? { host: host, port: (0, scope.mm)(portSuffix.slice(1)) ?? void 0 }
            : null
          : { host: host };
      }
      let colonIndex = addressText.lastIndexOf(`:`);
      if (colonIndex < 0) return addressText ? { host: addressText } : null;
      let host = addressText.slice(0, colonIndex),
        port = (0, scope.mm)(addressText.slice(colonIndex + 1));
      return !host || port == null ? null : { host: host, port: port };
    };
    scope.mm = function mm(portText) {
      if (!/^\d+$/.test(portText)) return null;
      let port = Number(portText);
      return port > 0 && port <= 65535 ? port : null;
    };
    scope.hm = function hm(credentialText) {
      if (!credentialText) return {};
      let decodedCredentials = (0, scope._m)(credentialText);
      if (!decodedCredentials.includes(`:`)) {
        let base64Credentials = (0, scope.gm)(decodedCredentials);
        base64Credentials?.includes(`:`) && (decodedCredentials = base64Credentials);
      }
      let colonIndex = decodedCredentials.indexOf(`:`);
      if (colonIndex < 0) return decodedCredentials ? { username: decodedCredentials } : {};
      let username = decodedCredentials.slice(0, colonIndex),
        password = decodedCredentials.slice(colonIndex + 1);
      return {
        ...(username ? { username: username } : {}),
        ...(password ? { password: password } : {}),
      };
    };
    scope.gm = function gm(base64Text) {
      if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(base64Text)) return null;
      try {
        let normalizedBase64 = base64Text.replace(/-/g, `+`).replace(/_/g, `/`);
        return (0, scope.cm)(
          atob(normalizedBase64.padEnd(Math.ceil(normalizedBase64.length / 4) * 4, `=`)),
        );
      } catch {
        return null;
      }
    };
    scope._m = function _m(encodedText) {
      try {
        return decodeURIComponent(encodedText);
      } catch {
        return encodedText;
      }
    };
    scope.vm = function vm(text) {
      return /^\s*proxies\s*:/m.test(text);
    };
    scope.ym = function ym(yamlText) {
      let parseResult = { nodes: [], skips: [] },
        lines = yamlText.split(/\r?\n/),
        isInProxySection = !1,
        entryLines = [],
        appendProxyEntry = () => {
          if (!entryLines.length) return;
          let node = (0, scope.bm)(
            entryLines.join(`
`),
            parseResult,
          );
          (node && parseResult.nodes.push(node), (entryLines = []));
        };
      for (let line of lines)
        /^\s*proxies\s*:/.test(line)
          ? (isInProxySection = !0)
          : isInProxySection &&
            (/^[^\s#-]/.test(line)
              ? (appendProxyEntry(), (isInProxySection = !1))
              : /^\s*-\s/.test(line)
                ? (appendProxyEntry(), entryLines.push(line.replace(/^\s*-\s/, ``)))
                : entryLines.length && line.trim() && entryLines.push(line.trim()));
      return (appendProxyEntry(), parseResult);
    };
    scope.bm = function bm(entryText, parseResult) {
      let proxyType = (0, scope.xm)(entryText, `type`)?.toLowerCase();
      if (!proxyType) return null;
      let normalizedScheme = scope.rm[proxyType];
      if (!normalizedScheme || !scope.em.has(normalizedScheme)) {
        let nodeName = (0, scope.xm)(entryText, `name`);
        return (
          parseResult.skips.push({
            reason: `unsupported-scheme`,
            scheme: proxyType,
            ...(nodeName ? { name: nodeName } : {}),
          }),
          null
        );
      }
      let host = (0, scope.xm)(entryText, `server`),
        port = (0, scope.mm)((0, scope.xm)(entryText, `port`) ?? ``);
      if (!host || port == null)
        return (parseResult.skips.push({ reason: `malformed`, scheme: proxyType }), null);
      let useTls = (0, scope.xm)(entryText, `tls`)?.toLowerCase() === `true`,
        scheme = normalizedScheme === `http` && useTls ? `https` : normalizedScheme,
        username = (0, scope.xm)(entryText, `username`),
        password = (0, scope.xm)(entryText, `password`);
      return {
        name: (0, scope.xm)(entryText, `name`) || `${host}:${port}`,
        scheme: (0, scope.Cd)({ scheme: scheme, host: host }),
        host: host,
        port: port,
        ...(username ? { username: username } : {}),
        ...(password ? { password: password } : {}),
      };
    };
    scope.xm = function xm(entryText, propertyName) {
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
    };
    scope.Sm = function Sm(skippedEntries, unsupportedCount) {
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
    };
    scope.Cm = function Cm({
      onImport: onImport,
      onNamesParsed: onNamesParsed,
      onBusyChange: onBusyChange,
    }) {
      let [subscriptionUrl, setSubscriptionUrl] = (0, scope.k.useState)(``),
        [proxyText, setProxyText] = (0, scope.k.useState)(``),
        [isImporting, setIsImporting] = (0, scope.k.useState)(!1),
        [statusMessage, setStatusMessage] = (0, scope.k.useState)(null);
      async function p(subscriptionText) {
        let parseResult = (0, scope.am)(subscriptionText);
        if ((onNamesParsed?.(parseResult.unsupportedNames), !parseResult.nodes.length)) {
          if (parseResult.unsupportedNames.length) {
            setStatusMessage(
              (0, scope.Sm)(parseResult.skipped, parseResult.unsupportedNames.length),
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
      async function h() {
        if (subscriptionUrl.trim() && !isImporting) {
          (setIsImporting(!0), onBusyChange?.(!0), setStatusMessage(null));
          try {
            let response = await (0, scope.cd)({
              type: `FETCH_SUBSCRIPTION`,
              url: subscriptionUrl.trim(),
            });
            if (!response.ok) throw Error(response.error);
            (await scope.ld
              .set(scope.ud.subscriptionSource, {
                url: subscriptionUrl.trim(),
                autoSync: !0,
                lastCheckedAt: Date.now(),
              })
              .catch(() => {}),
              await p(response.feature?.subscription?.text ?? ``));
          } catch (error) {
            setStatusMessage({
              tone: `err`,
              text: error instanceof Error ? error.message : `订阅导入失败`,
            });
          } finally {
            (setIsImporting(!1), onBusyChange?.(!1));
          }
        }
      }
      async function g() {
        if (proxyText.trim() && !isImporting) {
          (setIsImporting(!0), onBusyChange?.(!0), setStatusMessage(null));
          try {
            await p(proxyText);
          } catch (error) {
            setStatusMessage({
              tone: `err`,
              text: error instanceof Error ? error.message : `代理导入失败`,
            });
          } finally {
            (setIsImporting(!1), onBusyChange?.(!1));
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
                  event.key === `Enter` && h();
                },
                placeholder: `https://...`,
                'aria-label': `代理订阅地址`,
                className: `h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100`,
              }),
              (0, scope.O.jsxs)(`button`, {
                type: `button`,
                disabled: !subscriptionUrl.trim() || isImporting,
                onClick: () => void h(),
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
                children: [
                  (0, scope.O.jsx)(scope.Ru, { className: `size-3.5` }),
                  `直接粘贴代理地址`,
                ],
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
                    onClick: () => void g(),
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
    };
    scope.wm = function wm(host) {
      let normalizedHost = host
        .trim()
        .toLowerCase()
        .replace(/^\[|\]$/g, ``);
      return (
        normalizedHost === `127.0.0.1` || normalizedHost === `localhost` || normalizedHost === `::1`
      );
    };
    scope.Tm = function Tm({ open: open, busy: busy, onClose: onClose, children: children }) {
      let dialogRef = (0, scope.k.useRef)(null);
      return (
        (0, scope.k.useEffect)(() => {
          let dialog = dialogRef.current;
          dialog &&
            (open && !dialog.open ? dialog.showModal() : !open && dialog.open && dialog.close());
        }, [open]),
        (0, scope.O.jsx)(`dialog`, {
          ref: dialogRef,
          id: `proxy-import`,
          'aria-labelledby': `proxy-import-heading`,
          onCancel: (event) => {
            (event.preventDefault(), busy || onClose());
          },
          onClick: (event) => {
            if (busy || event.target !== event.currentTarget) return;
            let dialogBounds = event.currentTarget.getBoundingClientRect();
            (event.clientX < dialogBounds.left ||
              event.clientX > dialogBounds.right ||
              event.clientY < dialogBounds.top ||
              event.clientY > dialogBounds.bottom) &&
              onClose();
          },
          className: `fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100`,
          children: (0, scope.O.jsxs)(`div`, {
            className: `flex max-h-[calc(100dvh-2rem)] flex-col`,
            children: [
              (0, scope.O.jsxs)(`header`, {
                className: `flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800`,
                children: [
                  (0, scope.O.jsxs)(`div`, {
                    children: [
                      (0, scope.O.jsx)(`h2`, {
                        id: `proxy-import-heading`,
                        className: `text-base font-semibold`,
                        children: `添加代理`,
                      }),
                      (0, scope.O.jsx)(`p`, {
                        className: `mt-1 text-xs text-slate-500 dark:text-slate-400`,
                        children: `导入后自动加入代理列表。`,
                      }),
                    ],
                  }),
                  (0, scope.O.jsx)(`button`, {
                    type: `button`,
                    onClick: onClose,
                    disabled: busy,
                    'aria-label': `关闭添加代理`,
                    className: `grid size-8 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800`,
                    children: (0, scope.O.jsx)(scope.y, { className: `size-4` }),
                  }),
                ],
              }),
              (0, scope.O.jsx)(`div`, {
                className: `min-h-0 overflow-y-auto p-4 sm:p-5`,
                children: children,
              }),
              (0, scope.O.jsx)(`footer`, {
                className: `flex shrink-0 justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800`,
                children: (0, scope.O.jsx)(`button`, {
                  type: `button`,
                  onClick: onClose,
                  disabled: busy,
                  className: `h-9 rounded-lg bg-blue-600 px-5 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-40`,
                  children: `完成`,
                }),
              }),
            ],
          }),
        })
      );
    };
    scope.Em = function Em({
      proxies: proxies,
      accounts: accounts,
      sites: sites,
      onAddMany: onAddMany,
      onSyncClash: onSyncClash,
      onRemove: onRemove,
      onAssign: onAssign,
      onSetAccountProxy: onSetAccountProxy,
      compact: compact = !1,
      onReturn: onReturn,
    }) {
      let [searchText, setSearchText] = (0, scope.k.useState)(``),
        [proxyTests, setProxyTests] = (0, scope.k.useState)({}),
        [isTestingAll, setIsTestingAll] = (0, scope.k.useState)(!1),
        [busyOperation, setBusyOperation] = (0, scope.k.useState)(null),
        busyOperationRef = (0, scope.k.useRef)(null),
        isBusy = busyOperation !== null,
        [completedTestCount, setCompletedTestCount] = (0, scope.k.useState)(0),
        [testSummary, setTestSummary] = (0, scope.k.useState)(null),
        [portDiagnosis, setPortDiagnosis] = (0, scope.k.useState)(null),
        [errorMessage, setErrorMessage] = (0, scope.k.useState)(null),
        [missingNodeNames, setMissingNodeNames] = (0, scope.k.useState)([]),
        [selectedProxyId, setSelectedProxyId] = (0, scope.k.useState)(``),
        [activeTab, setActiveTab] = (0, scope.k.useState)(`accounts`),
        [isImportOpen, setIsImportOpen] = (0, scope.k.useState)(!1),
        accountSectionRef = (0, scope.k.useRef)(null),
        localProxyDetailsRef = (0, scope.k.useRef)(null),
        availableProxies = (0, scope.k.useMemo)(
          () => proxies.filter((proxy) => !(0, scope.xd)(proxy)),
          [proxies],
        ),
        visibleProxies = (0, scope.k.useMemo)(() => {
          let searchQuery = searchText.trim().toLowerCase();
          return searchQuery
            ? proxies.filter((proxy) =>
                `${proxy.name} ${proxy.host}:${proxy.port}`.toLowerCase().includes(searchQuery),
              )
            : proxies;
        }, [proxies, searchText]),
        accountCountByProxyId = (0, scope.k.useMemo)(() => {
          let accountCounts = new Map(),
            proxyIdBySiteId = new Map(sites.map((site) => [site.id, site.proxyId]));
          for (let account of accounts) {
            let proxyMode = account.proxyMode ?? `inherit`,
              proxyId =
                proxyMode === `pool`
                  ? account.proxyId
                  : proxyMode === `inherit`
                    ? proxyIdBySiteId.get(account.siteId)
                    : void 0;
            proxyId && accountCounts.set(proxyId, (accountCounts.get(proxyId) ?? 0) + 1);
          }
          return accountCounts;
        }, [accounts, sites]);
      function de(operationName) {
        return (
          !busyOperationRef.current &&
          ((busyOperationRef.current = operationName), setBusyOperation(operationName), !0)
        );
      }
      function fe() {
        ((busyOperationRef.current = null), setBusyOperation(null));
      }
      function pe(busy, operationName) {
        busy
          ? (de(operationName),
            setErrorMessage(null),
            operationName === `assign` && (setTestSummary(null), setPortDiagnosis(null)))
          : busyOperationRef.current === operationName && fe();
      }
      async function me(proxy) {
        setProxyTests((previousTests) => ({ ...previousTests, [proxy.id]: { state: `testing` } }));
        try {
          let response = await (0, scope.cd)({ type: `TEST_PROXY`, proxy: proxy }),
            testResult = response.ok ? response.test : void 0,
            testSummary = {
              ok: testResult?.ok === !0,
              message:
                testResult?.message ||
                (testResult?.ok ? `连接正常` : response.ok ? `未收到测试结果` : response.error),
              listenerProbe: testResult?.listenerProbe ?? `unknown`,
            };
          return (
            setProxyTests((previousTests) => ({
              ...previousTests,
              [proxy.id]: { state: testSummary.ok ? `ok` : `fail`, message: testSummary.message },
            })),
            testSummary
          );
        } catch (error) {
          let errorMessage = error instanceof Error ? error.message : `连接测试失败`;
          return (
            setProxyTests((previousTests) => ({
              ...previousTests,
              [proxy.id]: { state: `fail`, message: errorMessage },
            })),
            { ok: !1, message: errorMessage, listenerProbe: `unknown` }
          );
        }
      }
      async function he(proxy) {
        if (!(0, scope.xd)(proxy) && de(`test`)) {
          (setTestSummary(null), setPortDiagnosis(null), setErrorMessage(null));
          try {
            await me(proxy);
          } finally {
            fe();
          }
        }
      }
      async function ge() {
        if (!availableProxies.length || !de(`test-all`)) return;
        (setIsTestingAll(!0),
          setCompletedTestCount(0),
          setTestSummary(null),
          setPortDiagnosis(null),
          setErrorMessage(null));
        let passedCount = 0,
          portResults = [];
        try {
          for (let [proxyIndex, proxy] of availableProxies.entries()) {
            let testResult = await me(proxy);
            (testResult.ok && (passedCount += 1),
              portResults.push({
                port: proxy.port,
                probe: testResult.listenerProbe,
                test: testResult,
              }),
              setCompletedTestCount(proxyIndex + 1));
          }
          (setTestSummary({ passed: passedCount, total: availableProxies.length }),
            setPortDiagnosis((0, scope.gp)(portResults)));
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : `连接测试失败，请重试。`);
        } finally {
          (setIsTestingAll(!1), fe());
        }
      }
      async function _e(proxy) {
        if (de(`remove`)) {
          setErrorMessage(null);
          try {
            (await onRemove(proxy.id),
              selectedProxyId === proxy.id && setSelectedProxyId(``),
              setTestSummary(null),
              setPortDiagnosis(null));
          } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : `删除失败，请重试。`);
          } finally {
            fe();
          }
        }
      }
      function ve() {
        setIsImportOpen(!0);
      }
      function ye(proxyId) {
        (setSelectedProxyId(proxyId),
          setActiveTab(`accounts`),
          compact &&
            requestAnimationFrame(() =>
              accountSectionRef.current?.scrollIntoView?.({ behavior: `smooth`, block: `start` }),
            ));
      }
      return (0, scope.O.jsxs)(`div`, {
        className: (0, scope.$)(
          `w-full space-y-5 text-slate-900 dark:text-slate-100`,
          compact && `p-3`,
        ),
        children: [
          (0, scope.O.jsxs)(`header`, {
            className: `flex flex-wrap items-center justify-between gap-3`,
            children: [
              (0, scope.O.jsxs)(`div`, {
                children: [
                  (0, scope.O.jsx)(`h1`, {
                    className: `text-xl font-bold tracking-tight`,
                    children: `代理与网络`,
                  }),
                  (0, scope.O.jsx)(`p`, {
                    className: `mt-1.5 text-[13px] text-slate-500 dark:text-slate-400`,
                    children: `批量分配可用代理，也可以为账号单独指定。`,
                  }),
                ],
              }),
              (0, scope.O.jsxs)(`div`, {
                className: `flex items-center gap-2`,
                children: [
                  compact &&
                    onReturn &&
                    (0, scope.O.jsx)(`button`, {
                      type: `button`,
                      onClick: onReturn,
                      disabled: isBusy,
                      className: `h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-900`,
                      children: `返回总览`,
                    }),
                  (0, scope.O.jsxs)(`button`, {
                    type: `button`,
                    onClick: ve,
                    disabled: isBusy,
                    'aria-haspopup': `dialog`,
                    'aria-controls': `proxy-import`,
                    className: `inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-900`,
                    children: [(0, scope.O.jsx)(scope.x, { className: `size-4` }), `添加代理`],
                  }),
                ],
              }),
            ],
          }),
          (0, scope.O.jsx)(scope.Tm, {
            open: isImportOpen,
            busy: isBusy,
            onClose: () => setIsImportOpen(!1),
            children: (0, scope.O.jsxs)(`fieldset`, {
              disabled: isBusy,
              className: `min-w-0 space-y-3`,
              children: [
                (0, scope.O.jsx)(`legend`, { className: `sr-only`, children: `代理导入方式` }),
                (0, scope.O.jsx)(scope.Cm, {
                  onImport: onAddMany,
                  onNamesParsed: setMissingNodeNames,
                  onBusyChange: (busy) => pe(busy, `import`),
                }),
                missingNodeNames.length > 0 &&
                  (0, scope.O.jsx)(scope.Zp, { names: missingNodeNames, onImport: onAddMany }),
                (0, scope.O.jsxs)(`details`, {
                  ref: localProxyDetailsRef,
                  className: `rounded-lg bg-slate-50 px-3 py-3 dark:bg-slate-900`,
                  children: [
                    (0, scope.O.jsx)(`summary`, {
                      className: `cursor-pointer text-[13px] font-medium`,
                      children: `检测一个本地端口`,
                    }),
                    (0, scope.O.jsx)(`div`, {
                      className: `mt-3`,
                      children: (0, scope.O.jsx)(scope.$p, {
                        onImport: onAddMany,
                        onBusyChange: (busy) => pe(busy, `import`),
                      }),
                    }),
                  ],
                }),
                (0, scope.O.jsxs)(`details`, {
                  className: `rounded-lg bg-slate-50 px-3 py-3 dark:bg-slate-900`,
                  children: [
                    (0, scope.O.jsx)(`summary`, {
                      className: `cursor-pointer text-[13px] font-medium`,
                      children: `其他导入方式`,
                    }),
                    (0, scope.O.jsxs)(`div`, {
                      className: `mt-3 space-y-3`,
                      children: [
                        (0, scope.O.jsx)(scope.jp, {
                          onSync: onSyncClash,
                          onMissingNames: setMissingNodeNames,
                        }),
                        (0, scope.O.jsx)(scope.Yp, {
                          onSync: onSyncClash,
                          onNamesRead: setMissingNodeNames,
                          onUseLocalProxy: () => {
                            localProxyDetailsRef.current &&
                              ((localProxyDetailsRef.current.open = !0),
                              localProxyDetailsRef.current.scrollIntoView?.({ block: `nearest` }));
                          },
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          }),
          (0, scope.O.jsx)(scope.Ap, {
            proxies: availableProxies,
            pool: proxies,
            accounts: accounts,
            onAssign: onAssign,
            disabled: isBusy,
            onBusyChange: (busy) => pe(busy, `assign`),
            onTestProxy: async (proxy) => (await me(proxy)).ok,
          }),
          (0, scope.O.jsx)(`nav`, {
            'aria-label': `代理与账号`,
            className: `flex gap-1 rounded-lg bg-slate-200/60 p-1 xl:hidden dark:bg-slate-900`,
            children: [
              [`proxies`, `代理列表`, proxies.length],
              [`accounts`, `账号绑定`, accounts.length],
            ].map(([tabId, tabLabel, itemCount]) =>
              (0, scope.O.jsxs)(
                `button`,
                {
                  type: `button`,
                  'aria-pressed': activeTab === tabId,
                  onClick: () => setActiveTab(tabId),
                  className: (0, scope.$)(
                    `h-9 flex-1 rounded-md text-[13px] font-medium`,
                    activeTab === tabId
                      ? `bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300`
                      : `text-slate-600 dark:text-slate-400`,
                  ),
                  children: [tabLabel, ` · `, itemCount],
                },
                tabId,
              ),
            ),
          }),
          (0, scope.O.jsxs)(`div`, {
            className: `grid items-start gap-5 xl:grid-cols-[minmax(20rem,0.85fr)_minmax(0,1.4fr)]`,
            children: [
              (0, scope.O.jsxs)(`section`, {
                id: `proxy-management`,
                className: (0, scope.$)(
                  `min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950`,
                  activeTab !== `proxies` && `hidden xl:block`,
                ),
                'aria-labelledby': `proxy-list-heading`,
                children: [
                  (0, scope.O.jsxs)(`header`, {
                    className: `flex flex-wrap items-center justify-between gap-2 px-4 pt-4`,
                    children: [
                      (0, scope.O.jsxs)(`h2`, {
                        id: `proxy-list-heading`,
                        className: `text-sm font-semibold`,
                        children: [
                          `代理列表 `,
                          (0, scope.O.jsx)(`span`, {
                            className: `ml-1 text-xs font-normal text-slate-500 dark:text-slate-400`,
                            children: proxies.length,
                          }),
                        ],
                      }),
                      (0, scope.O.jsxs)(`button`, {
                        type: `button`,
                        onClick: () => void ge(),
                        disabled: !availableProxies.length || isBusy,
                        className: `inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:text-blue-300 dark:hover:bg-blue-950/40`,
                        children: [
                          isTestingAll
                            ? (0, scope.O.jsx)(scope.m, { className: `size-3.5 animate-spin` })
                            : (0, scope.O.jsx)(scope.S, { className: `size-3.5` }),
                          isTestingAll
                            ? `测活中 ${completedTestCount}/${availableProxies.length}`
                            : `全部测活`,
                        ],
                      }),
                    ],
                  }),
                  (0, scope.O.jsxs)(`div`, {
                    className: `space-y-3 px-4 pb-3 pt-3`,
                    children: [
                      (0, scope.O.jsxs)(`label`, {
                        className: `relative block`,
                        children: [
                          (0, scope.O.jsx)(scope.d, {
                            className: `pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400`,
                          }),
                          (0, scope.O.jsx)(`input`, {
                            value: searchText,
                            onChange: (event) => setSearchText(event.target.value),
                            placeholder: `搜索代理名称或地址`,
                            'aria-label': `搜索代理出口`,
                            className: `h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-[13px] outline-none placeholder:text-slate-400 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-900`,
                          }),
                        ],
                      }),
                      (0, scope.O.jsx)(`p`, {
                        className: `text-xs text-slate-500 dark:text-slate-400`,
                        children: `点击代理名称，为账号指定此代理。`,
                      }),
                      testSummary &&
                        (0, scope.O.jsxs)(`p`, {
                          role: `status`,
                          className: `text-xs text-slate-600 dark:text-slate-300`,
                          children: [
                            `测试完成，`,
                            testSummary.passed,
                            `/`,
                            testSummary.total,
                            ` 个连接正常。`,
                          ],
                        }),
                      portDiagnosis &&
                        portDiagnosis.kind !== `ok` &&
                        (0, scope.O.jsxs)(`div`, {
                          role: `status`,
                          className: `rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-200`,
                          children: [
                            (0, scope.O.jsx)(`p`, {
                              className: `font-medium`,
                              children: portDiagnosis.title,
                            }),
                            portDiagnosis.hint &&
                              (0, scope.O.jsx)(`p`, {
                                className: `mt-1`,
                                children: portDiagnosis.hint,
                              }),
                          ],
                        }),
                      errorMessage &&
                        (0, scope.O.jsx)(`p`, {
                          role: `alert`,
                          className: `text-xs text-rose-600 dark:text-rose-400`,
                          children: errorMessage,
                        }),
                    ],
                  }),
                  (0, scope.O.jsxs)(`div`, {
                    className: `max-h-[34rem] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 xl:max-h-[clamp(12rem,calc(100dvh_-_34rem),34rem)] dark:divide-slate-800 dark:border-slate-800`,
                    children: [
                      (0, scope.O.jsx)(scope.Bc, {
                        initial: !1,
                        children: visibleProxies.map((proxy) => {
                          let testResult = proxyTests[proxy.id] ?? { state: `idle` },
                            isNameOnly = (0, scope.xd)(proxy),
                            isSelected = !isNameOnly && selectedProxyId === proxy.id,
                            accountCount = accountCountByProxyId.get(proxy.id) ?? 0;
                          return (0, scope.O.jsxs)(
                            scope.Mu.article,
                            {
                              'aria-label': `代理 ${proxy.name}`,
                              initial: { opacity: 0 },
                              animate: { opacity: 1 },
                              exit: { opacity: 0 },
                              className: (0, scope.$)(
                                `border-l-2 px-3 py-3 transition-colors`,
                                isSelected
                                  ? `border-l-blue-500 bg-blue-50/60 dark:bg-blue-950/25`
                                  : `border-l-transparent hover:bg-slate-50/70 dark:hover:bg-slate-900/40`,
                              ),
                              children: [
                                (0, scope.O.jsxs)(`div`, {
                                  className: `flex items-start gap-2`,
                                  children: [
                                    (0, scope.O.jsxs)(`button`, {
                                      type: `button`,
                                      onClick: () => ye(proxy.id),
                                      disabled: isNameOnly || isBusy,
                                      'aria-pressed': isSelected,
                                      'aria-label': `绑定账号到 ${proxy.name}`,
                                      className: `flex min-w-0 flex-1 items-start gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default`,
                                      children: [
                                        (0, scope.O.jsx)(`span`, {
                                          className: (0, scope.$)(
                                            `mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg`,
                                            isNameOnly
                                              ? `bg-amber-50 text-amber-600 dark:bg-amber-950/30`
                                              : isSelected
                                                ? `bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-300`
                                                : `bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400`,
                                          ),
                                          children: isNameOnly
                                            ? (0, scope.O.jsx)(scope.c, { className: `size-4` })
                                            : (0, scope.O.jsx)(scope.te, { className: `size-4` }),
                                        }),
                                        (0, scope.O.jsxs)(`span`, {
                                          className: `min-w-0 flex-1`,
                                          children: [
                                            (0, scope.O.jsx)(`span`, {
                                              title: proxy.name,
                                              className: `block truncate text-[13px] font-semibold`,
                                              children: proxy.name,
                                            }),
                                            (0, scope.O.jsx)(`span`, {
                                              className: `mt-1 block truncate text-xs text-slate-500 dark:text-slate-400`,
                                              children: isNameOnly
                                                ? `缺少代理地址，暂不能绑定`
                                                : `${(0, scope.Cd)(proxy)}://${proxy.host}:${proxy.port}`,
                                            }),
                                          ],
                                        }),
                                      ],
                                    }),
                                    (0, scope.O.jsxs)(`span`, {
                                      className: `pt-0.5 text-xs text-slate-500 dark:text-slate-400`,
                                      children: [accountCount, ` 个账号`],
                                    }),
                                  ],
                                }),
                                (0, scope.O.jsxs)(`div`, {
                                  className: `mt-2 flex items-center gap-2 pl-10`,
                                  children: [
                                    (0, scope.O.jsx)(`span`, {
                                      title: testResult.message,
                                      className: (0, scope.$)(
                                        `min-w-0 flex-1 truncate text-xs`,
                                        testResult.state === `ok`
                                          ? `text-emerald-700 dark:text-emerald-400`
                                          : testResult.state === `fail`
                                            ? `text-rose-600 dark:text-rose-400`
                                            : `text-slate-500 dark:text-slate-400`,
                                      ),
                                      children: isNameOnly
                                        ? `待补充`
                                        : testResult.state === `testing`
                                          ? `测活中…`
                                          : testResult.state === `idle`
                                            ? `未测活`
                                            : testResult.message,
                                    }),
                                    (0, scope.O.jsxs)(`button`, {
                                      type: `button`,
                                      onClick: () => void he(proxy),
                                      disabled: isNameOnly || isBusy,
                                      'aria-label': `测试 ${proxy.name}`,
                                      title: `测活`,
                                      className: `inline-flex h-7 shrink-0 items-center gap-1 rounded px-1.5 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-35 dark:text-blue-300 dark:hover:bg-blue-950`,
                                      children: [
                                        testResult.state === `testing`
                                          ? (0, scope.O.jsx)(scope.m, {
                                              className: `size-3.5 animate-spin`,
                                            })
                                          : testResult.state === `ok`
                                            ? (0, scope.O.jsx)(scope.t, { className: `size-3.5` })
                                            : testResult.state === `fail`
                                              ? (0, scope.O.jsx)(scope.Pu, {
                                                  className: `size-3.5`,
                                                })
                                              : (0, scope.O.jsx)(scope.S, {
                                                  className: `size-3.5`,
                                                }),
                                        `测活`,
                                      ],
                                    }),
                                    (0, scope.O.jsx)(`button`, {
                                      type: `button`,
                                      onClick: () => void _e(proxy),
                                      disabled: isBusy,
                                      'aria-label': `删除 ${proxy.name}`,
                                      title: `删除代理`,
                                      className: `grid size-7 shrink-0 place-items-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 dark:hover:bg-rose-950/30`,
                                      children: (0, scope.O.jsx)(scope.C, {
                                        className: `size-3.5`,
                                      }),
                                    }),
                                  ],
                                }),
                              ],
                            },
                            proxy.id,
                          );
                        }),
                      }),
                      !visibleProxies.length &&
                        (0, scope.O.jsx)(`p`, {
                          className: `px-4 py-10 text-center text-[13px] text-slate-500 dark:text-slate-400`,
                          children: proxies.length
                            ? `没有匹配的代理。`
                            : `还没有代理，点击右上方“添加代理”。`,
                        }),
                    ],
                  }),
                ],
              }),
              (0, scope.O.jsxs)(`section`, {
                ref: accountSectionRef,
                id: `account-proxy-binding`,
                'aria-labelledby': `account-proxy-binding-heading`,
                className: (0, scope.$)(
                  `min-w-0 scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950`,
                  activeTab !== `accounts` && `hidden xl:block`,
                ),
                children: [
                  (0, scope.O.jsxs)(`header`, {
                    className: `border-b border-slate-100 px-4 py-4 dark:border-slate-800`,
                    children: [
                      (0, scope.O.jsxs)(`h2`, {
                        id: `account-proxy-binding-heading`,
                        className: `text-sm font-semibold`,
                        children: [
                          `账号绑定 `,
                          (0, scope.O.jsx)(`span`, {
                            className: `ml-1 text-xs font-normal text-slate-500 dark:text-slate-400`,
                            children: accounts.length,
                          }),
                        ],
                      }),
                      (0, scope.O.jsx)(`p`, {
                        className: `mt-1.5 text-xs text-slate-500 dark:text-slate-400`,
                        children: `查看当前代理，勾选账号后可批量指定。`,
                      }),
                    ],
                  }),
                  (0, scope.O.jsx)(scope._p, {
                    open: !0,
                    initialProxyId: selectedProxyId || void 0,
                    onProxyChange: setSelectedProxyId,
                    proxies: proxies,
                    accounts: accounts,
                    sites: sites,
                    onAssign: onAssign,
                    onSetAccountProxy: onSetAccountProxy,
                    disabled: isBusy,
                    onBusyChange: (busy) => pe(busy, `bind`),
                    onShowImport: ve,
                  }),
                ],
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
        scope.$f = {
          [scope.nd.NEW_API]: { checkinPath: `/console/personal` },
          [scope.nd.SUB2API]: { checkinPath: `/check-in` },
          [scope.nd.VO_API_V2]: {},
          [scope.nd.UNSUPPORTED]: {},
        };
        break;
      }
      case 1: {
        scope.ep = new Set([
          scope.td.NEW_API,
          scope.td.ONE_API,
          scope.td.VELOERA,
          scope.td.ONE_HUB,
          scope.td.DONE_HUB,
          scope.td.V_API,
          scope.td.VO_API,
          scope.td.SUPER_API,
          scope.td.RIX_API,
          scope.td.NEO_API,
          scope.td.ANYROUTER,
        ]);
        break;
      }
      case 2: {
        scope.ap = `%APPDATA%\\io.github.clash-verge-rev.clash-verge-rev\\clash-verge.yaml`;
        break;
      }
      case 3: {
        scope.op = {
          mixed: `http`,
          http: `http`,
          socks: `socks5`,
          socks5: `socks5`,
          socks4: `socks4`,
        };
        break;
      }
      case 4: {
        scope.bp = [
          { key: `hk`, label: `香港`, patterns: [/香港/, /\bHK[A-Z0-9-]*/i] },
          { key: `tw`, label: `台湾`, patterns: [/台湾|台灣/, /\bTW\b/i] },
          { key: `jp`, label: `日本`, patterns: [/日本/, /\bJP[A-Z0-9-]*/i] },
          { key: `kr`, label: `韩国`, patterns: [/韩国|韓國/, /\bKR\b/i] },
          { key: `sg`, label: `新加坡`, patterns: [/新加坡|狮城/, /\bSG[A-Z0-9-]*/i] },
          { key: `us`, label: `美国`, patterns: [/美国|美國/, /\bUS[A-Z0-9-]*/i, /\bLA\b/] },
          { key: `ca`, label: `加拿大`, patterns: [/加拿大/, /\bCA\b/i] },
          { key: `gb`, label: `英国`, patterns: [/英国|英國/, /\bUK\b|\bGB\b/i] },
          { key: `de`, label: `德国`, patterns: [/德国|德國/, /\bDE\b/i] },
          { key: `fr`, label: `法国`, patterns: [/法国|法國/, /\bFR\b/i] },
          { key: `nl`, label: `荷兰`, patterns: [/荷兰|荷蘭/, /\bNL\b/i] },
          { key: `ru`, label: `俄罗斯`, patterns: [/俄罗斯|俄羅斯/, /\bRU\b/i] },
          { key: `ua`, label: `乌克兰`, patterns: [/乌克兰|烏克蘭/, /\bUA\b/i] },
          { key: `tr`, label: `土耳其`, patterns: [/土耳其/, /\bTR\b/i] },
          { key: `in`, label: `印度`, patterns: [/印度/, /\bIN\b/] },
          { key: `vn`, label: `越南`, patterns: [/越南/, /\bVN\b/i] },
          { key: `th`, label: `泰国`, patterns: [/泰国|泰國/, /\bTH\b/i] },
          { key: `my`, label: `马来西亚`, patterns: [/马来|馬來/, /\bMY\b/i] },
          { key: `ph`, label: `菲律宾`, patterns: [/菲律宾|菲律賓/, /\bPH\b/i] },
          { key: `id`, label: `印尼`, patterns: [/印尼|印度尼西亚/, /\bID\b/i] },
          { key: `au`, label: `澳大利亚`, patterns: [/澳大利亚|澳洲/, /\bAU\b/i] },
          { key: `br`, label: `巴西`, patterns: [/巴西/, /\bBR\b/i] },
          { key: `ar`, label: `阿根廷`, patterns: [/阿根廷/, /\bAR\b/i] },
          { key: `ng`, label: `尼日利亚`, patterns: [/尼日利亚|尼日利亞/, /\bNG\b/i] },
          { key: `za`, label: `南非`, patterns: [/南非/, /\bZA\b/i] },
          { key: `ae`, label: `阿联酋`, patterns: [/阿联酋|迪拜/, /\bAE\b/i] },
          { key: `il`, label: `以色列`, patterns: [/以色列/, /\bIL\b/i] },
          { key: `ch`, label: `瑞士`, patterns: [/瑞士/, /\bCH\b/i] },
          { key: `se`, label: `瑞典`, patterns: [/瑞典/, /\bSE\b/i] },
          { key: `es`, label: `西班牙`, patterns: [/西班牙/, /\bES\b/i] },
          { key: `it`, label: `意大利`, patterns: [/意大利/, /\bIT\b/i] },
          { key: `pl`, label: `波兰`, patterns: [/波兰|波蘭/, /\bPL\b/i] },
          { key: `mx`, label: `墨西哥`, patterns: [/墨西哥/, /\bMX\b/i] },
          { key: `cn`, label: `中国大陆`, patterns: [/中国大陆|回国|大陆/] },
        ];
        break;
      }
      case 5: {
        scope.xp = { key: `other`, label: `未识别` };
        break;
      }
      case 6: {
        scope.kp = [
          {
            value: `unassigned`,
            label: `保留手动绑定`,
            hint: `分配其余账号，保留手动绑定、直连和自定义代理`,
          },
          { value: `all`, label: `全部重新分配`, hint: `覆盖已有绑定，包括直连和自定义地址` },
        ];
        break;
      }
      case 7: {
        scope.Mp = `clashControllerSettings`;
        break;
      }
      case 8: {
        scope.Np = `127.0.0.1:9097`;
        break;
      }
      case 9: {
        scope.Pp = new Set([`http:`, `https:`]);
        break;
      }
      case 10: {
        scope.Ip = 7901;
        break;
      }
      case 11: {
        scope.Lp = [
          1053,
          7890,
          7891,
          7897,
          7898,
          7899,
          ...Array.from({ length: 10 }, (unusedValue, portIndex) => 9090 + portIndex),
        ];
        break;
      }
      case 12: {
        scope.Rp = scope.Ip;
        break;
      }
      case 13: {
        scope.zp = `127.0.0.1`;
        break;
      }
      case 14: {
        scope.Bp = 65535;
        break;
      }
      case 15: {
        scope.Gp = RegExp(`[\\u0000-\\u001f\\u007f\\u0085\u2028\u2029]`, `g`);
        break;
      }
      case 16: {
        scope.Qp = [
          { value: `http`, label: `HTTP` },
          { value: `socks5`, label: `SOCKS5` },
        ];
        break;
      }
      case 17: {
        scope.em = new Set([`http`, `https`, `socks4`, `socks5`]);
        break;
      }
      case 18: {
        scope.tm = [
          `剩余流量`,
          `套餐到期`,
          `过滤掉`,
          `距离下次`,
          `重置`,
          `官网`,
          `订阅`,
          `有效期`,
          `到期时间`,
          `剩余时间`,
          `流量重置`,
          `请勿`,
          `群组`,
          `客服`,
          `telegram`,
          `教程`,
          `电报群`,
          `防失联`,
          `t.me`,
          `github.com`,
          `客户端`,
          `官网使用文档`,
          `发布页`,
          `频道`,
        ];
        break;
      }
      case 19: {
        scope.rm = {
          http: `http`,
          https: `https`,
          socks: `socks5`,
          socks4: `socks4`,
          socks5: `socks5`,
          socks5h: `socks5`,
        };
        break;
      }
      case 20: {
        scope.im = { http: 80, https: 443, socks4: 1080, socks5: 1080 };
        break;
      }
    }
  },
  storeProperties: {},
});

export const appRuntime = createUiModuleRuntime({
  bindingNames: ['vr', 'yr', 'br', 'xr', 'Ni', 'Pi', 'Fi'],

  register(scope) {
    scope.vr = function vr(statsBySiteId, siteIds) {
      let allowedSiteIds = new Set(siteIds),
        retainedEntries = Object.entries(statsBySiteId).filter(([siteId]) =>
          allowedSiteIds.has(siteId),
        );
      return retainedEntries.length === Object.keys(statsBySiteId).length
        ? statsBySiteId
        : Object.fromEntries(retainedEntries);
    };
    scope.yr = function yr(nodeName) {
      return nodeName
        .replace(/^\s*[[［(（]\s*[A-Za-z]{2}\s*[\]］)）]\s*/u, ``)
        .replace(/[(（]\s*\d{2,5}\s*[)）]\s*$/u, ``)
        .replace(/[\s_\-—－]+/gu, ``)
        .toLowerCase()
        .trim();
    };
    scope.br = function br(proxy) {
      let normalizedHost = proxy.host.trim().toLowerCase(),
        host =
          normalizedHost.startsWith(`[`) && normalizedHost.endsWith(`]`)
            ? normalizedHost.slice(1, -1)
            : normalizedHost;
      return host === `localhost` ||
        host === `127.0.0.1` ||
        host === `::1` ||
        host === `0:0:0:0:0:0:0:1`
        ? `local-listener:${proxy.port}`
        : `${proxy.scheme}://${host}:${proxy.port}`;
    };
    scope.xr = function xr(existingProxies, importedProxies) {
      let nameOnlyProxiesByName = new Map();
      for (let proxy of existingProxies) {
        if (proxy.nameOnly !== !0) continue;
        let normalizedName = (0, scope.yr)(proxy.name);
        if (!normalizedName) continue;
        let matchingProxies = nameOnlyProxiesByName.get(normalizedName) ?? [];
        (matchingProxies.push(proxy), nameOnlyProxiesByName.set(normalizedName, matchingProxies));
      }
      let proxiesByAddress = new Map();
      for (let proxy of existingProxies) {
        if (proxy.nameOnly === !0) continue;
        let proxyAddress = (0, scope.br)(proxy),
          matchingProxies = proxiesByAddress.get(proxyAddress) ?? [];
        (matchingProxies.push(proxy), proxiesByAddress.set(proxyAddress, matchingProxies));
      }
      let upgrades = [],
        merges = [],
        additions = [],
        upgradedNames = new Set(),
        seenImportedAddresses = new Set();
      for (let importedProxy of importedProxies) {
        if (importedProxy.nameOnly === !0) {
          additions.push(importedProxy);
          continue;
        }
        let proxyAddress = (0, scope.br)(importedProxy);
        if (seenImportedAddresses.has(proxyAddress)) continue;
        seenImportedAddresses.add(proxyAddress);
        let normalizedName = (0, scope.yr)(importedProxy.name),
          matchingNameOnlyProxies = normalizedName
            ? (nameOnlyProxiesByName.get(normalizedName) ?? [])
            : [],
          upgradeTarget =
            normalizedName && !upgradedNames.has(normalizedName)
              ? matchingNameOnlyProxies[0]
              : void 0,
          matchingAddressProxies = proxiesByAddress.get(proxyAddress) ?? [];
        if (matchingAddressProxies.length) {
          if (importedProxy.sourceLabel !== `Clash Verge`) continue;
          if (upgradeTarget) {
            (upgradedNames.add(normalizedName),
              upgrades.push({
                id: upgradeTarget.id,
                patch: {
                  name: importedProxy.name,
                  scheme: importedProxy.scheme,
                  host: importedProxy.host,
                  port: importedProxy.port,
                  sourceLabel: importedProxy.sourceLabel,
                },
              }));
            for (let nameOnlyProxy of matchingNameOnlyProxies)
              nameOnlyProxy.id !== upgradeTarget.id &&
                merges.push({ fromId: nameOnlyProxy.id, toId: upgradeTarget.id });
            for (let duplicateProxy of matchingAddressProxies)
              duplicateProxy.id !== upgradeTarget.id &&
                merges.push({ fromId: duplicateProxy.id, toId: upgradeTarget.id });
            continue;
          }
          let existingProxy = matchingAddressProxies[0],
            duplicateProxies = matchingAddressProxies.slice(1);
          (existingProxy.name !== importedProxy.name ||
            existingProxy.sourceLabel !== importedProxy.sourceLabel ||
            duplicateProxies.length) &&
            upgrades.push({
              id: existingProxy.id,
              patch: { name: importedProxy.name, sourceLabel: importedProxy.sourceLabel },
            });
          for (let duplicateProxy of duplicateProxies)
            merges.push({ fromId: duplicateProxy.id, toId: existingProxy.id });
        } else if (upgradeTarget) {
          (upgradedNames.add(normalizedName),
            upgrades.push({
              id: upgradeTarget.id,
              patch: {
                name: importedProxy.name,
                scheme: importedProxy.scheme,
                host: importedProxy.host,
                port: importedProxy.port,
                ...(importedProxy.sourceLabel === void 0
                  ? {}
                  : { sourceLabel: importedProxy.sourceLabel }),
              },
            }));
          for (let nameOnlyProxy of matchingNameOnlyProxies)
            nameOnlyProxy.id !== upgradeTarget.id &&
              merges.push({ fromId: nameOnlyProxy.id, toId: upgradeTarget.id });
        } else additions.push(importedProxy);
      }
      return { upgrades: upgrades, merges: merges, additions: additions };
    };
    scope.Ni = function Ni(proxies) {
      return new Set(proxies.filter((proxy) => proxy.nameOnly !== !0).map((proxy) => proxy.id));
    };
    scope.Pi = function Pi(proxies, accounts, sites, importedProxies, syncSourceLabel) {
      let {
          upgrades: upgrades,
          merges: merges,
          additions: additions,
        } = (0, scope.xr)(proxies, importedProxies),
        patchesByProxyId = new Map(upgrades.map((upgrade) => [upgrade.id, upgrade.patch])),
        mergedProxyIds = new Map(merges.map(({ fromId: fromId, toId: toId }) => [fromId, toId])),
        supersededProxyIds = new Set(mergedProxyIds.keys()),
        getProxyKey = (proxy) =>
          proxy.nameOnly ? `name:${proxy.name.trim()}` : (0, scope.br)(proxy),
        updatedProxies = proxies.flatMap((proxy) => {
          if (supersededProxyIds.has(proxy.id)) return [];
          let patch = patchesByProxyId.get(proxy.id);
          if (!patch) return [proxy];
          let { nameOnly: nameOnly, ...proxyDetails } = proxy;
          return [{ ...proxyDetails, ...patch }];
        }),
        seenProxyKeys = new Set(updatedProxies.map(getProxyKey)),
        newProxies = [];
      for (let proxy of additions) {
        let proxyKey = getProxyKey(proxy);
        seenProxyKeys.has(proxyKey) ||
          (seenProxyKeys.add(proxyKey), newProxies.push({ ...proxy, id: (0, scope.Ft)(`px`) }));
      }
      let importedAddresses = syncSourceLabel
          ? new Set(importedProxies.filter((proxy) => proxy.nameOnly !== !0).map(scope.br))
          : void 0,
        importedNames = syncSourceLabel
          ? new Set(
              importedProxies
                .filter((proxy) => proxy.nameOnly === !0)
                .map((proxy) => (0, scope.yr)(proxy.name)),
            )
          : void 0,
        referencedProxyIds = new Set();
      for (let account of accounts) account.proxyId && referencedProxyIds.add(account.proxyId);
      for (let site of sites) site.proxyId && referencedProxyIds.add(site.proxyId);
      let removedProxyIds = new Set(),
        keptInUseCount = 0;
      return {
        proxies: updatedProxies
          .concat(newProxies)
          .filter((proxy) =>
            !syncSourceLabel ||
            proxy.sourceLabel !== syncSourceLabel ||
            (proxy.nameOnly !== !0 && importedAddresses?.has((0, scope.br)(proxy))) ||
            (proxy.nameOnly === !0 && importedNames?.has((0, scope.yr)(proxy.name)))
              ? !0
              : referencedProxyIds.has(proxy.id)
                ? ((keptInUseCount += 1), !0)
                : (removedProxyIds.add(proxy.id), !1),
          ),
        accounts: accounts.map((account) => {
          if (!account.proxyId) return account;
          let replacementProxyId = mergedProxyIds.get(account.proxyId);
          if (replacementProxyId) return { ...account, proxyId: replacementProxyId };
          if (!removedProxyIds.has(account.proxyId)) return account;
          let updatedAccount = { ...account, proxyMode: `inherit` };
          return (delete updatedAccount.proxyId, delete updatedAccount.proxyPinned, updatedAccount);
        }),
        sites: sites.map((site) => {
          if (!site.proxyId) return site;
          let replacementProxyId = mergedProxyIds.get(site.proxyId);
          return replacementProxyId
            ? { ...site, proxyId: replacementProxyId }
            : removedProxyIds.has(site.proxyId)
              ? { ...site, proxyId: void 0 }
              : site;
        }),
        added: newProxies.length,
        skipped: importedProxies.length - newProxies.length - upgrades.length,
        upgraded: upgrades.length,
        removed: removedProxyIds.size,
        keptInUse: keptInUseCount,
        changed:
          newProxies.length > 0 ||
          upgrades.length > 0 ||
          supersededProxyIds.size > 0 ||
          removedProxyIds.size > 0,
      };
    };
    scope.Fi = function Fi(proxyId, realProxyIds) {
      if (proxyId && !realProxyIds.has(proxyId))
        throw Error(`只能绑定有真实 HTTP/SOCKS 出口的代理；仅名称条目不能分配`);
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
    }
  },
  storeProperties: {
    store_Li_addProxy(scope) {
      return {
        addProxy(proxyInput) {
          return (0, scope.X)(async () => {
            let proxies = await scope.z.get(scope.M.proxies, []);
            await scope.z.set(
              scope.M.proxies,
              proxies.concat({ ...proxyInput, id: (0, scope.Ft)(`px`) }),
            );
          });
        },
      };
    },
    store_Li_addProxies(scope) {
      return {
        addProxies(proxyInputs) {
          return (0, scope.X)(async () => {
            let [proxies, accounts, sites] = await Promise.all([
                scope.z.get(scope.M.proxies, []),
                scope.z.get(scope.M.accounts, []),
                scope.z.get(scope.M.sites, []),
              ]),
              importResult = (0, scope.Pi)(proxies, accounts, sites, proxyInputs);
            if (importResult.changed) {
              let storageUpdates = { [scope.M.proxies]: importResult.proxies };
              (importResult.accounts.some(
                (account, accountIndex) => account !== accounts[accountIndex],
              ) && (storageUpdates[scope.M.accounts] = importResult.accounts),
                importResult.sites.some((site, siteIndex) => site !== sites[siteIndex]) &&
                  (storageUpdates[scope.M.sites] = importResult.sites),
                await scope.z.setMany(storageUpdates));
            }
            return {
              added: importResult.added,
              skipped: importResult.skipped,
              upgraded: importResult.upgraded,
            };
          });
        },
      };
    },
    store_Li_syncClashProxies(scope) {
      return {
        syncClashProxies(proxyInputs) {
          return (0, scope.X)(async () => {
            let [proxies, accounts, sites] = await Promise.all([
                scope.z.get(scope.M.proxies, []),
                scope.z.get(scope.M.accounts, []),
                scope.z.get(scope.M.sites, []),
              ]),
              syncResult = (0, scope.Pi)(proxies, accounts, sites, proxyInputs, `Clash Verge`);
            return (
              syncResult.changed &&
                (await scope.z.setMany({
                  [scope.M.proxies]: syncResult.proxies,
                  [scope.M.accounts]: syncResult.accounts,
                  [scope.M.sites]: syncResult.sites,
                })),
              {
                added: syncResult.added,
                skipped: syncResult.skipped,
                upgraded: syncResult.upgraded,
                removed: syncResult.removed,
                keptInUse: syncResult.keptInUse,
              }
            );
          });
        },
      };
    },
    store_Li_updateProxy(scope) {
      return {
        updateProxy(proxyId, patch) {
          return (0, scope.X)(async () => {
            let proxies = await scope.z.get(scope.M.proxies, []);
            await scope.z.set(
              scope.M.proxies,
              proxies.map((proxy) => (proxy.id === proxyId ? { ...proxy, ...patch } : proxy)),
            );
          });
        },
      };
    },
    store_Li_removeProxy(scope) {
      return {
        removeProxy(proxyId) {
          return (0, scope.X)(async () => {
            let [proxies, sites, accounts] = await Promise.all([
              scope.z.get(scope.M.proxies, []),
              scope.z.get(scope.M.sites, []),
              scope.z.get(scope.M.accounts, []),
            ]);
            await scope.z.setMany({
              [scope.M.proxies]: proxies.filter((proxy) => proxy.id !== proxyId),
              [scope.M.sites]: sites.map((site) =>
                site.proxyId === proxyId ? { ...site, proxyId: void 0 } : site,
              ),
              [scope.M.accounts]: accounts.map((account) => {
                if (account.proxyId !== proxyId) return account;
                let updatedAccount = { ...account, proxyMode: `inherit` };
                return (delete updatedAccount.proxyId, updatedAccount);
              }),
            });
          });
        },
      };
    },
    store_Li_assignAccountProxies(scope) {
      return {
        assignAccountProxies(assignments) {
          return (0, scope.X)(async () => {
            let [accounts, proxies] = await Promise.all([
                scope.z.get(scope.M.accounts, []),
                scope.z.get(scope.M.proxies, []),
              ]),
              realProxyIds = (0, scope.Ni)(proxies),
              assignmentsByAccountId = new Map(
                assignments
                  .filter((assignment) => realProxyIds.has(assignment.proxyId))
                  .map((assignment) => [assignment.accountId, assignment]),
              );
            if (!assignmentsByAccountId.size) return { assigned: 0 };
            let assignedCount = 0,
              updatedAccounts = accounts.map((account) => {
                let assignment = assignmentsByAccountId.get(account.id);
                if (!assignment) return account;
                assignedCount += 1;
                let updatedAccount = (0, scope.Ii)(account, {
                  proxyMode: `pool`,
                  proxyId: assignment.proxyId,
                });
                if (assignment.pinned) return { ...updatedAccount, proxyPinned: !0 };
                let { proxyPinned: proxyPinned, ...unpinnedAccount } = updatedAccount;
                return unpinnedAccount;
              });
            return (
              assignedCount && (await scope.z.set(scope.M.accounts, updatedAccounts)),
              { assigned: assignedCount }
            );
          });
        },
      };
    },
    store_Ui_addProxy(scope, setState, getState) {
      return {
        async addProxy(proxyInput) {
          (await (0, scope.Vi)({ action: `add-proxy`, input: proxyInput }),
            await getState().load());
        },
      };
    },
    store_Ui_addProxies(scope, setState, getState) {
      return {
        async addProxies(proxyInputs) {
          if (proxyInputs.length === 0) return { added: 0, skipped: 0, upgraded: 0 };
          let response = await (0, scope.Vi)({ action: `add-proxies`, inputs: proxyInputs }),
            importResult = {
              added: response.added ?? 0,
              skipped: response.skipped ?? proxyInputs.length,
              upgraded: response.upgraded ?? 0,
            };
          return (
            (importResult.added || importResult.upgraded) && (await getState().load()),
            importResult
          );
        },
      };
    },
    store_Ui_syncClashProxies(scope, setState, getState) {
      return {
        async syncClashProxies(proxyInputs) {
          let response = await (0, scope.H)({ type: `SYNC_CLASH_PROXIES`, inputs: proxyInputs });
          if (!response.ok) throw Error(response.error);
          let syncResult = response.feature?.clashConfigSync ?? {
            added: 0,
            skipped: proxyInputs.length,
            upgraded: 0,
            removed: 0,
            keptInUse: 0,
          };
          return (await getState().load(), syncResult);
        },
      };
    },
    store_Ui_updateProxy(scope, setState, getState) {
      return {
        async updateProxy(proxyId, patch) {
          (await (0, scope.Vi)({ action: `update-proxy`, proxyId: proxyId, patch: patch }),
            await getState().load());
        },
      };
    },
    store_Ui_removeProxy(scope, setState, getState) {
      return {
        async removeProxy(proxyId) {
          (await (0, scope.Vi)({ action: `remove-proxy`, proxyId: proxyId }),
            await getState().load());
        },
      };
    },
    store_Ui_assignAccountProxies(scope, setState, getState) {
      return {
        async assignAccountProxies(assignments) {
          if (assignments.length === 0) return 0;
          let assignedCount =
            (await (0, scope.Vi)({ action: `assign-account-proxies`, assignments: assignments }))
              .assigned ?? 0;
          return (assignedCount && (await getState().load()), assignedCount);
        },
      };
    },
  },
});
