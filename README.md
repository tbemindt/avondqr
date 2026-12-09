# AvondQR and TransferQR

Two small web apps for collecting payments, built from the same code. Pick an amount on your
phone and it shows an EPC (SEPA) QR code, upside down for the payer, to scan with a banking app.
Recipient, IBAN, reference and amounts are editable and stored on the phone. Works offline,
with no account or backend.

| App | For | Address |
| --- | --- | --- |
| **AvondQR** | Het Avonduur events. Comes with its recipient, IBAN, reference and ticket amounts ("1 kaart" = € 5) filled in. Starts in Dutch. | https://tbemindt.github.io/avondqr/ |
| **TransferQR** | Anyone. Starts empty and asks for the recipient's name and IBAN on first use; amounts 1, 5, 10 and 20. Starts in the phone's language. | https://tbemindt.github.io/transferqr/ |

## What the apps do

- **Amount buttons** with optional labels, plus a keypad for any other amount.
- **Payer side** on the top half of the screen, rotated so the person opposite can read it.
- **Reference**: free text (up to 140 characters, optionally with the amount's label added) or a
  structured reference (Belgian `+++123/4567/89012+++` or an RF reference), checked for validity.
- **Check code for the amount**: hides the amount in the reference, so a spreadsheet formula can
  show afterwards whether a payer changed the amount in their banking app.
- **Languages**: Dutch, English, French and German, chosen in the settings.
- **Settings** open with a long press on the gear, so a payer doesn't end up in them by accident.
- **Home-screen app**: add it to the home screen and it runs full screen and offline.

## How the code is organised

Plain HTML, CSS and JavaScript; there is no build step and nothing to install.

| Path | Contents |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app itself, without any brand in it |
| `qr.js` | QR code encoder |
| `i18n.js` | All texts, one table per language |
| `sw.js` | Service worker for offline use |
| `brands/avondqr/`, `brands/transferqr/` | One brand pack per app: `brand.js` (name, default settings, logo), icons and web manifest |
| `tools/serve.py` | Local test server |
| `.github/workflows/pages.yml` | Publishes AvondQR to GitHub Pages |

The page loads its brand pack from `brand/`. Publishing copies the chosen pack there; nothing
else differs between the two apps.

To add a language, copy one table in `i18n.js` and translate it. To add an app, add a folder
under `brands/` with its own `storageKey`.

## Running it locally

```
python tools/serve.py 8321 avondqr
python tools/serve.py 8322 transferqr
```

Then open http://127.0.0.1:8321/ or http://127.0.0.1:8322/.

## Publishing

The version number shown in the settings comes from the git tag.

1. Tag the commit and push branch and tag together:
   `git tag -a v1.9 -m "Version 1.9"` then `git push --atomic origin main v1.9`.
   This publishes AvondQR.
2. Publish TransferQR from the same code:
   `gh workflow run pages.yml -R tbemindt/transferqr`.
   That repository holds only the workflow that fetches this code and uses the TransferQR pack.

Every push to `main` publishes AvondQR, so an untagged push shows up in the app as a version
like `1.8.1-1-g1a2b3c4`. Push only together with a tag.
