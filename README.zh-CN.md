# ICNS Preview

**在 Obsidian 里直接预览 Apple `.icns` 图标文件** —— 支持标签页、弹窗，以及笔记内嵌显示。

[![Release](https://img.shields.io/github/v/release/ChuanfuChen/obsidian-icns-preview?display_name=tag)](https://github.com/ChuanfuChen/obsidian-icns-preview/releases)
[![License](https://img.shields.io/github/license/ChuanfuChen/obsidian-icns-preview)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5.0%2B-7C3AED)](https://obsidian.md)

[English](README.md) | 简体中文 · [☕ 赞助](#sponsor)

---

## 功能

| 功能 | 说明 |
| --- | --- |
| **标签页视图** | `.icns` 文件在真正的 Obsidian 标签页中打开，支持分屏、堆叠标签、拖到新窗口，重启后可恢复。 |
| **内置前进 / 后退** | 图标面板左上角有一对箭头：标签页有历史时走 Obsidian 原生导航，没有历史时退回到插件自己记录的"看过的图标"，以及进入图标前那个笔记或 Base。 |
| **弹窗预览** | 不离开当前笔记，在模态窗口中查看图标。 |
| **笔记内嵌** | 用 `icns` 代码块在任意笔记中嵌入图标，可指定固定宽度。 |
| **右键菜单** | 在文件列表中右键 `.icns` 文件，可选择「弹窗预览」或「在新标签页打开」。 |
| **命令** | 两个命令，仅在当前文件为 `.icns` 时可用，可自行绑定快捷键。 |
| **取最清晰的一档** | `.icns` 通常同时包含 16 px → 1024 px 多个尺寸，插件会自动选择能解码的最大分辨率。 |
| **中英双语界面** | 菜单项、命令名与报错信息跟随 Obsidian 界面语言（English / 简体中文）。 |
| **零依赖** | 纯 CommonJS，无需构建，不联网，不引入任何第三方库。 |

## 为什么做这个插件

macOS 的应用图标是 `.icns` 文件：一个小容器，把同一张图标的多个尺寸打包在一起。Obsidian 把 `.icns` 当作不支持的附件，点开没有反应，想看一眼图标内容就得离开 Obsidian。

本插件用 JavaScript 解析容器，抽出其中内嵌的 PNG 表示，再当作普通图片渲染。适合这些场景：

- 在笔记里记录某个 macOS / iOS 应用，想把真正的图标放进页面；
- 维护图标资源，快速比对不同版本；
- 写 UI 设计、打包、上架相关的笔记时引用图标。

因为解析完全由 JavaScript 完成，插件在 Windows 和 Linux 上同样可用 —— 不装 Mac 也能打开 `.icns` 看内容。

## 安装

### 从社区插件市场安装

插件上架后：**设置 → 第三方插件 → 浏览 → 搜索「ICNS Preview」→ 安装 → 启用**。

### 用 BRAT 安装（未上架或想用最新代码时）

1. 安装并启用 [BRAT](https://github.com/TfTHacker/obsidian42-brat)。
2. **BRAT → Add Beta plugin**，填入 `ChuanfuChen/obsidian-icns-preview`。
3. 在 **设置 → 第三方插件** 中启用 **ICNS Preview**。

### 手动安装

1. 从 [最新 Release](https://github.com/ChuanfuChen/obsidian-icns-preview/releases/latest) 下载 `manifest.json`、`main.js`、`styles.css`、`versions.json`。
2. 四个文件一起放进 `<你的库>/.obsidian/plugins/icns-preview/`。
3. 重启 Obsidian（或在命令面板执行「重新加载应用」）。
4. 在 **设置 → 第三方插件** 中启用 **ICNS Preview**。

文件夹名必须与插件 `id` 一致（`icns-preview`），Obsidian 是按目录名识别插件的。

## 使用方法

### 点击图标

在文件列表里点击任意 `.icns` 文件（或笔记里指向它的链接），即在标签页中打开。`Ctrl`/`Cmd` + 点击、中键点击会在新标签页打开。

### 笔记内嵌

在 `icns` 代码块里写库内相对路径：

````markdown
```icns
Assets/AppIcon.icns
```
````

在竖线后面写像素宽度，可以固定显示大小：

````markdown
```icns
Assets/AppIcon.icns|128
```
````

点击渲染出的图标即可在标签页中打开。

> 路径通过 `vault.getAbstractFileByPath` 解析，必须是相对于库根目录、用 `/` 分隔的路径。路径写错时该位置不会渲染任何内容。

### 命令

| 命令 | 可用条件 | 作用 |
| --- | --- | --- |
| *弹窗预览选中的 ICNS 文件* / Preview ICNS in popup | 当前文件为 `.icns` | 在模态窗口中预览 |
| *在标签页打开选中的 ICNS 文件* / Open ICNS in a tab | 当前文件为 `.icns` | 在标签页中打开 |

命令名称在运行时根据界面语言本地化，所以英文界面下显示英文，中文界面下显示中文。

### 右键菜单

在文件列表中右键 `.icns` 文件：

- **弹窗预览 ICNS**
- **在新标签页打开 ICNS**

## 显示的是哪一档分辨率

`.icns` 由若干条表示（representation）组成，每条用一个四字符 OSType 标记（`ic07`、`ic08`、`ic09`、`ic10`、`ic13`、`ic14` 等）。插件的处理顺序是：

1. 遍历目录表，跳过非图片条目（`TOC `、`icnV`、`info`、`name`）；
2. 只保留以 PNG 签名开头的负载；
3. 读取每个候选的 `IHDR` 宽高，保留像素面积最大的；
4. 面积相同时，按 OSType 优先级表兜底。

所以现代图标显示的是它的 1024 × 1024 原图按比例缩小到面板大小，而不是模糊的 16 × 16 切片。

## 限制

- **仅支持 PNG 负载。** 极老的图标（OS X 10.7 之前的风格）如果只存 JPEG 2000 或原始 ARGB/RLE 数据，会给出明确报错。插件不做有损转换，因此不会出现"能显示但显示错了"的情况。
- **只读。** 只能显示，不能导出、转换或编辑。需要导出资源请在 macOS 上用 `iconutil` 或「预览」App。
- **仅桌面端**（manifest 中 `isDesktopOnly: true`）。
- 图标会被完整读入内存。真实 `.icns` 一般远小于 1 MB，没问题；但几百 MB 的异常文件会明显变慢。

## 兼容性

| 项目 | 要求 |
| --- | --- |
| Obsidian | 1.5.0 及以上 |
| 平台 | Windows / macOS / Linux 桌面版 |
| 文件 | 至少包含一个 PNG 表示的 `.icns` |

## 实现原理

容器格式很简单：

```
文件头 "icns"（4 字节）| 文件总长度（uint32，大端）| 条目序列
条目：OSType（4 字节）| 条目长度（含 8 字节头，uint32）| 负载数据
```

插件不改写文件、不调用系统命令：把 PNG 负载从容器里切出来，base64 编码后以 `data:` URL 交给 `<img>` 渲染。正因为如此，标签页恢复也很好实现 —— 视图状态里只存文件路径，重新打开标签页时再解析一次。

## 开发

不需要任何工具链，`main.js` 就是 Obsidian 直接加载的普通 CommonJS 文件。

```bash
git clone https://github.com/ChuanfuChen/obsidian-icns-preview.git
```

本地调试：把 `main.js`、`manifest.json`、`styles.css`、`versions.json` 复制到 `<库>/.obsidian/plugins/icns-preview/`，然后 `Ctrl`/`Cmd` + `R` 重载，或配合 [Hot Reload](https://github.com/pjeby/hot-reload) 插件自动重载。

发布清单：

1. 修改 `manifest.json` 里的 `version`；
2. 在 `versions.json` 里补上对应的 `"<版本号>": "<最低 App 版本>"`；
3. 提交并推送；
4. 在 GitHub 上创建 Release，标签名**与版本号完全一致**（不加 `v` 前缀），并把 `main.js`、`manifest.json`、`styles.css` 作为附件上传。`versions.json` 留在仓库里，不作为发布附件。

标签名必须和 `manifest.json` 里的版本号逐字符相同 —— Obsidian 和 BRAT 是按字符串比对的。

## 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| 点击没有反应 | 插件未启用，或文件并不是 `.icns`（看扩展名）。 |
| 提示"只包含 JPEG 2000 或原始 ARGB 数据" | 图标里没有 PNG 表示，请在 macOS 上用 `iconutil` 重新导出。 |
| 代码块位置什么都不显示 | 路径不对，或不是库内相对路径。Obsidian 的索引区分大小写。 |
| 图标很小或很模糊 | 文件本身只带了小尺寸表示。 |
| 移动库之后标签页空白 | 记录的旧路径已失效，从文件列表重新打开即可。 |
| 左上角没有左右箭头 | 说明用的是 1.0.2 之前的版本——从 1.0.2 起这对箭头由插件自己绘制。如果是灰色不可点，说明这个标签页暂时没有可回退的地方。 |
| 从 `.base` 表格点开显示"找不到文件" | 1.0.0 只识别 `state.filePath`，而 Obsidian 的 `openFile` 传的是 `state.file`。1.0.1 两种都支持。 |

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

<a id="sponsor"></a>

## 赞助

插件免费、MIT 许可、不带遥测。赞助完全自愿，也不会解锁任何功能——只是请我喝杯咖啡。

**支付宝 / 微信支付**

| 支付宝 | 微信支付 |
| :---: | :---: |
| <img src="assets/sponsor/alipay.png" width="220" alt="支付宝收款码"> | <img src="assets/sponsor/wechat.png" width="220" alt="微信赞赏码"> |

用对应 App 扫码即可；在电脑上看 README 时，直接拿手机对着屏幕扫。

**海外 · 银行转账（USD / EUR）**

| | |
| --- | --- |
| 户名 | `CHEN CHUANFU` |
| 开户行 | `中国银行大连市分行` |
| 开户行地址 | `中国辽宁省大连市中山区中山广场9号` |
| SWIFT / BIC | `BKCHCNBJ81A` |
| 账号 | 尾号 `1234`，完整账号请开 issue 或邮件索取 |
| 汇款附言 | `Obsidian plugin` |

金额随意，不捐也完全不影响使用。谢谢你把插件用起来。

## 许可

[MIT](LICENSE) © 2026 ChuanfuChen

## 致谢

感谢 Obsidian 官方提供的插件 API，以及早期图标预览尝试中反馈问题的朋友。解析器依据 Apple 公开的图标容器结构实现，并用 `iconutil`、`sips` 生成的文件做过校验。
