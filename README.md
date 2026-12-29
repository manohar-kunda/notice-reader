# Notice Reader

A mobile-first web app powered by Sarvam AI that turns uploaded notice photos or pasted notice text into a clear, translatable action card with audio playback, WhatsApp sharing, and calendar reminders.

## Features

- **Photo upload & extraction**: Upload or photograph a JPG/PNG notice (compressed in-browser to under 3 MB) and extract structured details with Sarvam Document AI Extract.
- **Paste text extraction**: Paste a notice, bill message, bank alert, or letter (up to 4,000 characters) to generate the same action card using a Sarvam chat model (`sarvam-105b` by default).
- **Mobile-first action card**: Shows **What is this**, **What you must do**, **Deadline**, **Amount**, and **Carry these**, displaying **"Not mentioned"** for missing fields.
- **Official-number verification banner**: If a notice asks for an OTP, PIN, password, or payment via a link/QR code, displays a red banner advising: *"Check with the sender through an official number before paying or sharing anything."*
- **Multilingual translation**: Switch between **English** (`en-IN`), **Hindi** (`hi-IN`), and **Telugu** (`te-IN`) using `/api/translate` (automatically chunked to respect its 500-character limit).
- **Listen aloud**: Reads the full card in the selected language using `/api/speak`.
- **Share & remind**:
  - **Share on WhatsApp** opens a `wa.me` link prefilled with the card text.
  - **Add reminder** downloads an `.ics` calendar event (with a 1-day-before reminder) only when a real calendar date exists in the deadline.
- **Original notice disclaimer**: Every card reminds users to *"Check important details against the original notice."*

## Project Structure

```text
api/
  extract-start.js   # Starts a Sarvam Document AI Extract job for a notice image
  extract-status.js  # Polls job status and returns the normalized action card
  extract-text.js    # Extracts a normalized action card from pasted text via Sarvam chat
  translate.js       # Translates text (max 500 chars) via Sarvam Mayura v1
  speak.js           # Generates WAV audio via Sarvam Text-to-Speech
public/
  index.html         # Single-page mobile-first frontend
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
   | `SARVAM_TTS_MODEL` | Yes | Sarvam TTS model name used by `/api/speak` |
   | `SARVAM_CHAT_MODEL` | No | Chat model for `/api/extract-text` (defaults to `sarvam-105b`) |

3. Run locally with Vercel CLI:

   ```bash
   npx vercel dev
   ```

## Security

- Never commit `.env`, `.env.local`, or API keys (already excluded via `.gitignore`).
- All Sarvam API calls run server-side in `api/`.
