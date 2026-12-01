"use strict";

const { Plugin, FileView, Modal, normalizePath } = require("obsidian");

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

class IcnsTabView extends FileView {
	targetFile = null;

	getViewType() {
		return VIEW_TYPE_ICNS;
	}

	getDisplayText() {
		return this.targetFile ? this.targetFile.name : "ICNS";
	}

	getIcon() {
		return "image";
	}

	async setState(state, result) {
		if (state && state.filePath) {
			this.targetFile = this.app.vault.getFileByPath(normalizePath(state.filePath));
		}
		await super.setState(state, result);
		await this.render();
	}

	getState() {
		return { filePath: this.targetFile ? this.targetFile.path : undefined };
	}

	async render() {
		const container = this.containerEl;
		container.empty();
		container.addClass("icns-preview-container");

		if (!this.targetFile) {
			container.createEl("div", {
				cls: "icns-preview-error",
				text: t("❌ 找不到文件", "❌ File not found"),
			});
			return;
		}

		try {
			const buffer = await this.app.vault.readBinary(this.targetFile);
			createIconElement(container, parseICNS(buffer), this.targetFile.name, "icns-preview-image");
		} catch (err) {
			container.createEl("div", {
				cls: "icns-preview-error",
				text: t("❌ ICNS 解析失败：", "❌ Failed to parse ICNS: ") + (err && err.message ? err.message : err),
			});
		}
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
			createIconElement(this.contentEl, parseICNS(buffer), this.file.name, "icns-preview-image icns-preview-image--modal");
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
		this.registerView(VIEW_TYPE_ICNS, (leaf) => new IcnsTabView(leaf));
		// Registers `.icns` in the global view registry so Obsidian (and plugins that
		// read that registry, e.g. Column Explorer) route the extension to this view.
		this.registerExtensions(["icns"], VIEW_TYPE_ICNS);

		const openIcnsFile = async (file, newTab = false) => {
			for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_ICNS)) {
				if (leaf.view.targetFile && leaf.view.targetFile.path === file.path) {
					this.app.workspace.revealLeaf(leaf);
					return;
				}
			}
			const leaf = this.app.workspace.getLeaf(newTab);
			await leaf.setViewState({
				type: VIEW_TYPE_ICNS,
				state: { filePath: file.path },
			});
		};

		// Fallback click handler: covers wiki links, embeds and file-explorer entries
		// whose `data-path` points at an .icns file.
		this.registerDomEvent(
			document,
			"pointerdown",
			(evt) => {
				if (evt.button !== 0) return;
				let el = evt.target;
				let filePath = null;
				while (el) {
					if (el.dataset && el.dataset.path) {
						filePath = el.dataset.path;
						break;
					}
					el = el.parentElement;
				}
				if (!filePath) return;

				const file = this.app.vault.getAbstractFileByPath(filePath);
				if (!file || file.extension !== "icns") return;

				evt.preventDefault();
				evt.stopPropagation();
				evt.stopImmediatePropagation();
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
			if (!file || file.extension !== "icns") return;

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
				if (!file || file.extension !== "icns") return;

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
};
