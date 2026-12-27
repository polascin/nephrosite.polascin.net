(function () {
  // Keep the storage key and version in sync with consent-manager.js.
  var key = "nephro_consent_v1";
  var version = 2;
  var summary = document.getElementById("consent-summary");
  var reset = document.getElementById("reset-consent");
  var expiryTimer = null;
  var syncTimer = null;

  if (!summary || !reset) {
    return;
  }

  var consentChannel = typeof window.BroadcastChannel === "function"
    ? new window.BroadcastChannel(key)
    : null;

  function readCookie() {
    var escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var match = document.cookie.match(new RegExp("(?:^|; )" + escaped + "=([^;]*)"));
    if (!match) {
      return null;
    }

    try {
      return decodeURIComponent(match[1]);
    } catch (err) {
      return null;
    }
  }

  function writeCookie(rawValue) {
    var expires = new Date();
    expires.setDate(expires.getDate() + 180);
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

    document.cookie = key + "=" + encodeURIComponent(rawValue) +
      "; expires=" + expires.toUTCString() +
      "; path=/; SameSite=Lax; Secure";
  }

  function inspect(raw) {
    if (!raw) {
      return null;
    }

    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.version !== version || typeof parsed.expiresAt !== "string") {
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
        record: parsed,
        expiresAt: expiresAt
      };
    } catch (err) {
      return {state: "invalid"};
    }
  }

  function parsedTime(record, field) {
    var value = Date.parse(record && typeof record[field] === "string" ? record[field] : "");
    return Number.isFinite(value) ? value : null;
  }

  // Same rule as consent-manager.js. Do not rank a missing updatedAt by expiresAt.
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

  function notifyChange() {
    if (consentChannel) {
      consentChannel.postMessage(null);
    }
  }

  function clearAll() {
    // Clear the cookie fallback before notifying other tabs via localStorage.
    document.cookie =
      key + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax; Secure";
    try {
      localStorage.removeItem(key);
    } catch (err) {
    }
    notifyChange();
  }

  function currentRecord() {
    var localRaw = null;
    var localReadable = true;
    try {
      localRaw = localStorage.getItem(key);
    } catch (err) {
      localReadable = false;
    }

    var cookieRaw = readCookie();
    var localRecord = inspect(localRaw);
    var cookieRecord = inspect(cookieRaw);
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
          localStorage.setItem(key, chosenRaw);
          changed = true;
        } catch (err) {
          try {
            localStorage.removeItem(key);
          } catch (removeErr) {
          }
        }
      }
      if (cookieRaw !== chosenRaw) {
        writeCookie(chosenRaw);
        changed = true;
      }
      if (changed) {
        notifyChange();
      }
      return {record: chosen.record, expiresAt: chosen.expiresAt};
    }

    if (localRaw) {
      try {
        localStorage.removeItem(key);
      } catch (err) {
      }
      changed = true;
    }
    if (cookieRaw) {
      document.cookie =
        key + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax; Secure";
      changed = true;
    }
    if (changed) {
      notifyChange();
    }

    var discarded = "Aktuálny stav súhlasu: neuložený.";
    if ((localRecord && localRecord.state === "expired") || (cookieRecord && cookieRecord.state === "expired")) {
      discarded = "Aktuálny stav súhlasu: platnosť vypršala.";
    } else if ((localRecord && localRecord.state === "invalid") || (cookieRecord && cookieRecord.state === "invalid")) {
      discarded = "Aktuálny stav súhlasu: neplatný záznam.";
    }
    return {message: discarded};
  }

  function render() {
    clearTimeout(expiryTimer);
    expiryTimer = null;
    var current = currentRecord();
    if (!current.record) {
      summary.textContent = current.message;
      return;
    }

    expiryTimer = setTimeout(render, Math.min(current.expiresAt - Date.now(), 2147483647));
    var c = current.record.choices || {};
    summary.textContent =
      "Aktuálny stav súhlasu: analytické=" +
      (c.analytics === true ? "áno" : "nie") +
      ", marketingové=" +
      (c.marketing === true ? "áno" : "nie") +
      ".";
  }

  reset.addEventListener("click", function () {
    clearAll();
    render();
  });

  window.addEventListener("storage", function (event) {
    if (event.storageArea === localStorage && (event.key === key || event.key === null)) {
      render();
    }
  });
  if (consentChannel) {
    consentChannel.addEventListener("message", function () {
      render();
      clearTimeout(syncTimer);
      syncTimer = setTimeout(render, 100);
    });
  }
  if (window.cookieStore) {
    window.cookieStore.addEventListener("change", function (event) {
      if (event.changed.concat(event.deleted).some(function (cookie) { return cookie.name === key; })) {
        render();
      }
    });
  }
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) {
      render();
    }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
      render();
    }
  });

  render();
})();
