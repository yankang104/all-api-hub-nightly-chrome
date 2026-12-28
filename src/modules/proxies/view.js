import { registerAccountAssignment } from './account-assignment.js';
import { registerClashSync } from './clash-sync.js';
import { registerSubscriptionImport } from './subscription-import.js';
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
    registerAccountAssignment(scope);
    registerClashSync(scope);
    registerSubscriptionImport(scope);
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
