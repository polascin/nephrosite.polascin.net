(function () {
  var STORAGE_KEY = "nephro_consent_v1";
  var COOKIE_NAME = "nephro_consent_v1";
  var CONSENT_TTL_DAYS = 180;
  var VERSION = 2;

  var defaultChoices = {
    necessary: true,
    preferences: false,
    analytics: false,
    marketing: false
  };

  var consentRecord = null;
  var consentChannel = typeof window.BroadcastChannel === "function"
    ? new window.BroadcastChannel(STORAGE_KEY)
    : null;
  var consentExpiryTimer = null;
  var consentSyncTimer = null;
  var listeners = [];
  var loaded = {
    analytics: false,
    marketing: false
  };
  var debugUnsubscribe = null;
  var statusFlashTimer = null;
  var googleTagReady = false;
  var googleAnalyticsConfigured = false;
  var GA_MEASUREMENT_IDS = ["G-QRSPED10HK", "G-E5ZP1RCYNE", "G-KQK88SFRVE"];
  var previouslyFocused = null;
  var modalBackground = [];

  function setStatusText(text) {
    var status = document.getElementById("cookie-consent-status");
    if (status) {
      status.textContent = text || "";
    }
  }

  function flashSavedStatus() {
    var status = document.getElementById("cookie-consent-status");
    if (!status) {
      return;
    }

    status.classList.remove("cookie-status-saved");
    void status.offsetWidth;
    status.classList.add("cookie-status-saved");

    if (statusFlashTimer) {
      clearTimeout(statusFlashTimer);
    }

    statusFlashTimer = setTimeout(function () {
      status.classList.remove("cookie-status-saved");
      statusFlashTimer = null;
    }, 1200);
  }

  function isObject(value) {
    return value && typeof value === "object";
  }

  function dntOrGpcEnabled() {
    return navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === "1" ||
      window.doNotTrack === "1";
  }

  function getExpiryDate() {
    var date = new Date();
    date.setDate(date.getDate() + CONSENT_TTL_DAYS);
    return date.toISOString();
  }

  function getCookieExpiryDate() {
    var date = new Date();
    date.setDate(date.getDate() + CONSENT_TTL_DAYS);
    return date;
  }

  function encodeStoredValue(value) {
    return encodeURIComponent(value);
  }

  function decodeStoredValue(value) {
    return decodeURIComponent(value);
  }

  function readConsentCookie() {
    var escapedName = COOKIE_NAME.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var match = document.cookie.match(new RegExp("(?:^|; )" + escapedName + "=([^;]*)"));
    if (!match) {
      return null;
    }

    try {
      return decodeStoredValue(match[1]);
    } catch (err) {
      return null;
    }
  }

  function writeConsentCookie(rawValue) {
    var expires = getCookieExpiryDate();
    try {
      var parsed = JSON.parse(rawValue);
      var recordExpiry = parsed && typeof parsed.expiresAt === "string"
        ? Date.parse(parsed.expiresAt)
        : NaN;
      if (Number.isFinite(recordExpiry)) {
        expires = new Date(recordExpiry);
      }
    } catch (err) {
    }

    document.cookie = COOKIE_NAME + "=" + encodeStoredValue(rawValue) +
      "; expires=" + expires.toUTCString() +
      "; path=/; SameSite=Lax; Secure";
  }

  function clearConsentCookie() {
    document.cookie = COOKIE_NAME + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax; Secure";
  }

  function persistStoredValue(rawValue) {
    writeConsentCookie(rawValue);
    try {
      localStorage.setItem(STORAGE_KEY, rawValue);
    } catch (err) {
      // An older value must not hide the cookie when a write exceeds the quota.
      removeLocalConsent();
    }
    if (consentChannel) {
      consentChannel.postMessage(null);
    }
  }

  function removeLocalConsent() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
    }
  }

  function clearStoredValue() {
    clearConsentCookie();
    removeLocalConsent();
    if (consentChannel) {
      consentChannel.postMessage(null);
    }
  }

  function normalizeChoices(choices) {
    var safe = isObject(choices) ? choices : {};
    return {
      necessary: true,
      // The site stores no interface preferences. Older records may still
      // contain this field; it must not grant a storage purpose on its own.
      preferences: false,
      analytics: safe.analytics === true,
      marketing: safe.marketing === true
    };
  }

  function inspectStoredRecord(raw) {
    if (!raw) {
      return null;
    }

    try {
      var parsed = JSON.parse(raw);
      if (!isObject(parsed) || parsed.version !== VERSION || typeof parsed.expiresAt !== "string") {
        return {state: "invalid"};
      }

      var expiresAt = Date.parse(parsed.expiresAt);
      if (!Number.isFinite(expiresAt)) {
        return {state: "invalid"};
      }
      if (expiresAt <= Date.now()) {
        return {state: "expired"};
      }

      return {
        state: "valid",
        record: parsed
      };
    } catch (err) {
      return {state: "invalid"};
    }
  }

  function parsedTime(record, field) {
    var value = Date.parse(record && typeof record[field] === "string" ? record[field] : "");
    return Number.isFinite(value) ? value : null;
  }

  // Use updatedAt only when both records have it. Otherwise compare expiresAt.
  // A missing updatedAt must not borrow expiresAt as its rank: expiry sits
  // about 180 days ahead of a real decision time and would look newer.
  function cookieIsNewer(localRecord, cookieRecord) {
    var localUpdated = parsedTime(localRecord.record, "updatedAt");
    var cookieUpdated = parsedTime(cookieRecord.record, "updatedAt");
    if (localUpdated !== null && cookieUpdated !== null) {
      return cookieUpdated > localUpdated;
    }

    var localExpiry = parsedTime(localRecord.record, "expiresAt");
    var cookieExpiry = parsedTime(cookieRecord.record, "expiresAt");
    if (cookieExpiry !== null && localExpiry !== null && cookieExpiry !== localExpiry) {
      return cookieExpiry > localExpiry;
    }

    // Same expiry and only one decision time: the dated record is the one we can order.
    return cookieUpdated !== null && localUpdated === null;
  }

  function readStoredConsent() {
    var localRaw = null;
    var localReadable = true;
    try {
      localRaw = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      localReadable = false;
    }

    var cookieRaw = readConsentCookie();
    var localRecord = inspectStoredRecord(localRaw);
    var cookieRecord = inspectStoredRecord(cookieRaw);
    var chosen = null;
    var chosenRaw = null;

    if (localRecord && localRecord.state === "valid" && cookieRecord && cookieRecord.state === "valid") {
      if (cookieIsNewer(localRecord, cookieRecord)) {
        chosen = cookieRecord;
        chosenRaw = cookieRaw;
      } else {
        chosen = localRecord;
        chosenRaw = localRaw;
      }
    } else if (localRecord && localRecord.state === "valid") {
      chosen = localRecord;
      chosenRaw = localRaw;
    } else if (cookieRecord && cookieRecord.state === "valid") {
      chosen = cookieRecord;
      chosenRaw = cookieRaw;
    }

    var changed = false;
    if (chosen) {
      if (localReadable && localRaw !== chosenRaw) {
        try {
          localStorage.setItem(STORAGE_KEY, chosenRaw);
          changed = true;
        } catch (err) {
          removeLocalConsent();
        }
      }
      if (cookieRaw !== chosenRaw) {
        writeConsentCookie(chosenRaw);
        changed = true;
      }
      if (changed && consentChannel) {
        consentChannel.postMessage(null);
      }
      chosen.record.choices = normalizeChoices(chosen.record.choices);
      return chosen.record;
    }

    if (localRaw) {
      removeLocalConsent();
      changed = true;
    }
    if (cookieRaw) {
      clearConsentCookie();
      changed = true;
    }
    if (changed && consentChannel) {
      consentChannel.postMessage(null);
    }
    return null;
  }

  function saveConsent(choices, source) {
    consentRecord = {
      version: VERSION,
      updatedAt: new Date().toISOString(),
      expiresAt: getExpiryDate(),
      source: source || "banner",
      choices: normalizeChoices(choices)
    };

    persistStoredValue(JSON.stringify(consentRecord));
    scheduleConsentExpiry();
    if (reloadIfRevoked(consentRecord.choices)) {
      return;
    }

    try {
      applyConsent(consentRecord.choices);
    } catch (err) {
    }

    try {
      fireConsentChange();
    } catch (err) {
    }

    setStatusText(
      "Voľba uložená: analytické " + (consentRecord.choices.analytics ? "povolené" : "zakázané") +
      ", marketingové " + (consentRecord.choices.marketing ? "povolené" : "zakázané") + "."
    );

    flashSavedStatus();
  }

  function ensureExternalBlankLinksAreSafe() {
    var links = document.querySelectorAll('a[target="_blank"]');
    var hintNeedle = "otvorí sa v novom okne";
    links.forEach(function (link) {
      var rel = (link.getAttribute("rel") || "").toLowerCase();
      if (rel.indexOf("noopener") === -1 || rel.indexOf("noreferrer") === -1) {
        link.setAttribute("rel", "noopener noreferrer");
      }

      // WCAG: warn assistive tech when a link opens a new browsing context.
      if ((link.textContent || "").indexOf(hintNeedle) !== -1) {
        return;
      }
      if (link.querySelector(".sr-only-new-window")) {
        return;
      }
      var hint = document.createElement("span");
      hint.className = "sr-only sr-only-new-window";
      hint.textContent = " (" + hintNeedle + ")";
      link.appendChild(hint);
    });
  }

  function loadScript(src, attrs) {
    if (document.querySelector('script[data-src="' + src + '"]')) {
      return;
    }

    var script = document.createElement("script");
    script.src = src;
    script.setAttribute("data-src", src);

    if (attrs && isObject(attrs)) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === true) {
          script.setAttribute(key, "");
        } else if (value !== false && value != null) {
          script.setAttribute(key, String(value));
        }
      });
    }

    document.head.appendChild(script);
  }

  function ensureGoogleTagBridge() {
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== "function") {
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
    }

    if (!googleTagReady) {
      window.gtag("js", new Date());
      window.gtag("consent", "default", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        functionality_storage: "denied",
        security_storage: "granted",
        personalization_storage: "denied",
        wait_for_update: 500
      });
      googleTagReady = true;
    }
  }

  function updateGoogleConsent(choices) {
    ensureGoogleTagBridge();

    var analyticsGranted = choices.analytics ? "granted" : "denied";
    var marketingGranted = choices.marketing ? "granted" : "denied";

    window.gtag("consent", "update", {
      analytics_storage: analyticsGranted,
      ad_storage: marketingGranted,
      ad_user_data: marketingGranted,
      ad_personalization: marketingGranted,
      functionality_storage: "denied",
      personalization_storage: "denied",
      security_storage: "granted"
    });
  }

  function updateGoogleDisableFlags(choices) {
    var disableTracking = !choices.analytics;
    GA_MEASUREMENT_IDS.forEach(function (id) {
      window["ga-disable-" + id] = disableTracking;
    });
  }

  function configureGoogleAnalytics() {
    if (googleAnalyticsConfigured) {
      return;
    }

    googleAnalyticsConfigured = true;
    GA_MEASUREMENT_IDS.forEach(function (id) {
      window.gtag("config", id, { anonymize_ip: true });
    });
  }

  function loadAnalyticsScripts() {
    if (loaded.analytics) {
      return;
    }

    loaded.analytics = true;

    ensureGoogleTagBridge();

    // Clarity's tag expects this queue to exist before its asynchronous load.
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    loadScript("https://www.clarity.ms/tag/fp2sq6zahr", { async: true });

    loadScript("https://www.googletagmanager.com/gtag/js?id=G-QRSPED10HK", { async: true });
    configureGoogleAnalytics();
  }

  function loadMarketingScripts() {
    if (loaded.marketing) {
      return;
    }

    loaded.marketing = true;
    loadScript("https://fastbase.com/fscript.js", {
      async: true,
      id: "2IFrUz1eKQ"
    });
  }

  function updateClarityConsent(choices) {
    if (typeof window.clarity === "function") {
      window.clarity("consentv2", {
        analytics_Storage: choices.analytics ? "granted" : "denied",
        ad_Storage: choices.marketing ? "granted" : "denied"
      });
    }
  }

  function applyConsent(choices) {
    var normalized = normalizeChoices(choices);

    updateGoogleDisableFlags(normalized);
    updateGoogleConsent(normalized);

    document.documentElement.setAttribute("data-consent-preferences", normalized.preferences ? "granted" : "denied");
    document.documentElement.setAttribute("data-consent-analytics", normalized.analytics ? "granted" : "denied");
    document.documentElement.setAttribute("data-consent-marketing", normalized.marketing ? "granted" : "denied");

    if (normalized.analytics) {
      loadAnalyticsScripts();
    }

    updateClarityConsent(normalized);

    if (normalized.marketing) {
      loadMarketingScripts();
    }
  }

  function fireConsentChange() {
    listeners.forEach(function (listener) {
      try {
        listener(getConsent());
      } catch (err) {
      }
    });
  }

  function getConsent() {
    if (consentRecord) {
      return consentRecord;
    }

    return {
      version: VERSION,
      updatedAt: null,
      expiresAt: null,
      source: "default",
      choices: normalizeChoices(defaultChoices)
    };
  }

  function shouldShowBanner() {
    return !consentRecord;
  }

  function getCurrentDataLayerSize() {
    return Array.isArray(window.dataLayer) ? window.dataLayer.length : 0;
  }

  function getDebugReport() {
    var consent = getConsent();
    var flags = {};

    GA_MEASUREMENT_IDS.forEach(function (id) {
      flags[id] = Boolean(window["ga-disable-" + id]);
    });

    return {
      consent: consent,
      dataAttributes: {
        preferences: document.documentElement.getAttribute("data-consent-preferences"),
        analytics: document.documentElement.getAttribute("data-consent-analytics"),
        marketing: document.documentElement.getAttribute("data-consent-marketing")
      },
      trackersLoaded: {
        analytics: loaded.analytics,
        marketing: loaded.marketing
      },
      google: {
        tagReady: googleTagReady,
        analyticsConfigured: googleAnalyticsConfigured,
        dataLayerSize: getCurrentDataLayerSize(),
        disableFlags: flags
      }
    };
  }

  function debugLog(prefix, payload) {
    if (window.console && typeof window.console.log === "function") {
      window.console.log("[NephroConsent] " + prefix, payload);
    }
  }

  function getChoiceSummary(choices) {
    return "analytické " + (choices.analytics ? "povolené" : "zakázané") +
      ", marketingové " + (choices.marketing ? "povolené" : "zakázané") + ".";
  }

  function setCustomizeExpanded(expanded) {
    var customize = document.getElementById("cookie-customize");
    if (customize) {
      customize.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
  }

  function syncPreferenceInputs(choices) {
    var current = normalizeChoices(choices || defaultChoices);
    var analytics = document.getElementById("cookie-pref-analytics");
    var marketing = document.getElementById("cookie-pref-marketing");

    if (analytics) {
      analytics.checked = current.analytics;
    }
    if (marketing) {
      marketing.checked = current.marketing;
    }
  }

  function updateUiSummary(choices, hasSavedConsent) {
    var summary = hasSavedConsent
      ? "Aktuálna voľba: " + getChoiceSummary(choices)
      : "Bez vašej voľby zostávajú aktívne iba nevyhnutné cookies.";

    setStatusText(summary);
    syncPreferenceInputs(choices);
  }

  function setBannerVisible(visible, focusOnShow) {
    var banner = document.getElementById("cookie-banner");
    if (!banner) {
      return;
    }

    if (visible) {
      banner.removeAttribute("hidden");
      var firstAction = banner.querySelector("button");
      if (focusOnShow && firstAction) {
        firstAction.focus();
      }
    } else {
      var hadFocus = banner.contains(document.activeElement);
      banner.setAttribute("hidden", "");
      var main = document.getElementById("content");
      if (hadFocus && main) {
        main.focus();
      }
    }
  }

  function openModal() {
    var backdrop = document.getElementById("cookie-modal-backdrop");
    var modal = document.getElementById("cookie-modal");
    if (!backdrop || !modal || !backdrop.hasAttribute("hidden")) {
      return;
    }

    previouslyFocused = document.activeElement;
    backdrop.removeAttribute("hidden");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.classList.add("cookie-modal-open");
    modalBackground = Array.from(document.body.children).filter(function (element) {
      return element !== backdrop && !element.inert;
    });
    modalBackground.forEach(function (element) { element.inert = true; });

    syncPreferenceInputs((consentRecord && consentRecord.choices) ? consentRecord.choices : defaultChoices);
    setCustomizeExpanded(true);

    var firstFocusable = modal.querySelector("button, input, a, [tabindex]:not([tabindex='-1'])");
    if (firstFocusable) {
      firstFocusable.focus();
    } else {
      modal.focus();
    }
  }

  function closeModal() {
    var backdrop = document.getElementById("cookie-modal-backdrop");
    if (backdrop) {
      backdrop.setAttribute("hidden", "");
      backdrop.setAttribute("aria-hidden", "true");
    }

    document.body.classList.remove("cookie-modal-open");
    modalBackground.forEach(function (element) { element.inert = false; });
    modalBackground = [];
    setCustomizeExpanded(false);

    var focusTarget = previouslyFocused;
    previouslyFocused = null;
    if (!focusTarget || !focusTarget.isConnected || focusTarget.closest("[hidden]")) {
      focusTarget = document.getElementById("content");
    }
    if (focusTarget) {
      focusTarget.focus();
    }
  }

  function trapModalFocus(event) {
    var backdrop = document.getElementById("cookie-modal-backdrop");
    var modal = document.getElementById("cookie-modal");

    if (!backdrop || !modal || backdrop.hasAttribute("hidden")) {
      return;
    }

    if (event.key === "Escape") {
      closeModal();
      return;
    }

    if (event.key !== "Tab") {
      return;
    }

    var focusable = Array.from(modal.querySelectorAll("button, [href], input, select, textarea, [tabindex]"))
      .filter(function (element) { return element.tabIndex >= 0 && !element.matches(":disabled"); });
    if (!focusable.length) {
      return;
    }

    var first = focusable[0];
    var last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function wireUiEvents() {
    var acceptAll = document.getElementById("cookie-accept-all");
    var rejectAll = document.getElementById("cookie-reject-all");
    var customize = document.getElementById("cookie-customize");
    var savePrefs = document.getElementById("cookie-save-preferences");
    var modalReject = document.getElementById("cookie-modal-reject");
    var modalAccept = document.getElementById("cookie-modal-accept");
    var modalClose = document.getElementById("cookie-modal-close");
    var openSettings = document.getElementById("open-cookie-settings");
    var backdrop = document.getElementById("cookie-modal-backdrop");

    if (acceptAll) {
      acceptAll.addEventListener("click", function () {
        setBannerVisible(false);
        saveConsent({ preferences: false, analytics: true, marketing: true }, "accept_all");
      });
    }

    if (rejectAll) {
      rejectAll.addEventListener("click", function () {
        setBannerVisible(false);
        saveConsent({ preferences: false, analytics: false, marketing: false }, "reject_all");
      });
    }

    if (customize) {
      customize.addEventListener("click", openModal);
    }

    if (savePrefs) {
      savePrefs.addEventListener("click", function () {
        var analytics = document.getElementById("cookie-pref-analytics");
        var marketing = document.getElementById("cookie-pref-marketing");

        setBannerVisible(false);
        closeModal();

        saveConsent({
          preferences: false,
          analytics: analytics ? analytics.checked : false,
          marketing: marketing ? marketing.checked : false
        }, "custom");
      });
    }

    if (modalAccept) {
      modalAccept.addEventListener("click", function () {
        setBannerVisible(false);
        closeModal();
        saveConsent({ preferences: false, analytics: true, marketing: true }, "modal_accept_all");
      });
    }

    if (modalReject) {
      modalReject.addEventListener("click", function () {
        setBannerVisible(false);
        closeModal();
        saveConsent({ preferences: false, analytics: false, marketing: false }, "modal_reject");
      });
    }

    if (modalClose) {
      modalClose.addEventListener("click", closeModal);
    }

    if (openSettings) {
      openSettings.addEventListener("click", openModal);
    }

    if (backdrop) {
      backdrop.addEventListener("click", function (event) {
        if (event.target === backdrop) {
          closeModal();
        }
      });
    }

    document.addEventListener("keydown", trapModalFocus);
  }

  function initImageFallbacks() {
    document.querySelectorAll("img[data-fallback-src]").forEach(function (image) {
      function useFallback() {
        var fallback = image.getAttribute("data-fallback-src");
        if (fallback) {
          image.removeAttribute("data-fallback-src");
          image.src = fallback;
          image.alt = "Náhradný obrázok (pôvodný zdroj nie je dostupný)";
        }
      }
      image.addEventListener("error", useFallback);
      if (image.complete && image.naturalWidth === 0) {
        useFallback();
      }
    });
  }

  function reloadIfRevoked(choices) {
    var revoked = (loaded.analytics && !choices.analytics) || (loaded.marketing && !choices.marketing);
    if (revoked) {
      // Each vendor can throw independently. Notify both before navigation.
      updateGoogleDisableFlags(choices);
      try {
        updateGoogleConsent(choices);
      } catch (err) {
        // Continue with Clarity even if the Google callback fails.
      }
      try {
        updateClarityConsent(choices);
      } catch (err) {
        // Reload still removes the scripts for revoked categories.
      }
      window.location.reload();
    }
    return revoked;
  }

  function handleConsentStorageChange(event) {
    if (event.storageArea !== localStorage || (event.key !== STORAGE_KEY && event.key !== null)) {
      return;
    }

    refreshConsent();
  }

  function scheduleConsentExpiry() {
    clearTimeout(consentExpiryTimer);
    consentExpiryTimer = null;
    if (consentRecord) {
      // The browser timeout cannot represent the full 180-day consent period.
      var remaining = Date.parse(consentRecord.expiresAt) - Date.now();
      consentExpiryTimer = setTimeout(refreshConsent, Math.max(0, Math.min(remaining, 2147483647)));
    }
  }

  function refreshConsent() {
    var previous = consentRecord;
    consentRecord = readStoredConsent();
    scheduleConsentExpiry();

    // Resuming an unchanged page must leave unsaved dialog choices alone.
    if (JSON.stringify(previous) === JSON.stringify(consentRecord)) {
      return;
    }

    var choices = consentRecord ? consentRecord.choices : defaultChoices;
    if (!reloadIfRevoked(choices)) {
      applyConsent(choices);
      updateUiSummary(choices, !!consentRecord);
      setBannerVisible(shouldShowBanner());
      fireConsentChange();
    }
  }

  function initConsent() {
    initImageFallbacks();
    document.querySelectorAll("details.pdf-preview").forEach(function (preview) {
      var frame = preview.querySelector("iframe[data-pdf-src]");
      if (!frame) {
        return;
      }
      preview.addEventListener("toggle", function () {
        if (preview.open && !frame.hasAttribute("src")) {
          frame.src = frame.getAttribute("data-pdf-src");
        }
      });
      preview.removeAttribute("hidden");
    });
    consentRecord = readStoredConsent();

    if (!consentRecord) {
      var privacyByDefault = dntOrGpcEnabled();
      if (privacyByDefault) {
        saveConsent({ preferences: false, analytics: false, marketing: false }, "gpc_dnt");
      }
    }

    if (consentRecord) {
      applyConsent(consentRecord.choices);
      updateUiSummary(consentRecord.choices, true);
    } else {
      updateUiSummary(defaultChoices, false);
    }

    wireUiEvents();
    scheduleConsentExpiry();
    window.addEventListener("storage", handleConsentStorageChange);
    if (consentChannel) {
      consentChannel.addEventListener("message", function () {
        refreshConsent();
        // A cookie update can become visible after the broadcast reaches this tab.
        clearTimeout(consentSyncTimer);
        consentSyncTimer = setTimeout(refreshConsent, 100);
      });
    }
    if (window.cookieStore) {
      window.cookieStore.addEventListener("change", function (event) {
        if (event.changed.concat(event.deleted).some(function (cookie) { return cookie.name === COOKIE_NAME; })) {
          refreshConsent();
        }
      });
    }
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) {
        refreshConsent();
      }
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        refreshConsent();
      }
    });
    setBannerVisible(shouldShowBanner(), true);
    ensureExternalBlankLinksAreSafe();
  }

  window.NephroConsent = {
    getConsent: getConsent,
    openPreferences: openModal,
    reset: function () {
      clearStoredValue();
      consentRecord = null;
      scheduleConsentExpiry();
      if (reloadIfRevoked(defaultChoices)) {
        return;
      }
      applyConsent(defaultChoices);
      updateUiSummary(defaultChoices, false);
      setBannerVisible(true, true);
      fireConsentChange();
    },
    onChange: function (callback) {
      if (typeof callback === "function") {
        listeners.push(callback);
      }
    },
    debug: function () {
      var report = getDebugReport();
      debugLog("state", report);
      return report;
    },
    debugWatch: function () {
      if (debugUnsubscribe) {
        debugLog("watch", "already enabled");
        return;
      }

      var watcher = function (consent) {
        debugLog("consent changed", {
          consent: consent,
          report: getDebugReport()
        });
      };

      listeners.push(watcher);
      debugUnsubscribe = function () {
        listeners = listeners.filter(function (listener) {
          return listener !== watcher;
        });
        debugUnsubscribe = null;
      };

      debugLog("watch", "enabled");
    },
    debugUnwatch: function () {
      if (debugUnsubscribe) {
        debugUnsubscribe();
        debugLog("watch", "disabled");
      } else {
        debugLog("watch", "not enabled");
      }
    }
  };

  if (/([?&])cookie_debug=1(?:[&#]|$)/.test(window.location.search)) {
    setTimeout(function () {
      debugLog("auto", window.NephroConsent.debug());
    }, 0);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initConsent);
  } else {
    initConsent();
  }
})();
