# Folio — E-Ink Reader

A calm, paper-like reading and note-taking app built with Vite + React + TypeScript. It reads real PDFs and text documents, supports highlights, bookmarks and margin notes, and ships with five switchable E-Ink themes.

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (by default `http://localhost:5173`). To create a production build:

```bash
npm run build
npm run preview
```

## What it does

- **Library** — import PDF, TXT or Markdown files with the button or by dragging files onto the window. Four built-in sample documents are included so there is something to read immediately. Pin, archive, search, sort and filter your shelf.
- **Document reader** — real PDF rendering with pdf.js (page navigation, zoom, fit width, single-page or continuous scroll) and reflowable text documents with adjustable typeface, size and line spacing.
- **Search** — full-text search across text documents and extracted PDF text, with results that jump straight to a page.
- **Contents / outline** — chapter list for text documents (Markdown-style `##` headings) and PDF outlines when available.
- **Bookmarks** — save pages with `B`, revisit them from the sidebar or the Bookmarks view.
- **Annotations** — a highlighter tool with four colours (drag over a page) and a note tool that drops a pin onto a page. Highlights and pins are saved per page.
- **Notes** — a dedicated Notes workspace with a Markdown-friendly editor and live preview, tags, pinning and links back to the page a note was created on. Each note can use one of seven bundled typefaces — a clean book serif plus six handwriting styles (Caveat, Patrick Hand, Kalam, Indie Flower, Architects Daughter and Reenie Beanie). The chosen font applies in the editor, the preview and margin notes, and works offline.
- **Themes** — Paper, Sepia, Newsprint, Slate green and Night ink, plus typography and page-width controls.
- **Progress** — reading position, page count and progress are remembered for every document.

Everything is stored locally: metadata, notes and settings in `localStorage`, imported files in IndexedDB. Nothing is uploaded.

## Google Drive setup

Folio can import files from a folder in your Google Drive using the official Google Picker. It reads files only — nothing is written back to Drive. Setup is a one-time process:

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project (or pick an existing one).
2. Enable **Google Drive API** and **Google Picker API** for that project (*APIs & Services → Library*).
3. Configure the **OAuth consent screen**: choose Internal (or External with yourself added as a test user), and add the `https://www.googleapis.com/auth/drive.readonly` scope.
4. Create credentials (*APIs & Services → Credentials*):
   - **OAuth client ID** → Web application. Add `http://localhost:5173` and `http://localhost:5174` under *Authorized JavaScript origins* (add your deployment origin too if hosted).
   - **API key**. Restrict it to your origins and to the **Google Picker API** to keep it safe.
5. Copy `.env.example` to `.env` and fill in:
   ```env
   VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   VITE_GOOGLE_API_KEY=AIza...
   VITE_GOOGLE_APP_ID=123456789012   # optional: Cloud project number
   ```
6. Restart `npm run dev` so Vite picks up the new variables, then open **Google Drive** in the sidebar and choose a folder.

**Note:** the client ID and API key are bundled into the front-end build, so restrict the key to your own origins in Google Cloud Console. The OAuth token only lives in memory for the current page session. Without credentials the Drive page explains what is missing; the rest of the app works normally.

Supported in a Drive folder: PDF files, `.txt` / `.md` files, and Google Docs (exported as plain text). Already-imported files are marked **In library** so you don't import them twice.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `←` / `→`, `↑` / `↓`, `PageUp` / `PageDown` | Previous / next page |
| `B` | Bookmark the current page |
| `N` | Add a note to the current page |
| `H` | Toggle the highlight tool |
| `F` | Fit page to width |
| `Esc` | Close panels, cancel a tool, or leave the reader |
