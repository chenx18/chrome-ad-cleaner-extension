(function () {
  const STYLE_ID = "ad-cleaner-lite-style";
  const SWEEP_DELAY_MS = 120;

  const DEFAULT_SETTINGS = {
    enabled: true,
    cosmeticFiltering: true,
    siteEnhancements: true,
    aggressiveMode: false,
    customGenericSelectors: [],
    customSiteSelectors: {},
    siteAllowlist: []
  };

  const LOW_RISK_GENERIC_SELECTORS = [
    "iframe[src*='doubleclick.net']",
    "iframe[src*='googlesyndication.com']",
    "iframe[id^='google_ads_iframe']",
    "ins.adsbygoogle",
    ".adsbygoogle",
    "[data-ad-client][data-ad-slot]",
    "[data-google-query-id]",
    "[id^='div-gpt-ad']"
  ];

  const HEURISTIC_CANDIDATE_SELECTORS = [
    "[class*='adsbox']",
    "[class*='ad-slot']",
    "[class*='ad-banner']",
    "[class*='advertisement']",
    "[aria-label*='advertisement' i]",
    "[aria-label*='sponsored' i]",
    "[data-testid='ad']"
  ];

  const KNOWN_AD_HOSTS = [
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "googletagservices.com",
    "amazon-adsystem.com",
    "taboola.com",
    "outbrain.com",
    "criteo.com",
    "adsrvr.org",
    "adnxs.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "smartadserver.com",
    "moatads.com",
    "cm.bilibili.com"
  ];

  const BUILTIN_SITE_SELECTORS = {
    "youtube.com": [
      "ytd-display-ad-renderer",
      "ytd-promoted-sparkles-web-renderer",
      "ytd-ad-slot-renderer",
      "ytd-in-feed-ad-layout-renderer",
      "ytd-video-masthead-ad-v3-renderer",
      "#player-ads",
      "#masthead-ad"
    ],
    "google.com": [
      "#tvcap",
      "#bottomads",
      "#rhsads",
      "[data-text-ad]"
    ],
    "bing.com": [
      "#b_ad",
      ".b_ad"
    ],
    "baidu.com": [
      "#content_right",
      ".ec-tuiguang",
      "[data-tuiguang]"
    ],
    "zhihu.com": [
      ".TopstoryItem--advertCard",
      ".BrandQuestion"
    ],
    "bilibili.com": [
      ".ad-report",
      "[data-target-url*='cm.bilibili.com']"
    ],
    "csdn.net": [
      ".recommend-ad-box",
      ".blog-slide-ad-box"
    ]
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let styleElement = null;
  let observer = null;
  let exactSelectorText = "";
  let heuristicSelectorText = "";
  let sweepTimer = 0;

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

  function getMatchingSelectors(hostname, selectorMap) {
    return Object.entries(selectorMap).flatMap(([domain, selectors]) => {
      if (hostname === domain || hostname.endsWith("." + domain)) {
        return selectors;
      }

      return [];
    });
  }

  function isAllowlisted(hostname, allowlist) {
    return allowlist.some((domain) => hostname === domain || hostname.endsWith("." + domain));
  }

  function buildSelectorPlan(settings) {
    const hostname = window.location.hostname.toLowerCase();
    const exactSelectorPool = [
      ...LOW_RISK_GENERIC_SELECTORS,
      ...settings.customGenericSelectors
    ];
    const heuristicSelectorPool = settings.aggressiveMode ? [...HEURISTIC_CANDIDATE_SELECTORS] : [];

    if (settings.siteEnhancements) {
      exactSelectorPool.push(
        ...getMatchingSelectors(hostname, BUILTIN_SITE_SELECTORS),
        ...getMatchingSelectors(hostname, settings.customSiteSelectors)
      );
    }

    return {
      exactSelectors: Array.from(new Set(exactSelectorPool.filter(isValidSelector))),
      heuristicSelectors: Array.from(new Set(heuristicSelectorPool.filter(isValidSelector)))
    };
  }

  function ensureStyleElement() {
    if (styleElement && styleElement.isConnected) {
      return styleElement;
    }

    const node = document.createElement("style");
    node.id = STYLE_ID;
    node.type = "text/css";

    const container = document.head || document.documentElement;
    if (container) {
      container.appendChild(node);
      styleElement = node;
      return styleElement;
    }

    return null;
  }

  function removeStyleElement() {
    if (styleElement && styleElement.isConnected) {
      styleElement.remove();
    }

    styleElement = null;
  }

  function buildCss(selectorText) {
    if (!selectorText) {
      return "";
    }

    return (
      selectorText +
      " {\n" +
      "  display: none !important;\n" +
      "  visibility: hidden !important;\n" +
      "  opacity: 0 !important;\n" +
      "  pointer-events: none !important;\n" +
      "}\n"
    );
  }

  function hideNode(node) {
    if (!(node instanceof HTMLElement)) {
      return;
    }

    node.style.setProperty("display", "none", "important");
    node.style.setProperty("visibility", "hidden", "important");
    node.style.setProperty("opacity", "0", "important");
    node.style.setProperty("pointer-events", "none", "important");
  }

  function textSignalScore(node) {
    const text = (node.innerText || node.textContent || "").slice(0, 300).toLowerCase();

    if (/advertisement|sponsored|promoted|广告|推广/.test(text)) {
      return 2;
    }

    return 0;
  }

  function descriptorSignalScore(node) {
    const descriptor = [
      node.id || "",
      node.className || "",
      node.getAttribute("aria-label") || "",
      node.getAttribute("data-testid") || "",
      node.getAttribute("role") || ""
    ]
      .join(" ")
      .toLowerCase();

    if (/(^|[\s:_-])(advert|advertisement|sponsor|sponsored|promoted|adslot|ad-slot|adbanner|ad-banner|adsbox)([\s:_-]|$)/.test(descriptor)) {
      return 1;
    }

    return 0;
  }

  function hostMatchesKnownAdHost(value) {
    if (!value) {
      return false;
    }

    try {
      const hostname = new URL(value, window.location.href).hostname.toLowerCase();
      return KNOWN_AD_HOSTS.some(
        (host) => hostname === host || hostname.endsWith("." + host)
      );
    } catch (error) {
      return false;
    }
  }

  function embeddedAdSignalScore(node) {
    const embeddedAd = node.querySelector(
      "iframe[src*='doubleclick.net'], iframe[src*='googlesyndication.com'], iframe[id^='google_ads_iframe'], ins.adsbygoogle, .adsbygoogle, [data-ad-client][data-ad-slot], [id^='div-gpt-ad']"
    );

    if (embeddedAd) {
      return 3;
    }

    const linkOrFrame = node.querySelector("iframe[src], a[href]");
    if (linkOrFrame) {
      const value = linkOrFrame.getAttribute("src") || linkOrFrame.getAttribute("href") || "";
      if (hostMatchesKnownAdHost(value)) {
        return 3;
      }
    }

    return 0;
  }

  function attributeSignalScore(node) {
    if (
      node.hasAttribute("data-ad-client") ||
      node.hasAttribute("data-ad-slot") ||
      node.hasAttribute("data-google-query-id")
    ) {
      return 2;
    }

    return 0;
  }

  function sizeSignalScore(node) {
    const rect = node.getBoundingClientRect();

    if (
      rect.width >= 160 &&
      rect.width <= 1200 &&
      rect.height >= 50 &&
      rect.height <= 600
    ) {
      return 1;
    }

    return 0;
  }

  function isLikelyAdNode(node) {
    if (!(node instanceof HTMLElement)) {
      return false;
    }

    const score =
      descriptorSignalScore(node) +
      textSignalScore(node) +
      embeddedAdSignalScore(node) +
      attributeSignalScore(node) +
      sizeSignalScore(node);

    return score >= 3;
  }

  function sweep(root) {
    if (!exactSelectorText && !heuristicSelectorText) {
      return;
    }

    const lookupRoot = root && typeof root.querySelectorAll === "function" ? root : document;

    try {
      if (exactSelectorText && lookupRoot instanceof Element && lookupRoot.matches(exactSelectorText)) {
        hideNode(lookupRoot);
      }

      if (exactSelectorText) {
        lookupRoot.querySelectorAll(exactSelectorText).forEach((node) => {
          hideNode(node);
        });
      }

      if (heuristicSelectorText) {
        if (lookupRoot instanceof Element && lookupRoot.matches(heuristicSelectorText) && isLikelyAdNode(lookupRoot)) {
          hideNode(lookupRoot);
        }

        lookupRoot.querySelectorAll(heuristicSelectorText).forEach((node) => {
          if (isLikelyAdNode(node)) {
            hideNode(node);
          }
        });
      }
    } catch (error) {
      console.warn("Ad Cleaner Lite failed to sweep selectors.", error);
    }
  }

  function scheduleSweep() {
    window.clearTimeout(sweepTimer);
    sweepTimer = window.setTimeout(() => {
      sweep(document);
    }, SWEEP_DELAY_MS);
  }

  function startObserver() {
    if (observer || !document.documentElement) {
      return;
    }

    observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node instanceof Element) {
            scheduleSweep();
          }
        });
      });
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function applyCosmeticFiltering() {
    const hostname = window.location.hostname.toLowerCase();
    const allowlisted = isAllowlisted(hostname, currentSettings.siteAllowlist);

    if (!currentSettings.enabled || !currentSettings.cosmeticFiltering || allowlisted) {
      exactSelectorText = "";
      heuristicSelectorText = "";
      removeStyleElement();
      stopObserver();
      return;
    }

    const selectorPlan = buildSelectorPlan(currentSettings);
    exactSelectorText = selectorPlan.exactSelectors.join(",\n");
    heuristicSelectorText = selectorPlan.heuristicSelectors.join(",\n");

    const cssText = buildCss(exactSelectorText);
    const node = ensureStyleElement();

    if (node) {
      node.textContent = cssText;
    } else {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          const retryNode = ensureStyleElement();
          if (retryNode) {
            retryNode.textContent = cssText;
          }
        },
        { once: true }
      );
    }

    startObserver();
    sweep(document);
  }

  function handleStorageChanges(changes, areaName) {
    if (areaName !== "sync") {
      return;
    }

    const nextSettings = { ...currentSettings };
    let touched = false;

    Object.keys(DEFAULT_SETTINGS).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(changes, key)) {
        nextSettings[key] = changes[key].newValue;
        touched = true;
      }
    });

    if (!touched) {
      return;
    }

    currentSettings = normalizeSettings(nextSettings);
    applyCosmeticFiltering();
  }

  async function init() {
    try {
      const storedSettings = await storageGet(DEFAULT_SETTINGS);
      currentSettings = normalizeSettings(storedSettings);
      applyCosmeticFiltering();
    } catch (error) {
      console.error("Ad Cleaner Lite failed to initialize content filtering.", error);
    }

    chrome.storage.onChanged.addListener(handleStorageChanges);

    document.addEventListener(
      "DOMContentLoaded",
      () => {
        sweep(document);
      },
      { once: true }
    );

    window.addEventListener(
      "load",
      () => {
        sweep(document);
      },
      { once: true }
    );
  }

  init();
})();
