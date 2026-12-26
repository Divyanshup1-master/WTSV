<div align="center">

# WTSV — WhatsApp Archive Viewer (PWA)

**Blazing-fast, zero-Electron Progressive Web App for browsing massive WhatsApp archives at `120Hz` — with dual WhatsApp & Telegram dark themes, live Pinned/Starred docking, virtualized media lightbox & 37 keyboard shortcuts.**

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1016)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS%204-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PWA Offline](https://img.shields.io/badge/PWA-Offline%20Ready-21C063?style=for-the-badge)](#caching--performance)
[![MIT License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

**Companion Builder:** [WTSB — WhatsApp Vault Builder](https://github.com/Divyanshup1-master/WTSB)

</div>

---

## Highlights

- **1-Click Dual Themes:** Switch seamlessly between **WhatsApp Dark** *(default, with inline SVG doodle wallpaper)* and **Telegram Dark** *(remembers your last selection)*.
- **`120Hz` Infinite Scroll:** Virtualized chat & message timelines (`@tanstack/react-virtual`) with automatic top/bottom shard loading and scroll-anchor preservation across hundreds of thousands of messages.
- **Live Side-by-Side `Pinned` & `Starred` Dock:** Non-modal split panel right beside the live chat (never blurs or closes when jumping!) with proper **Sent = RIGHT / Received = LEFT** bubble alignment, real-app sort orders (**Pinned:** oldest `#1` top → newest bottom · **Starred:** newest top → oldest bottom), search, `Manual` filter, and 1-click `Unpin` / `Unstar`.
- **Virtualized Full-History Media Lightbox:** Smooth horizontal filmstrip across entire chat history, auto-fading chrome, photo zoom/pan (`+`/`-`/`0`/`Ctrl+Scroll`), video speed (`0.5×–2×`), PiP, Loop toggle, capture-phase **immediate `Space` play/pause** right after filmstrip switching, and single-active media playback enforcement (zero double-playing glitches).
- **37 Mechanical Keyboard Shortcuts (`?`):** Combines official **WhatsApp Web/Desktop** + **Telegram Desktop** + **Vault power keys**, complete with a searchable `Shortcuts` modal and dedicated tab inside Settings.
- **Official `.txt` & `.zip` Chat Exporter:** Export full chats or custom date ranges in authentic WhatsApp Android (12h/24h) / iOS formats — including real media `.zip` bundles.
- **Portable 2-File Per-Vault State:** Every star, pin, theme, wallpaper, and video-loop choice saves atomically into `<Vault Folder>/_extras/viewer_state/manual_overrides.json` (kept cleanly separate from `default_snapshot.json` and the raw database).

---

## How It Works

```mermaid
flowchart LR
    A["External Vault Folder (pwa_index/ + Media/ + _extras/)"] -->|"Local bridge (HTTP 206) / Folder Picker / Future Drive"| B["WTSV React PWA"]
    B --> C[("IndexedDB Cache (wa_archive_vault_v1)")]
    B --> D["120Hz Virtualized Chat Timeline + Smart Albums"]
    B --> E["Live Docked Pinned & Starred Panel"]
    B --> F["Virtualized Media Lightbox (Capture-Phase Keys)"]
    B --> G["Official .txt / .zip Exporter"]
    E & B -->|"Atomic write"| H["_extras/viewer_state/manual_overrides.json"]
```

---

## Feature Matrix

| Feature | Details |
| :--- | :--- |
| **Dual Themes & Wallpapers** | WhatsApp Dark (Doodle / Solid / AMOLED) ↔ Telegram Dark (Pattern / Midnight / AMOLED) with `Noto Color Emoji` (OFL 1.1) & curated animated emoji support (CC BY 4.0) with full offline fallback. |
| **Smart Media Albums** | Automatically groups 2+ consecutive captionless photos/videos (`<= 90s`) with `Save all`, while keeping voice notes, docs, stickers, GIFs, quoted, deleted, and View Once items separate. |
| **Complete Shared Media Drawer** | Separate `Photos`, `Videos`, `GIFs`, `Voice`, `Files`, `Links`, `Starred`, `Deleted`, and `Imports` tabs powered by dedicated media shards — plus `Multi` filter mode for mixed galleries. |
| **Single-Active Playback Guard** | Capture-phase global `'play'` enforcer guarantees only one `<video>` or `<audio>` plays at any moment across bubbles, drawers, and Lightbox. |
| **Quick Explore Views** | **Global Search & Deleted Vault**, **Call Logs** (with exact chat timestamp jump), **On This Day** memories across all years, and **Archive Stats** dashboard. |
| **Imported Chat Tracking** | `Hybrid` (phone + `.zip`) and `ZIP` sidebar badges, sub-filters, and editable batch marks (`Simple` vs `Named` modes) in Chat Info → `Imports`. |
| **Cloud Streaming Ready** | Scoped Service Worker (`public/sw.js`) persists Drive OAuth tokens in IndexedDB (`wa_sw_auth_v1`), passes through `HTTP 206` byte-range video scrubbing, and fixes `.opus` MIME types. |

---

## Keyboard Shortcuts Preview

Press **`?`** or **`Ctrl + /`** anywhere in the app (or open **Settings → `Shortcuts`**) for the full searchable cheat sheet with `WA`, `TG`, `WA+TG`, and `Vault` origin badges.

| Action | Shortcut |
| :--- | :--- |
| Search in current chat / Global search | `Ctrl+F` / `Ctrl+K` (or `Alt+K`) |
| Filter chat list (zero lone-slash leak) | `/` |
| Next / Previous chat · Folders `1–6` | `Alt+↓`/`↑` or `[`/`]` · `1–6` / `Alt+1–6` |
| Toggle live Starred / Pinned dock | `S` / `P` |
| Layered Back / Close (blur → panel → modal → chat) | `Esc` |
| Lightbox Play/Pause · Seek · Loop · Speed · Zoom | `Space`/`K` · `J`/`L` · `R` · `S` · `+`/`-`/`0` |
| Switch WA Dark ↔ TG Dark · Wallpaper · Settings | `T` · `W` · `Ctrl+,` |

---

## Project Scale & Tech Stack

| Metric / Layer | Details |
| :--- | :--- |
| **Source Codebase** | **29 source files** · **~12,286 lines** (TypeScript, TSX, CSS) |
| **Frontend** | React, TypeScript 5, Vite 6, Tailwind CSS |
| **Virtualization & Icons** | `@tanstack/react-virtual`, `lucide-react` |
| **Offline Storage** | Dexie (IndexedDB `wa_archive_vault_v1`), scoped Service Worker |
| **Local Dev/Preview Bridge** | Custom Vite middleware serving `/local-index/*`, `/local-media/*` (`HTTP 206` range scrubbing), atomic `/local-viewer-state`, and `/local-export-zip` |
| **Deployment** | GitHub Pages workflow included (`.github/workflows/pages.yml`) |

---

## Quick Start

### Prerequisites
- **Node.js 20+**
- A compiled `pwa_index/` folder generated by **[WTSB](https://github.com/Divyanshup1-master/WTSB)**

### Run Locally (Windows — 1 Click)
1. Double-click **`Start_Viewer.bat`** (auto-installs `node_modules/`, builds `dist/`, and opens `http://localhost:4174/`).
2. Either copy `personal_data/config.example.json` → `personal_data/config.json` (gitignored) **or** click the **Folder** icon inside the app and select:
   - Your **entire Vault folder** *(enables full local photo/video/voice playback + portable `_extras/viewer_state/`)*, **or**
   - Just the **`pwa_index/`** folder *(chats, search & thumbnails)*.

### Manual Build / Preview
```bash
npm install
npm run build
npm run preview -- --port 4174 --host
```

---

## Caching & Performance

- **SHA-256 Keyed IndexedDB (`wa_archive_vault_v1`):** Caches catalog, message/media/search shards, call logs, stats summary, `thumb_index.json`, and WebP thumbnail packs — unchanged data opens instantaneously offline while updated shards refresh cleanly.
- **Lazy On-Demand Thumbnails:** Uses `thumb_index.json` so visible photos and videos fetch only their exact thumbnail pack instead of preloading everything upfront.

---

## Privacy & Security

- **Zero-Leak Repo:** `.gitignore` blocks `node_modules/`, `dist/`, `*.tsbuildinfo`, and `personal_data/*` (except `config.example.json`). Deleting `personal_data/` leaves 100% clean public code.
- **No Cloud Required:** Runs completely offline against local disk or browser folder picker.

---

## License

Released under the [MIT License](LICENSE). Generate your encrypted-backup archive with **[WTSB](https://github.com/Divyanshup1-master/WTSB)**.
