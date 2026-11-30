import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';

export let BackupMigrationDialog,
  encryptBackup,
  decryptBackup,
  createBackupPayload,
  validateBackupPayload,
  LaunchModeSettings;
export const appRuntime = createUiModuleRuntime({
  bindingNames: [
    'Cn',
    'wn',
    'Ri',
    'Ts',
    'Es',
    'Ds',
    'Os',
    'ks',
    'As',
    'js',
    'Ms',
    'Ns',
    'Ps',
    'Fs',
    'Is',
    'Ls',
    'Rs',
    'zs',
    'Bs',
    'Vs',
    'Hs',
    'Us',
    'Ws',
    'Gs',
    'Ks',
    'Xl',
    'Zl',
  ],
  publish(bindingName, bindingValue) {
    switch (bindingName) {
      case 'Ks':
        BackupMigrationDialog = bindingValue;
        break;
      case 'Is':
        encryptBackup = bindingValue;
        break;
      case 'Ls':
        decryptBackup = bindingValue;
        break;
      case 'zs':
        createBackupPayload = bindingValue;
        break;
      case 'Vs':
        validateBackupPayload = bindingValue;
        break;
      case 'Zl':
        LaunchModeSettings = bindingValue;
        break;
    }
  },
  register(scope) {
    scope.wn = async function wn(requestedLaunchMode, currentSurface, targetWindowId) {
      let windowId = targetWindowId ?? chrome.windows.WINDOW_ID_CURRENT;
      if (requestedLaunchMode === `sidepanel`) {
        if (currentSurface === `sidepanel`) return { optionsOpened: !1, sidePanelClosed: !0 };
        if (typeof chrome.sidePanel?.open != `function`)
          throw Error(`当前 Chrome 不支持直接打开侧边栏，请点击扩展图标打开`);
        return (
          await chrome.sidePanel.open({ windowId: windowId }),
          { optionsOpened: !1, sidePanelClosed: !0 }
        );
      }
      let optionsOpened = !1;
      if (
        (currentSurface === `sidepanel` &&
          (await chrome.runtime.openOptionsPage(), (optionsOpened = !0)),
        typeof chrome.sidePanel?.close != `function`)
      )
        return { optionsOpened: optionsOpened, sidePanelClosed: currentSurface !== `sidepanel` };
      try {
        return (
          await chrome.sidePanel.close({ windowId: windowId }),
          { optionsOpened: optionsOpened, sidePanelClosed: !0 }
        );
      } catch {
        return { optionsOpened: optionsOpened, sidePanelClosed: currentSurface !== `sidepanel` };
      }
    };
    scope.js = function js(bytes) {
      let binaryString = ``,
        chunkSize = 32768;
      for (let byteOffset = 0; byteOffset < bytes.length; byteOffset += chunkSize)
        binaryString += String.fromCharCode(...bytes.subarray(byteOffset, byteOffset + chunkSize));
      return btoa(binaryString);
    };
    scope.Ms = function Ms(encodedBytes) {
      let binaryString = atob(encodedBytes),
        bytes = new Uint8Array(binaryString.length);
      for (let byteIndex = 0; byteIndex < binaryString.length; byteIndex += 1)
        bytes[byteIndex] = binaryString.charCodeAt(byteIndex);
      return bytes;
    };
    scope.Ns = async function Ns(passphrase, salt, iterations) {
      let passphraseKey = await crypto.subtle.importKey(
        `raw`,
        new TextEncoder().encode(passphrase),
        `PBKDF2`,
        !1,
        [`deriveKey`],
      );
      return crypto.subtle.deriveKey(
        { name: `PBKDF2`, salt: salt, iterations: iterations, hash: `SHA-256` },
        passphraseKey,
        { name: `AES-GCM`, length: 256 },
        !1,
        [`encrypt`, `decrypt`],
      );
    };
    scope.Ps = function Ps(iterations) {
      return (
        typeof iterations == `number` &&
        Number.isInteger(iterations) &&
        iterations >= scope.Ds &&
        iterations <= scope.Es
      );
    };
    scope.Fs = function Fs(candidate) {
      if (typeof candidate != `object` || !candidate) return !1;
      let encryptedBackup = candidate;
      return (
        encryptedBackup.encrypted === !0 &&
        encryptedBackup.cipher === `AES-GCM` &&
        typeof encryptedBackup.iv == `string` &&
        typeof encryptedBackup.payload == `string` &&
        typeof encryptedBackup.kdf == `object` &&
        encryptedBackup.kdf !== null &&
        encryptedBackup.kdf.algo === `PBKDF2-SHA256` &&
        (0, scope.Ps)(encryptedBackup.kdf.iterations) &&
        typeof encryptedBackup.kdf.salt == `string`
      );
    };
    scope.Is = async function Is(serializedBackup, passphrase, exportMetadata) {
      if (!passphrase) throw Error(`导出口令不能为空`);
      let salt = crypto.getRandomValues(new Uint8Array(scope.Os)),
        initializationVector = crypto.getRandomValues(new Uint8Array(scope.ks)),
        encryptionKey = await (0, scope.Ns)(passphrase, salt, scope.Ts),
        encryptedBytes = await crypto.subtle.encrypt(
          { name: `AES-GCM`, iv: initializationVector },
          encryptionKey,
          new TextEncoder().encode(serializedBackup),
        );
      return {
        format: scope.As,
        exportedAt: exportMetadata.exportedAt,
        ...(exportMetadata.extensionVersion
          ? { extensionVersion: exportMetadata.extensionVersion }
          : {}),
        encrypted: !0,
        kdf: { algo: `PBKDF2-SHA256`, iterations: scope.Ts, salt: (0, scope.js)(salt) },
        cipher: `AES-GCM`,
        iv: (0, scope.js)(initializationVector),
        payload: (0, scope.js)(new Uint8Array(encryptedBytes)),
      };
    };
    scope.Ls = async function Ls(encryptedBackup, passphrase) {
      if (!passphrase) throw Error(`请输入导出时设置的口令`);
      if (!(0, scope.Ps)(encryptedBackup.kdf.iterations))
        throw Error(`备份文件参数超出安全范围，可能不是本插件导出的文件或已被篡改`);
      let iterations = encryptedBackup.kdf.iterations,
        salt,
        initializationVector,
        encryptedBytes;
      try {
        ((salt = (0, scope.Ms)(encryptedBackup.kdf.salt)),
          (initializationVector = (0, scope.Ms)(encryptedBackup.iv)),
          (encryptedBytes = (0, scope.Ms)(encryptedBackup.payload)));
      } catch {
        throw Error(`备份文件的加密字段不是有效的 base64，文件可能已损坏`);
      }
      let encryptionKey = await (0, scope.Ns)(passphrase, salt, iterations),
        decryptedBytes;
      try {
        decryptedBytes = await crypto.subtle.decrypt(
          { name: `AES-GCM`, iv: initializationVector },
          encryptionKey,
          encryptedBytes,
        );
      } catch {
        throw Error(`解密失败：口令不正确，或备份文件已损坏`);
      }
      return new TextDecoder().decode(decryptedBytes);
    };
    scope.Rs = function Rs(account, siteLoginUrl, backupSiteKey, proxyNamesById) {
      let {
          id: accountId,
          siteId: siteId,
          migrationSourceId: migrationSourceId,
          proxyId: proxyId,
          identity: identity,
          customProxy: customProxy,
          ...accountFields
        } = account,
        backupIdentity = identity ? { ...identity } : void 0;
      backupIdentity && delete backupIdentity.session;
      let proxyName = proxyId ? proxyNamesById.get(proxyId) : void 0;
      return {
        ...accountFields,
        backupAccountKey: migrationSourceId ?? account.id,
        backupSiteKey: backupSiteKey,
        siteLoginUrl: siteLoginUrl,
        ...(proxyName ? { proxyName: proxyName } : {}),
        ...(customProxy ? { customProxy: { ...customProxy, password: void 0 } } : {}),
        ...(backupIdentity && Object.keys(backupIdentity).length > 0
          ? { identity: backupIdentity }
          : {}),
      };
    };
    scope.zs = function zs(sites, accounts, proxies = [], listenerPlan = [], subscriptionUrl) {
      let sitesById = new Map(sites.map((site) => [site.id, site])),
        proxyNamesById = new Map(proxies.map((proxy) => [proxy.id, proxy.name])),
        backupSites = sites.map((site) => {
          let {
              id: siteId,
              migrationSourceId: migrationSourceId,
              proxyId: proxyId,
              ...siteFields
            } = site,
            proxyName = proxyId ? proxyNamesById.get(proxyId) : void 0;
          return {
            ...siteFields,
            backupSiteKey: migrationSourceId ?? site.id,
            ...(proxyName ? { proxyName: proxyName } : {}),
          };
        }),
        backupAccounts = [];
      for (let account of accounts) {
        let site = sitesById.get(account.siteId);
        site &&
          backupAccounts.push(
            (0, scope.Rs)(
              account,
              site.loginUrl,
              site.migrationSourceId ?? site.id,
              proxyNamesById,
            ),
          );
      }
      return {
        format: scope.As,
        sites: backupSites,
        accounts: backupAccounts,
        proxies: proxies.map((proxy) => {
          let { id: proxyId, password: password, ...proxyFields } = proxy;
          return proxyFields;
        }),
        ...(listenerPlan.length ? { listenerPlan: [...listenerPlan] } : {}),
        ...(subscriptionUrl ? { subscriptionUrl: subscriptionUrl } : {}),
      };
    };
    scope.Bs = function Bs(candidate) {
      return typeof candidate == `object` && !!candidate && !Array.isArray(candidate);
    };
    scope.Vs = function Vs(backupPayload) {
      if (!(0, scope.Bs)(backupPayload)) throw Error(`备份内容不是一个对象`);
      if (backupPayload.format !== `aah-backup-v1`)
        throw Error(
          typeof backupPayload.format == `string`
            ? `不支持的备份格式「${backupPayload.format}」，当前扩展只能读取 ${scope.As}`
            : `备份文件缺少 format 标记，无法确认它是 ${scope.As} 格式`,
        );
      if (!Array.isArray(backupPayload.sites) || !Array.isArray(backupPayload.accounts))
        throw Error(`备份内容缺少 sites 或 accounts 列表`);
      let sites = backupPayload.sites.filter(
          (site) =>
            (0, scope.Bs)(site) && typeof site.loginUrl == `string` && typeof site.name == `string`,
        ),
        accounts = backupPayload.accounts.filter(
          (account) =>
            (0, scope.Bs)(account) &&
            typeof account.siteLoginUrl == `string` &&
            typeof account.username == `string`,
        ),
        proxies = Array.isArray(backupPayload.proxies)
          ? backupPayload.proxies.flatMap((proxy) => {
              if (
                !(0, scope.Bs)(proxy) ||
                typeof proxy.name != `string` ||
                typeof proxy.host != `string` ||
                typeof proxy.scheme != `string`
              )
                return [];
              let schemeInput = proxy.scheme.trim().toLowerCase(),
                scheme =
                  schemeInput === `socks`
                    ? `socks5`
                    : schemeInput === `mixed`
                      ? `http`
                      : schemeInput === `http` ||
                          schemeInput === `https` ||
                          schemeInput === `socks4` ||
                          schemeInput === `socks5`
                        ? schemeInput
                        : void 0,
                port = Number(proxy.port),
                nameOnly = proxy.nameOnly === !0;
              return !scheme || (!nameOnly && (!Number.isInteger(port) || port < 1 || port > 65535))
                ? []
                : [
                    {
                      ...proxy,
                      name: proxy.name,
                      host: proxy.host.trim().replace(/^\[|\]$/g, ``),
                      scheme: scheme,
                      port: nameOnly ? 0 : port,
                    },
                  ];
            })
          : [],
        hasListenerPlan =
          Array.isArray(backupPayload.listenerPlan) && backupPayload.listenerPlan.length > 0,
        hasSubscriptionUrl =
          typeof backupPayload.subscriptionUrl == `string` &&
          !!backupPayload.subscriptionUrl.trim();
      if (
        !sites.length &&
        !accounts.length &&
        !proxies.length &&
        !hasListenerPlan &&
        !hasSubscriptionUrl
      )
        throw Error(`备份文件里没有可导入的站点、账号或代理`);
      let listenerPlan = Array.isArray(backupPayload.listenerPlan)
          ? backupPayload.listenerPlan.flatMap((listenerEntry) => {
              if (!listenerEntry || typeof listenerEntry != `object`) return [];
              let listener = listenerEntry,
                nodeName = typeof listener.nodeName == `string` ? listener.nodeName.trim() : ``,
                port = Number(listener.port);
              return !nodeName || !Number.isInteger(port) || port < 1 || port > 65535
                ? []
                : [{ nodeName: nodeName, port: port, listenerName: `hub-${port}` }];
            })
          : void 0,
        subscriptionUrl =
          (typeof backupPayload.subscriptionUrl == `string` &&
            backupPayload.subscriptionUrl.trim()) ||
          void 0;
      return {
        format: scope.As,
        sites: sites,
        accounts: accounts,
        proxies: proxies,
        ...(listenerPlan?.length ? { listenerPlan: listenerPlan } : {}),
        ...(subscriptionUrl ? { subscriptionUrl: subscriptionUrl } : {}),
      };
    };
    scope.Hs = function Hs(backupPayload, existingSites, existingAccounts, existingProxies = []) {
      let existingSiteIdsBySourceId = new Map(),
        existingSiteIdsByLoginUrl = new Map();
      for (let existingSite of existingSites) {
        existingSiteIdsBySourceId.set(
          existingSite.migrationSourceId ?? existingSite.id,
          existingSite.id,
        );
        let loginUrlKey = (0, scope._n)(existingSite.loginUrl);
        existingSiteIdsByLoginUrl.set(loginUrlKey, [
          ...(existingSiteIdsByLoginUrl.get(loginUrlKey) ?? []),
          existingSite.id,
        ]);
      }
      let newSites = [],
        newSiteKeys = [],
        reusedSiteIds = new Set(),
        siteIdsByBackupKey = new Map(),
        importedSiteIdsByLoginUrl = new Map(),
        siteCountsByLoginUrl = new Map(),
        siteProxyNames = [],
        reusedSiteCount = 0;
      for (let backupSite of backupPayload.sites) {
        let loginUrlKey = (0, scope._n)(backupSite.loginUrl),
          duplicateSiteIndex = siteCountsByLoginUrl.get(loginUrlKey) ?? 0;
        siteCountsByLoginUrl.set(loginUrlKey, duplicateSiteIndex + 1);
        let backupSiteKey =
            backupSite.backupSiteKey?.trim() || `legacy-site:${loginUrlKey}:${duplicateSiteIndex}`,
          siteId = existingSiteIdsBySourceId.get(backupSiteKey);
        (siteId && reusedSiteIds.add(siteId),
          siteId ||
            ((siteId = (existingSiteIdsByLoginUrl.get(loginUrlKey) ?? []).find(
              (candidateSiteId) => !reusedSiteIds.has(candidateSiteId),
            )),
            siteId && reusedSiteIds.add(siteId)));
        let {
          backupSiteKey: excludedBackupSiteKey,
          proxyName: proxyName,
          ...siteFields
        } = backupSite;
        (siteId
          ? ((reusedSiteCount += 1), siteIdsByBackupKey.set(backupSiteKey, siteId))
          : ((siteId = `pending-site:${backupSiteKey}`),
            siteIdsByBackupKey.set(backupSiteKey, siteId),
            newSiteKeys.push(backupSiteKey),
            newSites.push({ ...siteFields, migrationSourceId: backupSiteKey })),
          importedSiteIdsByLoginUrl.set(loginUrlKey, [
            ...(importedSiteIdsByLoginUrl.get(loginUrlKey) ?? []),
            siteId,
          ]),
          proxyName &&
            siteProxyNames.push({
              ...(siteId.startsWith(`pending-site:`)
                ? { siteSourceId: backupSiteKey }
                : { siteId: siteId }),
              loginUrlKey: loginUrlKey,
              proxyName: proxyName,
            }));
      }
      let existingProxyIdsByName = new Map(),
        existingProxyIdsByAddress = new Map(),
        usableProxyIdsByName = new Map();
      for (let existingProxy of existingProxies)
        (existingProxyIdsByName.set((0, scope.yr)(existingProxy.name), existingProxy.id),
          existingProxy.nameOnly !== !0 &&
            (existingProxyIdsByAddress.set((0, scope.br)(existingProxy), existingProxy.id),
            usableProxyIdsByName.set((0, scope.yr)(existingProxy.name), existingProxy.id)));
      let newProxies = [],
        importedUsableProxyNames = new Set(),
        importedProxyNames = new Set(),
        reusedProxyCount = 0;
      for (let backupProxy of backupPayload.proxies) {
        let proxyNameKey = (0, scope.yr)(backupProxy.name),
          proxyAddressKey = backupProxy.nameOnly === !0 ? void 0 : (0, scope.br)(backupProxy);
        existingProxyIdsByName.has(proxyNameKey) ||
        (proxyAddressKey && existingProxyIdsByAddress.has(proxyAddressKey))
          ? (reusedProxyCount += 1)
          : importedProxyNames.has(proxyNameKey) ||
            (importedProxyNames.add(proxyNameKey),
            backupProxy.nameOnly !== !0 && importedUsableProxyNames.add(proxyNameKey),
            newProxies.push(backupProxy));
      }
      let existingAccountKeys = new Set(
          existingAccounts.map(
            (existingAccount) => existingAccount.migrationSourceId ?? existingAccount.id,
          ),
        ),
        accounts = [],
        unmatchedAccounts = [],
        duplicateCount = 0,
        unresolvedProxyBindings = 0,
        accountCountsByLoginUrl = new Map();
      for (let backupAccount of backupPayload.accounts) {
        let {
          siteLoginUrl: siteLoginUrl,
          proxyName: proxyName,
          backupAccountKey: backupAccountKey,
          backupSiteKey: backupSiteKey,
          ...accountFields
        } = backupAccount;
        if (backupAccountKey && existingAccountKeys.has(backupAccountKey)) {
          duplicateCount += 1;
          continue;
        }
        let proxyBinding = {};
        if (backupAccount.proxyMode === `pool` && proxyName) {
          let proxyNameKey = (0, scope.yr)(proxyName),
            proxyId = usableProxyIdsByName.get(proxyNameKey);
          proxyId
            ? ((proxyBinding.proxyMode = `pool`), (proxyBinding.proxyId = proxyId))
            : importedUsableProxyNames.has(proxyNameKey)
              ? ((proxyBinding.proxyMode = `pool`),
                (proxyBinding.proxyId = `pending-proxy:${proxyNameKey}`))
              : ((unresolvedProxyBindings += 1), (proxyBinding.proxyMode = `inherit`));
        } else backupAccount.proxyMode && (proxyBinding.proxyMode = backupAccount.proxyMode);
        let loginUrlKey = (0, scope._n)(siteLoginUrl),
          accountIndex = accountCountsByLoginUrl.get(loginUrlKey) ?? 0;
        accountCountsByLoginUrl.set(loginUrlKey, accountIndex + 1);
        let siteId =
          (backupSiteKey ? siteIdsByBackupKey.get(backupSiteKey) : void 0) ??
          importedSiteIdsByLoginUrl.get(loginUrlKey)?.[
            accountIndex % Math.max(1, importedSiteIdsByLoginUrl.get(loginUrlKey)?.length ?? 1)
          ] ??
          existingSiteIdsByLoginUrl.get(loginUrlKey)?.[0];
        siteId
          ? accounts.push({
              ...accountFields,
              ...proxyBinding,
              ...(backupAccountKey ? { migrationSourceId: backupAccountKey } : {}),
              siteId: siteId,
            })
          : unmatchedAccounts.push({
              username: backupAccount.username,
              siteLoginUrl: siteLoginUrl,
            });
      }
      return {
        newSites: newSites,
        newSiteKeys: newSiteKeys,
        reusedSiteCount: reusedSiteCount,
        accounts: accounts,
        duplicateCount: duplicateCount,
        unmatched: unmatchedAccounts,
        newProxies: newProxies,
        reusedProxyCount: reusedProxyCount,
        unresolvedProxyBindings: unresolvedProxyBindings,
        siteProxyNames: siteProxyNames,
        ...(backupPayload.listenerPlan?.length ? { listenerPlan: backupPayload.listenerPlan } : {}),
        ...(backupPayload.subscriptionUrl
          ? { subscriptionUrl: backupPayload.subscriptionUrl }
          : {}),
      };
    };
    scope.Us = function Us(siteProxyNames, sites, proxies) {
      if (!siteProxyNames.length) return [];
      let siteIdsByLoginUrl = new Map(),
        siteIdsBySourceId = new Map();
      for (let site of sites)
        (siteIdsByLoginUrl.set((0, scope._n)(site.loginUrl), site.id),
          site.migrationSourceId && siteIdsBySourceId.set(site.migrationSourceId, site.id));
      let proxyIdsByName = new Map();
      for (let proxy of proxies)
        proxy.nameOnly !== !0 && proxyIdsByName.set((0, scope.yr)(proxy.name), proxy.id);
      let resolvedBindings = [];
      for (let {
        siteSourceId: siteSourceId,
        siteId: existingSiteId,
        loginUrlKey: loginUrlKey,
        proxyName: proxyName,
      } of siteProxyNames) {
        let siteId =
            existingSiteId ??
            (siteSourceId ? siteIdsBySourceId.get(siteSourceId) : void 0) ??
            siteIdsByLoginUrl.get(loginUrlKey),
          proxyId = proxyIdsByName.get((0, scope.yr)(proxyName));
        siteId && proxyId && resolvedBindings.push({ siteId: siteId, proxyId: proxyId });
      }
      return resolvedBindings;
    };
    scope.Ws = function Ws(accountsToImport, sites, existingAccounts, proxies = []) {
      let siteIdsByLoginUrl = new Map(),
        siteIdsBySourceId = new Map();
      for (let site of sites)
        (siteIdsByLoginUrl.set((0, scope._n)(site.loginUrl), site.id),
          site.migrationSourceId && siteIdsBySourceId.set(site.migrationSourceId, site.id));
      let proxyIdsByName = new Map();
      for (let proxy of proxies)
        proxy.nameOnly !== !0 && proxyIdsByName.set((0, scope.yr)(proxy.name), proxy.id);
      let existingAccountKeys = new Set(
          existingAccounts.map((account) => account.migrationSourceId ?? account.id),
        ),
        resolvedAccounts = [],
        unresolvedCount = 0,
        duplicateCount = 0,
        droppedProxyBindings = 0;
      for (let accountToImport of accountsToImport) {
        let siteId = accountToImport.siteId;
        if (siteId.startsWith(`pending-site:`)) {
          let resolvedSiteId = siteIdsBySourceId.get(siteId.slice(13));
          if (!resolvedSiteId) {
            unresolvedCount += 1;
            continue;
          }
          siteId = resolvedSiteId;
        } else if (siteId.startsWith(`pending:`)) {
          let resolvedSiteId = siteIdsByLoginUrl.get(siteId.slice(8));
          if (!resolvedSiteId) {
            unresolvedCount += 1;
            continue;
          }
          siteId = resolvedSiteId;
        }
        if (
          accountToImport.migrationSourceId &&
          existingAccountKeys.has(accountToImport.migrationSourceId)
        ) {
          duplicateCount += 1;
          continue;
        }
        let resolvedAccount = { ...accountToImport, siteId: siteId };
        if (resolvedAccount.proxyId?.startsWith(`pending-proxy:`)) {
          let proxyId = proxyIdsByName.get(resolvedAccount.proxyId.slice(14));
          proxyId
            ? (resolvedAccount.proxyId = proxyId)
            : ((droppedProxyBindings += 1),
              delete resolvedAccount.proxyId,
              (resolvedAccount.proxyMode = `inherit`));
        }
        (resolvedAccount.migrationSourceId &&
          existingAccountKeys.add(resolvedAccount.migrationSourceId),
          resolvedAccounts.push(resolvedAccount));
      }
      return {
        resolved: resolvedAccounts,
        unresolved: unresolvedCount,
        duplicateCount: duplicateCount,
        droppedProxyBindings: droppedProxyBindings,
      };
    };
    scope.Gs = function Gs(exportDate) {
      let formatDatePart = (datePart) => String(datePart).padStart(2, `0`);
      return `aah-backup-${exportDate.getFullYear()}${formatDatePart(exportDate.getMonth() + 1)}${formatDatePart(exportDate.getDate())}-${formatDatePart(exportDate.getHours())}${formatDatePart(exportDate.getMinutes())}.json`;
    };
    scope.Ks = function Ks({
      open: isOpen,
      sites: sites,
      accounts: accounts,
      proxies: proxies,
      onClose: onClose,
      onImport: onImport,
    }) {
      let [activeTab, setActiveTab] = (0, scope.G.useState)(`import`),
        [exportPassphrase, setExportPassphrase] = (0, scope.G.useState)(``),
        [confirmedPassphrase, setConfirmedPassphrase] = (0, scope.G.useState)(``),
        [isExporting, setIsExporting] = (0, scope.G.useState)(!1),
        [exportError, setExportError] = (0, scope.G.useState)(``),
        [exportedFileName, setExportedFileName] = (0, scope.G.useState)(``),
        fileInputRef = (0, scope.G.useRef)(null),
        [importFileName, setImportFileName] = (0, scope.G.useState)(``),
        [importFileText, setImportFileText] = (0, scope.G.useState)(``),
        [isEncrypted, setIsEncrypted] = (0, scope.G.useState)(!1),
        [importPassphrase, setImportPassphrase] = (0, scope.G.useState)(``),
        [importPlan, setImportPlan] = (0, scope.G.useState)(null),
        [importError, setImportError] = (0, scope.G.useState)(``),
        [isImporting, setIsImporting] = (0, scope.G.useState)(!1),
        [importResultMessage, setImportResultMessage] = (0, scope.G.useState)(``);
      (0, scope.G.useEffect)(() => {
        (setActiveTab(`import`),
          setExportPassphrase(``),
          setConfirmedPassphrase(``),
          setIsExporting(!1),
          setExportError(``),
          setExportedFileName(``),
          setImportFileName(``),
          setImportFileText(``),
          setIsEncrypted(!1),
          setImportPassphrase(``),
          setImportPlan(null),
          setImportError(``),
          setIsImporting(!1),
          setImportResultMessage(``));
      }, [isOpen]);
      let passphrasesMismatch =
          confirmedPassphrase.length > 0 && exportPassphrase !== confirmedPassphrase,
        canExport =
          exportPassphrase.length > 0 && exportPassphrase === confirmedPassphrase && !isExporting;
      async function ie() {
        if (!canExport) return;
        (setIsExporting(!0), setExportError(``), setExportedFileName(``));
        let downloadUrl = ``;
        try {
          let backupPayload = (0, scope.zs)(sites, accounts, proxies),
            encryptedBackup = await (0, scope.Is)(JSON.stringify(backupPayload), exportPassphrase, {
              exportedAt: Date.now(),
              extensionVersion: chrome.runtime?.getManifest?.().version,
            }),
            fileName = (0, scope.Gs)(new Date()),
            backupBlob = new Blob([JSON.stringify(encryptedBackup, null, 2)], {
              type: `application/json`,
            });
          downloadUrl = URL.createObjectURL(backupBlob);
          let downloadLink = document.createElement(`a`);
          ((downloadLink.href = downloadUrl),
            (downloadLink.download = fileName),
            document.body.appendChild(downloadLink),
            downloadLink.click(),
            downloadLink.remove(),
            setExportedFileName(fileName));
        } catch (error) {
          setExportError(error instanceof Error ? error.message : `导出失败`);
        } finally {
          (downloadUrl && URL.revokeObjectURL(downloadUrl), setIsExporting(!1));
        }
      }
      function L(fileText) {
        (setImportError(``), setImportPlan(null));
        let parsedBackup;
        try {
          parsedBackup = JSON.parse(fileText);
        } catch {
          setImportError(`这个文件不是有效的 JSON，请确认选的是扩展导出的备份文件`);
          return;
        }
        (0, scope.Fs)(parsedBackup) ? setIsEncrypted(!0) : (setIsEncrypted(!1), ae(parsedBackup));
      }
      function ae(backupPayload) {
        try {
          let migrationPlan = (0, scope.Hs)((0, scope.Vs)(backupPayload), sites, accounts, proxies);
          return (setImportPlan(migrationPlan), migrationPlan);
        } catch (error) {
          return (
            setImportError(error instanceof Error ? error.message : `备份内容无法解析`),
            null
          );
        }
      }
      async function oe(backupFile) {
        (setImportFileName(backupFile.name), setImportPassphrase(``), setImportResultMessage(``));
        let fileText = await backupFile.text();
        (setImportFileText(fileText), L(fileText));
      }
      async function se() {
        if (!isImporting) {
          (setIsImporting(!0), setImportError(``));
          try {
            let migrationPlan = importPlan;
            if (!migrationPlan && isEncrypted && importFileText) {
              let encryptedBackup = JSON.parse(importFileText);
              if (!(0, scope.Fs)(encryptedBackup)) throw Error(`备份文件的加密结构不完整`);
              let serializedBackup = await (0, scope.Ls)(encryptedBackup, importPassphrase);
              migrationPlan = ae(JSON.parse(serializedBackup));
            }
            if (!migrationPlan) throw Error(`没有可导入的数据`);
            let importResult = await onImport(migrationPlan),
              resultMessages = [
                importResult.sites ? `新建站点 ${importResult.sites}` : ``,
                `导入账号 ${importResult.accounts}`,
                importResult.proxies ? `代理节点 ${importResult.proxies}` : ``,
                importResult.skipped ? `已有记录 ${importResult.skipped}` : ``,
              ].filter(Boolean);
            (setImportResultMessage(resultMessages.join(` · `)), setImportPlan(null));
          } catch (error) {
            setImportError(error instanceof Error ? error.message : `导入失败`);
          } finally {
            setIsImporting(!1);
          }
        }
      }
      let canImport =
        !!importFileName &&
        !isImporting &&
        (importPlan !== null || (isEncrypted && importPassphrase.length > 0));
      return (0, scope.W.jsx)(scope.uo, {
        open: isOpen,
        title: `数据迁移`,
        onClose: onClose,
        wide: !0,
        children: (0, scope.W.jsxs)(`div`, {
          className: `space-y-4`,
          children: [
            (0, scope.W.jsx)(`div`, {
              className: `grid grid-cols-2 gap-1 rounded-lg bg-ink-100 p-1 dark:bg-ink-900`,
              children: [
                [`import`, scope.Ce, `导入到本机`],
                [`export`, scope.c, `导出备份`],
              ].map(([tabId, TabIcon, tabLabel]) =>
                (0, scope.W.jsxs)(
                  `button`,
                  {
                    type: `button`,
                    onClick: () => setActiveTab(tabId),
                    className: (0, scope.R)(
                      `flex min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 py-2 text-xs font-medium transition-colors`,
                      activeTab === tabId
                        ? `bg-white text-ink-900 shadow-sm dark:bg-ink-800 dark:text-ink-50`
                        : `text-ink-800/55 hover:text-ink-900 dark:text-ink-100/45 dark:hover:text-ink-50`,
                    ),
                    children: [(0, scope.W.jsx)(TabIcon, { className: `size-3.5` }), tabLabel],
                  },
                  tabId,
                ),
              ),
            }),
            activeTab === `export`
              ? (0, scope.W.jsxs)(`div`, {
                  className: `space-y-3`,
                  children: [
                    (0, scope.W.jsxs)(`div`, {
                      className: `rounded-lg bg-ink-50 px-3 py-2.5 text-xs text-ink-800/70 dark:bg-ink-900 dark:text-ink-100/60`,
                      children: [
                        `将导出 `,
                        (0, scope.W.jsx)(`b`, {
                          className: `tabular-nums`,
                          children: sites.length,
                        }),
                        ` 个站点、`,
                        (0, scope.W.jsx)(`b`, {
                          className: `tabular-nums`,
                          children: accounts.length,
                        }),
                        ` 个账号（含密码）、`,
                        (0, scope.W.jsx)(`b`, {
                          className: `tabular-nums`,
                          children: proxies.length,
                        }),
                        ` 个代理节点及其绑定关系。`,
                        (0, scope.W.jsx)(`span`, {
                          className: `mt-1 block text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                          children: `不含签到历史、抓取的登录态，以及代理认证密码 —— 这些都与本机绑定，换机器后需重新配置。`,
                        }),
                      ],
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 dark:bg-amber-950/20`,
                      children: [
                        (0, scope.W.jsx)(scope.Ye, {
                          className: `mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300`,
                        }),
                        (0, scope.W.jsxs)(`p`, {
                          className: `text-[11px] leading-relaxed text-amber-800 dark:text-amber-200`,
                          children: [
                            `文件用你设的口令加密（PBKDF2 + AES-GCM）。`,
                            (0, scope.W.jsx)(`b`, { children: `口令不会保存在任何地方` }),
                            ` —— 忘了就打不开这个文件，只能重新导出。`,
                          ],
                        }),
                      ],
                    }),
                    (0, scope.W.jsx)(scope.Q, {
                      label: `导出口令`,
                      children: (0, scope.W.jsx)(`input`, {
                        type: `password`,
                        value: exportPassphrase,
                        onChange: (event) => setExportPassphrase(event.target.value),
                        className: scope.$,
                        placeholder: `用于加密备份文件`,
                        autoComplete: `new-password`,
                      }),
                    }),
                    (0, scope.W.jsx)(scope.Q, {
                      label: `再输一次`,
                      hint: passphrasesMismatch ? `两次输入不一致` : void 0,
                      children: (0, scope.W.jsx)(`input`, {
                        type: `password`,
                        value: confirmedPassphrase,
                        onChange: (event) => setConfirmedPassphrase(event.target.value),
                        className: (0, scope.R)(
                          scope.$,
                          passphrasesMismatch && `ring-2 ring-rose-500/50`,
                        ),
                        autoComplete: `new-password`,
                      }),
                    }),
                    exportError &&
                      (0, scope.W.jsx)(`p`, {
                        className: `text-xs text-rose-600 dark:text-rose-400`,
                        children: exportError,
                      }),
                    exportedFileName &&
                      (0, scope.W.jsxs)(`p`, {
                        className: `flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400`,
                        children: [
                          (0, scope.W.jsx)(scope.o, { className: `size-3.5` }),
                          `已导出 `,
                          exportedFileName,
                        ],
                      }),
                    (0, scope.W.jsxs)(`button`, {
                      type: `button`,
                      disabled: !canExport,
                      onClick: () => void ie(),
                      className: `flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-500 text-sm font-semibold text-white shadow-lg shadow-brand-500/25 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`,
                      children: [
                        isExporting
                          ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                          : (0, scope.W.jsx)(scope.c, { className: `size-4` }),
                        isExporting ? `加密中` : `导出备份文件`,
                      ],
                    }),
                  ],
                })
              : (0, scope.W.jsxs)(`div`, {
                  className: `space-y-3`,
                  children: [
                    (0, scope.W.jsxs)(`button`, {
                      type: `button`,
                      onClick: () => fileInputRef.current?.click(),
                      className: `flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand-300 bg-brand-50/60 px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:border-brand-800 dark:bg-brand-950/20 dark:text-brand-300`,
                      children: [
                        (0, scope.W.jsx)(scope.B, { className: `size-4` }),
                        importFileName || `选择备份文件开始迁移`,
                      ],
                    }),
                    (0, scope.W.jsx)(`input`, {
                      ref: fileInputRef,
                      type: `file`,
                      accept: `.json,application/json`,
                      'aria-label': `选择备份文件`,
                      className: `hidden`,
                      onChange: (event) => {
                        let selectedFile = event.target.files?.[0];
                        (selectedFile && oe(selectedFile), (event.target.value = ``));
                      },
                    }),
                    isEncrypted &&
                      (0, scope.W.jsx)(scope.Q, {
                        label: `备份口令`,
                        hint: `导出这个文件时设置的口令`,
                        children: (0, scope.W.jsx)(`input`, {
                          type: `password`,
                          value: importPassphrase,
                          onChange: (event) => setImportPassphrase(event.target.value),
                          className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                          placeholder: `输入导出时设置的口令`,
                          autoComplete: `current-password`,
                          onKeyDown: (event) => {
                            event.key === `Enter` && canImport && se();
                          },
                        }),
                      }),
                    importError &&
                      (0, scope.W.jsx)(`p`, {
                        className: `text-xs text-rose-600 dark:text-rose-400`,
                        children: importError,
                      }),
                    importPlan &&
                      (0, scope.W.jsxs)(`div`, {
                        className: `space-y-2`,
                        children: [
                          (0, scope.W.jsxs)(`div`, {
                            className: `grid grid-cols-4 gap-2`,
                            children: [
                              (0, scope.W.jsx)(scope.qs, {
                                label: `新建站点`,
                                value: importPlan.newSites.length,
                                tone: `brand`,
                              }),
                              (0, scope.W.jsx)(scope.qs, {
                                label: `导入账号`,
                                value: importPlan.accounts.length,
                                tone: `emerald`,
                              }),
                              (0, scope.W.jsx)(scope.qs, {
                                label: `代理节点`,
                                value: importPlan.newProxies.length,
                                tone: `sky`,
                              }),
                              (0, scope.W.jsx)(scope.qs, {
                                label: `已导入过`,
                                value: importPlan.duplicateCount,
                                tone: `ink`,
                              }),
                            ],
                          }),
                          (importPlan.reusedSiteCount > 0 || importPlan.reusedProxyCount > 0) &&
                            (0, scope.W.jsxs)(`p`, {
                              className: `text-[11px] text-ink-800/50 dark:text-ink-100/40`,
                              children: [
                                importPlan.reusedSiteCount > 0 &&
                                  `另有 ${importPlan.reusedSiteCount} 个站点本机已存在，账号会挂到已有站点上。`,
                                importPlan.reusedProxyCount > 0 &&
                                  `${importPlan.reusedSiteCount > 0 ? ` ` : ``}${importPlan.reusedProxyCount} 个代理节点本机已存在，按节点名复用。`,
                              ],
                            }),
                          importPlan.newProxies.length > 0 &&
                            (0, scope.W.jsxs)(`div`, {
                              className: `rounded-lg bg-sky-50 px-3 py-2.5 dark:bg-sky-950/20`,
                              children: [
                                (0, scope.W.jsxs)(`p`, {
                                  className: `text-[11px] leading-relaxed text-sky-800 dark:text-sky-200`,
                                  children: [
                                    (0, scope.W.jsx)(`b`, {
                                      children: `代理端口是导出那台电脑的。`,
                                    }),
                                    `导入后请到「代理」面板点「同步节点」， 选择本机当前运行的 `,
                                    (0, scope.W.jsx)(`code`, {
                                      className: `rounded bg-sky-100 px-1 dark:bg-sky-900/50`,
                                      children: `clash-verge.yaml`,
                                    }),
                                    `， 同名节点会自动补上本机的真实端口。`,
                                  ],
                                }),
                                (0, scope.W.jsx)(`p`, {
                                  className: `mt-1 break-all font-mono text-[10px] text-sky-700/70 dark:text-sky-300/60`,
                                  children: `%APPDATA%\\io.github.clash-verge-rev.clash-verge-rev\\clash-verge.yaml`,
                                }),
                              ],
                            }),
                          importPlan.unmatched.length > 0 &&
                            (0, scope.W.jsxs)(`div`, {
                              className: `flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 dark:bg-amber-950/20`,
                              children: [
                                (0, scope.W.jsx)(scope.g, {
                                  className: `mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300`,
                                }),
                                (0, scope.W.jsxs)(`div`, {
                                  className: `min-w-0 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200`,
                                  children: [
                                    (0, scope.W.jsxs)(`b`, {
                                      children: [
                                        importPlan.unmatched.length,
                                        ` 个账号找不到对应站点`,
                                      ],
                                    }),
                                    `，不会被导入：`,
                                    (0, scope.W.jsxs)(`span`, {
                                      className: `mt-0.5 block truncate`,
                                      title: importPlan.unmatched
                                        .map(
                                          (account) =>
                                            `${account.username} @ ${account.siteLoginUrl}`,
                                        )
                                        .join(`、`),
                                      children: [
                                        importPlan.unmatched
                                          .slice(0, 3)
                                          .map((account) => account.username)
                                          .join(`、`),
                                        importPlan.unmatched.length > 3
                                          ? ` 等 ${importPlan.unmatched.length} 个`
                                          : ``,
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            }),
                        ],
                      }),
                    importFileName &&
                      (0, scope.W.jsxs)(`button`, {
                        type: `button`,
                        disabled: !canImport,
                        onClick: () => void se(),
                        className: `flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 text-sm font-semibold text-white shadow-lg shadow-brand-500/25 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`,
                        children: [
                          isImporting
                            ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                            : (0, scope.W.jsx)(scope.Ce, { className: `size-4` }),
                          isImporting ? `正在迁移` : `全部导入到本机`,
                        ],
                      }),
                    importResultMessage &&
                      (0, scope.W.jsxs)(`p`, {
                        className: `flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400`,
                        children: [
                          (0, scope.W.jsx)(scope.o, { className: `size-3.5` }),
                          importResultMessage,
                        ],
                      }),
                  ],
                }),
          ],
        }),
      });
    };
    scope.Zl = function Zl({
      mode: launchMode,
      compact: compact,
      surface: surface,
      disabled: disabled = !1,
      onChange: onChange,
    }) {
      return (0, scope.W.jsxs)(`div`, {
        role: `radiogroup`,
        'aria-label': `扩展打开方式`,
        'data-mode': launchMode,
        'aria-busy': disabled,
        className: (0, scope.R)(
          `launch-mode-switch inline-flex h-9 items-center gap-0.5 rounded-lg bg-white p-1 text-ink-800 ring-1 ring-black/5 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10`,
          disabled && `launch-mode-switch-busy`,
        ),
        children: [
          (0, scope.W.jsx)(`span`, {
            className: (0, scope.R)(
              `launch-mode-caption px-1.5 text-[9px] font-bold uppercase text-ink-800/45 dark:text-ink-100/45`,
              compact && `sr-only`,
            ),
            children: `打开方式`,
          }),
          scope.Xl.map(({ value: optionMode, label: optionLabel, Icon: OptionIcon }) => {
            let isSelected = launchMode === optionMode,
              isCurrentSurface =
                optionMode === `tab` ? surface === `page` : surface === `sidepanel`;
            return (0, scope.W.jsxs)(
              scope.w.button,
              {
                whileTap: { scale: 0.92 },
                type: `button`,
                disabled: disabled,
                role: `radio`,
                'aria-checked': isSelected,
                'aria-label': `${optionLabel}模式`,
                title:
                  isSelected && isCurrentSurface
                    ? `当前为${optionLabel}模式`
                    : `切换到${optionLabel}并立即打开`,
                onClick: () => {
                  (!isSelected || !isCurrentSurface) && onChange(optionMode);
                },
                className: (0, scope.R)(
                  `launch-mode-option`,
                  isSelected && `launch-mode-option-active`,
                ),
                children: [
                  isSelected &&
                    (0, scope.W.jsx)(scope.w.span, {
                      layoutId: `launch-mode-active`,
                      className: `launch-mode-active-plate`,
                      transition: { type: `spring`, stiffness: 460, damping: 34 },
                      'aria-hidden': `true`,
                    }),
                  (0, scope.W.jsx)(`span`, {
                    className: `launch-mode-icon`,
                    'aria-hidden': `true`,
                    children: (0, scope.W.jsx)(OptionIcon, { className: `size-3.5` }),
                  }),
                  (0, scope.W.jsx)(`span`, {
                    className: (0, scope.R)(`launch-mode-label`, compact && `sr-only`),
                    children: optionLabel,
                  }),
                ],
              },
              optionMode,
            );
          }),
        ],
      });
    };
  },
  initialize(scope, initializationStep, modules) {
    switch (initializationStep) {
      case 0: {
        scope.Cn = `sidepanel`;
        break;
      }
      case 1: {
        scope.Ri = 0;
        break;
      }
      case 2: {
        scope.Ts = 25e4;
        break;
      }
      case 3: {
        scope.Es = scope.Ts * 10;
        break;
      }
      case 4: {
        scope.Ds = 1e4;
        break;
      }
      case 5: {
        scope.Os = 16;
        break;
      }
      case 6: {
        scope.ks = 12;
        break;
      }
      case 7: {
        scope.As = `aah-backup-v1`;
        break;
      }
      case 8: {
        scope.Xl = [
          { value: `sidepanel`, label: `侧边栏`, Icon: scope.rt },
          { value: `tab`, label: `独立页`, Icon: scope.fe },
        ];
        break;
      }
    }
  },
  storeProperties: {
    store_Ui_setLaunchMode(scope, setState, getState) {
      return {
        async setLaunchMode(launchMode) {
          let previousLaunchMode = getState().launchMode;
          if (previousLaunchMode === launchMode) return;
          let requestId = ++scope.Ri;
          setState({ launchMode: launchMode });
          let response = await (0, scope.H)({
            type: `SET_LAUNCH_MODE`,
            mode: launchMode,
            requestId: requestId,
          });
          if (requestId === scope.Ri && !response.ok)
            throw (
              (scope.Ri += 1),
              setState({ launchMode: previousLaunchMode }),
              Error(response.error)
            );
        },
      };
    },
    store_Ui_syncLaunchMode(scope, setState, getState) {
      return {
        syncLaunchMode(launchMode) {
          getState().launchMode !== launchMode &&
            ((scope.Ri += 1), setState({ launchMode: launchMode }));
        },
      };
    },
  },
});
