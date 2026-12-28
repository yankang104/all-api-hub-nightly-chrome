import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { bgPlatformState } from '../../shared/background-platform.js';

const bgSettingsState = { store: {} };

async function setSidePanelLaunchBehavior(launchMode) {
  if (!chrome.sidePanel?.setPanelBehavior)
    throw Error(`当前 Chrome 版本不支持侧边栏启动模式，请升级浏览器`);
  let openPanelOnActionClick = launchMode === `sidepanel`;
  if (
    (await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick }),
    chrome.sidePanel.getPanelBehavior &&
      (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick !== openPanelOnActionClick)
  )
    throw Error(`Chrome 未应用启动模式，请重新加载扩展后重试`);
}

function isSupportedLaunchMode(launchMode) {
  return launchMode === `sidepanel` || launchMode === `tab`;
}

async function getStoredLaunchMode(fallbackLaunchMode = bgSettingsState.Fe) {
  let storedLaunchMode = await bgPlatformState.t.get(
    bgPlatformState.r.launchMode,
    fallbackLaunchMode,
  );
  return isSupportedLaunchMode(storedLaunchMode) ? storedLaunchMode : fallbackLaunchMode;
}

async function getBrowserLaunchMode() {
  if (chrome.sidePanel?.getPanelBehavior)
    return (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick ? `sidepanel` : `tab`;
}

async function storeLaunchModeIfChanged(launchMode) {
  (await getStoredLaunchMode()) !== launchMode &&
    (await bgPlatformState.t.set(bgPlatformState.r.launchMode, launchMode));
}

async function restoreLaunchMode(requestedLaunchMode) {
  let restoreErrors = [];
  try {
    await setSidePanelLaunchBehavior(requestedLaunchMode);
    try {
      await storeLaunchModeIfChanged(requestedLaunchMode);
      return;
    } catch (storageError) {
      restoreErrors.push(storageError);
    }
  } catch (browserError) {
    restoreErrors.push(browserError);
  }
  try {
    await setSidePanelLaunchBehavior(await getStoredLaunchMode());
    return;
  } catch (storedModeError) {
    restoreErrors.push(storedModeError);
  }
  try {
    let browserLaunchMode = await getBrowserLaunchMode();
    if (browserLaunchMode) {
      await storeLaunchModeIfChanged(browserLaunchMode);
      return;
    }
  } catch (browserReadError) {
    restoreErrors.push(browserReadError);
  }
  throw Error(
    `无法恢复启动模式一致性：${restoreErrors.map((error) => (error instanceof Error ? error.message : String(error))).join(`；`)}`,
  );
}

function createLaunchModeCoordinator() {
  let submittedRequestCount = 0,
    outstandingRequestCount = 0,
    operationQueue = Promise.resolve();
  function enqueueOperation(operation) {
    let queuedOperation = operationQueue.then(operation, operation);
    return ((operationQueue = queuedOperation.catch(() => {})), queuedOperation);
  }
  function launchAction(request, applied) {
    return ['apply', 'ignore', 'restore'][
      checkinRules().launch_mode_action(request.sequence, submittedRequestCount, applied)
    ];
  }
  function canSync(requestCountAtStart) {
    return checkinRules().can_sync_launch_mode(
      outstandingRequestCount,
      requestCountAtStart,
      submittedRequestCount,
    );
  }
  async function applyLaunchModeRequest(request) {
    let previousLaunchMode = await getStoredLaunchMode();
    if (launchAction(request, false) === 'apply')
      try {
        await setSidePanelLaunchBehavior(request.mode);
        if (launchAction(request, true) === 'restore') {
          await restoreLaunchMode(previousLaunchMode);
          return;
        }
        await bgPlatformState.t.set(bgPlatformState.r.launchMode, request.mode);
      } catch (requestError) {
        try {
          await restoreLaunchMode(previousLaunchMode);
        } catch (restoreError) {
          let requestErrorMessage =
              requestError instanceof Error ? requestError.message : String(requestError),
            restoreErrorMessage =
              restoreError instanceof Error ? restoreError.message : String(restoreError);
          throw Error(`${requestErrorMessage}；恢复失败：${restoreErrorMessage}`);
        }
        throw requestError;
      }
  }
  return {
    submit(launchMode) {
      const request = { mode: launchMode, sequence: ++submittedRequestCount };
      outstandingRequestCount += 1;
      return enqueueOperation(async () => {
        try {
          if (launchAction(request, false) === 'apply') await applyLaunchModeRequest(request);
        } finally {
          outstandingRequestCount -= 1;
        }
      });
    },
    sync(fallbackLaunchMode) {
      let requestCountAtStart = submittedRequestCount;
      return enqueueOperation(async () => {
        if (!canSync(requestCountAtStart)) return;
        let storedLaunchMode = await getStoredLaunchMode(fallbackLaunchMode);
        if (canSync(requestCountAtStart))
          try {
            await setSidePanelLaunchBehavior(storedLaunchMode);
          } catch (syncError) {
            try {
              await restoreLaunchMode(storedLaunchMode);
            } catch (restoreError) {
              let syncErrorMessage =
                  syncError instanceof Error ? syncError.message : String(syncError),
                restoreErrorMessage =
                  restoreError instanceof Error ? restoreError.message : String(restoreError);
              throw Error(`${syncErrorMessage}；恢复失败：${restoreErrorMessage}`);
            }
            throw syncError;
          }
      });
    },
  };
}

export async function handleSettingsMessage(message, sender) {
  switch (message.type) {
    case `SET_LAUNCH_MODE`:
      return (await bgSettingsState.Zp.submit(message.mode), { ok: !0 });
    case `TEST_NOTIFY`:
      return { ok: !1, error: `通知功能尚未实现，无法发送测试通知` };
  }
}

export function initializeLaunchModeDefault() {
  bgSettingsState.Fe = `sidepanel`;
}

export function initializeLaunchModeCoordinator() {
  bgSettingsState.Zp = createLaunchModeCoordinator();
}

export const settingsService = Object.freeze({
  getDefaultLaunchMode: () => bgSettingsState.Fe,
  syncLaunchMode: (...args) => bgSettingsState.Zp.sync(...args),
  getLaunchMode: (...args) => getStoredLaunchMode(...args),
  setLaunchMode: (...args) => bgSettingsState.Zp.submit(...args),
  handleMessage: handleSettingsMessage,
});
