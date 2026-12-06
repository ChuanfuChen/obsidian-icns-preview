"use strict";

const { Plugin, FileView, Modal, TFile, normalizePath, setIcon } = require("obsidian");

const VIEW_TYPE_ICNS = "icns-preview-view";

/**
 * OSType values used inside an .icns container -> relative preference.
 * Only used as a tie-breaker when two representations have the same pixel size.
 */
const ICNS_TYPE_PRIORITY = {
	ic10: 9, // 1024x1024
	ic09: 8, // 512x512
	ic08: 7, // 256x256
	ic14: 6, // 512x512@2x
	ic13: 5, // 256x256@2x
	ic07: 4, // 128x128
	icp6: 3, // 64x64
	icp5: 2, // 32x32
	icp4: 1, // 16x16
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/* -------------------------------------------------------------------------- */
/* Localisation                                                                */
/* -------------------------------------------------------------------------- */

function isChineseUI() {
	try {
		const lang = window.localStorage.getItem("language");
		return typeof lang === "string" && lang.toLowerCase().startsWith("zh");
	} catch (e) {
		return false;
	}
}

/** Returns `zh` when Obsidian's interface language is Chinese, otherwise `en`. */
function t(zh, en) {
	return isChineseUI() ? zh : en;
}

/* -------------------------------------------------------------------------- */
/* ICNS parsing                                                                */
/* -------------------------------------------------------------------------- */

function readFourCC(bytes, offset) {
	return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function isPng(bytes) {
	if (bytes.length < 8) return false;
	for (let i = 0; i < PNG_SIGNATURE.length; i++) {
		if (bytes[i] !== PNG_SIGNATURE[i]) return false;
	}
	return true;
}

/** Reads width * height out of a PNG IHDR chunk. Returns 0 when it cannot be read. */
function pngPixelArea(bytes) {
	if (bytes.length < 24) return 0;
	try {
		const ihdr = new DataView(bytes.buffer, bytes.byteOffset + 16, 8);
		return ihdr.getUint32(0, false) * ihdr.getUint32(4, false);
	} catch (e) {
		return 0;
	}
}

/** Converts raw bytes to a base64 data URL in chunks (avoids call stack overflow on large icons). */
function bytesToDataUrl(bytes) {
	let binary = "";
	const chunkSize = 0x8000;
	for (let i = 0; i < bytes.length; i += chunkSize) {
		binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
	}
	return "data:image/png;base64," + btoa(binary);
}

/**
 * Parses an .icns container and returns a data URL for its sharpest PNG representation.
 *
 * Layout: "icns" (4 bytes) + total file size (uint32) + a sequence of
 * OSType (4 bytes) + entry length (uint32) + payload.
 */
function parseICNS(buffer) {
	const bytes = new Uint8Array(buffer);

	if (bytes.length < 8) {
		throw new Error(t("文件太小，不是合法的 icns 文件", "File is too small to be a valid ICNS file"));
	}
	if (readFourCC(bytes, 0) !== "icns") {
		throw new Error(t("不是合法的 icns 文件（缺少 icns 文件头）", "Not a valid ICNS file (missing 'icns' header)"));
	}

	// The declared size may be larger than the actual buffer in malformed files.
	const view = new DataView(buffer);
	const totalFileSize = view.getUint32(4, false);
	const end = Math.min(totalFileSize, bytes.length);

	if (end <= 8) {
		throw new Error(t("icns 文件中没有图标资源", "ICNS file contains no icon resources"));
	}

	const entries = [];
	let ptr = 8;
	while (ptr + 8 <= end) {
		const osType = readFourCC(bytes, ptr);
		const entrySize = view.getUint32(ptr + 4, false);
		// Guard against corrupt lengths that would loop forever or read out of bounds.
		if (entrySize < 8 || ptr + entrySize > end) break;
		entries.push({ osType, bytes: bytes.subarray(ptr + 8, ptr + entrySize) });
		ptr += entrySize;
	}

	if (entries.length === 0) {
		throw new Error(t("icns 文件中没有图标资源", "ICNS file contains no icon resources"));
	}

	const pngEntries = entries.filter((entry) => isPng(entry.bytes));
	if (pngEntries.length === 0) {
		throw new Error(
			t(
				"该 icns 只包含 JPEG 2000 或原始 ARGB 子资源，暂不支持",
				"This ICNS file only contains JPEG 2000 or raw ARGB data, which is not supported yet"
			)
		);
	}

	// Prefer the largest embedded image; break ties with the OSType table.
	let best = pngEntries[0];
	let bestArea = pngPixelArea(best.bytes);
	let bestPriority = ICNS_TYPE_PRIORITY[best.osType] || 0;

	for (const entry of pngEntries) {
		const area = pngPixelArea(entry.bytes);
		const priority = ICNS_TYPE_PRIORITY[entry.osType] || 0;
		if (area > bestArea || (area === bestArea && priority > bestPriority)) {
			best = entry;
			bestArea = area;
			bestPriority = priority;
		}
	}

	return bytesToDataUrl(best.bytes);
}

/** Builds an icon element; styling lives in styles.css so themes and snippets can override it. */
function createIconElement(parent, src, alt, cls) {
	return parent.createEl("img", {
		cls,
		attr: { src, alt },
	});
}

/* -------------------------------------------------------------------------- */
/* Views                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `.icns` icons are opened through several routes, and they do not all use the
 * same view-state shape:
 *
 *   - `WorkspaceLeaf.openFile()` (file explorer, Bases tables, internal links,
 *     back/forward history) sends `{ file: "path/to/icon.icns" }`;
 *   - other plugins calling `setViewState()` may send their own key;
 *   - older releases of this plugin stored `{ filePath: "..." }`.
 *
 * Reading only `filePath` silently produced an empty tab ("file not found").
 */
function readStatePath(state) {
	if (!state) return null;
	const candidates = [state.file, state.filePath, state.path];
	for (const value of candidates) {
		if (value instanceof TFile) return value.path;
		if (typeof value === "string" && value.trim()) return value;
	}
	return null;
}

class IcnsTabView extends FileView {
	constructor(leaf, plugin) {
		super(leaf);
		// Shows the back/forward arrows in the tab header and lets Obsidian record
		// navigation history when the user follows a link into this view.
		this.navigation = true;
		// We render our own "not found" panel instead of letting Obsidian tear the
		// leaf down when a stale path cannot be resolved.
		this.allowNoFile = true;
		this.plugin = plugin;
		this.targetFile = null;
		this.missingPath = null;

		// Own navigation trail, used when Obsidian's leaf history has nothing to
		// offer (a tab that was created directly on an icon starts with no history).
		this.trail = [];
		this.trailIndex = -1;
		this.trailLock = false;

		this.navBarEl = null;
		this.backButtonEl = null;
		this.forwardButtonEl = null;
	}

	getViewType() {
		return VIEW_TYPE_ICNS;
	}

	getDisplayText() {
		return this.targetFile ? this.targetFile.name : "ICNS";
	}

	getIcon() {
		return "image";
	}

	getState() {
		return { file: this.targetFile ? this.targetFile.path : undefined };
	}

	async setState(state, result) {
		const rawPath = readStatePath(state);
		const path = rawPath ? normalizePath(rawPath) : null;
		const resolved = path ? this.app.vault.getFileByPath(path) : null;

		// Hand the canonical `file` key back to FileView so its own bookkeeping
		// (this.file, display text, history entries) stays correct.
		const nextState = Object.assign({}, state, { file: resolved ? resolved.path : undefined });

		// Record the change in the leaf's navigation history, which is what makes
		// the back/forward arrows active.
		if (result) result.history = true;

		await super.setState(nextState, result);

		this.targetFile = this.file instanceof TFile ? this.file : resolved;
		this.missingPath = this.targetFile ? null : path || rawPath;
		this.rememberInTrail(this.targetFile);
		this.render();
	}

	/** Appends the icon to the in-view trail so back/forward always has something to do. */
	rememberInTrail(file) {
		if (!file || this.trailLock) return;
		if (this.trail[this.trailIndex] === file.path) return;
		this.trail = this.trail.slice(0, this.trailIndex + 1);
		this.trail.push(file.path);
		if (this.trail.length > 50) this.trail.shift();
		this.trailIndex = this.trail.length - 1;
	}

	async openTrail(index) {
		const path = this.trail[index];
		const file = path ? this.app.vault.getFileByPath(path) : null;
		if (!file) return false;
		this.trailIndex = index;
		this.trailLock = true;
		try {
			await this.leaf.openFile(file);
			return true;
		} catch (e) {
			return false;
		} finally {
			this.trailLock = false;
		}
	}

	/** Falls back to whatever the pane showed before the icon was opened. */
	previousViewState() {
		const store = this.plugin && this.plugin.lastViews;
		const own = store && this.leaf ? store.get(this.leaf) : null;
		if (own && own.type && own.type !== VIEW_TYPE_ICNS) return own;
		const last = this.plugin && this.plugin.lastViewState;
		if (last && last.type && last.type !== VIEW_TYPE_ICNS && last.type !== "empty") return last;
		return null;
	}

	async restorePreviousView() {
		const state = this.previousViewState();
		if (!state) return false;
		try {
			await this.leaf.setViewState(state);
			return true;
		} catch (e) {
			return false;
		}
	}

	/** Returns Obsidian's own history for this leaf, or null when it cannot be read. */
	readNativeHistory() {
		try {
			const history = this.leaf && this.leaf.history;
			if (!history) return null;
			return {
				back: !!(history.backHistory && history.backHistory.length),
				forward: !!(history.forwardHistory && history.forwardHistory.length),
			};
		} catch (e) {
			return null;
		}
	}

	hasPreviousView() {
		return !!this.previousViewState();
	}

	navAvailability() {
		const native = this.readNativeHistory();
		// Unknown internals: keep both buttons clickable rather than guessing wrong.
		if (!native) return { back: true, forward: true };
		return {
			back: native.back || this.trailIndex > 0 || this.hasPreviousView(),
			forward: native.forward || this.trailIndex < this.trail.length - 1,
		};
	}

	runCommand(commandId) {
		try {
			// executeCommandById reports true even when the command's checkCallback
			// declines, so its return value must not be used as "did it work".
			this.app.commands.executeCommandById(commandId);
		} catch (e) {
			console.error("ICNS Preview: navigation command failed", e);
		}
		window.setTimeout(() => this.updateNavButtons(), 0);
	}

	async navigate(direction) {
		const available = this.navAvailability();
		if (direction === "back" ? !available.back : !available.forward) return;

		const native = this.readNativeHistory();
		const commandId = direction === "back" ? "app:go-back" : "app:go-forward";

		// 1. Let Obsidian handle it when the pane really has history.
		if (native && (direction === "back" ? native.back : native.forward)) {
			this.runCommand(commandId);
			return;
		}

		// 2. Our own trail of icons viewed in this pane.
		if (direction === "back") {
			if (this.trailIndex > 0 && (await this.openTrail(this.trailIndex - 1))) return;
			// 3. Whatever the pane showed before the icon.
			if (await this.restorePreviousView()) return;
		} else if (this.trailIndex < this.trail.length - 1) {
			await this.openTrail(this.trailIndex + 1);
			return;
		}

		// 4. Internals unreadable (future API change): defer to the built-in command.
		if (!native) this.runCommand(commandId);
	}

	setButtonEnabled(button, enabled) {
		if (!button) return;
		button.disabled = !enabled;
		button.setAttribute("aria-disabled", String(!enabled));
	}

	updateNavButtons() {
		if (!this.navBarEl || !this.navBarEl.isConnected) return;
		const available = this.navAvailability();
		this.setButtonEnabled(this.backButtonEl, available.back);
		this.setButtonEnabled(this.forwardButtonEl, available.forward);
	}

	buildNavBar(container) {
		const bar = container.createDiv({ cls: "icns-preview-navbar" });

		const makeButton = (icon, label, direction) => {
			const button = bar.createEl("button", {
				cls: "clickable-icon icns-preview-nav",
				attr: { type: "button", "aria-label": label },
			});
			setIcon(button, icon);
			button.addEventListener("click", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				this.navigate(direction);
			});
			return button;
		};

		this.backButtonEl = makeButton("chevron-left", t("后退", "Go back"), "back");
		this.forwardButtonEl = makeButton("chevron-right", t("前进", "Go forward"), "forward");
		this.navBarEl = bar;
	}

	async onOpen() {
		// Keep the buttons in sync when the pane's history changes.
		try {
			this.registerEvent(this.leaf.on("history-change", () => this.updateNavButtons()));
		} catch (e) {
			// Leaf events are not part of the public API; ignore if unavailable.
		}
	}

	async onUnloadFile() {
		this.targetFile = null;
		this.navBarEl = null;
		this.backButtonEl = null;
		this.forwardButtonEl = null;
		this.containerEl.empty();
	}

	async render() {
		const container = this.containerEl;
		container.empty();
		container.addClass("icns-preview-container");

		this.buildNavBar(container);
		const stage = container.createDiv({ cls: "icns-preview-stage" });

		if (!this.targetFile) {
			stage.createEl("div", {
				cls: "icns-preview-error",
				text: this.missingPath
					? t("❌ 找不到文件：" + this.missingPath, "❌ File not found: " + this.missingPath)
					: t("❌ 找不到文件", "❌ File not found"),
			});
			this.updateNavButtons();
			return;
		}

		try {
			const buffer = await this.app.vault.readBinary(this.targetFile);
			createIconElement(stage, parseICNS(buffer), this.targetFile.name, "icns-preview-image");
		} catch (err) {
			stage.createEl("div", {
				cls: "icns-preview-error",
				text: t("❌ ICNS 解析失败：", "❌ Failed to parse ICNS: ") + (err && err.message ? err.message : err),
			});
		}

		this.updateNavButtons();
	}
}

class IcnsPreviewModal extends Modal {
	constructor(app, file) {
		super(app);
		this.file = file;
	}

	async onOpen() {
		this.titleEl.setText(this.file.name);
		this.contentEl.addClass("icns-preview-modal-content");

		try {
			const buffer = await this.app.vault.readBinary(this.file);
			createIconElement(
				this.contentEl,
				parseICNS(buffer),
				this.file.name,
				"icns-preview-image icns-preview-image--modal"
			);
		} catch (err) {
			this.contentEl.createEl("div", {
				cls: "icns-preview-error",
				text: t("❌ ICNS 预览失败：", "❌ Failed to preview ICNS: ") + (err && err.message ? err.message : err),
			});
		}
	}
}

/* -------------------------------------------------------------------------- */
/* Plugin                                                                      */
/* -------------------------------------------------------------------------- */

module.exports = class IcnsPreviewPlugin extends Plugin {
	async onload() {
		// Remembers what each pane displayed before an icon took it over, so the
		// in-view back arrow can return to the note or base you came from even when
		// Obsidian's own leaf history is empty.
		this.lastViews = new WeakMap();

		const remember = (leaf) => {
			if (!leaf || !leaf.view) return null;
			try {
				const type = leaf.view.getViewType();
				if (type === VIEW_TYPE_ICNS || type === "empty") return null;
				const state = leaf.getViewState();
				this.lastViews.set(leaf, state);
				return state;
			} catch (e) {
				// A view in the middle of being torn down; skip it.
				return null;
			}
		};

		// Last view the user actually looked at, regardless of pane. Icons opened
		// from a table or a link often land in a brand-new tab, which has no pane
		// history of its own — this is what "back" returns to in that case.
		this.lastViewState = null;

		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				this.app.workspace.iterateAllLeaves(remember);
			})
		);
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", (leaf) => {
				const state = remember(leaf);
				if (state) this.lastViewState = state;
			})
		);
		this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves(remember));

		this.registerView(VIEW_TYPE_ICNS, (leaf) => new IcnsTabView(leaf, this));
		// Registers `.icns` in the global view registry so Obsidian (and plugins that
		// read that registry, e.g. Column Explorer) route the extension to this view.
		this.registerExtensions(["icns"], VIEW_TYPE_ICNS);

		/**
		 * Single entry point for every "open this icon" action, so the file explorer,
		 * Bases tables, links, menus and commands all end up in one code path with
		 * one view state.
		 */
		const openIcnsFile = async (file, newLeaf = false) => {
			// Already showing this icon elsewhere? Just reveal that tab.
			for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_ICNS)) {
				const view = leaf.view;
				if (view instanceof IcnsTabView && view.targetFile && view.targetFile.path === file.path) {
					this.app.workspace.revealLeaf(leaf);
					return;
				}
			}
			const leaf = this.app.workspace.getLeaf(newLeaf);
			// Native open: sets `{ file }`, picks the view registered for `.icns`,
			// and pushes a history entry so back/forward works.
			await leaf.openFile(file);
		};

		// Fallback click handler for the file explorer and wiki links. Bases and
		// other plugins open files through the API, so they are left untouched here.
		this.registerDomEvent(
			document,
			"pointerdown",
			(evt) => {
				if (evt.button !== 0) return;
				const target = evt.target;
				if (!target || typeof target.closest !== "function") return;

				const file = this.resolveClickedIcns(target);
				if (!file) return;

				evt.preventDefault();
				evt.stopPropagation();
				openIcnsFile(file, evt.metaKey || evt.ctrlKey);
			},
			true
		);

		// ```icns
		// Assets/AppIcon.icns
		// ```
		// optional width: Assets/AppIcon.icns|128
		this.registerMarkdownCodeBlockProcessor("icns", async (src, el, ctx) => {
			const raw = src.trim();
			if (!raw) return;

			const [pathPart, sizePart] = raw.split("|");
			const targetPath = normalizePath(pathPart.trim());
			const file = this.app.vault.getAbstractFileByPath(targetPath);
			if (!(file instanceof TFile) || file.extension !== "icns") return;

			try {
				const buffer = await this.app.vault.readBinary(file);
				const dataUrl = parseICNS(buffer);

				el.empty();
				const wrapper = el.createDiv({ cls: "icns-preview-embed" });
				const img = createIconElement(wrapper, dataUrl, file.name, "icns-preview-embed-image");

				const width = sizePart ? sizePart.trim() : "";
				if (/^\d+$/.test(width)) {
					img.style.setProperty("--icns-preview-width", width + "px");
				}

				img.addEventListener(
					"click",
					(e) => {
						e.preventDefault();
						e.stopPropagation();
						openIcnsFile(file, e.metaKey || e.ctrlKey);
					},
					true
				);
			} catch (e) {
				el.createEl("div", {
					cls: "icns-preview-error",
					text: t("❌ ICNS 渲染失败：", "❌ Failed to render ICNS: ") + (e && e.message ? e.message : e),
				});
			}
		});

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== "icns") return;

				menu.addItem((item) => {
					item.setTitle(t("弹窗预览 ICNS", "Preview ICNS in popup"))
						.setIcon("image")
						.onClick(() => {
							new IcnsPreviewModal(this.app, file).open();
						});
				});
				menu.addItem((item) => {
					item.setTitle(t("在新标签页打开 ICNS", "Open ICNS in new tab"))
						.setIcon("file-plus")
						.onClick(() => {
							openIcnsFile(file, true);
						});
				});
			})
		);

		this.addCommand({
			id: "preview-icns-modal",
			name: t("弹窗预览选中的 ICNS 文件", "Preview ICNS in popup"),
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file && file.extension === "icns") {
					if (!checking) new IcnsPreviewModal(this.app, file).open();
					return true;
				}
				return false;
			},
		});

		this.addCommand({
			id: "preview-icns-tab",
			name: t("在标签页打开选中的 ICNS 文件", "Open ICNS in a tab"),
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file && file.extension === "icns") {
					if (!checking) openIcnsFile(file, false);
					return true;
				}
				return false;
			},
		});
	}

	/** Resolves a click on a file-explorer entry or a wiki/anchor link to an `.icns` file. */
	resolveClickedIcns(target) {
		const navItem = target.closest(".nav-file-title");
		if (navItem && navItem.dataset && navItem.dataset.path) {
			const file = this.app.vault.getAbstractFileByPath(normalizePath(navItem.dataset.path));
			if (file instanceof TFile && file.extension === "icns") return file;
		}

		const link = target.closest(".internal-link");
		if (link && link.dataset) {
			const href = (link.dataset.href || "").split("|")[0].split("#")[0].trim();
			if (href) {
				const direct = this.app.vault.getAbstractFileByPath(normalizePath(href));
				if (direct instanceof TFile && direct.extension === "icns") return direct;
				const dest = this.app.metadataCache.getFirstLinkpathDest(href, "");
				if (dest instanceof TFile && dest.extension === "icns") return dest;
			}
		}

		return null;
	}
};