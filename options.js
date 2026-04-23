const DEFAULT_SETTINGS = {
  customGenericSelectors: [],
  customSiteSelectors: {},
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

function normalizeSelectorList(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .filter((item) => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function normalizeSiteSelectors(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const normalized = {};

  Object.entries(value).forEach(([domain, selectors]) => {
    const safeDomain = String(domain || "").trim().toLowerCase();
    const safeSelectors = normalizeSelectorList(selectors);

    if (safeDomain && safeSelectors.length > 0) {
      normalized[safeDomain] = safeSelectors;
    }
  });

  return normalized;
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

function isValidSelector(selector) {
  try {
    document.createElement("div").matches(selector);
    return true;
  } catch (error) {
    return false;
  }
}

function linesToSelectors(value) {
  return normalizeSelectorList(String(value || "").split(/\r?\n/));
}

function selectorsToLines(value) {
  return normalizeSelectorList(value).join("\n");
}

function domainsToLines(value) {
  return normalizeDomainList(value).join("\n");
}

function showMessage(message, isError) {
  const messageNode = document.getElementById("message");
  messageNode.textContent = message;
  messageNode.style.color = isError ? "#b42318" : "#b84a3f";
}

async function loadSettings() {
  const settings = await storageGet(DEFAULT_SETTINGS);
  document.getElementById("genericSelectors").value = selectorsToLines(settings.customGenericSelectors);
  document.getElementById("siteAllowlist").value = domainsToLines(settings.siteAllowlist);
  document.getElementById("siteSelectors").value = JSON.stringify(
    normalizeSiteSelectors(settings.customSiteSelectors),
    null,
    2
  );
}

async function saveSettings() {
  const genericSelectorsNode = document.getElementById("genericSelectors");
  const siteAllowlistNode = document.getElementById("siteAllowlist");
  const siteSelectorsNode = document.getElementById("siteSelectors");

  let customSiteSelectors = {};

  try {
    const rawJson = siteSelectorsNode.value.trim();
    customSiteSelectors = rawJson ? JSON.parse(rawJson) : {};
  } catch (error) {
    showMessage("站点规则 JSON 格式无效，请修正后再保存。", true);
    return;
  }

  const customGenericSelectors = linesToSelectors(genericSelectorsNode.value);
  const invalidGenericSelector = customGenericSelectors.find((selector) => !isValidSelector(selector));
  if (invalidGenericSelector) {
    showMessage("存在无效的通用选择器: " + invalidGenericSelector, true);
    return;
  }

  const normalizedSiteSelectors = normalizeSiteSelectors(customSiteSelectors);
  const invalidSiteSelectorEntry = Object.entries(normalizedSiteSelectors).find(([, selectors]) =>
    selectors.some((selector) => !isValidSelector(selector))
  );

  if (invalidSiteSelectorEntry) {
    const invalidSelector = invalidSiteSelectorEntry[1].find((selector) => !isValidSelector(selector));
    showMessage(
      "域名 " + invalidSiteSelectorEntry[0] + " 下存在无效选择器: " + invalidSelector,
      true
    );
    return;
  }

  const payload = {
    customGenericSelectors,
    customSiteSelectors: normalizedSiteSelectors,
    siteAllowlist: normalizeDomainList(String(siteAllowlistNode.value || "").split(/\r?\n/))
  };

  await storageSet(payload);
  siteAllowlistNode.value = domainsToLines(payload.siteAllowlist);
  siteSelectorsNode.value = JSON.stringify(payload.customSiteSelectors, null, 2);
  showMessage("配置已保存。", false);
}

async function resetSettings() {
  await storageSet(DEFAULT_SETTINGS);
  await loadSettings();
  showMessage("已清空自定义规则。", false);
}

async function init() {
  try {
    await loadSettings();
  } catch (error) {
    console.error("Ad Cleaner Lite options failed to load.", error);
    showMessage("读取配置失败，请刷新后重试。", true);
  }

  document.getElementById("saveButton").addEventListener("click", () => {
    saveSettings().catch((error) => {
      console.error("Failed to save Ad Cleaner Lite settings.", error);
      showMessage("保存失败，请稍后重试。", true);
    });
  });

  document.getElementById("resetButton").addEventListener("click", () => {
    resetSettings().catch((error) => {
      console.error("Failed to reset Ad Cleaner Lite settings.", error);
      showMessage("重置失败，请稍后重试。", true);
    });
  });
}

document.addEventListener("DOMContentLoaded", init);
