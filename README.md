# Notice Reader

A mobile-first web app powered by Sarvam AI that turns uploaded notice photos or pasted notice text into a clear, translatable action card with audio playback, WhatsApp sharing, and calendar reminders.

## Features

- **Photo upload & extraction**: Upload or photograph a JPG/PNG notice (compressed in-browser to under 3 MB) and extract structured details with Sarvam Document AI Extract. Supports `Auto / Indic` plus English and all 22 scheduled Indian languages.
- **Paste text extraction**: Paste a notice, bill message, bank alert, or letter (up to 4,000 characters) to generate an action card in English using a Sarvam chat model (`sarvam-105b` by default).
- **Mobile-first action card**: Shows **What is this**, **What you must do**, **Deadline**, **Amount**, and **Carry these**, displaying **"Not mentioned"** for missing fields.
- **Deadline countdown**: Displays **X days left**, **Due today**, or **Date passed** next to the deadline whenever a real calendar date is parsed.
- **Official-number verification banner**: If a notice asks for an OTP, PIN, password, or payment via a link/QR code, displays a red banner advising: *"Check with the sender through an official number before paying or sharing anything."*
- **23-language support (English + 22 scheduled Indian languages)**:
  - All language selectors use one shared list (`public/languages.js`) with native script names and dropdowns.
  - Uses **`mayura:v1`** for the 11 languages it supports (`en-IN`, `bn-IN`, `gu-IN`, `hi-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, `te-IN`).
  - Uses **`sarvam-translate:v1`** (formal mode, explicit `source_language_code`) for the remaining 12 scheduled languages (`as-IN`, `brx-IN`, `doi-IN`, `kok-IN`, `ks-IN`, `mai-IN`, `mni-IN`, `ne-IN`, `sa-IN`, `sat-IN`, `sd-IN`, `ur-IN`). Odia uses `od-IN`.
  - Card labels, the warning banner, and the disclaimer are translated and cached (in memory and `localStorage`), falling back to English if translation fails so warnings are never blank.
  - Uses `dir="auto"` on card text elements for right-to-left scripts (`ks-IN`, `sd-IN`, `ur-IN`).
  - Remembers the chosen language in `localStorage`.
- **Listen aloud**: Shows **Listen** only for the 11 languages supported by Sarvam Text-to-Speech (Bulbul v3: `en-IN`, `bn-IN`, `gu-IN`, `hi-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, `te-IN`). For other languages, displays *"Audio not available for this language"*.
- **Share & remind**:
  - **Share on WhatsApp** opens a `wa.me` link prefilled with the card text.
  - **Add reminder** downloads an `.ics` calendar event (with a 1-day-before reminder) only when a real calendar date exists in the deadline.
- **My notices (device-only)**:
  - Save action cards directly in browser `localStorage` — stores only card fields, source language, saved date, and the full resolved deadline date (`YYYY-MM-DD`) so yearless dates never shift to a later year after passing. Never saves photos, pasted text, or audio.
  - Sorted by nearest deadline first with undated notices last, showing **X days left**, **Due today**, or **Date passed**.
  - Duplicate prevention and clear messages if browser storage is full or blocked.
  - Open any saved notice in the currently selected language with **Listen**, **Share**, and **Reminder** working.
  - **Mark as done** moves a notice into a **Done** section (with **Undo**), and **Delete** / **Delete all** use in-page confirmations.
- **Install on home screen (PWA)**:
  - Includes a web app manifest (`public/manifest.webmanifest`), `192×192` and `512×512` icons, and a minimal service worker (`public/sw.js`) that never caches `/api/` responses and uses network-first for app shell files so updates arrive immediately after deployment.
  - Shows an **Install app** button where supported (`beforeinstallprompt`) and short **Add to Home Screen** instructions on iPhone.
- **Large text**:
  - **Large text** toggle enlarges all text and remembers the preference in `localStorage`, with wrapping tuned for 360px-wide screens.
- **Original notice disclaimer**: Every card reminds users to *"Check important details against the original notice."*

## Project Structure

```text
api/
  extract-start.js   # Starts a Sarvam Document AI Extract job for a notice image
  extract-status.js  # Polls job status and returns the normalized action card
  extract-text.js    # Extracts a normalized English action card from pasted text via Sarvam chat
  translate.js       # Translates text via mayura:v1 (11 langs) or sarvam-translate:v1 (all 23 langs)
  speak.js           # Generates WAV audio via Sarvam Text-to-Speech (11 Bulbul v3 languages)
public/
  languages.js           # Shared UMD list of English + 22 scheduled Indian languages & model/TTS metadata
  index.html             # Single-page mobile-first frontend
  manifest.webmanifest   # Web app manifest for home-screen installation
  sw.js                  # Minimal service worker (never caches /api/, network-first for app shell)
  icon-192.png           # 192×192 home-screen icon
  icon-512.png           # 512×512 home-screen icon
package.json
```

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables (in `.env.local` for local dev or in your hosting platform):

   | Variable | Required | Description |
   | --- | --- | --- |
   | `SARVAM_API_KEY` | Yes | Your Sarvam AI API subscription key |
   | `SARVAM_TTS_MODEL` | Yes | Sarvam TTS model name used by `/api/speak` (e.g. `bulbul:v3` or `bulbul:v4-flash`) |
   | `SARVAM_CHAT_MODEL` | No | Chat model for `/api/extract-text` (defaults to `sarvam-105b`) |

3. Run locally with Vercel CLI:

   ```bash
   npx vercel dev
   ```

## Security

- Never commit `.env`, `.env.local`, or API keys (already excluded via `.gitignore`).
- All Sarvam API calls run server-side in `api/`.
