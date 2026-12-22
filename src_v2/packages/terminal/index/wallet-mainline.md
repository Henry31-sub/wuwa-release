# terminal / wallet-mainline — 贝币钱包与正文联动

> 贝币账本、转账、红包引擎、支付页、正文飞讯联动、小程序与正文美化（自动生成，勿手改；返回总览见 [../INDEX.md](../INDEX.md)）。

<!-- AUTO-GEN:START -->
## JS 模块 (45)
| 文件(行) | 职责摘要 | 导出/顶层符号(:行号) | 依赖与契约 |
|---|---|---|---|
| `core/dialogue-avatar-presets.js` (276L) | 角色与「我（主角）」可视化头像预设… | `buildCharacterAvatarPresets:73, buildManageableDialogueActors:190` | sh:actor-identity(+1) |
| `core/dialogue-avatar-resolver.js` (391L) | 正文美化发言人头像解析器（五拓扑漂… | `PLAYER_DIALOGUE_KEY:42, ROVER_KEY_FEMALE:42` (+12) | sh:actor-identity(+1) |
| `core/dialogue-beautify.js` (398L) | 酒馆正文对话 DOM 增强引擎（微… | `attachDialogueMvuListener:286, buildDialogueVideoElement:23` (+7) | sh:events(+2)·ev:DIALOGUE_BEAUTIFY_CHANGED(+1) |
| `core/dialogue-card-renderer.js` (385L) | 正文美化卡片 DOM 渲染器（3 … | `buildDialogueVideoElement:68, computeUtterancesTextSig:267` (+5) | — |
| `core/dialogue-dom-nodes.js` (374L) | 正文美化深层 DOM 遍历、DAL… | `EXCLUDED_SLOT_SEL:13, PROTECTED_SEL:20` (+14) | sh:dom |
| `core/dialogue-media-cache.js` (395L) | 正文美化动态头像视频非阻塞 Ind… | `clearVideoCache:281, deleteDialogueAvatarBlob:323` (+12) | sh:image-validation |
| `core/dialogue-media-decision.js` (327L) | 正文美化 5 处单一真源头像媒体与… | `ALT1_STATIC_RE:9, ALT2_STATIC_RE:10` (+11) | sh:character-assets |
| `core/dialogue-parser.js` (276L) | 正文中文对白高容错语法解析与同角色… | `groupConsecutiveDialogues:251, isValidSpeakerName:43` (+1) | — |
| `core/dialogue-rover-context.js` (299L) | 漂泊者 / 玩家 / NPC漂泊者… | `DEFAULT_ST_PERSONA_AVATAR_RE:18, ROVER_SPEAKER_ALIASES:20` (+5) | sh:actor-identity |
| `core/dialogue-stream-cache.js` (213L) | 正文美化流式零闪烁活体卡片复用池、… | `CONTENT_CONTAINER_SEL:10, clearAllFloorCardCaches:208` (+11) | sh:dom |
| `core/economy-wallet.js` (379L) | 贝币原子读写、MVU 只读账本 `… | `applyWalletTransaction:66, emitTerminalMvuUpdated:39` (+8) | sh:economy-constants |
| `core/mainline-chat-scope.js` (28L) | 正文联动异步工作绑定原生聊天身份，… | `assertMainlineChatScope:21, captureMainlineChatScope:9` (+2) | — |
| `core/mainline-coordinator.js` (402L) | 正文 ↔ 飞讯联动总协调器（生命周… | `checkAndFireDueCheckpoints:137, deleteCheckpointById:192` (+5) | sh:feixun-mainline |
| `core/mainline-parser.js` (334L) | 酒馆正文 ↔ 飞讯终端联动标签解析… | `computeMainlineHash:42, decodeXmlEntities:20` (+12) | sh:actor-identity |
| `core/mainline-sms-cards.js` (310L) | 酒馆正文 <fx_msg> 内联飞… | `initMainlineSmsCardObserver:224, renderAllMainlineSmsCards:187` | sh:dom |
| `core/mainline-sms-render.js` (245L) | 正文 <fx_msg> / <fx… | `createBountyDonePill:48, createTransferPill:32` (+5) | sh:dom(+2) |
| `core/mainline-sync-helpers.js` (253L) | 正文联动世界书开关、联系人解锁、自… | `applyMainlineGroups:110, ensureMainlineCharsUnlocked:42` (+2) | — |
| `core/mainline-sync-store.js` (278L) | 正文联动数据同步层：消息入库、双向… | `applyMainlineGroups:25, backfillMainlineMessages:255` (+5) | — |
| `core/mainline-time.js` (242L) | 索拉里斯历法分钟换算、正文消息时间… | `formatMinutesToSolaris:15, normalizeSolarisMsgTime:56` (+2) | — |
| `core/miniapps-store.js` (388L) | 终端小程序配置持久化（酒馆全局变量… | `DEFAULT_DIALOGUE_BEAUTIFY_CFG:20, DIALOGUE_WORLDBOOK_ENTRY_NAME:16` (+19) | sh:actor-identity(+2)·ev:DIALOGUE_BEAUTIFY_CHANGED |
| `core/miniapps-wiring.js` (210L) | 小程序运行时装配、世界书开关对账、… | `initMiniappsWiring:73, teardownMiniappsWiring:202` | sh:events(+1)·ev:WORLDBOOK_SYNCED(+1) |
| `core/payment-engine.js` (29L) | 转账与群聊红包引擎统一出口 | `advancePendingRedPackets:21, applyAiTransferActions:6` (+13) | — |
| `core/redpacket-claim-task.js` (142L) | 群聊红包主队列领取任务调度（可唤醒… | `clearRedPacketTimersForGroup:31, disposePaymentTimers:26` (+6) | sh:economy-constants |
| `core/redpacket-engine.js` (428L) | 飞讯私聊与群聊统一红包分发（50,… | `activateRedPacketClaimSchedule:43, advancePendingRedPackets:400` (+9) | sh:feixun-log-format(+1) |
| `core/redpacket-helpers.js` (361L) | 红包校验、日志落盘与回滚辅助、私聊… | `appendRedPacketLogEntry:251, appendRedPacketMvuLine:214` (+14) | sh:feixun-log-format(+1) |
| `core/redpacket-reaction.js` (193L) | 群聊红包缓慢抢领时间线生成、上下文… | `buildPendingScheduleForRedPacket:40, computeBestLuckyClaim:25` (+6) | sh:economy-constants |
| `core/time-quote.js` (333L) | 索拉里斯游戏内时间解析/分隔/校验… | `buildFeixunIdentitySuffix:308, buildFeixunUserIdentityBlock:320` (+20) | sh:actor-identity(+1) |
| `core/transfer-engine.js` (394L) | 飞讯私聊与群聊定向双向转账（玩家转… | `appendPaymentSystemNotice:35, applyAiTransferActions:35` (+5) | sh:feixun-log-format(+1) |
| `core/transfer-helpers.js` (206L) | 飞讯收付款系统提示、表情清单与 A… | `appendPaymentSystemNotice:23, applyAiTransferActions:57` (+4) | sh:feixun-log-format(+1) |
| `data/dialogue-avatars-data.js` (311L) | 正文美化角色头像静态字典（动态 M… | `DEFAULT_ACTOR_ACCENT_RGB:309, DEFAULT_PLAYER_ACCENT_RGB:310` (+17) | sh:actor-identity(+1) |
| `data/dialogue-dynamic-videos.js` (99L) | 正文美化动态头像 MP4 自托管路… | `WUWA_DYNAMIC_VIDEO_SLUG_MAP:9, buildWuwaDynamicVideoUrls:94` | sh:github-assets |
| `data/miniapps-registry.js` (100L) | 终端「小程序」插件注册表（每个小程… | `MINI_APPS:42, getEnabledMiniAppsCount:89` (+1) | — |
| `ui/features/dialogue-avatar-cropper.js` (387L) | 头像弹窗内嵌交互式 Canvas … | `buildAvatarModalDialogHtml:61, buildAvatarTileMediaHtml:11` (+4) | sh:dom·act:avm-pick-fav:55(+5) |
| `ui/features/dialogue-avatar-editor.js` (391L) | 正文美化头像选择器（双模式：终端内… | `closeDialogueAvatarModal:263, isDialogueAvatarModalOpen:260` (+2) | sh:dom(+2)·act:avm-color-input:323(+1) |
| `ui/features/dialogue-beautify-panel.js` (395L) | 「正文美化」设置面板（复用原生 .… | `cleanupDialoguePanelPage:39, handleDialoguePanelAction:306` (+5) | sh:dom(+1)·act:db-edit-actor:169(+15) |
| `ui/features/dialogue-thumb-viewport.js` (325L) | 角色头像网格 WYSIWYG 视口… | `captureVideoFramePoster:57, mountActorThumbViewport:117` | — |
| `ui/features/miniapps-hub.js` (370L) | 终端「小程序」通用容器控制器：纯插… | `cleanupMiniappsView:43, getMiniappsHeaderTitle:64` (+6) | sh:dom·act:ma-open-app:104(+3) |
| `ui/mainline-settings-ui.js` (121L) | 飞讯设置内「正文联动」分组渲染与独… | `bindMainlineSettingsEvents:69, fillMainlineSettingsUI:51` (+2) | sh:dom |
| `ui/payment-form-core.js` (304L) | 共享转账与发红包表单核心（PC 紧… | `bindDigitsOnly:32, formatThousandsDigits:24` (+2) | sh:dom(+2)·act:pay-target-change:102(+3) |
| `ui/payment-icons.js` (75L) | 微信风精绘矢量 SVG 图标库（红… | `COMPOSER_REDPACKET_SVG:47, COMPOSER_TRANSFER_SVG:40` (+5) | — |
| `ui/payment-modals-ui.js` (251L) | 转账收退弹窗（含群聊三态权限矩阵）… | `openRedPacketDetailView:169, openRedPacketModal:107` (+1) | sh:dom(+2)·act:refund:73(+7) |
| `ui/payment-pages-ui.js` (265L) | 指纹验证、统一转账与发红包入口（P… | `disposePaymentViewStores:26, ensurePaymentOverlayView:49` (+7) | sh:dom(+1) |
| `ui/payment-ui.js` (25L) | 飞讯转账、红包、指纹验证与贝币钱包… | `isPcWideModalMode:6, openFingerprintVerifyModal:6` (+9) | — |
| `ui/redpacket-toast.js` (86L) | 红包提醒统一兼容出口：桌面收起态委… | `dismissBallNotify:17, dismissRedPacketToast:43` (+2) | sh:dom |
| `ui/wallet-view-ui.js` (228L) | 贝币钱包工作区（PC 宽屏双栏 @… | `openWalletView:56, renderWalletView:78` | sh:dom(+2)·act:wallet-transfer:126(+4) |
<!-- AUTO-GEN:END -->
