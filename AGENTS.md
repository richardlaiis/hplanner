# Project Rules: Personal Time & Context-Aware Notes App

## Core Constraints

- Target OS: Linux Desktop (Wayland / X11 compatible).
- Stack: Tauri v2 + Vite + Vanilla TypeScript + CSS (NO React, NO Tailwind, NO heavy UI libraries).
- Package Manager: pnpm.
- Database: Local SQLite via `tauri-plugin-sql` (store DB in standard XDG app data directory).
- Minimal Rust Policy: I do NOT write Rust. Keep `src-tauri/` strictly minimal (only plugin registration, permissions, and config). All business logic, time-matching, and SQL queries must live in TypeScript (`src/`).

## Disk Space & Performance Rules

- Keep dependencies minimal. Do NOT add new npm or Cargo packages without explaining why and getting approval first.
- In `src-tauri/Cargo.toml`, always include:
  - `[profile.dev] debug = 0` (to keep `target/` small during development)
  - `[profile.release] opt-level = "z"`, `lto = true`, `codegen-units = 1`, `strip = true`

## Architecture & Code Conventions

- Language: English.
- Keep the time-matching logic (`resolveCurrentContext`) as a pure, isolated TypeScript module so it can be unit-tested independently of Tauri/SQLite.
- Write plain SQL queries (no ORM).
- Never modify existing SQLite table columns destructively; use additive migrations.
