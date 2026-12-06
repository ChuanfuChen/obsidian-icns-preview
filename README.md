# ICNS Preview

![icns-preview-cover](icns-preview-cover.png)

**Preview Apple `.icns` icon files directly inside Obsidian** — in a tab, in a modal, or inline in a note.

[![Release](https://img.shields.io/github/v/release/ChuanfuChen/obsidian-icns-preview?display_name=tag)](https://github.com/ChuanfuChen/obsidian-icns-preview/releases)
[![License](https://img.shields.io/github/license/ChuanfuChen/obsidian-icns-preview)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5.0%2B-7C3AED)](https://obsidian.md)

English | [简体中文](README.zh-CN.md) · [☕ Sponsor](#sponsor)

---

## Features

| Feature | Description |
| --- | --- |
| **Tab view** | `.icns` files open in a real Obsidian tab. Splits, stacked tabs, drag-to-new-window and session restore all work. |
| **Built-in back/forward** | A pair of arrows sits at the top-left of the icon pane. They use Obsidian's own navigation when the tab has history, and fall back to an internal trail of the icons you viewed, plus the note or base you came from. |
| **Modal preview** | Open an icon in a modal without leaving your current note. |
| **Inline rendering** | Embed an icon in any note with an `icns` code block, optionally with a fixed width. |
| **Context menu** | Right-click any `.icns` file in the file explorer for "Preview in popup" / "Open in new tab". |
| **Commands** | Two commands, both enabled only when an `.icns` file is active. Assignable to hotkeys. |
| **Sharpest representation** | An `.icns` file usually carries 16 px → 1024 px variants. The plugin picks the highest-resolution one it can decode. |
| **Bilingual UI** | Menu items, commands and error messages follow your Obsidian interface language (English / 简体中文). |
| **No dependencies** | Pure CommonJS, no build step, no network access, no third-party libraries. |

## Why this plugin

macOS application icons are `.icns` files: a small container that bundles the same artwork at many sizes. Obsidian treats `.icns` as an unsupported attachment, so clicking one does nothing useful and you cannot see what is inside without leaving the app.

ICNS Preview reads the container in JavaScript, extracts the embedded PNG representations and renders the best one as a normal image. That makes it handy when you are:

- documenting a macOS/iOS app in a vault and want the real icon on the page;
- maintaining icon assets and comparing variants;
- writing notes about UI design, packaging or App Store submission.

Because parsing is pure JavaScript, the plugin also works on Windows and Linux — you do not need a Mac to look inside an `.icns` file.

## Installation

### From the community plugin browser

Once the plugin is listed: **Settings → Community plugins → Browse → search "ICNS Preview" → Install → Enable**.

### Via BRAT (before/without the official listing)

1. Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat).
2. **BRAT → Add Beta plugin** → `ChuanfuChen/obsidian-icns-preview`.
3. Enable **ICNS Preview** in **Settings → Community plugins**.

### Manual installation

1. Download `manifest.json`, `main.js`, `styles.css` and `versions.json` from the [latest release](https://github.com/ChuanfuChen/obsidian-icns-preview/releases/latest).
2. Put all four files in `<your-vault>/.obsidian/plugins/icns-preview/`.
3. Restart Obsidian (or run **Reload app without saving** from the command palette).
4. Enable **ICNS Preview** in **Settings → Community plugins**.

The folder name must match the plugin `id` (`icns-preview`) — Obsidian looks the plugin up by directory name.

## Usage

### Click an icon

Click any `.icns` file in the file explorer (or a link to it inside a note) and it opens in a tab. Middle-click / `Ctrl`/`Cmd`-click opens it in a new tab.

### Inline in a note

Point the `icns` code block at a vault-relative path:

````markdown
```icns
Assets/AppIcon.icns
```
````

Add a width in pixels after a pipe to keep the icon at a fixed size:

````markdown
```icns
Assets/AppIcon.icns|128
```
````

Click the rendered icon to open it in a tab.

> The path is resolved with `vault.getAbstractFileByPath`, so it must be relative to the vault root and use `/` as separator. A wrong path silently renders nothing.

### Commands

| Command | Enabled when | What it does |
| --- | --- | --- |
| *Preview ICNS in popup* / 弹窗预览选中的 ICNS 文件 | active file is `.icns` | Opens the icon in a modal |
| *Open ICNS in a tab* / 在标签页打开选中的 ICNS 文件 | active file is `.icns` | Opens the icon in a tab |

Command labels are localised at runtime, so they appear in the language of your Obsidian interface.

### Context menu

Right-click a `.icns` file in the file explorer:

- **Preview ICNS in popup**
- **Open ICNS in new tab**

## Which resolution is shown

An `.icns` file is a sequence of representations tagged with a four-character OSType (`ic07`, `ic08`, `ic09`, `ic10`, `ic13`, `ic14`, …). The plugin:

1. walks the table of contents, skipping non-image entries (`TOC `, `icnV`, `info`, `name`);
2. keeps only payloads that start with the PNG signature;
3. reads the `IHDR` width and height of each candidate and keeps the largest;
4. falls back to the OSType priority table when two candidates have the same pixel count.

So a modern icon shows its 1024 × 1024 artwork scaled down to fit the pane, not a blurry 16 × 16 slice.

## Limitations

- **PNG payloads only.** Very old icons (pre-OS X 10.7 style) that store only JPEG 2000 or raw ARGB/RLE data fail with a clear error message. There is no lossy conversion, so nothing is silently mis-rendered.
- **Read-only.** The plugin displays icons; it cannot extract, convert or edit them. Use `iconutil` or Preview.app on macOS for that.
- **Desktop only** (`isDesktopOnly: true` in the manifest).
- Icons are read fully into memory. That is fine for real-world `.icns` files (typically well under 1 MB), but a multi-hundred-megabyte file would be slow.

## Compatibility

| Item | Requirement |
| --- | --- |
| Obsidian | 1.5.0 or newer |
| Platform | Windows, macOS, Linux (desktop app) |
| Files | `.icns` with at least one PNG representation |

## How it works

The container format is simple:

```
magic "icns" (4 bytes) | total file size (uint32, big-endian) | entries...
entry: OSType (4 bytes) | entry length incl. header (uint32) | payload
```

The plugin does not write files or touch the OS. It slices the PNG payload out of the container, base64-encodes it and hands the result to an `<img>` element as a `data:` URL. That is also why tab restore works: only the file path is stored in the view state, and the icon is re-parsed when the tab is reopened.

## Development

No toolchain required — `main.js` is plain CommonJS that Obsidian loads as-is.

```bash
git clone https://github.com/ChuanfuChen/obsidian-icns-preview.git
```

To test locally, copy `main.js`, `manifest.json`, `styles.css` and `versions.json` into `<vault>/.obsidian/plugins/icns-preview/`, then reload the app (`Ctrl`/`Cmd` + `R`) or use the [Hot Reload](https://github.com/pjeby/hot-reload) plugin.

Release checklist:

1. Bump `version` in `manifest.json`.
2. Add the matching `"<version>": "<minAppVersion>"` entry to `versions.json`.
3. Commit and push.
4. Create a GitHub release whose tag **exactly** equals the version (no `v` prefix), and attach `main.js`, `manifest.json` and `styles.css` as assets. `versions.json` stays in the repository — it is not a release asset.

The release tag must match `manifest.json` exactly — Obsidian and BRAT compare them as strings.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Nothing happens on click | The plugin is not enabled, or the file is not really `.icns` (check the extension). |
| "only contains JPEG 2000 or raw ARGB" | The icon has no PNG representation; re-export it with `iconutil` on macOS. |
| Code block renders nothing | Path is wrong or not vault-relative. Paths are case-sensitive on Linux and in Obsidian's index. |
| Icon looks small/blurry | The file itself only contains small representations. |
| Tab shows a blank pane after moving the vault | Stored path no longer exists; reopen the file from the file explorer. |
| No back/forward arrows at the top-left of the pane | You are on a build older than 1.0.2 — the arrows are drawn by the plugin itself from 1.0.2 on. If they are greyed out, that tab has nothing to go back to yet. |

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

<a id="sponsor"></a>

## Sponsor

This plugin is free, MIT-licensed and free of telemetry. Sponsorship is optional and unlocks nothing — it just buys me coffee.

**Alipay / WeChat Pay (China)**

| Alipay 支付宝 | WeChat Pay 微信支付 |
| :---: | :---: |
| <img src="assets/sponsor/alipay.png" width="220" alt="Alipay QR code"> | <img src="assets/sponsor/wechat.png" width="220" alt="WeChat Pay QR code"> |

Scan with the matching app. On a desktop, just point your phone at the screen.

**Bank transfer (overseas, USD / EUR)**

| | |
| --- | --- |
| Account name | `CHEN CHUANFU` |
| Bank | `Bank of China, Dalian Branch` |
| Bank address | `9 Zhongshan Square, Zhongshan District, Dalian, Liaoning, China` |
| SWIFT / BIC | `BKCHCNBJ81A` |
| Account number | ends in `1234` — open an issue or email me for the full number |
| Reference | `Obsidian plugin` |

Every amount is appreciated, none is expected. Thanks for using the plugin.

## License

[MIT](LICENSE) © 2026 ChuanfuChen

## Acknowledgements

Thanks to the Obsidian team for the plugin API, and to everyone who reported issues against earlier icon-preview experiments. The parser was written against Apple's published icon-container layout and verified against files produced by `iconutil` and `sips`.
