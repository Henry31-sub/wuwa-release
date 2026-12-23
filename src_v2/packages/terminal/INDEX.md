# terminal — 开发速查索引（L2）

> **懒加载铁律**：`terminal` 共 231 文件 / ~836k Token。改码**只允许**读本页 + 对应 **1 张** `index/<domain>.md` 子域卡 + 按自动区起止行号切片读源码；底层完整签名与持久化全表按需查 [API_INDEX.md](./API_INDEX.md)，架构规范见 [SPEC.md](./SPEC.md)。

## 高 Token 禁全读黑名单（禁整读，按行号切片或 `--find`）

| 文件 | Token | 提示 |
|---|---:|---|
| `data/radio-curated-catalog.js` | 38.8k | 超大静态曲库字典 |
| `src_v2/tests/ui-p1-fixes.test.mjs` | 42.7k | 聚合单测，按自动区测试段切片 |
| `ui/styles/shell-chat.css` | 12.6k | 压行 CSS（20+ 前缀），查 [./index/styles-map.md](./index/styles-map.md) |
| `data/ai-prompts-data.js` | 11.9k | 高密度中文 Prompt 字典 |
| `ui/templates/settings-views.html` | 9.8k | 6 个设置子视图合体，按子域卡切片 |
| `ui/templates/panel.html` | 7.9k | 7 个核心视图合体，按区块切片 |
| `ui/styles/radio-now-playing.css` | 7.8k | 压行 CSS，等效近千行 |
| `ui/styles/forum-detail.css` | 7.8k | 压行 CSS，论坛详情样式 |

## 任务意图 → 子域卡 & 首看文件

| 任务意图 | 子域卡（每次仅读 1 张） | 首看源码文件 |
|---|---|---|
| **飞讯聊天 / 联系人 / 群聊 / 表情** | [./index/feixun-chat.md](./index/feixun-chat.md) | `ui/chat-view-ui.js`, `core/send-engine.js`, `ui/contact-list-ui.js`, `ui/emoji-panel-ui.js` |
| **先约电台** | [./index/radio.md](./index/radio.md) | `core/radio-wiring.js`, `ui/radio-host.js`, `ui/radio-controller.js`, `core/radio-catalog.js` |
| **索拉论坛** | [./index/forum.md](./index/forum.md) | `ui/forum-tab-ui.js`, `core/forum-engine.js`, `core/forum-store.js` |
| **好友动态** | [./index/moments.md](./index/moments.md) | `ui/moments-tab-ui.js`, `core/moments-engine.js`, `core/moments-store.js` |
| **地区委托** | [./index/bounty-oracle.md](./index/bounty-oracle.md) | `ui/bounty-tab-ui.js`, `core/bounty-engine.js`, `core/bounty-store.js` |
| **故事神鱼** | [./index/bounty-oracle.md](./index/bounty-oracle.md) | `ui/oracle-tab-ui.js`, `core/oracle-engine.js`, `core/oracle-mvu-patch.js` |
| **CG 图鉴** | [./index/cg-gallery.md](./index/cg-gallery.md) | `ui/cg-tab-ui.js`, `ui/cg-viewer-ui.js`, `core/cg-store.js` |
| **贝币钱包与转账红包** | [./index/wallet-mainline.md](./index/wallet-mainline.md) | `core/economy-wallet.js`, `ui/payment-pages-ui.js`, `ui/payment-modals-ui.js`, `core/payment-engine.js` |
| **正文联动与约定 `fx_timer`** | [./index/wallet-mainline.md](./index/wallet-mainline.md) | `core/mainline-coordinator.js`, `core/mainline-parser.js`, `core/mainline-time.js`, `core/mainline-sync-store.js` |
| **「我」与 10 个设置页** | [./index/me-settings.md](./index/me-settings.md) | `ui/me-tab-ui.js`, `ui/settings-modals-ui.js`, `core/storage-config.js` |
| **外壳路由与 `uiHooks`** | [./index/shell-kit-infra.md](./index/shell-kit-infra.md) | `index.js`, `ui/shell/shell-router.js`, `ui/kit/view-routes.js`, `core/state.js` |
| **CSS 样式** | [./index/styles-map.md](./index/styles-map.md) | `ui/styles-bundle.js`, `ui/styles/tokens.css`, `ui/styles/kit-shared.css` |

## 高频隐性坑点与跨域边界

- **论坛跨模块复用**：`ui/forum-tab-ui.js` 复用 `ui/moments-render.js`，改公共卡片需兼顾双端。
- **CG 图鉴模板与样式切割**：无独立模板，HTML 嵌在 `ui/templates/panel.html`；`ui/styles/cg-gallery.css` 的 `.cg-card` 段落被 `ui/styles-bundle.js` 切割给正文图卡。
- **10 个设置页拆在两处**：6 个在 `ui/templates/settings-views.html`，另 4 个（动态/论坛/委托/神鱼）在各自 `ui/templates/moments-view.html`、`ui/templates/forum-view.html`、`ui/templates/bounty-view.html`、`ui/templates/oracle.html`。
- **`uiHooks` 与核心边界**：跨文件回调走 72 个 `uiHooks`（注册→调用映射见 [./index/shell-kit-infra.md](./index/shell-kit-infra.md)），除 `core/host-env.js` 外，核心层 `core/` 禁止硬写 `#fx-*` 选择器。
- **底层契约按需查阅**：`core/services/*`、`ui/kit/*` 完整签名与持久化键全表详见 [API_INDEX.md](./API_INDEX.md)，日常无需每次必读。

<!-- AUTO-GEN:START -->
## 子域索引路由（自动生成，勿手改）

| 子域 | 索引文档 | 文件数 | 总行数 | 职责范围 |
|---|---|---:|---:|---|
| `feixun-chat` | [./index/feixun-chat.md](./index/feixun-chat.md) | 56 | 14332L | 私聊/群聊消息收发、联系人解锁、表情包、主动消息、外观与角色标签 |
| `radio` | [./index/radio.md](./index/radio.md) | 29 | 9115L | 电台曲库、音频播放引擎、自动 BGM、歌词同步、灵动岛与播放页 |
| `forum` | [./index/forum.md](./index/forum.md) | 19 | 5630L | 论坛帖子引擎、列表/详情/发帖/猜测弹窗与论坛设置 |
| `moments` | [./index/moments.md](./index/moments.md) | 15 | 4657L | 朋友圈动态生成、媒体附件、评论互动与设置页 |
| `bounty-oracle` | [./index/bounty-oracle.md](./index/bounty-oracle.md) | 20 | 5661L | 地区悬赏委托引擎与故事神谕支线推演/世界书安全写入 |
| `cg-gallery` | [./index/cg-gallery.md](./index/cg-gallery.md) | 8 | 2181L | CG 解锁记录、图库预缓存、楼层图卡交互与全屏看图 |
| `wallet-mainline` | [./index/wallet-mainline.md](./index/wallet-mainline.md) | 45 | 12222L | 贝币账本、转账、红包引擎、支付页、正文飞讯联动、小程序与正文美化 |
| `me-settings` | [./index/me-settings.md](./index/me-settings.md) | 18 | 3849L | 「我」标签页、全局设置弹窗、图标管理、聊天总结与存储配置 |
| `shell-kit-infra` | [./index/shell-kit-infra.md](./index/shell-kit-infra.md) | 104 | 24990L | 入口装配、Services、AI/任务队列、UI Kit、Shell 路由与 uiHooks 映射 |
| `styles-map` | [./index/styles-map.md](./index/styles-map.md) | 45 | 12719L | 全量 27 份 CSS 样式表的密度警告、区块行号与类前缀速查 |

### 高 Token 禁全读黑名单（请用行号切片或 `--find`）
- `data/ai-prompts-data.js` (312L, 22.5 KB) `[DATA]`
- `data/cg-embedded-map.js` (81L, 5.6 KB) `[DATA]`
- `data/feixun-db.js` (170L, 14.1 KB) `[DATA]`
- `data/radio-curated-catalog.js` (482L, 119.8 KB) `[DATA]`
- `ui/styles/bounty.css` (251L, 17.7 KB) `[DENSE]`
- `ui/styles/cg-gallery.css` (202L, 21.2 KB) `[DENSE]`
- `ui/styles/desktop-chat.css` (400L, 40.6 KB) `[DENSE]`
- `ui/styles/dialogue-avatar-modal.css` (270L, 17.4 KB) `[DENSE]`
- `ui/styles/forum-detail.css` (371L, 33.0 KB) `[DENSE]`
- `ui/styles/forum.css` (347L, 24.4 KB) `[DENSE]`
- `ui/styles/ios-control-center.css` (249L, 17.2 KB) `[DENSE]`
- `ui/styles/ios-home.css` (395L, 32.4 KB) `[DENSE]`
- `ui/styles/kit-shared.css` (394L, 28.1 KB) `[DENSE]`
- `ui/styles/me-tab.css` (348L, 25.4 KB) `[DENSE]`
- `ui/styles/modals-settings.css` (381L, 33.1 KB) `[DENSE]`
- `ui/styles/moments.css` (361L, 29.5 KB) `[DENSE]`
- `ui/styles/pc-modals-dialogs.css` (227L, 15.9 KB) `[DENSE]`
- `ui/styles/radio-discovery.css` (279L, 18.4 KB) `[DENSE]`
- `ui/styles/radio-island.css` (245L, 16.5 KB) `[DENSE]`
- `ui/styles/radio-library.css` (348L, 26.6 KB) `[DENSE]`
- `ui/styles/radio-now-playing.css` (373L, 36.4 KB) `[DENSE]`
- `ui/styles/settings-tabs-extra.css` (319L, 26.8 KB) `[DENSE]`
- `ui/styles/shell-chat.css` (400L, 52.2 KB) `[DENSE]`

### 关联单测
- `src_v2/tests/actor-identity-avatar.test.mjs` (461L)
- `src_v2/tests/asset-cg-reliability.test.mjs` (108L)
- `src_v2/tests/asset-render-routing.test.mjs` (22L)
- `src_v2/tests/asset-terminal-proxy.test.mjs` (245L)
- `src_v2/tests/asset-terminal-reliability.test.mjs` (182L)
- `src_v2/tests/dialogue-avatar-resolver.test.mjs` (1482L)（聚合测试段：`host-env: detectHostCha…:1156`）
- `src_v2/tests/dialogue-beautify-engine.test.mjs` (1865L)（聚合测试段：`dialogue-parser: 严格拦截旁白…:328`, `dialogue-parser: groupC…:352`, `dialogue-beautify: 裸「心」…:1090`）
- `src_v2/tests/index-gen.test.mjs` (275L)
- `src_v2/tests/oracle-sidequest-adapt.test.mjs` (942L)
- `src_v2/tests/pr-audit-fixes.test.mjs` (316L)
- `src_v2/tests/quick-buttons.test.mjs` (124L)
- `src_v2/tests/radio-media-session.test.mjs` (408L)
- `src_v2/tests/radio-shuffle-and-cover.test.mjs` (301L)
- `src_v2/tests/sidequest-rename-migration.test.mjs` (637L)
- `src_v2/tests/statusbar-male-rover-portraits.test.mjs` (492L)
- `src_v2/tests/terminal-advice-physical.test.mjs` (105L)
- `src_v2/tests/terminal-ai-task.test.mjs` (487L)
- `src_v2/tests/terminal-app-home.test.mjs` (396L)
- `src_v2/tests/terminal-bounty-buffalo.test.mjs` (222L)
- `src_v2/tests/terminal-chat-motion.test.mjs` (174L)
- `src_v2/tests/terminal-chat-mutation.test.mjs` (657L)
- `src_v2/tests/terminal-chat-wallpapers.test.mjs` (145L)
- `src_v2/tests/terminal-conditional-fold.test.mjs` (358L)
- `src_v2/tests/terminal-core-fixes.test.mjs` (722L)
- `src_v2/tests/terminal-core-services.test.mjs` (379L)
- `src_v2/tests/terminal-delete-floor-sync.test.mjs` (905L)
- `src_v2/tests/terminal-font-settings.test.mjs` (91L)
- `src_v2/tests/terminal-fonts.test.mjs` (124L)
- `src_v2/tests/terminal-forum-newfed-wb.test.mjs` (357L)
- `src_v2/tests/terminal-ios-home-swap.test.mjs` (464L)
- `src_v2/tests/terminal-ios-home.test.mjs` (1514L)（聚合测试段：`iOS 桌面在手机与桌面（居中/伴随）均启用，…:37`, `拖入已满的底栏时末位回主屏，移入应用库、放回、…:77`, `忽略损坏的桌面位置，允许空主屏，不接受重复和未…:92`, `FLIP 偏移计算精确过滤微抖动并保留真实位移:100`, `浅色和深色共 34 个图标一一对应，含显式 1…:105`, `开发测试卡内嵌 iOS 图标映射与 __WUW…:125` (+8)）
- `src_v2/tests/terminal-ios-pages.test.mjs` (303L)
- `src_v2/tests/terminal-konata-prompts.test.mjs` (205L)
- `src_v2/tests/terminal-mainline-contact-repair.test.mjs` (337L)
- `src_v2/tests/terminal-miniapps-ui.test.mjs` (1016L)（聚合测试段：`三套导航拓扑均接入「小程序」入口，且发现页入口…:20`, `所有权文件满足行数上限、零内联事件、完全解耦与…:62`, `运行时集成：原地弹窗单步保存、收藏切换与删除、…:308`）
- `src_v2/tests/terminal-mobile-defaults.test.mjs` (36L)
- `src_v2/tests/terminal-mobile-home.test.mjs` (485L)
- `src_v2/tests/terminal-moments-mention.test.mjs` (295L)
- `src_v2/tests/terminal-nav-stack.test.mjs` (739L)
- `src_v2/tests/terminal-net-wb.test.mjs` (397L)
- `src_v2/tests/terminal-oracle-mvu-context.test.mjs` (220L)
- `src_v2/tests/terminal-pc-apps-responsive.test.mjs` (112L)
- `src_v2/tests/terminal-pc-drawer-bounty-oracle.test.mjs` (341L)
- `src_v2/tests/terminal-pc-forum-moments.test.mjs` (454L)
- `src_v2/tests/terminal-pc-modes.test.mjs` (1687L)（聚合测试段：`1. 双桌面模式归一化：仅保留 ios / c…:215`, `3. PC 伴随模式：三档 #sheld 协调…:349`, `4. 跨包挂起/返回生命周期与 ESC 守卫：…:474`, `5. 工程铁律审计：所有本任务编辑/新建文件 …:569`, `6. PC 窗口几何平滑变形（向右展开与收缩）…:623`, `9. R5 Issue 2：杜绝视图未切换时的…:768` (+2)）
- `src_v2/tests/terminal-pc-radio-cg.test.mjs` (642L)
- `src_v2/tests/terminal-pc-settings-chrome.test.mjs` (644L)
- `src_v2/tests/terminal-pc-swipe-guard.test.mjs` (471L)
- `src_v2/tests/terminal-pc-wallet-payment.test.mjs` (119L)
- `src_v2/tests/terminal-perf-motion.test.mjs` (576L)
- `src_v2/tests/terminal-perf-runtime.test.mjs` (753L)
- `src_v2/tests/terminal-preset-dispatch.test.mjs` (675L)
- `src_v2/tests/terminal-preset-settings-ui.test.mjs` (956L)
- `src_v2/tests/terminal-prompt-shield.test.mjs` (985L)
- `src_v2/tests/terminal-r1-polish.test.mjs` (445L)
- `src_v2/tests/terminal-r19-settings-morph.test.mjs` (1205L)
- `src_v2/tests/terminal-r3-seams.test.mjs` (181L)
- `src_v2/tests/terminal-r3-social.test.mjs` (295L)
- `src_v2/tests/terminal-r6-chat-ux.test.mjs` (497L)
- `src_v2/tests/terminal-r8-cc-opacity-ball.test.mjs` (1439L)（聚合测试段：`6. Round 8 Polish 回归：移动…:590`, `5. 共享字号缩放令牌、门户传播与全文件严守行…:638`, `8. 控制中心「独立 API」「自动控灯」长按…:966`, `9. 控制中心呼出隔离背景交互 + 点击顶部通…:1055`）
- `src_v2/tests/terminal-r8-chat-sidebar.test.mjs` (612L)
- `src_v2/tests/terminal-r8-font-scale.test.mjs` (334L)
- `src_v2/tests/terminal-r9-ux-anim.test.mjs` (749L)
- `src_v2/tests/terminal-radio-lyrics.test.mjs` (578L)
- `src_v2/tests/terminal-radio-palette.test.mjs` (227L)
- `src_v2/tests/terminal-radio-tags.test.mjs` (397L)
- `src_v2/tests/terminal-radio-unification.test.mjs` (268L)
- `src_v2/tests/terminal-redpacket-unified.test.mjs` (255L)
- `src_v2/tests/terminal-refresh-count-and-spin.test.mjs` (224L)
- `src_v2/tests/terminal-regression.test.mjs` (652L)
- `src_v2/tests/terminal-rover-custom-unlock.test.mjs` (387L)
- `src_v2/tests/terminal-send-bounty.test.mjs` (156L)
- `src_v2/tests/terminal-share-and-acl.test.mjs` (453L)
- `src_v2/tests/terminal-share-draft.test.mjs` (312L)
- `src_v2/tests/terminal-style-packing.test.mjs` (25L)
- `src_v2/tests/terminal-tool-call-turing.test.mjs` (1147L)
- `src_v2/tests/terminal-tool-call.test.mjs` (1426L)
- `src_v2/tests/terminal-transfer-actions.test.mjs` (170L)
- `src_v2/tests/terminal-turing-prompts.test.mjs` (514L)
- `src_v2/tests/terminal-ui-kit.test.mjs` (481L)
- `src_v2/tests/terminal-ux-backdrop-delights.test.mjs` (779L)
- `src_v2/tests/terminal-web-fonts.test.mjs` (68L)
- `src_v2/tests/ui-p1-fixes.test.mjs` (3194L)（聚合测试段：`终端 chat-appearance.css …:152`, `楼层小手机 03-chat-appearanc…:225`, `chat-appearance.js 保留写入…:239`, `settings-modals-ui.js 清…:313`, `header-dock.js 地域风物识别与去…:1342`, `所有已修改文件满足 <=500 行、零内联事件…:1702` (+5)）
<!-- AUTO-GEN:END -->
