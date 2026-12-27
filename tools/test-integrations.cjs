// Exercise the real integration code without sending analytics or contacting vendors.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function assetVersion(relativePath) {
  const bytes = fs.readFileSync(path.join(root, relativePath));
  return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 10);
}
let source = fs.readFileSync(path.join(root, 'files/consent-manager.js'), 'utf8');
assert.match(source, /^\(function \(\) \{/, 'Expected consent IIFE');
const boot = source.lastIndexOf('  if (document.readyState === "loading")');
assert.ok(boot > 0, 'Expected consent boot entry point');
source = source.slice(0, boot) +
  'window.testIntegration = {applyConsent, initImageFallbacks, readStoredConsent, handleConsentStorageChange, saveConsent};\n})();';
const scripts = [];
let images = [];
let storedConsent = null;
let now = Date.now();
class ConsentDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [now]));
  }
  static now() {
    return now;
  }
}

function fakeTimers() {
  const pending = new Map();
  let nextId = 0;
  return {
    pending,
    setTimeout(callback, delay) {
      pending.set(++nextId, {callback, delay});
      return nextId;
    },
    clearTimeout(id) {
      pending.delete(id);
    }
  };
}

const pageTimers = fakeTimers();
const localStorage = {
  getItem: () => storedConsent,
  setItem(key, value) { storedConsent = value; },
  removeItem() { storedConsent = null; }
};
const document = {
  cookie: '',
  addEventListener() {},
  getElementById: () => null,
  head: {appendChild: script => scripts.push(script)},
  documentElement: {setAttribute() {}},
  querySelector: selector => scripts.find(script => selector.includes(script.src)) || null,
  querySelectorAll: () => images,
  createElement: () => ({setAttribute() {}})
};
let reloads = 0;
const consentAtReload = [];
const window = {location: {search: '', reload() {
  reloads++;
  consentAtReload.push({
    googleDisabled: window['ga-disable-G-QRSPED10HK'],
    googleAnalytics: window.dataLayer.at(-1)[2].analytics_storage,
    clarityAnalytics: window.clarity.q.at(-1)[1].analytics_Storage
  });
}}};
vm.runInNewContext(source, {window, document, localStorage, Date: ConsentDate, ...pageTimers});
const {applyConsent, initImageFallbacks, readStoredConsent, handleConsentStorageChange, saveConsent} = window.testIntegration;
const privacyScript = fs.readFileSync(path.join(root, 'files/privacy-consent.js'), 'utf8');
const summary = {};
const privacyDocument = {
  cookie: '',
  addEventListener() {},
  getElementById: id => id === 'consent-summary' ? summary : {addEventListener() {}}
};
const privacyEvents = {};
const privacyTimers = fakeTimers();
const privacyContext = {
  document: privacyDocument,
  Date: ConsentDate,
  ...privacyTimers,
  localStorage,
  window: {addEventListener: (type, handler) => { privacyEvents[type] = handler; }}
};
const consentKey = 'nephro_consent_v1';
const choices = {analytics: true};
for (const [expiresAt, expected, status] of [
  ['invalid', false, 'neplatný záznam'],
  [new Date(Date.now() - 86400000).toISOString(), false, 'platnosť vypršala'],
  [new Date(Date.now() + 86400000).toISOString(), true, 'analytické=áno']
]) {
  storedConsent = JSON.stringify({version: 2, expiresAt, choices});
  vm.runInNewContext(privacyScript, privacyContext);
  assert.ok(summary.textContent.includes(status));
  assert.equal(readStoredConsent()?.choices.analytics ?? false, expected);
  assert.equal(storedConsent !== null, expected);
}
storedConsent = null;
privacyEvents.storage({storageArea: localStorage, key: 'unrelated'});
assert.match(summary.textContent, /analytické=áno/);
privacyDocument.cookie = '';
privacyEvents.storage({storageArea: localStorage, key: null});
assert.match(summary.textContent, /neuložený/);
storedConsent = JSON.stringify({
  version: 2,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  choices: {preferences: 'false', analytics: 'false', marketing: 1}
});
const malformedChoices = readStoredConsent().choices;
assert.equal(malformedChoices.preferences, false);
assert.equal(malformedChoices.analytics, false);
assert.equal(malformedChoices.marketing, false);
vm.runInNewContext(privacyScript, privacyContext);
assert.match(summary.textContent, /analytické=nie, marketingové=nie/);
assert.doesNotMatch(summary.textContent, /preferencie=/);
applyConsent(malformedChoices);
applyConsent({analytics: false, marketing: false, preferences: false});
assert.equal(scripts.length, 0, 'No vendor scripts before consent');
assert.equal(window.clarity, undefined);
applyConsent({analytics: true, marketing: false, preferences: false});
assert.equal(scripts.filter(s => s.src.includes('clarity.ms/tag/')).length, 1);
assert.equal(typeof window.clarity, 'function', 'Queue exists before the tag runs');
let consent = window.clarity.q.at(-1);
assert.equal(consent[0], 'consentv2');
assert.equal(consent[1].analytics_Storage, 'granted');
assert.equal(consent[1].ad_Storage, 'denied');
applyConsent({analytics: true, marketing: false, preferences: false});
assert.equal(scripts.length, 2, 'Repeated consent must not duplicate Clarity or Google');
applyConsent({analytics: false, marketing: false, preferences: false});
consent = window.clarity.q.at(-1);
assert.equal(consent[1].analytics_Storage, 'denied', 'Revocation reaches Clarity');
assert.equal(consent[1].ad_Storage, 'denied');

storedConsent = null;
handleConsentStorageChange({storageArea: localStorage, key: 'unrelated'});
handleConsentStorageChange({storageArea: {}, key: consentKey});
assert.equal(reloads, 0, 'Unrelated storage changes leave the tab alone');
storedConsent = JSON.stringify({version: 2, expiresAt: new Date(Date.now() + 86400000).toISOString(), choices});
handleConsentStorageChange({storageArea: localStorage, key: consentKey});
assert.equal(reloads, 0, 'Still-granted consent does not reload the tab');
assert.equal(window.NephroConsent.getConsent().choices.analytics, true, 'Other tabs adopt the saved choice');
storedConsent = null;
document.cookie = '';
handleConsentStorageChange({storageArea: localStorage, key: consentKey});
assert.equal(reloads, 1, 'Revoking consent in another tab unloads the active vendors');
const analyticsDenied = {googleDisabled: true, googleAnalytics: 'denied', clarityAnalytics: 'denied'};
assert.deepEqual(consentAtReload[0], analyticsDenied, 'Other tabs apply withdrawal before navigation');
saveConsent(choices, 'custom');
assert.equal(reloads, 1, 'Saving a grant keeps the current page');
saveConsent({analytics: false, marketing: true}, 'custom');
assert.equal(JSON.parse(storedConsent).choices.analytics, false, 'Withdrawal is saved before reload');
assert.equal(reloads, 2, 'Revoking consent in the current tab also unloads the active vendors');
assert.deepEqual(consentAtReload[1], analyticsDenied, 'The current tab applies withdrawal before navigation');
assert.equal(scripts.length, 2, 'Newly allowed vendors start after reload');
saveConsent(choices, 'custom');
window.NephroConsent.reset();
assert.equal(storedConsent, null, 'Reset clears the stored choice before reload');
assert.equal(reloads, 3, 'Reset unloads the active vendors');
assert.deepEqual(consentAtReload[2], analyticsDenied, 'Reset applies withdrawal before navigation');

saveConsent(choices, 'custom');
assert.equal(pageTimers.pending.size, 1, 'Only the current consent deadline is scheduled');
let expiry = [...pageTimers.pending.values()][0];
assert.equal(expiry.delay, 2147483647, 'A 180-day period must not overflow a browser timeout');
now += expiry.delay;
expiry.callback();
assert.equal(reloads, 3, 'An intermediate timeout does not revoke consent');
expiry = [...pageTimers.pending.values()][0];
assert.ok(expiry, 'The deadline is rearmed after an intermediate timeout');
now = Date.parse(JSON.parse(storedConsent).expiresAt);
expiry.callback();
assert.equal(storedConsent, null, 'Expiry clears the consent record');
assert.equal(reloads, 4, 'Expiry unloads active vendors in an open tab');
assert.deepEqual(consentAtReload[3], analyticsDenied, 'Expiry applies withdrawal before navigation');
assert.equal(pageTimers.pending.size, 0, 'Expiry leaves no outstanding deadline');

storedConsent = JSON.stringify({version: 2, expiresAt: new Date(now + 1000).toISOString(), choices});
vm.runInNewContext(privacyScript, privacyContext);
assert.match(summary.textContent, /analytické=áno/);
const legalExpiry = [...privacyTimers.pending.values()].at(-1);
assert.equal(legalExpiry.delay, 1000);
now += legalExpiry.delay;
legalExpiry.callback();
assert.match(summary.textContent, /platnosť vypršala/);
storedConsent = null;
privacyEvents.pageshow({persisted: true});
assert.match(summary.textContent, /neuložený/, 'The privacy summary refreshes when restored from history');

// A loaded vendor can throw while handling consent. The other vendor must
// still receive the withdrawal before navigation.
for (const failingVendor of ['gtag', 'clarity']) {
  const updates = [];
  const vendorWindow = {
    location: {search: '', reload() {
      updates.push(['reload', vendorWindow['ga-disable-G-QRSPED10HK']]);
    }}
  };
  vm.runInNewContext(source, {window: vendorWindow, document, localStorage, Date: ConsentDate, ...fakeTimers()});
  vendorWindow.testIntegration.saveConsent(choices, 'custom');
  vendorWindow.gtag = (api, command, status) => {
    assert.equal(api, 'consent');
    assert.equal(command, 'update');
    updates.push(['gtag', status.analytics_storage]);
    if (failingVendor === 'gtag') throw new Error('Google consent callback failed');
  };
  vendorWindow.clarity = (command, status) => {
    assert.equal(command, 'consentv2');
    updates.push(['clarity', status.analytics_Storage]);
    if (failingVendor === 'clarity') throw new Error('Clarity consent callback failed');
  };
  vendorWindow.NephroConsent.reset();
  assert.deepEqual(updates, [['gtag', 'denied'], ['clarity', 'denied'], ['reload', true]], failingVendor);
}

// Exercise the cookie-only path with actual script initialization in both documents.
const channels = [];
class ConsentChannel {
  constructor(name) {
    this.name = name;
    channels.push(this);
  }
  addEventListener(type, receive) {
    assert.equal(type, 'message');
    this.receive = receive;
  }
  postMessage(data) {
    assert.equal(data, null, 'The signal carries no copy of the stored consent');
    for (const target of channels) {
      if (target !== this && target.name === this.name) target.receive({data});
    }
  }
}
let fallbackCookie = consentKey + '=' + encodeURIComponent(JSON.stringify({
  version: 2, choices, expiresAt: new Date(now + 60000).toISOString()
}));
function runWithCookieOnly(script, window, document) {
  Object.defineProperty(document, 'cookie', {
    get() { return fallbackCookie; },
    set(value) {
      const pair = value.split(';', 1)[0];
      fallbackCookie = pair.endsWith('=') ? '' : pair;
    }
  });
  vm.runInNewContext(script, {
    window, document, navigator: {}, Date: ConsentDate, ...fakeTimers(),
    get localStorage() { throw new Error('Storage disabled'); }
  });
}
let cookieOnlyReloads = 0;
const cookieOnlyPage = {
  BroadcastChannel: ConsentChannel,
  addEventListener() {},
  location: {search: '', reload() { cookieOnlyReloads++; }}
};
runWithCookieOnly(fs.readFileSync(path.join(root, 'files/consent-manager.js'), 'utf8'),
  cookieOnlyPage, {...document});
let resetCookieOnly;
runWithCookieOnly(privacyScript, {BroadcastChannel: ConsentChannel, addEventListener() {}}, {
  addEventListener() {},
  getElementById: id => id === 'consent-summary' ? summary : {
    addEventListener(type, callback) { resetCookieOnly = callback; }
  }
});
assert.match(summary.textContent, /analytické=áno/);
assert.equal(cookieOnlyPage.NephroConsent.getConsent().choices.analytics, true);
resetCookieOnly();
assert.equal(fallbackCookie, '', 'The fallback cookie is cleared before the broadcast');
assert.equal(cookieOnlyReloads, 1, 'A cookie-only reset unloads vendors in the other document');
assert.match(summary.textContent, /neuložený/);

function storedRecord(updatedAt, analytics, expiresAt) {
  return JSON.stringify({
    version: 2,
    updatedAt,
    expiresAt,
    choices: {analytics, marketing: false}
  });
}
const futureExpiry = new Date(now + 86400000).toISOString();
storedConsent = storedRecord('2026-01-01T00:00:00.000Z', true, new Date(now - 1000).toISOString());
document.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-06-01T00:00:00.000Z', false, futureExpiry));
assert.equal(readStoredConsent().choices.analytics, false, 'A newer valid cookie outranks an expired local record');
assert.equal(JSON.parse(storedConsent).choices.analytics, false, 'Healing must not leave the expired local record in place');
assert.match(document.cookie, /2026-06-01T00%3A00%3A00\.000Z/, 'The valid cookie survives the expired local record');

storedConsent = storedRecord('2026-01-01T00:00:00.000Z', true, futureExpiry);
document.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-06-01T00:00:00.000Z', false, futureExpiry));
assert.equal(readStoredConsent().choices.analytics, false, 'The newer valid cookie replaces an older valid local record');
assert.equal(JSON.parse(storedConsent).updatedAt, '2026-06-01T00:00:00.000Z');

storedConsent = storedRecord('2026-08-01T00:00:00.000Z', true, futureExpiry);
document.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-06-01T00:00:00.000Z', false, futureExpiry));
assert.equal(readStoredConsent().choices.analytics, true, 'The newer local record replaces an older cookie');
assert.match(decodeURIComponent(document.cookie), /2026-08-01T00:00:00\.000Z/);

const laterExpiry = new Date(Date.parse(futureExpiry) + 86400000).toISOString();
storedConsent = storedRecord('2026-12-19T00:00:00.000Z', false, futureExpiry);
document.cookie = consentKey + '=' + encodeURIComponent(JSON.stringify({
  version: 2,
  expiresAt: futureExpiry,
  choices: {analytics: true, marketing: false}
}));
assert.equal(readStoredConsent().choices.analytics, false, 'A cookie without updatedAt must not outrank a decision solely because expiry is a larger timestamp');
storedConsent = JSON.stringify({
  version: 2,
  expiresAt: futureExpiry,
  choices: {analytics: true, marketing: false}
});
document.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-12-19T00:00:00.000Z', false, futureExpiry));
assert.equal(readStoredConsent().choices.analytics, false, 'A dated cookie beats an undated local record with the same expiry');
assert.equal(JSON.parse(storedConsent).updatedAt, '2026-12-19T00:00:00.000Z');

storedConsent = storedRecord('2026-12-19T00:00:00.000Z', true, futureExpiry);
document.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-06-01T00:00:00.000Z', false, laterExpiry));
assert.equal(readStoredConsent().choices.analytics, true, 'When both records have updatedAt, the later decision wins even if it expires sooner');

storedConsent = storedRecord('2026-12-19T00:00:00.000Z', true, futureExpiry);
document.cookie = consentKey + '=' + encodeURIComponent(JSON.stringify({
  version: 2,
  expiresAt: laterExpiry,
  choices: {analytics: false, marketing: false}
}));
assert.equal(readStoredConsent().choices.analytics, false, 'Without updatedAt on one record, the later expiry wins');

privacyDocument.cookie = consentKey + '=' + encodeURIComponent(JSON.stringify({
  version: 2,
  expiresAt: futureExpiry,
  choices: {analytics: true, marketing: false}
}));
storedConsent = storedRecord('2026-12-19T00:00:00.000Z', false, futureExpiry);
vm.runInNewContext(privacyScript, privacyContext);
assert.match(summary.textContent, /analytické=nie/, 'The privacy summary keeps the local withdrawal when the cookie has no updatedAt');

privacyDocument.cookie = consentKey + '=' + encodeURIComponent(storedRecord('2026-06-01T00:00:00.000Z', false, futureExpiry));
storedConsent = storedRecord('2026-01-01T00:00:00.000Z', true, new Date(now - 1000).toISOString());
vm.runInNewContext(privacyScript, privacyContext);
assert.match(summary.textContent, /analytické=nie/, 'The privacy summary follows the newer valid cookie');
assert.equal(JSON.parse(storedConsent).choices.analytics, false);
document.cookie = '';
privacyDocument.cookie = '';
storedConsent = null;

const consentUpdates = [];
window.gtag = (api, command, status) => {
  if (api === 'consent' && command === 'update') consentUpdates.push(status);
};
applyConsent({analytics: true, marketing: true, preferences: true});
assert.equal(consentUpdates.at(-1).analytics_storage, 'granted');
assert.equal(consentUpdates.at(-1).functionality_storage, 'denied', 'Preference consent must not enable functional storage');
assert.equal(consentUpdates.at(-1).personalization_storage, 'denied');
const banner = fs.readFileSync(path.join(root, 'blocks/cookie-banner.sk.php'), 'utf8');
assert.doesNotMatch(banner, /cookie-pref-preferences|Zapamätajú lokálne voľby/);
assert.match(banner, /Analytické a marketingové/);
assert.equal((banner.match(/Vždy aktívne/g) || []).length, 1, 'The locked switch says “Vždy aktívne” once');
assert.doesNotMatch(banner, /aria-describedby="cookie-pref-(?:analytics|marketing)-hint"/);
assert.match(banner, /Povoliť<span class="sr-only"> analytické cookies<\/span>/);
assert.match(banner, /Povoliť<span class="sr-only"> marketingové cookies<\/span>/);
assert.match(banner, /Vždy aktívne<span class="sr-only"> pre nevyhnutné cookies<\/span>/);
assert.doesNotMatch(source, /functionality_storage: "granted"/);
assert.match(source, /functionality_storage: "denied"/);

// Generic image fallback helper (visitor map is now a first-party SVG; no live clustrmaps.com load).
function image(complete, naturalWidth, src) {
  let fallback = '/pix/clustrmaps-unavailable.svg';
  const handlers = {};
  return {
    complete, naturalWidth, src,
    getAttribute: () => fallback,
    removeAttribute: () => { fallback = null; },
    addEventListener: (event, callback) => { handlers[event] = callback; },
    fail: () => handlers.error()
  };
}
images = [
  image(true, 0, '/pix/broken-primary.png'),
  image(false, 0, '/pix/broken-primary.png'),
  image(true, 300, '/pix/clustrmaps-visitor-map.svg')
];
initImageFallbacks();
assert.equal(images[0].src, '/pix/clustrmaps-unavailable.svg', 'Cached failure uses fallback');
assert.equal(images[1].src, '/pix/broken-primary.png');
images[1].fail();
assert.equal(images[1].src, '/pix/clustrmaps-unavailable.svg', 'Later failure uses fallback');
images[1].fail();
assert.equal(images[1].src, '/pix/clustrmaps-unavailable.svg', 'No recursive retries');
assert.equal(images[2].src, '/pix/clustrmaps-visitor-map.svg', 'Successful local map is retained');
assert.ok(fs.existsSync(path.join(root, images[0].src)));
assert.ok(fs.existsSync(path.join(root, images[2].src)));

const footer = fs.readFileSync(path.join(root, 'blocks/footer.sk.php'), 'utf8');
assert.match(footer, /nephrosite_asset_url\('\/pix\/clustrmaps-visitor-map\.svg'\)/, 'Footer cache-busts the first-party visitor map SVG');
assert.doesNotMatch(footer, /clustrmaps\.com\/map/, 'Footer must not load live ClustrMaps image');
assert.doesNotMatch(footer, /data-fallback-src/, 'First-party map needs no remote fallback');

const clockScript = fs.readFileSync(path.join(root, 'files/current-time.js'), 'utf8');
const fields = new Map();
let updateClock;
let instant;
class ClockDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [instant]));
  }
}
const previousTimeZone = process.env.TZ;
try {
  process.env.TZ = 'Europe/Bratislava';
  instant = '2026-06-28T21:59:59Z';
  vm.runInNewContext(clockScript, {
    Date: ClockDate,
    document: {
      querySelector(selector) {
        if (!fields.has(selector)) fields.set(selector, {});
        return fields.get(selector);
      }
    },
    setInterval(callback) { updateClock = callback; }
  });
  updateClock();
  assert.equal(fields.get('#weeknumber').textContent, 26);
  instant = '2026-06-28T22:00:00Z';
  updateClock();
  assert.equal(fields.get('#daynumber').textContent, 180, 'Local midnight during summer time starts a new day');
  assert.equal(fields.get('#weeknumber').textContent, 27, 'Local Monday starts a new ISO week');
  assert.equal(fields.get('#internettime').textContent, '@958', 'Internet Time uses UTC+1 year-round');
  instant = '2026-12-31T23:30:00Z';
  updateClock();
  assert.equal(fields.get('#daynumber').textContent, 1);
  assert.equal(fields.get('#weeknumber').textContent, 53);
  assert.equal(fields.get('#yearnumber').textContent, 2027);
  assert.equal(fields.get('#internettime').textContent, '@020');
} finally {
  if (previousTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = previousTimeZone;
}

const styles = fs.readFileSync(path.join(root, 'blocks/styles.css.php'), 'utf8');
const legal = fs.readFileSync(path.join(root, 'files/legal.css'), 'utf8');
const clockMarkup = fs.readFileSync(path.join(root, 'blocks/current.sk.php'), 'utf8');
assert.match(styles, /text-decoration-line:\s*underline/, 'Text links are underlined');
assert.doesNotMatch(styles, /a:hover\s*\{[^}]*#808000/, 'Link hover must not use olive #808000');
assert.match(styles, /\.recommended\s*\{[^}]*#a0522d/, 'Recommended label uses sienna');
assert.match(styles, /\.meta-muted\s*\{[^}]*#666666/, 'Muted meta text meets contrast');
assert.match(styles, /\.meta-light\s*\{[^}]*#666666/, 'Light meta text meets contrast');
assert.match(styles, /\.cookie-settings-button\s*\{[^}]*44px/, 'Cookie settings control is at least 44px');
assert.match(legal, /text-decoration-line:\s*underline/, 'Legal links are underlined');
assert.match(legal, /prefers-reduced-motion:\s*reduce/, 'Legal skip-link respects reduced motion');
assert.match(clockMarkup, /Internetový čas Swatch:/, 'Swatch link has an accessible name before the number');
assert.match(clockMarkup, /nephrosite_asset_url\(\s*'\/files\/current-time\.js'\s*\)/, 'Clock uses the file-hash cache buster');

vm.runInNewContext(clockScript, {
  Date,
  document: {querySelector: () => null},
  setInterval() {
    throw new Error('clock must not schedule when a field is missing');
  }
});

const promo = fs.readFileSync(path.join(root, 'blocks/promo.sk.php'), 'utf8');
assert.doesNotMatch(promo, /color:\s*silver/i, 'Promo text must not inherit silver');
assert.doesNotMatch(promo, /color:\s*gray\b/i, 'Promo heading must not use CSS gray');
assert.match(promo, /color:\s*#666666/, 'Promo heading uses a muted color that clears 4.5:1');
assert.match(promo, /border-color:\s*#808080/, 'Promo frame meets the 3:1 non-text threshold');
assert.match(styles, /\.promosection\s*\{[^}]*#666666/, 'Directory section labels meet contrast');
assert.match(styles, /\.cookie-toggle\s*\{[^}]*44px/, 'Cookie category toggle is at least 44px');
assert.match(styles, /\.cookie-banner\s*\{[^}]*max-height:\s*calc\(100dvh[^}]*box-sizing:\s*border-box[^}]*overflow-y:\s*auto/, 'The banner scrolls within short viewports');
assert.match(styles, /var\(--font-sans,\s*system-ui,\s*sans-serif\)/, 'Sans fallback matches the design token');
assert.match(styles, /var\(--font-blinker,\s*"Blinker",\s*system-ui,\s*sans-serif\)/, 'Blinker fallback matches the design token');
assert.match(styles, /var\(--font-blaka,\s*"Blaka",\s*serif\)/, 'Blaka fallback matches the design token');
assert.match(styles, /var\(--font-fenix,\s*"Fenix",\s*serif\)/, 'Fenix fallback matches the design token');
assert.match(styles, /\.cookie-modal\s*\{[^}]*box-sizing:\s*border-box[^}]*max-height:\s*min\(90dvh,\s*100%\)[^}]*overflow:\s*auto/, 'The dialog fits its viewport including padding and borders');
assert.match(styles, /\.lectureframe\s*\{[^}]*box-sizing:\s*border-box/, 'Lecture frame borders fit inside the available width');
assert.match(styles, /\.lecture-embed\s*\{[^}]*max-width:\s*100%/, 'Lecture embed padding fits inside the available width');
assert.match(styles, /\.topic-article\s*\{[^}]*overflow-wrap:\s*anywhere/, 'Long headings can wrap in narrow topic pages');
const lectureArchive = fs.readFileSync(path.join(root, 'ipvrm.htm'), 'utf8');
assert.doesNotMatch(lectureArchive, /<!\[(?:if !supportLists|endif)\]>/, 'Archived list markers use valid HTML syntax');
assert.match(styles, /hr\.promohr\s*\{[^}]*#808080/, 'Promo rules meet the 3:1 non-text threshold');
assert.doesNotMatch(styles, /\.thanks-box\s*\{[^}]*silver/, 'Thanks box border must not use silver');
assert.match(styles, /\.thanks-box\s*\{[^}]*#808080/, 'Thanks box border meets the 3:1 non-text threshold');
const foazo = fs.readFileSync(path.join(root, 'blocks/foazosszu.sk.php'), 'utf8');
assert.doesNotMatch(foazo, /solid silver/i, 'Lecture frame must not use the silver keyword');
assert.match(foazo, /solid #808080/, 'Lecture frame border meets the 3:1 non-text threshold on whitesmoke');
const legalCssVersion = assetVersion('files/legal.css');
const privacyScriptVersion = assetVersion('files/privacy-consent.js');
for (const legalPage of ['files/privacy.html', 'files/terms.html']) {
  const page = fs.readFileSync(path.join(root, legalPage), 'utf8');
  assert.match(page, new RegExp('/files/legal\\.css\\?v=' + legalCssVersion), legalPage + ' cache-busts legal.css with its file hash');
}
const privacyPage = fs.readFileSync(path.join(root, 'files/privacy.html'), 'utf8');
assert.match(privacyPage, new RegExp('/files/privacy-consent\\.js\\?v=' + privacyScriptVersion), 'privacy.html cache-busts privacy-consent.js with its file hash');

console.log('PASS: consent gating, Clarity tag, revocation, image fallback, visitor map and clock.');
