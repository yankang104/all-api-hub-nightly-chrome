import {
  accountService,
  accountsStartup,
  configureAccountServiceDependencies,
  handleAccountsMessage,
  handleAccountsMutation,
} from '../modules/accounts/service.js';
import {
  siteService,
  configureSiteServiceDependencies,
  initializeSiteStore,
  sitesStartup,
  handleSitesMessage,
  handleSitesMutation,
} from '../modules/sites/service.js';
import {
  learningStartup,
  configureLearningServiceDependencies,
  handleLearningMessage,
  learningService,
} from '../modules/learning/service.js';
import {
  checkinService,
  configureCheckinServiceDependencies,
  initializeCheckinRecovery,
  checkinStartup,
  handleCheckinMessage,
  handleCheckinPointerMessage,
  handleCheckinMutation,
} from '../modules/checkin/service.js';
import {
  sliderStartup,
  sliderService,
  configureSliderServiceDependencies,
  handleSliderMessage,
} from '../modules/slider/service.js';
import {
  proxyService,
  configureProxyServiceDependencies,
  proxiesStartup,
  handleProxiesMessage,
  handleProxiesMutation,
} from '../modules/proxies/service.js';
import {
  configureRecordServiceDependencies,
  recordService,
  initializeRecordRules,
  initializeRecordLabels,
  initializeRecordStore,
  handleRecordsMessage,
} from '../modules/records/service.js';
import {
  settingsService,
  initializeLaunchModeDefault,
  initializeLaunchModeCoordinator,
  handleSettingsMessage,
} from '../modules/settings/service.js';
import {
  bgPlatformState,
  platformStartup,
  isExtensionPage,
} from '../shared/background-platform.js';

async function dispatchBackgroundMessage(message, sender) {
  await checkinService.waitForRecovery();
  const type = message.type;
  const handler =
    typeof type === 'string' && Object.hasOwn(backgroundMessageHandlers, type)
      ? backgroundMessageHandlers[type]
      : undefined;
  return handler
    ? handler(message, sender)
    : { ok: false, error: `后台未注册该消息类型，请重新加载扩展后重试` };
}

async function dispatchMutation(mutation) {
  const action = mutation.action;
  const handler =
    typeof action === 'string' && Object.hasOwn(backgroundMutationHandlers, action)
      ? backgroundMutationHandlers[action]
      : undefined;
  return handler ? handler(mutation) : undefined;
}

export async function handleEntryMessage(message, sender) {
  switch (message.type) {
    case `MUTATE_APP`: {
      if (!isExtensionPage(sender)) return { ok: false, error: `仅扩展管理页可以修改数据` };
      const result = await dispatchMutation(message.mutation);
      bgPlatformState.notifyStatusChanged();
      return result;
    }
  }
}

export async function handleEntryMutation(mutation) {
  switch (mutation.action) {
    case `delete-entities`:
      return removeEntities(mutation.siteIds, mutation.accountIds);
  }
}

function removeEntities(siteIds, accountIds) {
  return bgPlatformState.X(() =>
    bgPlatformState.rm(async () => {
      const accounts = await bgPlatformState.t.get(bgPlatformState.r.accounts, []);
      const selectedSites = new Set(siteIds);
      const selectedAccounts = new Set(accountIds);
      const affectedAccounts = accounts.filter(
        (account) => selectedSites.has(account.siteId) || selectedAccounts.has(account.id),
      );
      await checkinService.cancel(affectedAccounts.map((account) => account.id));
      await saveEntityRemoval(selectedSites, selectedAccounts);
      return { ok: true };
    }),
  );
}

function loadSiteData() {
  return bgPlatformState.withAppDataLock(async () => {
    const { t: storage, r: keys } = bgPlatformState;
    const [
      storedSites,
      storedAccounts,
      proxies,
      storedStatus,
      storedResults,
      storedBalances,
      launchMode,
      storedSchedule,
      storedRemovedSiteIds,
      storedHeadlessStats,
    ] = await Promise.all([
      storage.get(keys.sites, []),
      storage.get(keys.accounts, []),
      storage.get(keys.proxies, []),
      storage.get(keys.status, {}),
      storage.get(keys.results, {}),
      storage.get(keys.balances, {}),
      storage.get(keys.launchMode, settingsService.getDefaultLaunchMode()),
      storage.get(keys.schedule, checkinService.getDefaultSchedule()),
      storage.get(keys.removedBuiltinSiteIds, []),
      storage.get(keys.headlessStats, {}),
    ]);
    const {
      userSites,
      accounts: migratedAccounts,
      sitesChanged,
    } = await siteService.normalizeStoredData(storedSites, storedAccounts);
    const { accounts, duplicateIdentityIds, accountsChanged } =
      accountService.prepareStoredAccounts(migratedAccounts);
    const duplicateStatusPrefixes = [...duplicateIdentityIds].map((accountId) => `${accountId}:`);
    const status = duplicateIdentityIds.size
      ? Object.fromEntries(
          Object.entries(storedStatus).filter(
            ([key]) => !duplicateStatusPrefixes.some((prefix) => key.startsWith(prefix)),
          ),
        )
      : storedStatus;
    const results = duplicateIdentityIds.size
      ? Object.fromEntries(
          Object.entries(storedResults).filter(
            ([accountId]) => !duplicateIdentityIds.has(accountId),
          ),
        )
      : storedResults;
    const balances = duplicateIdentityIds.size
      ? Object.fromEntries(
          Object.entries(storedBalances).filter(
            ([accountId]) => !duplicateIdentityIds.has(accountId),
          ),
        )
      : storedBalances;
    const headlessStats = checkinService.pruneHeadlessStats(
      storedHeadlessStats,
      [...siteService.getBuiltinSites(), ...userSites].map((site) => site.id),
    );
    const { removedBuiltinSiteIds, removedSitesChanged } = siteService.reconcileRemovedBuiltinSites(
      storedRemovedSiteIds,
      accounts,
    );
    const updates = {};
    if (sitesChanged) updates[keys.sites] = userSites;
    if (accountsChanged) updates[keys.accounts] = accounts;
    if (duplicateIdentityIds.size) {
      updates[keys.status] = status;
      updates[keys.results] = results;
      updates[keys.balances] = balances;
    }
    if (removedSitesChanged) updates[keys.removedBuiltinSiteIds] = removedBuiltinSiteIds;
    if (headlessStats !== storedHeadlessStats) updates[keys.headlessStats] = headlessStats;
    if (Object.keys(updates).length) await storage.setMany(updates);
    return {
      userSites,
      accounts,
      proxies,
      status,
      results,
      balances,
      launchMode,
      schedule: checkinService.normalizeSchedule(storedSchedule),
      removedBuiltinSiteIds,
    };
  });
}

function saveEntityRemoval(selectedSites, selectedAccounts) {
  return bgPlatformState.withAppDataLock(async () => {
    const { t: storage, r: keys } = bgPlatformState;
    const [
      sites,
      accounts,
      status,
      results,
      balances,
      schedule,
      removedBuiltinSiteIds,
      headlessStats,
    ] = await Promise.all([
      storage.get(keys.sites, []),
      storage.get(keys.accounts, []),
      storage.get(keys.status, {}),
      storage.get(keys.results, {}),
      storage.get(keys.balances, {}),
      storage.get(keys.schedule, checkinService.getDefaultSchedule()),
      storage.get(keys.removedBuiltinSiteIds, []),
      storage.get(keys.headlessStats, {}),
    ]);
    const deletedAccounts = new Set(
      accounts.filter((account) => selectedAccounts.has(account.id)).map((account) => account.id),
    );
    const remainingAccounts = accounts.filter((account) => !deletedAccounts.has(account.id));
    const deletedStatusPrefixes = [...deletedAccounts].map((accountId) => `${accountId}:`);
    const builtinIds = new Set(siteService.getBuiltinSites().map((site) => site.id));
    const removedBuiltinIds = [...selectedSites].filter((siteId) => builtinIds.has(siteId));
    await storage.setMany({
      [keys.sites]: sites.filter((site) => !selectedSites.has(site.id)),
      [keys.accounts]: remainingAccounts,
      [keys.status]: Object.fromEntries(
        Object.entries(status).filter(
          ([key]) => !deletedStatusPrefixes.some((prefix) => key.startsWith(prefix)),
        ),
      ),
      [keys.results]: Object.fromEntries(
        Object.entries(results).filter(([accountId]) => !deletedAccounts.has(accountId)),
      ),
      [keys.balances]: Object.fromEntries(
        Object.entries(balances).filter(([accountId]) => !deletedAccounts.has(accountId)),
      ),
      [keys.schedule]: checkinService.retainScheduleAccounts(
        schedule,
        remainingAccounts.map((account) => account.id),
      ),
      [keys.removedBuiltinSiteIds]: [...new Set([...removedBuiltinSiteIds, ...removedBuiltinIds])],
      [keys.headlessStats]: checkinService.removeSiteHeadlessStats(headlessStats, selectedSites),
    });
  });
}

function configureBackgroundServices() {
  configureCheckinServiceDependencies({
    accounts: {
      resolveLoginPolicy: accountService.resolveLoginPolicy,
      loginRequirements: accountService.loginRequirements,
      canUseCheckinIdentity: accountService.canUseCheckinIdentity,
      describeLoginPolicy: accountService.describeLoginPolicy,
    },
    sites: {
      sanitizeLoginEntry: siteService.sanitizeLoginEntry,
      hasWorkflow: siteService.hasWorkflow,
      isLearnedLoginCheckin: siteService.isLearnedLoginCheckin,
      hasLearnedCheckin: siteService.hasLearnedCheckin,
      hasBuiltinWorkflowStep: siteService.hasBuiltinWorkflowStep,
      identityHeaders: siteService.identityHeaders,
      getAdapter: siteService.getAdapter,
      normalizeConfig: siteService.normalizeConfig,
      getCheckinPath: siteService.getCheckinPath,
      isNameOnlyProxy: siteService.isNameOnlyProxy,
      getConfig: siteService.getConfig,
      getFamilies: siteService.getFamilies,
      getBuiltinSites: siteService.getBuiltinSites,
    },
    learning: {
      getSessionForPage: learningService.getSessionForPage,
      classifySessions: learningService.classifySessions,
      ownsSessionPage: learningService.ownsSessionPage,
    },
    proxies: {
      release: proxyService.release,
      transfer: proxyService.transfer,
      getLeaseHolder: proxyService.getLeaseHolder,
      recover: proxyService.recover,
      acquire: proxyService.acquire,
      canRecoverLease: proxyService.canRecoverLease,
      networkOperationBlock: proxyService.networkOperationBlock,
      describeConnectionError: proxyService.describeConnectionError,
      getControlledProxy: proxyService.getControlledProxy,
      describeProxyMismatch: proxyService.describeProxyMismatch,
      getNetworkOperation: proxyService.getNetworkOperation,
      normalizeEndpoint: proxyService.normalizeEndpoint,
      describeNavigationError: proxyService.describeNavigationError,
      isTopFrame: proxyService.isTopFrame,
    },
    records: {
      hasResultWord: recordService.hasResultWord,
      parseBalanceResponse: recordService.parseBalanceResponse,
      parseDailyLedger: recordService.parseDailyLedger,
      newDailyReward: recordService.newDailyReward,
      compareBalances: recordService.compareBalances,
      saveBalance: recordService.saveBalance,
      recentBalanceBefore: recordService.recentBalanceBefore,
      reusedBalanceMessage: recordService.reusedBalanceMessage,
      describeBalanceBaseline: recordService.describeBalanceBaseline,
      buildCheckinOutcome: recordService.buildCheckinOutcome,
    },
    slider: { getActiveFrameContext: sliderService.getActiveFrameContext },
    settings: {
      syncLaunchMode: settingsService.syncLaunchMode,
      getDefaultLaunchMode: settingsService.getDefaultLaunchMode,
    },
  });
  configureLearningServiceDependencies({
    accounts: { saveIdentity: accountService.saveIdentity },
    sites: {
      getConfig: siteService.getConfig,
      update: siteService.update,
      isLearnedLoginCheckin: siteService.isLearnedLoginCheckin,
      hasBuiltinWorkflowStep: siteService.hasBuiltinWorkflowStep,
    },
    tasks: {
      getResultWords: checkinService.getResultWords,
      isSameOrigin: checkinService.isSameOrigin,
      siteConfigErrors: checkinService.siteConfigErrors,
      workflowErrors: checkinService.workflowErrors,
      getActiveTask: checkinService.getActiveTask,
      isQueueBusy: checkinService.isQueueBusy,
      getCheckinUrl: checkinService.getCheckinUrl,
      findSiteTab: checkinService.findSiteTab,
      resolveAccountProxy: checkinService.resolveAccountProxy,
      closeTaskTab: checkinService.closeTaskTab,
      navigateTaskTab: checkinService.navigateTaskTab,
      expandTextPattern: checkinService.expandTextPattern,
    },
    slider: { getCookieDomainCandidates: sliderService.getCookieDomainCandidates },
    proxies: {
      isTopFrame: proxyService.isTopFrame,
      findLearningSession: proxyService.findLearningSession,
      getLeaseHolder: proxyService.getLeaseHolder,
      transfer: proxyService.transfer,
      matchesControlledProxy: proxyService.matchesControlledProxy,
      getControlledProxy: proxyService.getControlledProxy,
      acquire: proxyService.acquire,
      release: proxyService.release,
      describeProxyMismatch: proxyService.describeProxyMismatch,
      createOperationQueue: proxyService.createOperationQueue,
    },
  });
  configureProxyServiceDependencies({
    accounts: {
      isPrivateHost: accountService.isPrivateHost,
      getSessionCaptureRules: accountService.getSessionCaptureRules,
      saveSession: accountService.saveSession,
      parseIdentityResponse: accountService.parseIdentityResponse,
      readVisibleIdentity: accountService.readVisibleIdentity,
      matchVisibleAccount: accountService.matchVisibleAccount,
      resolveLoginPolicy: accountService.resolveLoginPolicy,
      compareIdentity: accountService.compareIdentity,
      saveIdentity: accountService.saveIdentity,
      normalizeAccount: accountService.normalizeAccount,
    },
    sites: {
      isNameOnlyProxy: siteService.isNameOnlyProxy,
      getConfig: siteService.getConfig,
      getIdentityHeaderNames: siteService.getIdentityHeaderNames,
      getTokenBootstrap: siteService.getTokenBootstrap,
    },
    learning: {
      classifySessions: learningService.classifySessions,
      accountsForSite: learningService.accountsForSite,
      endSession: learningService.endSession,
    },
    tasks: {
      isQueueBusy: checkinService.isQueueBusy,
      findSiteTab: checkinService.findSiteTab,
      getSiteOrigin: checkinService.getSiteOrigin,
      resolveAccountProxy: checkinService.resolveAccountProxy,
      getCheckinUrl: checkinService.getCheckinUrl,
      closeTaskTab: checkinService.closeTaskTab,
      isSameOrigin: checkinService.isSameOrigin,
      quotaPerUnit: checkinService.quotaPerUnit,
    },
    records: {
      saveBalanceError: recordService.saveBalanceError,
      getBalanceEndpoints: recordService.getBalanceEndpoints,
      getIdentityBalanceRequest: recordService.getIdentityBalanceRequest,
      readPageBalance: recordService.readPageBalance,
      decodeBalanceResponse: recordService.decodeBalanceResponse,
      clearBalance: recordService.clearBalance,
      readRewardText: recordService.readRewardText,
      saveReward: recordService.saveReward,
      parseRewardResponse: recordService.parseRewardResponse,
      mergeRewardObservation: recordService.mergeRewardObservation,
      parseBalanceResponse: recordService.parseBalanceResponse,
      saveBalance: recordService.saveBalance,
      parsePointsResponse: recordService.parsePointsResponse,
      readPointsText: recordService.readPointsText,
    },
  });
  configureAccountServiceDependencies({
    removeAccounts: (accountIds) => removeEntities([], accountIds),
    tasks: {
      getTask: checkinService.getTask,
      ownsTaskPage: checkinService.ownsTaskPage,
      hasCurrentAccountBinding: checkinService.hasCurrentAccountBinding,
      getActiveTask: checkinService.getActiveTask,
      updateTaskIdentity: checkinService.updateTaskIdentity,
      resetSubmittedCredentials: checkinService.resetSubmittedCredentials,
      cancel: checkinService.cancel,
    },
    sites: {
      getBuiltinSites: siteService.getBuiltinSites,
      getSiteTypes: siteService.getSiteTypes,
      sanitizeLoginEntry: siteService.sanitizeLoginEntry,
    },
    proxies: {
      captureSession: proxyService.captureSession,
      assertAssignableProxy: proxyService.assertAssignableProxy,
      assignableProxyIds: proxyService.assignableProxyIds,
    },
    learning: {
      clearSiteCookies: learningService.clearSiteCookies,
      getSessionForTab: learningService.getSessionForTab,
      ownsSessionPage: learningService.ownsSessionPage,
    },
  });
  configureSiteServiceDependencies({
    accounts: { isPrivateHost: accountService.isPrivateHost },
    checkinRules: {
      isSameOrigin: checkinService.isSameOrigin,
      workflowErrors: checkinService.workflowErrors,
      assertSiteConfig: checkinService.assertSiteConfig,
      getPageSelectors: checkinService.getPageSelectors,
    },
    proxies: {
      assertAssignableProxy: proxyService.assertAssignableProxy,
      assignableProxyIds: proxyService.assignableProxyIds,
    },
  });
  configureRecordServiceDependencies({
    accounts: { decodeCbor: accountService.decodeCbor },
    sites: {
      getAdapter: siteService.getAdapter,
      getFamilies: siteService.getFamilies,
      getConfig: siteService.getConfig,
    },
    tasks: {
      getTask: checkinService.getTask,
      ownsTaskPage: checkinService.ownsTaskPage,
      hasCurrentAccountBinding: checkinService.hasCurrentAccountBinding,
      saveReloginBalanceBefore: checkinService.saveReloginBalanceBefore,
      saveButtonBalanceBefore: checkinService.saveButtonBalanceBefore,
      getIdentitySource: checkinService.getIdentitySource,
      allowsIdentityEndpoint: checkinService.allowsIdentityEndpoint,
      matchResultWords: checkinService.matchResultWords,
      quotaPerUnit: checkinService.quotaPerUnit,
    },
    proxies: { refreshBalances: proxyService.refreshBalances },
  });
  configureSliderServiceDependencies({
    tasks: {
      getTask: checkinService.getTask,
      ownsTaskPage: checkinService.ownsTaskPage,
    },
  });
}

function registerBackgroundListeners() {
  checkinService.recover();
  checkinService.createWatchdogAlarm();
  proxyService.createSubscriptionAlarm();
  chrome.runtime.onInstalled.addListener(checkinService.recover);
  chrome.runtime.onStartup.addListener(checkinService.recover);
  chrome.alarms.onAlarm.addListener((alarm) => {
    checkinService.handleAlarm(alarm);
    proxyService.handleAlarm(alarm);
  });
  chrome.webNavigation.onErrorOccurred.addListener(checkinService.handleNavigationError);
  chrome.webNavigation.onCreatedNavigationTarget.addListener(
    learningService.rememberNavigationTarget,
  );
  chrome.webNavigation.onCreatedNavigationTarget.addListener(checkinService.rememberLoginTarget);
  chrome.tabs.onCreated.addListener(checkinService.handleCreatedTab);
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    checkinService.handleUpdatedTab(tabId, changeInfo, tab);
    if (changeInfo.status === `complete`)
      return learningService.resumeNavigation(tabId, changeInfo.url ?? tab.url);
  });
  chrome.action.onClicked.addListener(async () => {
    await checkinService.waitForRecovery();
    const launchMode = await bgPlatformState.t.get(
      bgPlatformState.r.launchMode,
      settingsService.getDefaultLaunchMode(),
    );
    if (launchMode === `tab`) await chrome.runtime.openOptionsPage();
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    dispatchBackgroundMessage(message, sender)
      .then(respond)
      .catch((error) => respond({ ok: false, error: error?.message ?? String(error) }));
    return true;
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    bgPlatformState.Yc(tabId);
    return Promise.all([
      checkinService.handleRemovedTab(tabId),
      learningService.handleRemovedTab(tabId),
    ]);
  });
}

const backgroundMessageHandlers = {
  'READ_PROFILE_SCREENSHOT': handleAccountsMessage,
  'SAVE_IDENTITY': handleAccountsMessage,
  'CAPTURE_SESSION': handleAccountsMessage,
  'SESSION_REFRESHED': handleAccountsMessage,
  'CLEAR_SITE_COOKIES': handleAccountsMessage,
  'PROBE_SITE': handleSitesMessage,
  'PROBE_LOGIN_PAGE': handleSitesMessage,
  'TOGGLE_LEARNING': handleLearningMessage,
  'LEARN_EVENT': handleLearningMessage,
  'LEARN_IDENTITY': handleLearningMessage,
  'LEARN_IDENTITY_NAVIGATE': handleLearningMessage,
  'LEARN_IDENTITY_PICK_CONSUMED': handleLearningMessage,
  'LEARN_IDENTITY_CLEAR': handleLearningMessage,
  'GET_LEARNING': handleLearningMessage,
  'CANCEL_LEARNING': handleLearningMessage,
  'START_LOGIN': handleCheckinMessage,
  'START_BATCH': handleCheckinMessage,
  'CANCEL_CHECKIN': handleCheckinMessage,
  'GET_TASK': handleCheckinMessage,
  'RESOLVE_LOGIN_METHOD': handleCheckinMessage,
  'SET_STAGE': handleCheckinMessage,
  'GITHUB_LOGOUT_COMPLETE': handleCheckinMessage,
  'CONFIRM_IDENTITY': handleCheckinMessage,
  'FORM_CREDENTIALS_SUBMITTED': handleCheckinMessage,
  'SAVE_WORKFLOW_ROUTE': handleCheckinMessage,
  'NEEDS_USER': handleCheckinMessage,
  'MANUAL_LOGIN_WAITING': handleCheckinMessage,
  'TASK_RESULT': handleCheckinMessage,
  'LOGOUT_RESULT': handleCheckinMessage,
  'GET_LIVE_TASKS': handleCheckinMessage,
  'SYNC_PROGRESS': handleCheckinMessage,
  'CLAIM_TEXT_USED': handleCheckinMessage,
  'SLIDER_FRAME_PREPARE': handleSliderMessage,
  'SLIDER_FRAME_CONNECT': handleSliderMessage,
  'SLIDER_FRAME_REPORT': handleSliderMessage,
  'SLIDER_FRAME_STATUS': handleSliderMessage,
  'SLIDER_FRAME_CANCEL': handleSliderMessage,
  'SLIDER_CRACK': handleSliderMessage,
  'TEST_PROXY': handleProxiesMessage,
  'SCAN_LOCAL_PORTS': handleProxiesMessage,
  'READ_CLASH_PROXIES': handleProxiesMessage,
  'DETECT_CLASH_CONTROLLER': handleProxiesMessage,
  'READ_CLASH_LISTENER_EXITS': handleProxiesMessage,
  'SYNC_CLASH_PROXIES': handleProxiesMessage,
  'FETCH_SUBSCRIPTION': handleProxiesMessage,
  'CHECK_LISTENER_DRIFT': handleProxiesMessage,
  'BALANCE_SNAPSHOT': handleRecordsMessage,
  'REFRESH_BALANCE': handleRecordsMessage,
  'CHECKIN_REWARD_OBSERVATION': handleRecordsMessage,
  'SET_LAUNCH_MODE': handleSettingsMessage,
  'TEST_NOTIFY': handleSettingsMessage,
  'TRUSTED_POINTER_CLICK': handleCheckinPointerMessage,
  'TRUSTED_POINTER_SCROLL': handleCheckinPointerMessage,
  'TRUSTED_POINTER_DRAG': handleCheckinPointerMessage,
  'MUTATE_APP': handleEntryMessage,
};

const backgroundMutationHandlers = {
  'add-account': handleAccountsMutation,
  'add-accounts': handleAccountsMutation,
  'update-account': handleAccountsMutation,
  'add-site': handleSitesMutation,
  'add-sites': handleSitesMutation,
  'update-site': handleSitesMutation,
  'move-site': handleSitesMutation,
  'update-schedule': handleCheckinMutation,
  'set-status': handleCheckinMutation,
  'mark-done': handleCheckinMutation,
  'add-proxy': handleProxiesMutation,
  'add-proxies': handleProxiesMutation,
  'update-proxy': handleProxiesMutation,
  'remove-proxy': handleProxiesMutation,
  'assign-account-proxies': handleProxiesMutation,
  'delete-entities': handleEntryMutation,
};

let backgroundStarted = false;
export function startBackground() {
  if (backgroundStarted) return;
  backgroundStarted = true;
  configureBackgroundServices();
  platformStartup.initializeStorage();
  checkinStartup.initializeTaskKeys();
  learningStartup.initializeSessionKeys();
  checkinStartup.initializePageSelectors();
  sitesStartup.initializeSiteTemplates();
  proxiesStartup.initializeProxyDiscovery();
  initializeLaunchModeDefault();
  checkinStartup.initializeLoginPatterns();
  accountsStartup.initializeLoginPreference();
  sitesStartup.initializeSiteDefaults();
  proxiesStartup.initializeListenerRules();
  learningStartup.initializeLearningLimits();
  sitesStartup.initializeSiteAdapters();
  accountsStartup.initializeIdentityReaders();
  initializeRecordRules();
  accountsStartup.initializeSessionReaders();
  platformStartup.initializeStorageLocks();
  initializeRecordLabels();
  sitesStartup.initializeSiteMigrations();
  initializeSiteStore({
    loadSiteData,
    removeSites: (siteIds) => removeEntities(siteIds, []),
  });
  initializeRecordStore();
  accountsStartup.initializeAccountStore();
  proxiesStartup.initializeProxyStore();
  checkinStartup.initializeTaskStore();
  proxiesStartup.initializeProxyLeases();
  checkinStartup.initializeCheckinAdapters();
  platformStartup.initializeBrowserOperations();
  sliderStartup.initializeSliderSessions();
  learningStartup.initializeLearningStages();
  sliderStartup.initializeChallengeSelectors();
  learningStartup.initializeRecordingRules();
  platformStartup.initializeSessionStorage();
  checkinStartup.initializeCheckinAlarms();
  proxiesStartup.initializeListenerAlarm();
  checkinStartup.initializeTaskDeadlines();
  learningStartup.initializeLearningCoordinator();
  initializeLaunchModeCoordinator();
  initializeCheckinRecovery({ loadSiteData });
  platformStartup.initializeOperationQueues();
  checkinStartup.initializeCheckinQueue();
  proxiesStartup.initializeNetworkLock();
  learningStartup.initializeLearningSessions();
  checkinStartup.initializeCleanupDelays();
  proxiesStartup.initializeProxyTimeouts();
  registerBackgroundListeners();
}
