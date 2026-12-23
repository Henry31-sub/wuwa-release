# terminal / shell-kit-infra — 外壳、UI Kit 与底层服务

> 入口装配、Services、AI/任务队列、UI Kit、Shell 路由与 uiHooks 映射（自动生成，勿手改；返回总览见 [../INDEX.md](../INDEX.md)）。

<!-- AUTO-GEN:START -->
## JS 模块 (98)
| 文件(行) | 职责摘要 | 导出/顶层符号(:行号) | 依赖与契约 |
|---|---|---|---|
| `core/ai-generate.js` (261L) | 飞讯四模式思维链识别、… | `buildCustomApiOption:81, buildFeixunChatConfig:103` (+20) | — |
| `core/feed-time-pager.js` (139L) | 动态与论坛共享的 0~… | `FEED_PAGE_SIZE:11, MAX_FEED_MINUTES_AGO:12` (+17) | — |
| `core/host-env.js` (357L) | 终端宿主环境安全封装（… | `PHONE_VIEWPORT:15, apiCreateChatMessages:247` (+26) | sh:host(+1) |
| `core/image-cache-helpers.js` (108L) | 图片缓存的 Blob/… | `dataUrlToBlob:23, fxDataUrlToBlobUrl:58` (+5) | — |
| `core/image-cache.js` (339L) | 飞讯头像与表情包 In… | `FX_IMG_DB_NAME:34, FX_IMG_STORE:35` (+22) | sh:image-validation |
| `core/preset-dispatch.js` (385L) | 「使用内置预设（Izu… | `DISABLE_BUILTIN_PRESET_CONFIRM:12, buildUserPresetGenerateArgs:242` (+9) | — |
| `core/preset-prompts.js` (154L) | 飞讯模型来源检测、思维… | `buildKonataB1Messages:148, fxAutoDetectModelSource:24` (+7) | — |
| `core/prompt-shield-config.js` (386L) | 终端内置预设引擎（Iz… | `DEFAULT_BUILTIN_PRESET_ENGINE:10, DEFAULT_JB_ENHANCE_OPTIONS:29` (+23) | — |
| `core/prompt-shield-match.js` (130L) | 终端在飞请求锚点提取、… | `BUILTIN_BOILERPLATE_LINES:33, BUILTIN_BOILERPLATE_STRINGS:29` (+10) | — |
| `core/prompt-shield-sanitize.js` (384L) | 终端加强破限纯文本管线… | `buildShieldCommentBlock:123, collectProtectedSpans:213` (+12) | — |
| `core/prompt-shield.js` (355L) | 终端加强破限调度层（总… | `applyShieldToOutgoingMessages:307, buildShieldCommentBlock:34` (+16) | — |
| `core/services/ai-client.js` (290L) | 终端统一 AI 请求管… | `AI_SOFT_FAIL_PATTERNS:22, extractJsonArray:22` (+6) | — |
| `core/services/ai-response-clean.js` (140L) | AI 响应思考标签清洗… | `AI_SOFT_FAIL_PATTERNS:6, extractJsonArray:137` (+3) | — |
| `core/services/http-cache.js` (368L) | 终端统一 HTTP 请… | `DEFAULT_FETCH_TIMEOUT_MS:9, buildJsDelivrMirrors:64` (+5) | sh:github-assets |
| `core/services/idb-kit.js` (233L) | 终端统一 Indexe… | `TERMINAL_IDB_STORES:9, closeAllIdbStores:228` (+1) | — |
| `core/services/mvu-bridge.js` (230L) | 终端统一 MVU 变量… | `emitMvuUpdated:24, getStoryWeight:72` (+2) | sh:mvu-keys |
| `core/services/store-kit.js` (357L) | 分域细粒度异步互斥锁、… | `STORE_LOCK_DOMAINS:17, createChatVarRepo:216` (+9) | sh:registry(+1)·gk:WUWA_V2_RUNTIME |
| `core/services/task-runner.js` (219L) | 声明式后台任务处理器注… | `clearTaskRuntimeState:193, ensureTaskRuntimeState:10` (+16) | — |
| `core/services/text-id-kit.js` (131L) | 终端通用基础纯函数：F… | `buildEmojiPromptLine:121, clampInt:42` (+5) | sh:dom |
| `core/services/time-kit.js` (206L) | 索拉里斯历法统一解析、… | `SOLARIS_MONTH_DAYS:7, SOLARIS_TIME_REGEX:6` (+9) | — |
| `core/services/worldbook-ejs.js` (384L) | 终端统一世界书读取、短… | `getBoundWorldbookNames:130, invalidateWorldbookCache:89` (+5) | sh:events·ev:WORLDBOOK_SYNCED |
| `core/state.js` (188L) | 终端全局运行时状态中心… | `FeixunShared:50, isWatchingChat:178` (+6) | sh:registry(+1)·gk:WUWA_V2_RUNTIME |
| `core/task-queue.js` (260L) | 飞讯后台生成任务队列调… | `cancelGroupQueueTasks:27, enqueueTask:59` (+6) | — |
| `core/task-runners.js` (140L) | 飞讯任务处理器兼容门面… | `FX_MEDIA_RULE_TEXT:26, enqueueTask:26` (+8) | — |
| `core/tool-call-bridge.js` (376L) | 终端工具调用：上下文搬… | `CONTEXT_DESC_HEADER:24, CONTEXT_TOOL_ACK_DESC:24` (+31) | — |
| `core/tool-call-context.js` (368L) | 终端工具调用上下文切分… | `CONTEXT_DESC_HEADER:8, CONTEXT_ONLY_GUIDE:11` (+25) | — |
| `core/tool-call-helpers.js` (417L) | 终端工具调用响应解包纯… | `CONTEXT_TOOL_NAME:7, TERMINAL_REPLY_TOOL_NAME:6` (+8) | — |
| `core/tool-call-turing-codec.js` (303L) | 图灵模式编解码与清洗：… | `BLOCK_REASON_RX:20, IncrementalContentDecoder:26` (+12) | — |
| `core/tool-call-turing-stream.js` (399L) | 图灵模式流式解包、前段… | `BLOCK_REASON_RX:20, IncrementalContentDecoder:20` (+9) | — |
| `core/tool-call-turing.js` (344L) | 图灵模式工具调用策略、… | `EXTERNAL_TURING_FETCH_MARKER:34, EXTERNAL_TURING_INSTANCE_KEY:33` (+28) | — |
| `core/worldbook-sync.js` (354L) | 终端世界书统一同步引擎… | `checkAndCleanDirtyWorldbook:303, dispatchFeixunSync:337` (+9) | — |
| `data/ai-prompts-data.js` (312L) `[DATA]` | 飞讯业务问题、输出格式… | `FEIXUN_COT_BODY:33, FEIXUN_COT_REL_STEP:20` (+11) | — |
| `data/konata-prompts-data.js` (59L) | 泉此方最小身份、B1 … | `KONATA_ACCEPT_PROMPT:5, KONATA_B1_ASSISTANT_PROMPT:9` (+17) | — |
| `data/prompt-shield-dict.js` (89L) | 终端加强破限静态词表：… | `SANITIZER_ZERO_WIDTH_CHAR:6, SENSITIVE_WORDS:85` (+7) | — |
| `data/turing-jb-slots.js` (204L) | 图灵预设破限插槽集中配… | `TURING_DEFAULT_SLOTS:16, TURING_JB_ENHANCE_SLOTS:35` (+5) | — |
| `data/turing-prompts-data.js` (220L) | 光明/黑暗图灵（Tur… | `TURING_BOILERPLATE_STRINGS:212, TURING_BUILD_PROTOCOL_PROMPT:128` (+16) | — |
| `index.js` (400L) | 「终端」（飞讯 v3.… | `openDiscoverEntry:102, registerHostEvent:151` (+3) | sh:host(+3)·ev:MVU_UPDATED |
| `ui/ball-notify-bubble.js` (274L) | 终端悬浮球侧边气泡通知… | `dismissBallNotify:101, dismissRedPacketToast:271` (+4) | sh:dom |
| `ui/drag-tabs-helper.js` (57L) | 终端通用交互辅助：横向… | `applyMemberSearchFilter:16, bindHorizontalDragScroll:8` (+4) | — |
| `ui/kit/anim-cleanup.js` (133L) | 一次性转场动画类自动回… | `VIEW_ANIM_CLASSES:15, VIEW_ANIM_CLASS_LIST:8` (+4) | — |
| `ui/kit/avatar-media.js` (205L) | 终端公共头像渲染与兜底… | `DEFAULT_AVATAR_PALETTE:9, bindAvatarFallback:76` (+7) | sh:github-assets(+1) |
| `ui/kit/conditional-fold.js` (318L) | 设置项显隐与折叠面板共… | `bindSmoothDetails:182, setConditionalVisible:65` | — |
| `ui/kit/dialog.js` (372L) | 终端统一主题浮层原语：… | `CLOSE_X_SVG:10, attachBackdropClickGuard:43` (+7) | sh:dom·act:cancel:275(+8) |
| `ui/kit/emoji-anchor.js` (222L) | 表情面板自适应锚点定位… | `positionAnchoredEmojiPanel:42, startEmojiAnchorTracker:99` (+1) | sh:dom |
| `ui/kit/emoji-preview.js` (296L) | 全局跨视图表情包悬浮 … | `bindGlobalEmojiPreview:86` | sh:dom |
| `ui/kit/gestures.js` (362L) | 终端统一触控/鼠标手势… | `DEFAULT_NO_SWIPE_SELECTOR:101, attachPointerTranslateDrag:18` (+4) | sh:dom |
| `ui/kit/github-image-retry.js` (97L) | 终端 GitHub 图… | `bindGithubImageRetry:8` | sh:github-assets |
| `ui/kit/list-widgets.js` (187L) | 子应用公共列表与筛选控… | `EMPTY_CREST_SVG:17, bindCharPickerSearch:152` (+9) | sh:dom |
| `ui/kit/media.js` (384L) | 终端公共媒体与视图辅助… | `bindGlobalInlineEmojiRetry:372, createImmersiveScrollController:155` (+4) | sh:dom |
| `ui/kit/overlay-stack.js` (280L) | 终端统一 LIFO 浮… | `OVERLAY_LAYER_TOKENS:28, bindOverlayStackEscape:278` (+11) | sh:dom |
| `ui/kit/overlay.js` (329L) | 终端浮层兼容门面：顶栏… | `CLOSE_X_SVG:11, attachBackdropClickGuard:11` (+15) | sh:panel-keyboard·act:pc-companion-toggle:223 |
| `ui/kit/settings-form.js` (319L) | 声明式设置表单绑定器（… | `bindRefreshCountSlider:278, buildRefreshCountSliderHtml:235` (+4) | sh:dom |
| `ui/kit/toast.js` (133L) | 终端面板内统一轻提示胶… | `createPanelNotifyBridge:125, createToastController:14` (+3) | sh:dom |
| `ui/kit/view-routes.js` (218L) | 终端声明式视图路由注册… | `ALL_CTX_HDR_BTNS_SEL:30, OVERLAY_VIEW_MAP:12` (+2) | — |
| `ui/kit/waveform.js` (50L) | 灵动岛与桌面播放小组件… | `WAVEFORM_BAR_CLASS:8, buildWaveformMarkup:11` (+1) | — |
| `ui/shell-drag-ball.js` (377L) | 终端可拖拽悬浮球、未读… | `clampBallElPosition:92, fxApplyPanelPosition:164` (+10) | sh:dom(+1) |
| `ui/shell-layout.js` (390L) | 终端主面板外壳控制：明… | `applyUnifiedTheme:70, bindShellDragAndBall:362` (+22) | act:fx-theme-mode:76(+1) |
| `ui/shell-statusbar.js` (221L) | 终端顶部状态栏（当前游… | `cleanupStatusBarListeners:78, fxEditGlobalCurrentTime:142` (+3) | sh:dom(+1) |
| `ui/shell/app-wallpaper.js` (165L) | 手机应用桌面与通用设置… | `bindAppWallpaper:39, paintAppWallpaper:16` (+1) | — |
| `ui/shell/appearance-tokens.js` (103L) | 终端统一毛玻璃 5 级… | `computeAppearanceTokens:16` | — |
| `ui/shell/ball-preview.js` (131L) | 终端悬浮球统一视口边缘… | `clampBallElPosition:70, getSafeBallBounds:41` (+2) | — |
| `ui/shell/desktop-chat.js` (236L) | 桌面飞讯双栏 / 微信… | `COL2_DEFAULT_W:13, COL2_MAX_W:15` (+7) | act:pc-list-toggle:38(+1) |
| `ui/shell/ios-cc-gestures.js` (105L) | 控制中心磁贴长按进入二… | `CC_LONG_PRESS_MS:9, bindCcLongPress:37` (+1) | sh:dom |
| `ui/shell/ios-cc-markup.js` (42L) | 全局控制中心纯静态 S… | `CC_BTN_ICON:9, ICONS:11` (+1) | — |
| `ui/shell/ios-control-center.js` (348L) | 手机桌面全局 iOS … | `bindIosControlCenter:37, toggleIosControlCenter:35` | sh:events(+2)·ev:WORLDBOOK_STATE |
| `ui/shell/ios-drag-cache.js` (116L) | iOS 主屏增量 ti… | `createDragGeometryCache:35, parseTranslateXY:29` (+2) | — |
| `ui/shell/ios-gestures.js` (389L) | iOS 主屏长按进入编… | `bindIosGestures:50, computeFlipDelta:11` | — |
| `ui/shell/ios-grid.js` (68L) | 四列桌面。只在用户拖动… | `moveHome:44, packHome:16` (+1) | — |
| `ui/shell/ios-home-swap.js` (326L) | 零 DOM 依赖的 i… | `COLS:7, canSpawnNextPage:308` (+7) | — |
| `ui/shell/ios-home.js` (378L) | 手机与桌面通用的 iO… | `bindIosHome:158, getIosDimOpacity:149` (+8) | sh:cdn-image(+1) |
| `ui/shell/ios-layout.js` (100L) | iOS 主屏独立排列数… | `DEFAULT_DIM_OPACITY:25, IOS_APPS:7` (+7) | — |
| `ui/shell/ios-motion.js` (108L) | iOS 桌面应用启动/… | `animateAppClose:87, animateAppOpen:64` (+4) | — |
| `ui/shell/ios-pages.js` (395L) | 桌面和应用库共用一条横… | `createHomePages:10` | — |
| `ui/shell/ios-widgets.js` (194L) | 主屏 2×2 时钟/天… | `autoLight:118, hostAction:122` (+3) | sh:events·ev:PLOT_OPEN(+1) |
| `ui/shell/lazy-mount.js` (252L) | 终端首屏静态 DOM … | `createLazyMountController:65` | sh:dom |
| `ui/shell/mobile-home.js` (251L) | 桌面模式管理（仅保留 … | `DEFAULT_DESKTOP_HOME:22, DEFAULT_PHONE_HOME:21` (+13) | act:ios-reset-layout:179 |
| `ui/shell/mobile-window-mode.js` (238L) | 手机端三档窗口模式（铺… | `MOBILE_FLOAT_POS_KEY:14, MOBILE_WINDOW_MODE_CYCLE:15` (+13) | act:mobile-window-mode:84(+2) |
| `ui/shell/nav-topology.js` (178L) | 终端三态导航拓扑真源（… | `CLASSIC_ROOT_ROUTES:12, computeRebasedNavStack:47` (+6) | — |
| `ui/shell/panel-geometry.js` (386L) | 终端窗口的可用空间、默… | `bindDesktopWindowResizeEdges:123, clampExpandedPanelPos:342` (+13) | — |
| `ui/shell/pc-chat-info-drawer.js` (249L) | PC 宽屏飞讯右侧统一… | `PC_DRAWER_LS_DM:25, PC_DRAWER_LS_GROUP:24` (+8) | sh:dom·act:pc-info-drawer-toggle:192 |
| `ui/shell/pc-chat-inspector-actions.js` (185L) | PC 宽屏会话右侧栏 … | `INVITE_PLUS_SVG:21, KICK_X_SVG:22` (+5) | sh:dom |
| `ui/shell/pc-classic-rail.js` (168L) | PC 经典微信三栏模式… | `PC_CLASSIC_MID_MAX_W:17, bindPcClassicRail:102` (+3) | sh:events·ev:WORLDBOOK_STATE |
| `ui/shell/pc-companion.js` (399L) | PC 侧边伴随模式（#… | `COMPANION_DOCK_LEFT_CLS:15, COMPANION_DOCK_RIGHT_CLS:16` (+37) | sh:events·ev:WORLDBOOK_OPEN(+2)·act:pc-companion-mode:190(+2) |
| `ui/shell/pc-composer-resize.js` (202L) | PC 宽屏飞讯输入区紧… | `PC_COMPOSER_DEFAULT_H:9, PC_COMPOSER_HEIGHT_LS:13` (+10) | — |
| `ui/shell/pc-dialog-host.js` (134L) | PC 宽屏悬浮对话框宿… | `closePcDialogHost:79, isPcDialogOpen:74` (+1) | sh:dom |
| `ui/shell/pc-island-anchor.js` (70L) | PC 宽屏灵动岛左侧锚… | `computePcWideIslandAnchor:19` | — |
| `ui/shell/pc-profile-popover.js` (187L) | PC 顶栏左上角头像资… | `bindPcProfilePopover:149, closePcProfilePopover:116` (+4) | sh:dom(+2)·act:pc-companion-toggle:174 |
| `ui/shell/pc-rail-menu.js` (263L) | PC 经典三栏左下角 … | `RAIL_POPOVER_HTML:20, bindPcRailMenu:207` (+4) | sh:events(+1)·ev:WORLDBOOK_STATE·act:pc-companion-toggle:236 |
| `ui/shell/pc-settings-split.js` (218L) | PC 设置双栏（212… | `SETTINGS_PC_GROUPS:20, SETTINGS_PC_KEYS:25` (+12) | sh:dom |
| `ui/shell/pc-shell-wiring.js` (396L) | PC 模式外壳装配与外… | `bindPcShellFeatures:309, getNavStackFlags:28` (+14) | — |
| `ui/shell/pc-window-morph.js` (381L) | PC 端面板几何平滑变… | `bindMorphGuard:50, cancelDeferredMorphRender:80` (+6) | — |
| `ui/shell/phone-screen.js` (95L) | 手机端外层始终盖住酒馆… | `fitPhonePanel:70, releasePhoneScreen:57` (+3) | — |
| `ui/shell/shell-header.js` (250L) | 终端顶部栏（.fx-h… | `bindShellHeader:235, invokeHeaderBackOverride:213` (+5) | sh:dom |
| `ui/shell/shell-router.js` (387L) | 终端声明式视图路由器：… | `clearThinkPolling:20, closeAllViews:339` (+13) | — |
| `ui/shell/window-pos-visibility.js` (155L) | 「窗口位置」偏离默认位… | `DESKTOP_POSITION_KEY:14, FLOAT_POSITION_KEY:15` (+3) | sh:host |
| `ui/styles-bundle.js` (310L) | 终端核心样式注入与子应… | `ensureDialogueBeautifyFonts:225, ensureSubAppStyle:123` (+8) | — |
| `ui/tab-swipe.js` (345L) | 终端统一左右切页与右滑… | `bindRootTabSwipe:130, bindSwipeBackViews:220` | sh:dom |
| `ui/templates/index.js` (197L) | 终端 HTML 模板按… | `MINIAPPS_DISCOVER_CELL_HTML:53, getDiscoverPlaceholderHtml:163` (+4) | — |
## HTML 模板 (6)
- **`ui/shell/app-wallpaper.html` (36L)**：#id 共 9 个（`#fx-paper*`×8, `#fx-app*`×1）；区块 `#fx-app-paper:1-35`, `#fx-paper-state:2-2`
- **`ui/shell/classic-tabs.html` (31L)**：#id 共 2 个（`#fx-tab*`×1, `#fx-classic*`×1）；区块 `#fx-tab-unread-badge:5-5`, `#fx-classic-discover-badge:20-20`
- **`ui/shell/home-settings.html` (16L)**：#id 共 2 个（`#fx-home*`×2）；区块 `#fx-home-label:2-2`, `#fx-home-reset-layout:14-14`；`data-action`：`ios-reset-layout:14`
- **`ui/shell/mobile-home.html` (78L)**：#id 共 5 个（`#fx-app*`×4, `#fx-view*`×1）；区块 `#fx-view-home:1-77`, `#fx-app-moments-badge:72-72`, `#fx-app-forum-badge:73-73`, `#fx-app-bounty-badge:74-74`, `#fx-app-oracle-dot:75-75`；`data-action`：`radio-prev:37`, `radio-toggle:38`, `radio-next:39`
- **`ui/templates/modals.html` (149L)**：#id 共 41 个（`#fx-grm*`×17, `#fx-group*`×6, `#fx-proactive*`×6, `#fx-sig*`×5, `#fx-summary*`×2, `#fx-cancel*`×1）；区块 `#fx-group-modal:1-28`, `#fx-cancel-group:3-5`, `#fx-sig-modal:30-49`, `#fx-sig-cancel:32-34`, `#fx-summary-modal:51-71`, `#fx-close-summary:53-55`, `#fx-proactive-wl-modal:73-85`, `#fx-proactive-bl-modal:87-99`
- **`ui/templates/panel.html` (367L)**：#id 共 148 个（`#fx-me*`×18, `#fx-pc*`×15, `#fx-addchar*`×11, `#fx-view*`×8, `#fx-plus*`×7, `#fx-header*`×6）；区块 `#fx-backdrop:1-366`, `#fx-main-panel:2-365`, `#fx-unauth-mask:3-12`, `#fx-img-progress:14-18`, `#fx-pc-rail:20-36`, `#fx-view-add-char:219-252`, `#fx-view-cg:253-283`, `#fx-view-discover:284-289`；`data-action`：`pc-list-toggle:50`, `pc-open-profile:52`, `pc-edit-time:56`, `pc-companion-toggle:57`, `pc-close-terminal:58`, `pc-list-toggle:147`
## uiHooks 注册→调用清单 (94)
- **`index.js`**：applyLiveAvatarSrc:121→core/image-cache:312(+2)；buildContactList:118→core/contact-unlock:246(+33)；dismissBallNotify:141→无；dismissRedPacketToast:141→core/redpacket-claim-task:28(+4)；ensureModalsMounted:143→ui/group-modals-ui:164(+1)；ensureRouteMounted:142→ui/api-summary-modals-ui:27(+12)；handleForumBack:123→ui/forum-tab-ui:90(+1)；handleMainlineBountyDones:128→core/mainline-coordinator:263(+1)；handleOracleBack:123→ui/kit/view-routes:119；isPanelVisible:141→core/cg-floor-cards:172(+15)；markTabsDirty:142→core/mainline-coordinator:44(+4)；onTerminalPanelOpen:144→ui/shell-layout:310；openBountySettingsView:137→ui/bounty-tab-ui:343(+2)；openBountySubView:126→core/mainline-sms-cards:244(+2)；openCGGallery:140→core/cg-floor-cards:298；openChat:118→ui/bounty-tab-ui:160(+6)；openForumSettingsView:136→ui/me-tab-ui:308(+1)；openForumSubView:125→ui/ball-notify-bubble:197(+3)；openMomentsSettingsView:135→ui/me-tab-ui:307(+1)；openMomentsSubView:124→ui/ball-notify-bubble:195(+7)；openOracleSettingsView:138→ui/oracle-tab-ui:333(+4)；openRadioSubView:127→ui/ball-notify-bubble:201；openTerminalPanel:139→ui/ball-notify-bubble:203；openTerminalToChat:139→core/mainline-coordinator:313(+6)；openWalletView:123→ui/shell/mobile-home:112(+4)；refreshOracleDiscoverDot:123→core/oracle-engine:301(+2)；refreshWalletBalanceUI:129→core/economy-wallet:27(+2)；renderBountyView:122→core/bounty-engine:41(+7)；renderCgTab:121→core/cg-cache:235(+5)；renderChatMessages:118→core/availability-store:163(+45)；renderCheckpointsMonitor:139→core/mainline-coordinator:87(+4)；renderContactList:118→ui/char-tags-modal:279(+3)；renderDiscoverTab:121→core/forum-engine:284(+5)；renderEmojiPanel:120→core/emoji-system:251；renderForumView:122→core/forum-engine:48(+6)；renderMeTab:121→ui/kit/view-routes:57(+5)；renderMobileHome:116→ui/shell-layout:137(+2)；renderMomentsView:122→core/moments-engine:81(+7)；renderOracleView:122→core/oracle-engine:259(+8)；renderWalletView:123→ui/payment-pages-ui:220(+1)；restoreDraftFromMessages:120→core/send-delete:434；setPendingAttachment:120→无；showBallNotify:141→core/bounty-engine:132(+13)；showCgViewer:140→core/cg-floor-cards:194(+1)；showRedPacketToast:141→core/redpacket-engine:215；syncContactSelection:118→ui/shell/desktop-chat:225；syncTypingBubbleUI:119→core/chat-reply-runner:145(+4)；triggerPokeShake:119→core/poke-runner:97(+1)；updateChatRelBarUI:118→core/chat-reply-runner:223(+7)；updateCurrentTimeBarUI:117→core/economy-wallet:28(+2)；updateDiscoverBadge:123→core/bounty-engine:42(+12)；updateFloatingBallBadge:117→core/mainline-sync-store:84(+5)；updateGlobalBannerUI:117→core/availability-store:286(+31)；updateHomeArt:116→core/cg-floor-cards:172；updateHomeMessages:116→ui/shell-drag-ball:107；updateHomeRecord:116→core/radio-wiring:134(+5)；updateSendButtonIcon:119→core/send-delete:294(+7)
- **`core/miniapps-wiring.js`**：cleanupMiniappsView:104→ui/features/dialogue-beautify-panel:284(+2)；closeDialogueAvatarModal:101→ui/shell-layout:172；getMiniappsHeaderTitle:98→ui/kit/view-routes:124；handleMiniappsBack:97→ui/kit/view-routes:127(+1)；isDialogueAvatarModalOpen:102→无；openMiniappsAvatarEditor:100→无；openMiniappsSubView:99→ui/shell/lazy-mount:234(+3)；renderMiniappsView:96→index:182(+2)；syncDiscoverMiniappsPill:103→无
- **`unregistered`**：closeControlCente→ui/shell/ios-control-center:340(+1)；switchHomeMod→ui/shell/pc-shell-wiring:357(+1)
- **`ui/shell/ios-control-center.js`**：closeControlCenter:340→ui/shell/ios-control-center:344(+4)
- **`core/radio-wiring.js`**：closeRadioIfOpen:185→ui/kit/view-routes:166(+6)；closeRadioSettingsOverlay:182→ui/kit/view-routes:165(+1)；getPlayingCover:177→无；handleRadioBack:184→ui/kit/view-routes:168(+1)；homePlayer:166→ui/shell/ios-control-center:33(+6)；openRadioSettingsView:181→ui/me-tab-ui:310(+4)；openRadioView:183→index:127(+5)；syncDiscoverRadioPill:191→ui/moments-tab-ui:32(+4)；syncRadioClock:190→无；syncRadioTheme:189→ui/shell-layout:82
- **`ui/settings-modals-ui.js`**：confirmDialog:87→core/contact-ops:116(+7)；getChatScrollTop:103→core/send-delete:251(+1)；hasImgProgressUI:120→core/image-cache:316；isEmojiPanelVisible:119→core/emoji-system:250；promptDialog:87→无；removeChatRowsFromDom:105→core/proactive-reroll:167(+2)；setBatchBarVisible:97→core/send-delete:118(+1)；setChatScrollTop:104→core/send-delete:293(+1)；setEmojiRefreshSpinning:118→core/emoji-system:202(+1)；setImgProgressState:121→core/image-cache:318(+2)；updateBatchBarUI:88→core/send-delete:102
- **`ui/radio-host.js`**：getRadioHeaderActions:194→ui/kit/view-routes:139；getRadioHeaderTitle:193→ui/kit/view-routes:138；setRadioPanelVisible:192→ui/shell-layout:322(+1)
- **`ui/shell/pc-shell-wiring.js`**：switchHomeMode:357→ui/shell/ios-control-center:219(+3)
<!-- AUTO-GEN:END -->
