const ICON_DEFAULT = {
  16: 'icons/og-16.png',
  32: 'icons/og-32.png',
  48: 'icons/og-48.png',
  128: 'icons/og-128.png'
};

const ICON_OK = {
  16: 'icons/og-ok-16.png',
  32: 'icons/og-ok-32.png',
  48: 'icons/og-ok-48.png',
  128: 'icons/og-ok-128.png'
};

function checkOgTags() {
  const read = (selector) => {
    const element = document.querySelector(selector);
    if (!element) {
      return '';
    }
    return (element.getAttribute('content') || '').trim();
  };

  const tags = {
    'og:title': read('meta[property="og:title"]'),
    'og:description': read('meta[property="og:description"]'),
    'og:image': read('meta[property="og:image"]') || read('meta[property="og:image:secure_url"]'),
    'og:url': read('meta[property="og:url"]')
  };

  const missing = Object.entries(tags)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  return {
    complete: missing.length === 0,
    missing
  };
}

async function setActionIcon(tabId, isComplete) {
  await chrome.action.setIcon({
    tabId,
    path: isComplete ? ICON_OK : ICON_DEFAULT
  });
}

async function updateIconForTab(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: checkOgTags
    });

    const complete = Boolean(result && result.result && result.result.complete);
    await setActionIcon(tabId, complete);
  } catch (error) {
    try {
      await setActionIcon(tabId, false);
    } catch (innerError) {
      // Ignore tabs that do not allow scripting.
    }
  }
}

async function updateActiveTabIcon() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      return;
    }

    if (tab.url && !/^https?:/i.test(tab.url)) {
      await setActionIcon(tab.id, false);
      return;
    }

    await updateIconForTab(tab.id);
  } catch (error) {
    // Ignore when the active tab cannot be read.
  }
}

async function openSidePanel(tab) {
  if (!chrome.sidePanel || !tab || !tab.windowId) {
    return;
  }

  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (error) {
    // Ignore if side panel cannot be opened.
  }
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => {});
  }
  updateActiveTabIcon();
});

chrome.runtime.onStartup.addListener(() => {
  updateActiveTabIcon();
});

chrome.tabs.onActivated.addListener(() => {
  updateActiveTabIcon();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') {
    return;
  }

  if (tab && tab.active) {
    updateIconForTab(tabId);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }

  updateActiveTabIcon();
});

chrome.action.onClicked.addListener((tab) => {
  openSidePanel(tab);
});
