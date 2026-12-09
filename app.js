(function () {
  'use strict';

  // Shown on the settings page. Do not edit: the deploy workflow (.github/workflows/pages.yml)
  // replaces 'dev' with the version taken from the git tag.
  const APP_VERSION = 'dev';
  // Name, logo, default settings and storage key come from the brand pack (brand/brand.js).
  const APP_NAME = BRAND.appName;
  const STORAGE_KEY = BRAND.storageKey;

  // ---------- Texts ----------
  // Every visible text comes from the tables in i18n.js, one per language.
  const LANGS = Object.keys(I18N);
  /** The language chosen in the settings, else the brand's own, else the phone's, else English. */
  function pickLanguage() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && LANGS.includes(saved.lang)) return saved.lang;
    } catch (e) { /* ignore */ }
    if (LANGS.includes(BRAND.language)) return BRAND.language;
    for (const tag of navigator.languages || [navigator.language]) {
      const code = String(tag || '').slice(0, 2).toLowerCase();
      if (LANGS.includes(code)) return code;
    }
    return LANGS.includes('en') ? 'en' : LANGS[0];
  }
  const LANG = pickLanguage();
  const STR = I18N[LANG];
  /** Text for a key, with {placeholders} filled from params. */
  function t(key, params) {
    const text = STR[key];
    if (typeof text !== 'string') { console.warn('Missing text: ' + key); return key; }
    return params ? text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? params[name] : match)) : text;
  }
  /** Fill in the texts of the static page (elements marked with data-i18n attributes). */
  function applyStaticTexts() {
    document.documentElement.lang = STR.locale;
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
    for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
  }
  const DEFAULTS = Object.freeze({
    name: '',
    iban: '',
    bic: '',
    reference: '',                       // free text reference
    refType: 'free',                     // 'free' or 'structured'
    structured: '',                      // structured reference, normalised (12 digits or RF...)
    appendLabel: true,                   // add the amount's label after the free text
    amountCode: false,                   // hide the amount in the reference as a check code
    presets: [100, 500, 1000, 2000],     // cents
    labels: {},                          // optional text under an amount button, keyed by the amount in cents
    showLogo: true,
    ...BRAND.defaults,
  });
  const HOLD_MS = 600; // long press needed to open the settings
  const MAX_CENTS = 999999; // keypad and presets are capped at € 9.999,99
  const MAX_PRESETS = 24;
  const MAX_LABEL = 14;
  const MAX_REFERENCE = 140; // EPC limit for the free text, including an added label
  // Logo of the brand pack, or null for an app without one.
  // mask: coarse silhouette (maskCols columns wide, one hex string per row, leftmost bit first),
  // used to clear only the QR modules that sit under or right next to the artwork.
  const LOGO = BRAND.logo || null;
  const QR_LOGO = LOGO && (LOGO.qr || LOGO); // a brand may give simpler artwork for inside the QR code
  const ratioOf = (logo) => (([, , w, h]) => w / h)(logo.viewBox.split(/[\s,]+/).map(Number));
  const LOGO_RATIO = QR_LOGO ? ratioOf(QR_LOGO) : 1;
  const LOGO_MASK = QR_LOGO ? QR_LOGO.mask : [];
  const LOGO_MASK_COLS = QR_LOGO ? QR_LOGO.maskCols : 0;
  const LOGO_MARGIN = 0.55;       // clear distance around the artwork, in modules
  const LOGO_MAX_CLEARED = 0.07;  // at most this share of the modules may be cleared (level M margin)

  // IBAN length per SEPA country
  const IBAN_LENGTHS = {
    AD: 24, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18,
    FR: 27, GB: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20,
    LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27, VA: 22,
  };

  const $ = (id) => document.getElementById(id);
  const euro = new Intl.NumberFormat(STR.locale, { style: 'currency', currency: 'EUR' });
  const plain = new Intl.NumberFormat(STR.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const buzz = () => { if (navigator.vibrate) navigator.vibrate(8); };

  // ---------- Settings persistence ----------
  function sanitizePresets(list) {
    const cents = (Array.isArray(list) ? list : [])
      .map((n) => Math.round(Number(n)))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_CENTS);
    return [...new Set(cents)].sort((a, b) => a - b).slice(0, MAX_PRESETS);
  }

  /** Keep only non-empty labels that belong to one of the given amounts. */
  function sanitizeLabels(labels, presets) {
    const out = {};
    for (const cents of presets) {
      const text = labels && typeof labels[cents] === 'string' ? labels[cents].trim().slice(0, MAX_LABEL) : '';
      if (text) out[cents] = text;
    }
    return out;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && typeof saved === 'object') {
        const loaded = {
          name: typeof saved.name === 'string' && saved.name.trim() ? saved.name : DEFAULTS.name,
          iban: typeof saved.iban === 'string' && !ibanError(saved.iban) ? normalizeIban(saved.iban) : DEFAULTS.iban,
          bic: typeof saved.bic === 'string' ? saved.bic : '',
          reference: typeof saved.reference === 'string' ? saved.reference : DEFAULTS.reference,
          structured: typeof saved.structured === 'string' && !structuredError(saved.structured) ? normalizeStructured(saved.structured) : '',
          // settings saved before these options existed follow the defaults
          appendLabel: typeof saved.appendLabel === 'boolean' ? saved.appendLabel : DEFAULTS.appendLabel,
          amountCode: typeof saved.amountCode === 'boolean' ? saved.amountCode : DEFAULTS.amountCode,
          showLogo: saved.showLogo !== false,
        };
        // a structured reference needs either a stored value or the amount code that generates one
        loaded.refType = saved.refType === 'structured' && (loaded.structured || loaded.amountCode) ? 'structured' : 'free';
        loaded.presets = Array.isArray(saved.presets) ? sanitizePresets(saved.presets) : [...DEFAULTS.presets];
        // Settings saved before labels existed get the default labels for matching amounts
        loaded.labels = sanitizeLabels(saved.labels && typeof saved.labels === 'object' ? saved.labels : DEFAULTS.labels, loaded.presets);
        return loaded;
      }
    } catch (e) { /* storage unavailable or corrupt: fall back to defaults */ }
    return defaultSettings();
  }
  function defaultSettings() { return { ...DEFAULTS, presets: [...DEFAULTS.presets], labels: { ...DEFAULTS.labels } }; }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }

  // ---------- IBAN / BIC helpers ----------
  function normalizeIban(value) { return String(value).replace(/[\s.\-]/g, '').toUpperCase(); }
  function formatIban(value) { return normalizeIban(value).replace(/(.{4})(?=.)/g, '$1 '); }

  /** Returns an error message, or '' when the IBAN is valid. */
  function ibanError(value) {
    const iban = normalizeIban(value);
    if (!iban) return t('errIbanEmpty');
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return t('errIbanFormat');
    const expected = IBAN_LENGTHS[iban.slice(0, 2)];
    if (!expected) return t('errIbanCountry', { country: iban.slice(0, 2) });
    if (iban.length !== expected) return t('errIbanLength', { country: iban.slice(0, 2), expected, length: iban.length });
    // ISO 7064 mod 97-10: move the first four characters to the end
    return mod97(iban.slice(4) + iban.slice(0, 4)) === 1 ? '' : t('errIbanCheck');
  }

  /** Remainder modulo 97 of a string of digits and capitals (letters count as 10..35). */
  function mod97(text) {
    const digits = text.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    let rem = 0;
    for (const d of digits) rem = (rem * 10 + Number(d)) % 97;
    return rem;
  }

  // ---------- Structured reference ----------
  // Two kinds are accepted: the Belgian "gestructureerde mededeling" (12 digits, +++123/4567/89012+++)
  // and the international ISO 11649 creditor reference (RF + 2 check digits + up to 21 characters).
  function normalizeStructured(value) { return String(value).replace(/[\s+/.\-]/g, '').toUpperCase(); }

  /** Returns an error message, or '' when the structured reference is valid. */
  function structuredError(value) {
    const ref = normalizeStructured(value);
    if (!ref) return t('errStructEmpty');
    if (/^\d+$/.test(ref)) {
      if (ref.length !== 12) return t('errStructLength', { length: ref.length });
      // The last two digits are the first ten modulo 97, with 97 instead of 0
      const check = Number(ref.slice(0, 10)) % 97 || 97;
      return check === Number(ref.slice(10)) ? '' : t('errStructCheck');
    }
    if (/^RF/.test(ref)) {
      if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(ref)) return t('errRfFormat');
      return mod97(ref.slice(4) + ref.slice(0, 4)) === 1 ? '' : t('errRfCheck');
    }
    return t('errStructFormat');
  }

  // ---------- Amount check code ----------
  // The amount is hidden in the reference so that it can be compared afterwards with what was
  // really paid (a payer can change the amount in the banking app). It is a simple scramble,
  // code = (cents * A + B) mod N, undone in a spreadsheet with cents = MOD((code - B) * D, N).
  // The constants are chosen so that the spreadsheet side stays within exact number precision.
  // CHANGING ANY OF THEM BREAKS THE FORMULAS PEOPLE ALREADY USE.
  const CODE_FREE = { n: 1679616, a: 1234567, b: 482113, d: 175159 };                // n = 36^4: four characters 0-9 A-Z
  const CODE_STRUCT = { n: 10000000000n, a: 1413664971n, b: 3141592653n, d: 72931 }; // n = 10^10: the ten free digits
  const CODE_FREE_LENGTH = 4;

  /** Four characters (0-9, A-Z) for the end of a free text reference. */
  function amountCodeFree(cents) {
    return ((cents * CODE_FREE.a + CODE_FREE.b) % CODE_FREE.n).toString(36).toUpperCase().padStart(CODE_FREE_LENGTH, '0');
  }
  /** A complete Belgian structured reference (12 digits) that carries the amount. */
  function amountCodeStructured(cents) {
    const ten = String((BigInt(cents) * CODE_STRUCT.a + CODE_STRUCT.b) % CODE_STRUCT.n).padStart(10, '0');
    return ten + String(Number(ten) % 97 || 97).padStart(2, '0');
  }
  /**
   * Spreadsheet formulas that turn a reference in cell A2 back into the amount.
   * Google Sheets takes the English function names; Excel wants them in its own language.
   */
  function amountCodeFormulas(type) {
    const sep = STR.formulaSeparator;
    const build = (names) => {
      const fn = (name) => (names && names[name]) || name;
      if (type === 'structured') {
        const sub = fn('SUBSTITUTE');
        const digits = `${sub}(${sub}(${sub}(${sub}(A2${sep}"+"${sep}"")${sep}"*"${sep}"")${sep}"/"${sep}"")${sep}" "${sep}"")`;
        return `=${fn('MOD')}((${fn('VALUE')}(${fn('LEFT')}(${digits}${sep}10))-${CODE_STRUCT.b})*${CODE_STRUCT.d}${sep}${CODE_STRUCT.n})/100`;
      }
      return `=${fn('MOD')}((${fn('DECIMAL')}(${fn('RIGHT')}(${fn('TRIM')}(A2)${sep}${CODE_FREE_LENGTH})${sep}36)-${CODE_FREE.b})*${CODE_FREE.d}${sep}${CODE_FREE.n})/100`;
    };
    return { sheets: build(null), excel: build(STR.excelFunctions) };
  }

  /** Display form: +++123/4567/89012+++ or RF12 3456 ... */
  function formatStructured(value) {
    const ref = normalizeStructured(value);
    if (/^\d{12}$/.test(ref)) return `+++${ref.slice(0, 3)}/${ref.slice(3, 7)}/${ref.slice(7)}+++`;
    return ref.replace(/(.{4})(?=.)/g, '$1 ');
  }

  function bicError(value) {
    const bic = value.trim().toUpperCase();
    if (!bic) return '';
    return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic) ? '' : t('errBic');
  }

  // ---------- Amount helpers ----------
  /** Parse "12,5" / "12.50" into cents; NaN when it is not a valid amount. */
  function parseCents(text) {
    const t = String(text).trim().replace(/\s|€/g, '').replace(',', '.');
    if (!/^\d+(\.\d{0,2})?$/.test(t)) return NaN;
    return Math.round(parseFloat(t) * 100);
  }
  const shortAmount = (cents) => (cents % 100 === 0 ? String(cents / 100) : plain.format(cents / 100));

  // ---------- EPC QR payload (EPC069-12, version 002) ----------
  function epcPayload(cents) {
    const clean = (s, max) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, max);
    let structured = '', free = '';
    if (settings.refType === 'structured') {
      // Belgian references keep their +++ marks (Febelfin guideline), RF references go without spaces
      const ref = settings.amountCode ? amountCodeStructured(cents) : normalizeStructured(settings.structured);
      structured = /^\d{12}$/.test(ref) ? formatStructured(ref) : ref;
    } else {
      const label = settings.appendLabel ? settings.labels[cents] || '' : '';
      const code = settings.amountCode ? amountCodeFree(cents) : '';
      // the code always comes last, so the spreadsheet can take the final four characters
      free = [clean([settings.reference.trim(), label].filter(Boolean).join(' '), MAX_REFERENCE - (code ? code.length + 1 : 0)), code].filter(Boolean).join(' ');
    }
    return [
      'BCD',                        // service tag
      '002',                        // version (BIC optional inside the EEA)
      '1',                          // character set: UTF-8
      'SCT',                        // SEPA credit transfer
      settings.bic.trim().toUpperCase(),
      clean(settings.name, 70),
      normalizeIban(settings.iban),
      'EUR' + (cents / 100).toFixed(2),
      '',                           // purpose code
      structured,                   // structured reference
      free,                         // free text (never together with a structured reference)
    ].join('\n').replace(/\n+$/, '');
  }

  // ---------- QR rendering ----------
  const maskBit = (row, col) => (parseInt(LOGO_MASK[row][col >> 2], 16) >> (3 - (col & 3))) & 1;

  /**
   * Decide which modules to clear for a logo `width` modules wide, centred in an n x n symbol.
   * A module is cleared when it lies within LOGO_MARGIN of an inked cell of the silhouette.
   */
  function logoCutout(n, width) {
    const height = width / LOGO_RATIO;
    const x0 = (n - width) / 2, y0 = (n - height) / 2;
    const cell = width / LOGO_MASK_COLS, rows = LOGO_MASK.length, cellH = height / rows;
    const cleared = new Set();
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    for (let y = Math.floor(y0 - 1); y <= Math.ceil(y0 + height); y++) {
      for (let x = Math.floor(x0 - 1); x <= Math.ceil(x0 + width); x++) {
        const c0 = clamp(Math.floor((x - LOGO_MARGIN - x0) / cell), LOGO_MASK_COLS - 1);
        const c1 = clamp(Math.ceil((x + 1 + LOGO_MARGIN - x0) / cell) - 1, LOGO_MASK_COLS - 1);
        const r0 = clamp(Math.floor((y - LOGO_MARGIN - y0) / cellH), rows - 1);
        const r1 = clamp(Math.ceil((y + 1 + LOGO_MARGIN - y0) / cellH) - 1, rows - 1);
        // the module must really reach the logo box (clamping alone would catch far-away modules)
        if (x + 1 + LOGO_MARGIN <= x0 || x - LOGO_MARGIN >= x0 + width || y + 1 + LOGO_MARGIN <= y0 || y - LOGO_MARGIN >= y0 + height) continue;
        search: for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if (maskBit(r, c)) { cleared.add(y * n + x); break search; }
          }
        }
      }
    }
    return { x0, y0, width, height, cleared };
  }

  function renderQr(svg, text, withLogo) {
    const qr = QR.encode(text);
    const n = qr.size;
    const quiet = 2; // the white card around the code supplies the rest of the quiet zone
    // Logo: as large as possible while the cleared modules stay within the error correction budget.
    let logo = null;
    if (withLogo && LOGO) {
      for (let width = n * 0.4; width > 4; width -= 0.25) {
        logo = logoCutout(n, width);
        if (logo.cleared.size <= n * n * LOGO_MAX_CLEARED) break;
      }
    }
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!qr.modules[y][x]) continue;
        if (logo && logo.cleared.has(y * n + x)) continue;
        d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
      }
    }
    const total = n + quiet * 2;
    let html = `<path d="${d}" fill="currentColor" shape-rendering="crispEdges"/>`;
    if (logo) {
      html += `<use href="#qrLogo" x="${logo.x0 + quiet}" y="${logo.y0 + quiet}" width="${logo.width}" height="${logo.height}"/>`;
    }
    svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
    svg.innerHTML = html;
    return { version: qr.version, size: n, cleared: logo ? logo.cleared.size : 0, logoWidth: logo ? logo.width : 0 };
  }

  // ---------- State ----------
  let settings = loadSettings();
  settings.lang = LANG;
  const DECIMAL = plain.formatToParts(1.5).find((part) => part.type === 'decimal').value; // ',' or '.'
  let amount = null; // selected amount in cents, or null

  const el = {
    payerPay: $('payerPay'), payerIdle: $('payerIdle'), payValue: $('payValue'), payItem: $('payItem'), payHint: $('payHint'), qr: $('qr'), idleText: $('idleText'),
    chips: $('chips'), openKeypad: $('openKeypad'), customValue: $('customValue'), clear: $('clear'),
    keypad: $('keypad'), keypadDisplay: $('keypadDisplay'), keypadOk: $('keypadOk'), keys: $('keys'),
    settings: $('settings'), app: $('app'),
  };

  function renderChips() {
    el.chips.classList.toggle('few', settings.presets.length <= 4); // a few amounts get two wide columns
    el.chips.innerHTML = settings.presets.length
      ? settings.presets.map((c) => `<button type="button" class="chip${shortAmount(c).length > 3 ? ' long' : ''}" data-cents="${c}" aria-pressed="false"><span class="chip-amount"><small>€</small>${shortAmount(c)}</span>${settings.labels[c] ? `<span class="chip-label">${esc(settings.labels[c])}</span>` : ''}</button>`).join('')
      : `<p class="chips-empty">${esc(t('noPresets'))}</p>`;
  }

  function render() {
    const isPreset = amount !== null && settings.presets.includes(amount);
    for (const chip of el.chips.querySelectorAll('.chip')) {
      chip.setAttribute('aria-pressed', String(Number(chip.dataset.cents) === amount));
    }
    const custom = amount !== null && !isPreset;
    el.openKeypad.setAttribute('aria-pressed', String(custom));
    el.customValue.textContent = custom ? euro.format(amount / 100) : '';
    el.clear.disabled = amount === null;

    el.payerPay.hidden = amount === null;
    el.payerIdle.hidden = amount !== null;
    el.idleText.textContent = t(isConfigured() ? 'idle' : 'idleSetup');
    if (amount !== null) {
      el.payValue.textContent = euro.format(amount / 100);
      el.payItem.textContent = settings.labels[amount] || ''; // only preset amounts have a label
      el.payHint.innerHTML = t('payHint', { name: `<strong>${esc(settings.name)}</strong>` });
      renderQr(el.qr, epcPayload(amount), settings.showLogo);
      // restart the pop animation
      el.payerPay.classList.remove('pop');
      void el.payerPay.offsetWidth;
      el.payerPay.classList.add('pop');
    }
  }

  /** A QR code needs a recipient and a valid IBAN; a brand without defaults starts without them. */
  const isConfigured = () => Boolean(settings.name.trim()) && !ibanError(settings.iban);

  function setAmount(cents) {
    if (cents !== null && !isConfigured()) return toggleSettings(true); // nothing to pay to yet
    amount = cents;
    render();
  }

  // ---------- Main screen events ----------
  el.chips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    buzz();
    const cents = Number(chip.dataset.cents);
    if (cents !== amount) setAmount(cents); // the active chip stays active; "Wis" clears
  });
  el.clear.addEventListener('click', () => { buzz(); setAmount(null); });

  // ---------- Keypad ----------
  let entry = '';

  function entryCents() { return entry ? parseCents(entry.replace(/,$/, '')) : 0; }
  function updateKeypad() {
    el.keypadDisplay.textContent = '€ ' + (entry || '0').replace(',', DECIMAL); // `entry` itself always uses a comma
    el.keypadOk.disabled = !(entryCents() > 0);
  }
  function toggleKeypad(open) {
    el.keypad.classList.toggle('open', open);
    el.keypad.inert = !open;
    el.keypad.setAttribute('aria-hidden', String(!open));
  }
  function pressKey(key) {
    if (key === 'cancel') return toggleKeypad(false);
    if (key === 'ok') {
      const cents = entryCents();
      if (cents > 0) { setAmount(cents); toggleKeypad(false); }
      return;
    }
    if (key === 'back') entry = entry.slice(0, -1);
    else if (key === ',') { if (!entry.includes(',')) entry = (entry || '0') + ','; }
    else {
      const [int, dec] = entry.split(',');
      if (dec !== undefined) { if (dec.length < 2) entry += key; }
      else if (int === '0') entry = key;          // no leading zeros
      else if (int.length < 4) entry += key;      // max € 9.999,99
    }
    updateKeypad();
  }

  el.openKeypad.addEventListener('click', () => {
    buzz();
    entry = '';
    updateKeypad();
    toggleKeypad(true);
  });
  el.keys.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (!btn) return;
    buzz();
    pressKey(btn.dataset.key);
  });

  // ---------- Settings ----------
  const f = {
    form: $('settingsForm'), name: $('fName'), iban: $('fIban'), bic: $('fBic'), ref: $('fRef'),
    struct: $('fStruct'), append: $('fAppend'), refCount: $('refCount'),
    code: $('fCode'), codeHelp: $('codeHelp'), showFormulas: $('showFormulas'), formulaDialog: $('formulaDialog'), codeHint: $('codeHint'), structField: $('structField'),
    formulaSheets: $('formulaSheets'), formulaExcel: $('formulaExcel'), refFree: $('refFree'), refStructured: $('refStructured'),
    preset: $('fPreset'), presetLabel: $('fPresetLabel'), presetList: $('presetList'), logo: $('fLogo'), setupNote: $('setupNote'), lang: $('fLang'),
  };
  let draftPresets = [];
  let draftLabels = {};

  function setError(input, message) {
    input.classList.toggle('invalid', Boolean(message));
    const out = document.querySelector(`.error[data-for="${input.id}"]`);
    if (out) out.textContent = message || '';
  }

  function renderDraftPresets() {
    f.presetList.innerHTML = draftPresets
      .map((c) => `<span class="preset"><button type="button" class="preset-edit" data-cents="${c}" aria-label="${esc(t('editPreset', { amount: euro.format(c / 100) }))}">€ ${shortAmount(c)}${draftLabels[c] ? `<i>${esc(draftLabels[c])}</i>` : ''}</button><button type="button" class="preset-remove" data-cents="${c}" aria-label="${esc(t('removePreset', { amount: euro.format(c / 100) }))}">×</button></span>`)
      .join('');
    updateRefCount();
  }

  const refType = () => f.form.elements.refType.value;
  /** Show the fields that belong to the chosen kind of reference. */
  function setRefType(type) {
    f.form.elements.refType.value = type;
    f.refFree.hidden = type !== 'free';
    f.refStructured.hidden = type !== 'structured';
    updateCodeUi();
  }
  /** The amount code changes what the reference fields mean: adapt hints, formulas and the counter. */
  const exampleReference = () => DEFAULTS.reference || t('exampleReference');

  function updateCodeUi() {
    const type = refType(), on = f.code.checked;
    // with the code on, a structured reference is generated per amount, so there is nothing to type
    f.structField.hidden = on;
    f.codeHint.textContent = type === 'structured'
      ? t('amountCodeHintStructured')
      : t('amountCodeHintFree', { example: `${exampleReference()} ${amountCodeFree(DEFAULTS.presets[0])}` });
    f.showFormulas.hidden = !on;
    const formulas = amountCodeFormulas(type);
    f.formulaSheets.textContent = formulas.sheets;
    f.formulaExcel.textContent = formulas.excel;
    updateRefCount();
  }

  /** Room for the free text: 140, minus a space and the longest label when labels are added. */
  function referenceLimit() {
    const code = f.code.checked ? CODE_FREE_LENGTH + 1 : 0;
    if (!f.append.checked) return MAX_REFERENCE - code;
    const longest = Math.max(0, ...draftPresets.map((c) => (draftLabels[c] || '').length));
    return MAX_REFERENCE - code - (longest ? longest + 1 : 0);
  }
  /** Character counter (used / allowed), shown above the field. */
  function updateRefCount() {
    const limit = referenceLimit();
    const left = limit - f.ref.value.length;
    f.ref.maxLength = Math.max(limit, f.ref.value.length); // never cut existing text, just stop it growing
    f.refCount.textContent = `${f.ref.value.length} / ${limit}`;
    f.refCount.classList.toggle('over', left < 0);
    if (left >= 0) setError(f.ref, '');
  }
  const referenceError = () => (f.ref.value.length > referenceLimit()
    ? t(f.append.checked || f.code.checked ? 'errRefTooLongReserved' : 'errRefTooLong', { count: f.ref.value.length - referenceLimit() }) : '');

  function fillForm(source) {
    f.name.value = source.name;
    f.lang.value = source.lang || LANG; // restoring the defaults keeps the language
    f.iban.value = formatIban(source.iban);
    f.bic.value = source.bic;
    f.ref.value = source.reference;
    f.struct.value = source.structured ? formatStructured(source.structured) : '';
    f.append.checked = source.appendLabel;
    f.code.checked = source.amountCode;
    setRefType(source.refType);
    f.logo.checked = source.showLogo;
    f.preset.value = '';
    f.presetLabel.value = '';
    draftPresets = [...source.presets];
    draftLabels = { ...source.labels };
    renderDraftPresets();
    for (const input of [f.name, f.iban, f.bic, f.ref, f.struct, f.preset]) setError(input, '');
    updateRefCount();
  }

  function toggleSettings(open) {
    if (open) { toggleKeypad(false); fillForm(settings); f.setupNote.hidden = isConfigured(); f.form.scrollTop = 0; }
    else { if (f.formulaDialog.open) f.formulaDialog.close(); if (document.activeElement) document.activeElement.blur(); }
    el.settings.classList.toggle('open', open);
    el.settings.inert = !open;
    el.settings.setAttribute('aria-hidden', String(!open));
    el.app.inert = open;
    updateTurn();
  }

  function addPreset() {
    const cents = parseCents(f.preset.value);
    let message = '';
    if (!f.preset.value.trim()) message = t('errPresetEmpty');
    else if (!(cents > 0) || cents > MAX_CENTS) message = t('errPresetRange', { min: euro.format(0.01), max: euro.format(MAX_CENTS / 100) });
    else if (!draftPresets.includes(cents) && draftPresets.length >= MAX_PRESETS) message = t('errPresetMax', { max: MAX_PRESETS });
    setError(f.preset, message);
    if (message) return;
    // An amount that is already in the list just gets its label replaced
    draftPresets = sanitizePresets([...draftPresets, cents]);
    draftLabels = sanitizeLabels({ ...draftLabels, [cents]: f.presetLabel.value }, draftPresets);
    f.preset.value = '';
    f.presetLabel.value = '';
    renderDraftPresets();
  }

  // The gear needs a long press, so a stray tap while handling the phone cannot open the settings.
  const gear = $('openSettings');
  const holdHint = $('holdHint');
  let holdTimer = 0, hintTimer = 0, openedByHold = false;
  const cancelHold = () => { clearTimeout(holdTimer); holdTimer = 0; gear.classList.remove('holding'); };
  gear.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    openedByHold = false;
    gear.classList.add('holding');
    holdTimer = setTimeout(() => {
      cancelHold();
      openedByHold = true;
      holdHint.classList.remove('show');
      buzz();
      toggleSettings(true);
    }, HOLD_MS);
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) gear.addEventListener(type, cancelHold);
  gear.addEventListener('contextmenu', (e) => e.preventDefault());
  gear.addEventListener('click', (e) => {
    if (openedByHold) { openedByHold = false; return; }
    if (e.detail === 0 || !isConfigured()) return toggleSettings(true); // keyboard / assistive tech activation, or first use
    holdHint.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => holdHint.classList.remove('show'), 1600);
  });
  $('closeSettings').addEventListener('click', () => toggleSettings(false));
  $('addPreset').addEventListener('click', addPreset);
  for (const input of [f.preset, f.presetLabel]) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPreset(); } });
  f.presetList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cents]');
    if (!btn) return;
    const cents = Number(btn.dataset.cents);
    if (btn.classList.contains('preset-remove')) {
      draftPresets = draftPresets.filter((c) => c !== cents);
      draftLabels = sanitizeLabels(draftLabels, draftPresets);
      renderDraftPresets();
    } else {
      // Tap an amount to load it into the fields below and change its label
      f.preset.value = plain.format(cents / 100).replace(/,00$/, '');
      f.presetLabel.value = draftLabels[cents] || '';
      setError(f.preset, '');
      f.presetLabel.focus();
    }
  });
  f.iban.addEventListener('blur', () => {
    f.iban.value = formatIban(f.iban.value);
    setError(f.iban, f.iban.value ? ibanError(f.iban.value) : '');
  });
  f.iban.addEventListener('input', () => setError(f.iban, ''));
  for (const radio of f.form.elements.refType) radio.addEventListener('change', () => setRefType(refType()));
  f.struct.addEventListener('blur', () => {
    if (!f.struct.value.trim()) return setError(f.struct, '');
    const message = structuredError(f.struct.value);
    if (!message) f.struct.value = formatStructured(f.struct.value);
    setError(f.struct, message);
  });
  f.struct.addEventListener('input', () => setError(f.struct, ''));
  f.ref.addEventListener('input', updateRefCount);
  f.append.addEventListener('change', updateRefCount);
  f.code.addEventListener('change', updateCodeUi);
  f.showFormulas.addEventListener('click', () => f.formulaDialog.showModal());
  $('closeFormulas').addEventListener('click', () => f.formulaDialog.close());
  // a tap on the dimmed area around the pop-up closes it too
  f.formulaDialog.addEventListener('click', (e) => { if (e.target === f.formulaDialog) f.formulaDialog.close(); });
  f.codeHelp.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-copy]');
    if (!btn) return;
    const text = $(btn.dataset.copy).textContent;
    const done = () => { btn.textContent = t('copied'); setTimeout(() => { btn.textContent = t('copy'); }, 1500); };
    // the clipboard API needs https; otherwise select the formula so it can be copied by hand
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => {});
    else getSelection().selectAllChildren($(btn.dataset.copy));
  });
  f.bic.addEventListener('blur', () => { f.bic.value = f.bic.value.trim().toUpperCase(); setError(f.bic, bicError(f.bic.value)); });
  $('resetSettings').addEventListener('click', () => {
    // Only fills the form; nothing is stored until "Opslaan"
    fillForm(defaultSettings());
  });

  f.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const errors = [
      [f.name, f.name.value.trim() ? '' : t('errNameEmpty')],
      [f.iban, ibanError(f.iban.value)],
      [f.bic, bicError(f.bic.value)],
      // only checked when it is actually used
      [f.struct, refType() === 'structured' && !f.code.checked ? structuredError(f.struct.value) : ''],
      [f.ref, refType() === 'free' ? referenceError() : ''],
    ];
    let firstInvalid = null;
    for (const [input, message] of errors) {
      setError(input, message);
      if (message && !firstInvalid) firstInvalid = input;
    }
    if (firstInvalid) { firstInvalid.focus(); firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

    settings = {
      name: f.name.value.trim(),
      iban: normalizeIban(f.iban.value),
      bic: f.bic.value.trim().toUpperCase(),
      reference: f.ref.value.trim(),
      refType: refType(),
      // an invalid value in the unused structured field is simply not kept
      structured: structuredError(f.struct.value) ? '' : normalizeStructured(f.struct.value),
      appendLabel: f.append.checked,
      amountCode: f.code.checked,
      presets: [...draftPresets],
      labels: sanitizeLabels(draftLabels, draftPresets),
      showLogo: f.logo.checked,
      lang: f.lang.value,
    };
    saveSettings();
    if (settings.lang !== LANG) return location.reload(); // the texts are set once, at start
    renderChips();
    render();
    toggleSettings(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || f.formulaDialog.open) return; // the pop-up handles its own Escape
    if (el.settings.classList.contains('open')) toggleSettings(false);
    else toggleKeypad(false);
  });

  // ---------- Keep the screen awake while the app is visible ----------
  let wakeLock = null;
  async function keepAwake() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) { /* e.g. battery saver: not critical */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake, { passive: true });
  keepAwake();

  // ---------- Landscape counter-rotation ----------
  // Where the portrait lock below is not available (iOS, plain browser tab) the page turns
  // to landscape with the phone. We then rotate the stage the opposite way, so the payer and
  // receiver halves stay where they physically were. Not applied while the settings are open:
  // typing with the on-screen keyboard needs the normal upright page.
  function updateTurn() {
    const raw = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : Number(window.orientation) || 0;
    const angle = ((raw % 360) + 360) % 360;
    const turned = (angle === 90 || angle === 270)
      && window.innerWidth > window.innerHeight
      && matchMedia('(pointer: coarse)').matches
      && !el.settings.classList.contains('open');
    const root = document.documentElement;
    root.classList.toggle('turned', turned);
    root.classList.toggle('turned-90', turned && angle === 90);
    root.classList.toggle('turned-270', turned && angle === 270);
  }
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', updateTurn);
  window.addEventListener('orientationchange', updateTurn);
  window.addEventListener('resize', updateTurn);
  updateTurn();

  // iOS home-screen web apps can leave the page shifted after a rotation: everything looks
  // right but touches land about a status bar too low/high. Scrolling back to the origin and
  // forcing a fresh layout pass a few times after the rotation settles puts it back.
  function settleViewport() {
    const root = document.documentElement;
    window.scrollTo(0, 0);
    root.style.height = 'calc(100% + 1px)';
    setTimeout(() => {
      root.style.height = '';
      window.scrollTo(0, 0);
      updateTurn();
    }, 40);
  }
  function onRotate() { for (const ms of [60, 350, 800]) setTimeout(settleViewport, ms); }
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onRotate);
  window.addEventListener('orientationchange', onRotate);

  // ---------- Keep portrait orientation ----------
  // Works in the installed app on Android; other browsers refuse and we ignore that.
  // (iOS has no web API for this: use the phone's own rotation lock there.)
  try {
    const lock = screen.orientation && screen.orientation.lock && screen.orientation.lock('portrait');
    if (lock && lock.catch) lock.catch(() => {});
  } catch (e) { /* not supported */ }

  // ---------- Offline support ----------
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  applyStaticTexts();
  $('keyDecimal').textContent = DECIMAL;
  f.lang.innerHTML = LANGS.map((code) => `<option value="${code}">${esc(I18N[code].languageName)}</option>`).join('');
  // name and logo of the brand
  document.title = APP_NAME;
  document.querySelector('meta[name="description"]').content = BRAND.description || t('appDescription');
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = APP_NAME;
  if (LOGO) {
    $('logoDefs').innerHTML = `<symbol id="logo" viewBox="${LOGO.viewBox}">${LOGO.markup}</symbol>`
      + `<symbol id="qrLogo" viewBox="${QR_LOGO.viewBox}">${QR_LOGO.markup}</symbol>`;
    document.documentElement.style.setProperty('--logo-ratio', String(ratioOf(LOGO)));
    $('brandLogo').setAttribute('aria-label', APP_NAME);
  } else {
    for (const node of [$('idleLogo'), $('brandLogo'), $('logoSwitch')]) node.hidden = true;
  }
  // texts with an example in them: the examples follow the default settings
  const exampleCents = DEFAULTS.presets[Math.min(2, DEFAULTS.presets.length - 1)];
  $('appendHint').textContent = t('appendLabelHint', { example: `${exampleReference()} ${DEFAULTS.labels[exampleCents] || t('exampleLabel')}` });
  f.presetLabel.placeholder = t('presetLabelPlaceholder', { example: DEFAULTS.labels[DEFAULTS.presets[0]] || t('exampleLabel') });
  f.setupNote.textContent = t('setupNote', { app: APP_NAME });
  f.presetList.dataset.empty = t('noPresetsYet');
  $('version').textContent = t('version', { app: APP_NAME, version: APP_VERSION });
  renderChips();
  render();
  if (!isConfigured()) toggleSettings(true); // first use: ask who the payments go to
})();
