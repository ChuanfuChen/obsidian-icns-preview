# Changelog

All notable changes to **ICNS Preview** are documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-01

First public release.

### Added

- `.icns` preview in a dedicated Obsidian tab view, with support for splits, new windows and session restore.
- Modal preview from the file explorer context menu and from the command palette.
- Inline rendering via an `icns` code block, with an optional pixel width (`Assets/AppIcon.icns|128`).
- Two context-aware commands that only appear for `.icns` files.
- Automatic selection of the highest-resolution PNG representation inside the container, with the OSType table as a tie-breaker.
- Localised UI (English / Simplified Chinese) following the Obsidian interface language.

### Changed

- Styling moved out of `main.js` into `styles.css`, using Obsidian theme variables (`--size-4-4`, `--text-error`, …) so themes and CSS snippets can override it.
- Paths supplied in an `icns` code block are normalised with `normalizePath()` before lookup.
- Parser now validates the container header, entry lengths and buffer bounds, so truncated or malformed files fail with a readable message instead of hanging or throwing a raw `RangeError`.
- Base64 conversion processes the buffer in chunks, avoiding call-stack overflow on large 1024 px representations.

### Known limitations

- Icons that only carry JPEG 2000 or raw ARGB data are reported as unsupported.
- Display only: no export or conversion.
