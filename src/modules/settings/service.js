import { bgPlatformState } from '../../shared/background-platform.js';

export const bgSettingsState = { store: {} };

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
  let requestSequence = 0,
    submittedRequestCount = 0,
    outstandingRequestCount = 0,
    latestRequest,
    operationQueue = Promise.resolve();
  function enqueueOperation(operation) {
    let queuedOperation = operationQueue.then(operation, operation);
    return ((operationQueue = queuedOperation.catch(() => {})), queuedOperation);
  }
  function isLatestRequest(request) {
    return (
      latestRequest?.requestId === request.requestId && latestRequest.sequence === request.sequence
    );
  }
  async function applyLaunchModeRequest(request) {
    let previousLaunchMode = await getStoredLaunchMode();
    if (isLatestRequest(request))
      try {
        if ((await setSidePanelLaunchBehavior(request.mode), !isLatestRequest(request))) {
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
    submit(launchMode, requestId) {
      let request = { mode: launchMode, requestId, sequence: ++requestSequence };
      return (
        (latestRequest = request),
        (submittedRequestCount += 1),
        (outstandingRequestCount += 1),
        enqueueOperation(async () => {
          try {
            isLatestRequest(request) && (await applyLaunchModeRequest(request));
          } finally {
            (--outstandingRequestCount,
              outstandingRequestCount === 0 &&
                latestRequest === request &&
                (latestRequest = void 0));
          }
        })
      );
    },
    sync(fallbackLaunchMode) {
      let requestCountAtStart = submittedRequestCount;
      return enqueueOperation(async () => {
        if (outstandingRequestCount > 0 || requestCountAtStart !== submittedRequestCount) return;
        let storedLaunchMode = await getStoredLaunchMode(fallbackLaunchMode);
        if (!(outstandingRequestCount > 0 || requestCountAtStart !== submittedRequestCount))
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

Object.assign(bgSettingsState, {
  Ie: setSidePanelLaunchBehavior,
  $o: isSupportedLaunchMode,
  es: getStoredLaunchMode,
  ts: getBrowserLaunchMode,
  ns: storeLaunchModeIfChanged,
  rs: restoreLaunchMode,
  is: createLaunchModeCoordinator,
});

export async function handleSettingsMessage(message, sender) {
  switch (message.type) {
    case `SET_LAUNCH_MODE`:
      return (await bgSettingsState.Zp.submit(message.mode, message.requestId), { ok: !0 });
    case `TEST_NOTIFY`:
      return { ok: !1, error: `通知功能尚未实现，无法发送测试通知` };
  }
}

export async function handleSettingsMutation(mutation) {
  switch (mutation.action) {
  }
}

export function initializeBackgroundSettings(initializationStep) {
  switch (initializationStep) {
    case 41: {
      bgSettingsState.Fe = `sidepanel`;
      break;
    }
    case 305: {
      bgSettingsState.Zp = createLaunchModeCoordinator();
      break;
    }
  }
}

export const settingsService = Object.freeze({
  getLaunchMode: (...args) => getStoredLaunchMode(...args),
  setLaunchMode: (...args) => bgSettingsState.Zp.submit(...args),
  handleMessage: handleSettingsMessage,
});
