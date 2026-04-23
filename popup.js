const DEFAULT_SETTINGS = {
  enabled: true,
  cosmeticFiltering: true,
  siteEnhancements: true,
  aggressiveMode: false,
  siteAllowlist: []
};

function storageGet(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(keys, (result) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }

      resolve(result);
    });
  });
}

function storageSet(items) {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set(items, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }

      resolve();
    });
  });
}

function queryActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }

      resolve(tabs[0] || null);
    });
  });
}

function hostnameFromUrl(url) {
  if (!url) {
    return "";
  }

  try {
    return new URL(url).hostname;
  } catch (error) {
    return "";
  }
}

function normalizeDomainList(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .map((item) => String(item || "").trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

function isAllowlisted(hostname, allowlist) {
  return allowlist.some((domain) => hostname === domain || hostname.endsWith("." + domain));
}

function removeMatchingDomains(hostname, allowlist) {
  return allowlist.filter((domain) => hostname !== domain && !hostname.endsWith("." + domain));
}

async function init() {
  const statusNode = document.getElementById("status");
  const enabledNode = document.getElementById("enabled");
  const cosmeticNode = document.getElementById("cosmeticFiltering");
  const enhancementNode = document.getElementById("siteEnhancements");
  const aggressiveNode = document.getElementById("aggressiveMode");
  const toggleAllowlistNode = document.getElementById("toggleAllowlist");
  const openOptionsNode = document.getElementById("openOptions");
  let activeHostname = "";
  let siteAllowlist = [];

  try {
    const [settings, activeTab] = await Promise.all([
      storageGet(DEFAULT_SETTINGS),
      queryActiveTab()
    ]);

    enabledNode.checked = settings.enabled !== false;
    cosmeticNode.checked = settings.cosmeticFiltering !== false;
    enhancementNode.checked = settings.siteEnhancements !== false;
    aggressiveNode.checked = settings.aggressiveMode === true;
    siteAllowlist = normalizeDomainList(settings.siteAllowlist);

    activeHostname = hostnameFromUrl(activeTab && activeTab.url).toLowerCase();
    const allowlisted = activeHostname ? isAllowlisted(activeHostname, siteAllowlist) : false;

    statusNode.textContent = activeHostname
      ? "当前页面: " + activeHostname + (allowlisted ? "，已在页面白名单中" : "")
      : "当前页面不支持显示站点信息";
    toggleAllowlistNode.textContent =
      activeHostname && allowlisted
        ? "将当前站点移出页面白名单"
        : "将当前站点加入页面白名单";
  } catch (error) {
    statusNode.textContent = "读取扩展状态失败，请刷新后重试。";
    console.error("Ad Cleaner Lite popup failed to initialize.", error);
  }

  enabledNode.addEventListener("change", () => {
    storageSet({ enabled: enabledNode.checked }).catch((error) => {
      console.error("Failed to update enabled setting.", error);
    });
  });

  cosmeticNode.addEventListener("change", () => {
    storageSet({ cosmeticFiltering: cosmeticNode.checked }).catch((error) => {
      console.error("Failed to update cosmetic filtering setting.", error);
    });
  });

  enhancementNode.addEventListener("change", () => {
    storageSet({ siteEnhancements: enhancementNode.checked }).catch((error) => {
      console.error("Failed to update site enhancements setting.", error);
    });
  });

  aggressiveNode.addEventListener("change", () => {
    storageSet({ aggressiveMode: aggressiveNode.checked }).catch((error) => {
      console.error("Failed to update aggressive mode setting.", error);
    });
  });

  toggleAllowlistNode.addEventListener("click", async () => {
    if (!activeHostname) {
      statusNode.textContent = "当前页面无法加入白名单。";
      return;
    }

    const nextAllowlist = isAllowlisted(activeHostname, siteAllowlist)
      ? removeMatchingDomains(activeHostname, siteAllowlist)
      : normalizeDomainList([...siteAllowlist, activeHostname]);

    try {
      await storageSet({ siteAllowlist: nextAllowlist });
      siteAllowlist = nextAllowlist;

      const allowlisted = isAllowlisted(activeHostname, siteAllowlist);
      statusNode.textContent = "当前页面: " + activeHostname + (allowlisted ? "，已在页面白名单中" : "");
      toggleAllowlistNode.textContent = allowlisted
        ? "将当前站点移出页面白名单"
        : "将当前站点加入页面白名单";
    } catch (error) {
      console.error("Failed to update page allowlist.", error);
      statusNode.textContent = "更新页面白名单失败，请稍后重试。";
    }
  });

  openOptionsNode.addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });
}

document.addEventListener("DOMContentLoaded", init);
