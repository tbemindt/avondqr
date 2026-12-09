// All user-visible texts, one table per language.
// Keys are used from index.html (data-i18n, data-i18n-aria, data-i18n-placeholder) and from app.js (t()).
// Texts may contain {placeholders} that app.js fills in.
(function (root) {
  'use strict';

  root.I18N = {
    nl: {
      // BCP 47 tag: sets the page language and how amounts are written (€ 12,50)
      locale: 'nl-BE',
      // used when the brand pack has no description of its own
      appDescription: 'Ontvang betalingen met een QR-code',

      // ----- Payer side -----
      payerRegion: 'Voor de betaler',
      toPay: 'Te betalen',
      qrLabel: 'QR-code voor overschrijving',
      payHint: 'Scan met je bank-app · aan {name}',
      idle: 'De QR-code verschijnt hier',
      idleSetup: 'Stel eerst de ontvanger in',

      // ----- Receiver side -----
      receiverRegion: 'Bedrag kiezen',
      holdHint: 'Houd ingedrukt',
      openSettings: 'Instellingen (houd ingedrukt)',
      presets: 'Standaardbedragen',
      noPresets: 'Geen standaardbedragen. Voeg er toe via de instellingen.',
      otherAmount: 'Ander bedrag',
      clear: 'Wis',

      // ----- Keypad -----
      cancel: 'Annuleer',
      ok: 'OK',
      backspace: 'Wis laatste cijfer',

      // ----- Settings: transfer -----
      settings: 'Instellingen',
      setupNote: 'Welkom bij {app}. Vul in naar wie de betalingen gaan: de naam en het IBAN van de ontvanger. Daarna kan je bedragen kiezen.',
      back: 'Terug',
      transfer: 'Overschrijving',
      recipient: 'Ontvanger',
      iban: 'IBAN',
      bic: 'BIC',
      optional: '(optioneel)',
      reference: 'Mededeling',
      refTypeFree: 'Vrij',
      refTypeStructured: 'Gestructureerd',
      freeReference: 'Vrije mededeling',
      appendLabel: 'Label van het bedrag toevoegen',
      appendLabelHint: 'bv. “{example}”',
      structuredReference: 'Gestructureerde mededeling',
      amountCode: 'Controlecode van het bedrag',
      amountCodeHintFree: 'Vier tekens achteraan, bv. “{example}”.',
      amountCodeHintStructured: 'De hele mededeling wordt per bedrag berekend.',
      showFormulas: 'Formules om het bedrag terug te lezen',
      // examples in the hints, for an app whose brand pack has no reference or labels of its own
      exampleReference: 'Verkoop',
      exampleLabel: '2 stuks',

      // ----- Settings: amounts -----
      noPresetsYet: 'Nog geen bedragen',
      presetAmount: 'Bedrag (€)',
      presetAmountPlaceholder: 'bv. 12,50',
      presetLabel: 'Label',
      presetLabelPlaceholder: 'bv. {example}',
      addPreset: 'Voeg toe',
      editPreset: 'Wijzig {amount}',
      removePreset: 'Verwijder {amount}',

      // ----- Settings: display and footer -----
      display: 'Weergave',
      logoInQr: 'Logo in de QR-code',
      resetDefaults: 'Standaardwaarden herstellen',
      version: '{app} versie {version}',
      save: 'Opslaan',

      // ----- Formulas pop-up -----
      formulaTitle: 'Bedrag teruglezen',
      formulaIntro: 'Het bedrag zit verborgen in de mededeling. Met deze formule haal je het er achteraf weer uit (mededeling in cel A2) en kan je het vergelijken met wat echt betaald is.',
      formulaSheets: 'Google Sheets',
      formulaExcel: 'Excel (Nederlands)',
      // Excel translates function names; Google Sheets accepts the English ones
      excelFunctions: {
        MOD: 'REST', VALUE: 'WAARDE', LEFT: 'LINKS', RIGHT: 'RECHTS',
        SUBSTITUTE: 'SUBSTITUEREN', DECIMAL: 'DECIMAAL', TRIM: 'SPATIES.WISSEN',
      },
      copy: 'Kopieer',
      copied: 'Gekopieerd',
      close: 'Sluiten',

      // ----- Validation messages -----
      errNameEmpty: 'Vul de naam van de ontvanger in.',
      errIbanEmpty: 'Vul een IBAN in.',
      errIbanFormat: 'Een IBAN begint met 2 letters en 2 cijfers, gevolgd door letters of cijfers.',
      errIbanCountry: 'Landcode {country} is geen SEPA-land.',
      errIbanLength: 'Een IBAN uit {country} telt {expected} tekens (nu {length}).',
      errIbanCheck: 'Het controlegetal klopt niet. Kijk het IBAN na.',
      errBic: 'Een BIC telt 8 of 11 tekens, bv. GKCCBEBB.',
      errStructEmpty: 'Vul een gestructureerde mededeling in.',
      errStructLength: 'Een gestructureerde mededeling telt 12 cijfers (nu {length}).',
      errStructCheck: 'Het controlegetal klopt niet. Kijk de mededeling na.',
      errRfFormat: 'Een RF-referentie is RF, 2 cijfers en daarna hoogstens 21 letters of cijfers.',
      errRfCheck: 'Het controlegetal klopt niet. Kijk de referentie na.',
      errStructFormat: 'Geef 12 cijfers (+++123/4567/89012+++) of een RF-referentie.',
      errRefTooLong: 'De mededeling is {count} tekens te lang.',
      errRefTooLongReserved: 'De mededeling is {count} tekens te lang (het label of de controlecode moet er nog bij).',
      errPresetEmpty: 'Vul een bedrag in.',
      errPresetRange: 'Geef een bedrag tussen {min} en {max}.',
      errPresetMax: 'Maximaal {max} bedragen.',
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
