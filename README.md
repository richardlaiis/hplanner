# Hate Planner

A lightweight, local-first personal time and context-aware notes desktop application for Linux, built for people who dislike tedious manual planning and filing.

Instead of organizing notes into folders and tags by hand, **Hate Planner** automatically matches the current timestamp against your weekly timetable and one-off schedule events (including a 10-minute pre-class and 15-minute post-class buffer) and links each note to the right context—or places it cleanly in an Uncategorized Inbox.

## Download & Install (Prebuilt Linux Packages)

Download the latest release from [**GitHub Releases**](https://github.com/richardlaiis/hplanner/releases):

- **Fedora / RHEL / openSUSE (`.rpm`)**:
  ```bash
  sudo dnf install -y "./Hate Planner-*.rpm"
  ```
- **Ubuntu / Debian / Pop!_OS / Linux Mint (`.deb`)**:
  ```bash
  sudo apt install -y "./Hate Planner_*.deb"
  ```
- **Universal Linux (`.AppImage`)**:
  ```bash
  chmod +x "Hate Planner_*.AppImage"
  ./"Hate Planner_*.AppImage"
  ```

> **Wayland / NVIDIA troubleshooting**: If you encounter a blank/white WebKitGTK window or DMABUF crash on Wayland + NVIDIA, launch with:
> ```bash
> WEBKIT_DISABLE_DMABUF_RENDERER=1 hate_planner
> ```
> If issues persist, try `WEBKIT_DISABLE_COMPOSITING_MODE=1 hate_planner`.

## Features

- **Today Workspace (Default Home)**
  - **Day Switcher**: Navigate across past, current, or future days (`‹ Prev`, date picker, `Next ›`, `Today`) to review both that day's schedule timeline and notes.
  - **Unified Schedule Timeline**: Merges recurring weekly courses and one-off events chronologically, highlights the currently active slot (`NOW`), and supports quick one-off event creation.
  - **Context-Aware Notes**: Automatically resolves the active or nearby schedule (`-10m / +15m` buffer, with one-off events prioritized over recurring templates), allows manual reassignment at any time, supports live keyword search, date + context filtering, debounced auto-save, and an XSS-safe Markdown preview toggle (`#` headings, bold/italic/strikethrough, inline & fenced code, nested lists, checklists, blockquotes).
  - **Standalone To-Do List**: Fast daily checklist for tasks independent of projects.
- **Weekly Timetable View**
  - Monday–Sunday, `08:00–22:00` CSS Grid layout.
  - Click any empty slot to add a recurring course; click an existing course to edit, delete, or browse all historical notes linked to that course.
- **Projects & Progress Charts**
  - Project management with color coding and deadline countdown badges (`Overdue`, `Due today`, `Xd left`).
  - **2-level nested checklists** (`Task -> Subtasks`) with parent/subtask completion syncing, editable `due_date`, and task `weight` (default `1`).
  - **Pure inline SVG analytics** (zero chart library dependencies): overall weighted completion ring chart, per-project progress bars, 14-day completed-tasks trend chart, and upcoming due tasks summary.
- **Local Backup & Keyboard Shortcuts**
  - Press `?` (or click `?` in the top bar) to view shortcuts, inspect your SQLite DB path, export/copy a full JSON backup, or restore from a JSON backup with validation and two-step confirmation.
  - **Dark / Light Mode** toggle in the top bar (`Alt+D`), persisted locally and synced with native form controls.

### In-App Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+N` / `Alt+N` | Quick-add a context-aware note (from any tab) |
| `Ctrl+K` / `/` | Focus the notes keyword search bar |
| `Alt+1` / `Alt+2` / `Alt+3` | Switch to Today / Timetable / Projects |
| `Alt+D` | Toggle Dark / Light mode |
| `?` | Open Shortcuts & Data Backup modal |
| `Esc` | Close active modal |

## Architecture & Tech Stack

- **Desktop Shell**: Tauri v2 (`src-tauri/` kept strictly minimal—plugin registration, permissions, and config only)
- **Frontend**: Vite + Vanilla TypeScript + CSS (no React, no Tailwind, no UI component frameworks)
- **Database**: Local SQLite via `tauri-plugin-sql` (`@tauri-apps/plugin-sql`) using plain parameterized SQL and strictly additive migrations (`schema_migrations`)
- **Pure Domain Core**: `src/core/` (`contextResolver.ts`, `projectAnalytics.ts`, `noteFilter.ts`, `markdown.ts`, `backupValidator.ts`) has zero Tauri/DOM imports and is unit-tested natively with Node's built-in `node:test`.

### Local Data Location

All SQLite data is stored locally in the standard Linux XDG app data directory:

```text
~/.local/share/com.hateplanner.app/hate_planner.db
```

## Build from Source

### 1. System Prerequisites (Linux)

- **Rust** (`rustc` + `cargo`)
- **Node.js** (v22.18+ / v24+ / v26+ for native `node --test` TypeScript support) & **pnpm**
- **WebKit2GTK 4.1 & GTK 3 development headers**:

```bash
# Fedora
sudo dnf install -y webkit2gtk4.1-devel gtk3-devel librsvg2-devel rpm-build

# Ubuntu / Debian
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev \
  build-essential libssl-dev patchelf xdg-utils

# Arch Linux
sudo pacman -S webkit2gtk-4.1 gtk3 librsvg base-devel openssl
```

### 2. Clone & Install Dependencies

```bash
git clone https://github.com/richardlaiis/hplanner.git
cd hplanner
pnpm install
```

### 3. Run in Development Mode

```bash
# Run unit tests (Node built-in test runner)
pnpm test

# Run TypeScript type check & Rust backend check
pnpm typecheck
cargo check --manifest-path src-tauri/Cargo.toml

# Launch the desktop app with HMR
pnpm tauri dev
```

*(Optional for Wayland dev mode: run `bash scripts/install-desktop-icon.sh` once so KDE Plasma / GNOME displays the custom icon in your dock during `pnpm tauri dev`.)*

### 4. Build Production Binaries & Packages

Cargo release builds are pre-configured for small binary size (`opt-level = "z"`, `lto = true`, `codegen-units = 1`, `strip = true`).

```bash
# Build all configured Linux bundles (requires dpkg, rpmbuild, and AppImage tools)
pnpm tauri build

# Or build only the package format for your distro:
pnpm tauri build --bundles rpm        # Fedora / RHEL / openSUSE
pnpm tauri build --bundles deb        # Ubuntu / Debian
pnpm tauri build --bundles appimage   # Universal Linux AppImage
pnpm tauri build --no-bundle          # Standalone release binary only
```

Output locations:
- Standalone binary: `src-tauri/target/release/hate_planner`
- Bundles: `src-tauri/target/release/bundle/{rpm,deb,appimage}/`

## Automated GitHub Releases

This repository includes [`.github/workflows/release.yml`](.github/workflows/release.yml), which automatically runs `pnpm test` and `pnpm typecheck`, compiles the Linux release on `ubuntu-22.04`, and publishes `.rpm`, `.deb`, and `.AppImage` assets to GitHub Releases whenever a `v*` tag is pushed.

To publish a new release:

1. Update `"version"` in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` (e.g., `0.1.0` → `0.1.1`).
2. Commit and push to `main`:
   ```bash
   git add -A
   git commit -m "Release v0.1.0"
   git push origin main
   ```
3. Create and push the version tag:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
4. Watch the **Actions** tab on GitHub; once the workflow finishes, the release with `.rpm`, `.deb`, and `.AppImage` downloads appears automatically under **Releases**.
