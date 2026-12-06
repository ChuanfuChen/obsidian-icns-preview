# Changelog

All notable changes to **ICNS Preview** are documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.3] — 2026-12-06

### Fixed

- **The in-view arrows were barely visible.** Obsidian's `clickable-icon` class pads the button, so the glyph was being squeezed into a hairline. The buttons are now a 32×32 hit area with an explicitly sized 20px icon at 2px stroke, `--text-muted` colour, and hover brightening; the disabled state is 50% instead of 35%.
- **Back stayed disabled when the icon opened in a new tab.** Icons opened from a table or a link often get a fresh tab, which has no history of its own. The plugin now remembers the last non-icon view you were looking at, so back returns to that note or Base from any icon tab.

## [1.0.2] — 2026-12-06

### Added

- **Back/forward arrows at the top-left of the icon pane.** Obsidian's native arrows live in the view header, which is a per-user setting and is unavailable when that header is hidden, so the plugin now draws its own pair:
  - with pane history, they run the built-in `app:go-back` / `app:go-forward` commands;
  - without history, back returns to the previous icon in the pane, then to whatever the pane showed before (note or Base);
  - forward walks the icon trail the other way.
- The pane's previous view (note, Base, anything else) is remembered on layout changes so "back" can restore it.

### Fixed

- Navigation no longer relies on the return value of `executeCommandById`, which reports success even when the command's `checkCallback` declines. That check would have swallowed every fallback and left the arrows looking dead.

## [1.0.1] — 2026-12-06

### Fixed

- **Back/forward arrows were missing in the tab header.** The view now declares itself navigable and reports its state change to Obsidian (`result.history = true`), so following a link into an icon records a history entry like any other tab.
- **Opening an `.icns` from a Bases (`.base`) table showed "file not found".** Obsidian's own `WorkspaceLeaf.openFile()` passes the path as `state.file`, while the view only read `state.filePath`. Both keys — plus `state.path` and a `TFile` value — are now accepted, and the resolved file is written back to `FileView.file`.
- All open actions (file explorer, Bases, links, context menu, commands) now go through one `leaf.openFile()` path instead of two different view-state shapes.
- A stale path now renders an inline "file not found: <path>" panel instead of leaving a blank or detached tab.

### Changed

- The global click fallback is limited to file-explorer rows and internal links; Bases and other plugins handle their own clicks and no longer fight the capture handler.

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
