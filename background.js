const DEFAULT_SETTINGS = {
  enabled: true,
  cosmeticFiltering: true,
  siteEnhancements: true,
  aggressiveMode: false,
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

function updateRulesetState(enabled) {
  return new Promise((resolve, reject) => {
    chrome.declarativeNetRequest.updateEnabledRulesets(
      {
        enableRulesetIds: enabled ? ["base-rules"] : [],
        disableRulesetIds: enabled ? [] : ["base-rules"]
      },
      () => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }

        resolve();
      }
    );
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
    const normalizedSelectors = normalizeSelectorList(selectors);

    if (safeDomain && normalizedSelectors.length > 0) {
      normalized[safeDomain] = normalizedSelectors;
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

function normalizeSettings(source) {
  return {
    enabled: source.enabled !== false,
    cosmeticFiltering: source.cosmeticFiltering !== false,
    siteEnhancements: source.siteEnhancements !== false,
    aggressiveMode: source.aggressiveMode === true,
    customGenericSelectors: normalizeSelectorList(source.customGenericSelectors),
    customSiteSelectors: normalizeSiteSelectors(source.customSiteSelectors),
    siteAllowlist: normalizeDomainList(source.siteAllowlist)
  };
}

async function ensureDefaults() {
  const storedSettings = await storageGet(null);
  const mergedSettings = normalizeSettings({
    ...DEFAULT_SETTINGS,
    ...storedSettings
  });

  await storageSet(mergedSettings);
  return mergedSettings;
}

async function bootstrap() {
  const settings = await ensureDefaults();
  await updateRulesetState(settings.enabled);
}

chrome.runtime.onInstalled.addListener(() => {
  bootstrap().catch((error) => {
    console.error("Failed to initialize Ad Cleaner Lite on install.", error);
  });
});

chrome.runtime.onStartup.addListener(() => {
  bootstrap().catch((error) => {
    console.error("Failed to initialize Ad Cleaner Lite on startup.", error);
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !Object.prototype.hasOwnProperty.call(changes, "enabled")) {
    return;
  }

  updateRulesetState(changes.enabled.newValue !== false).catch((error) => {
    console.error("Failed to update ruleset state.", error);
  });
});
