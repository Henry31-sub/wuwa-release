# terminal / forum — 索拉论坛

> 论坛帖子引擎、列表/详情/发帖/猜测弹窗与论坛设置（自动生成，勿手改；返回总览见 [../INDEX.md](../INDEX.md)）。

<!-- AUTO-GEN:START -->
## JS 模块 (18)
| 文件(行) | 职责摘要 | 导出/顶层符号(:行号) | 依赖与契约 |
|---|---|---|---|
| `core/forum-engine.js` (390L) | 索拉论坛 AI 生成引擎（世界书论坛设定主动注入、地区随机关键词+角色… | `cancelQueuedForumPostTasks:183, checkAutoForumTrigger:372, hasPendingForumTask:177, processForumTask:217, registerForumTaskHandler:194, requestForumFeed:298, requestForumPostReplies:337` | — |
| `core/forum-helpers.js` (380L) | 索拉论坛纯辅助函数：配置校验、存档自愈、AI 帖文条目构造与世界书设定… | `DEFAULT_PERSONA:24, FORUM_DEEPSEEK_TEMPLATE:21, applyForumReplyLikesAndTiming:350, buildAiForumFeedEntries:172, buildForumGuguEmojiBlock:317, collectPostHiddenRoleKeys:336, emptyForumStore:38, emptyHotWords:30` (+4) | — |
| `core/forum-mutations.js` (360L) | 索拉论坛写入操作层：玩家发帖/回帖/点赞/删帖删评、AI 生成落盘与正… | `addPlayerForumPost:22, addPlayerForumReply:63, applyAiForumFeed:174, applyAiForumReplies:224, deleteForumPost:149, deleteForumReply:160, dismissForumSeed:338, enqueueForumSeeds:315` (+3) | — |
| `core/forum-planner.js` (317L) | 索拉论坛五区好友解锁门禁、随机参考角色与世界书关键词抽样、Ticket… | `buildForumMainlineDigest:282, buildForumPlan:185, charMatchesForumRegion:44, getForumUnlockStatus:59, getForumWorldContext:167, getMainlineSyncedForumPostIds:278, getMainlineSyncedForumPosts:259, getUnlockedContactSet:39` (+5) | — |
| `core/forum-store.js` (298L) | 索拉论坛配置管理、基础存档读写、ID 自愈、马甲持久化、未读统计与时间… | `DEFAULT_FORUM_CONFIG:33, clearAllForum:286, emptyForumStore:82, getForumAutoState:117, getForumConfig:100, getForumGameDayKey:203, getForumNotifications:255, getForumPersonaStored:231` (+14) | — |
| `core/forum-world-keywords.js` (389L) | 从绑定世界书动态提取各地区论坛/委托关键词、次要扫描词与动态角色地区缓存 | `buildDynamicForumKeywordIndex:139, extractWorldbookCharRegions:124, getCachedWorldbookCharRegion:373, invalidateForumKeywordCache:379, sampleDynamicBountyKeywords:324, sampleDynamicForumKeywords:262, updateWorldbookCharRegionCache:366` | — |
| `data/forum-config.js` (222L) | 索拉论坛五区配置、地区好友解锁门槛、多属地预设、静态兜底关键词锚点池与… | `FORUM_CHANNELS:12, FORUM_CHANNEL_MAP:66, FORUM_FALLBACK_KEYWORDS:132, FORUM_IP_PRESETS:68, FORUM_KNOWN_ALIASES:191, FORUM_RANDOM_NICKS:100, FORUM_REFRESH_OPTIONS:122, FORUM_UNLOCK_MIN_FRIENDS:10` (+3) | — |
| `data/forum-parser.js` (252L) | 索拉论坛 AI 响应高容错纯 JSON 提取、防冒充校验、楼层/楼中楼… | `parseForumAiResponse:121` | — |
| `data/forum-prompts.js` (247L) | 索拉论坛提示词构造（多板块开放属地网感、0~1 角色乱入、评论点赞与 … | `FORUM_COT_PROMPT:65, FORUM_FORMAT_LOCK:21, FORUM_RULE_PROMPT:27, buildForumUserInput:143, parseForumAiResponse:14` | — |
| `ui/forum-compose-ui.js` (295L) | 索拉论坛底部发帖抽屉与刷新选择抽屉控制（基于 dialog / toa… | `bindForumComposeEvents:177, clearPendingForumPhoto:41, clearPendingForumScene:56, closeForumSheets:80, handleForumSheetAction:220, isForumSheetOpen:88, openComposeSheet:114, openForumEmojiPicker:29` (+3) | shared:utils/dom |
| `ui/forum-detail-ui.js` (332L) | 索拉论坛帖子详情侧滑层控制器（基于 dialog / toast，管理… | `closePostDetail:198, getDetailPostId:47, handleForumDetailAction:254, isForumPcSplitActive:83, openPostDetail:163, renderForumDetail:139, resetForumDetailState:49, resizeForumReplyInput:38` (+4) | — |
| `ui/forum-guess-ui.js` (186L) | 索拉论坛「乱入角色马甲竞猜」弹窗（基于 dialog / list-w… | `bindForumGuessEvents:152, buildForumMaskParts:25, handleForumGuessAction:156, openForumGuessModal:98` | shared:utils/dom · act:pick-guess-char:133 |
| `ui/forum-modals-render.js` (147L) | 索拉论坛底部刷新/发帖弹窗、正文可见摘要弹窗、互动通知弹窗渲染与 FL… | `applyFlipAvatarMotion:118, buildForumComposeForumsHtml:66, buildForumDigestModalContent:80, buildForumNotifModalHtml:104, buildForumRefreshSheetHtml:30, buildLogoImgHtml:19, countForumReplies:25, hashForumColor:15` | shared:utils/dom |
| `ui/forum-persona-ui.js` (216L) | 索拉论坛「我的马甲」（昵称 + IP 属地自动识别/手动设置，基于 d… | `bindForumPersonaEvents:131, closeForumPersonaSheet:123, detectAutoForumIp:27, getForumPersona:57, isForumPersonaSheetOpen:127, openForumPersonaSheet:109, renderPersonaBars:66` | shared:utils/dom |
| `ui/forum-render.js` (295L) | 索拉论坛列表、锁态多区入口、renderChipBar 热议栏、乱入问… | `applyFlipAvatarMotion:28, buildForumComposeForumsHtml:28, buildForumDetailHtml:212, buildForumDigestModalContent:28, buildForumDockHtml:95, buildForumFeedHtml:125, buildForumGridHtml:77, buildForumHotBarHtml:106` (+7) | shared:utils/dom |
| `ui/forum-settings-ui.js` (128L) | 索拉论坛二级设置页（基于 settings-form 与 dialog… | `bindForumSettingsEvents:74, fillForumSettingsUI:57, openForumSettingsView:67` | shared:utils/dom |
| `ui/forum-tab-helpers.js` (400L) | 索拉论坛模板挂载、shell-header 顶栏协调、舞台/热议与摘要… | `applyForumHeaderChrome:103, bindForumSearchBar:209, bindForumWorldbookSync:73, handleForumViewClick:308, markForumBackButtonClick:86, mountForumTemplate:40, openForumDigestDialog:274, openForumNotifDialog:284` (+3) | shared:utils/dom,contracts/events · ev:WORLDBOOK_SYNCED |
| `ui/forum-tab-ui.js` (395L) | 发现页「索拉论坛」前端主控（shell-header/router、U… | `doOpenPostDetail:191, getForumListScroller:42, handleForumBack:277, mountAndBindForumUI:328, openForumDigestModal:240, openForumSubView:287, renderForumView:242, resetForumUiForChatChange:317` | shared:utils/dom |
## HTML 模板 (1)
- **`ui/templates/forum-view.html` (381L)**：#id 共 99 个（`#fx-frm*`×82, `#fx-tpl*`×4, `#fx-forum*`×3, `#fx-discover*`×2, `#fx-view*`×2, `#val-frmposts*`×1）；区块 `#fx-tpl-forum-discover-cell:2-13`, `#fx-discover-open-forum:4-11`, `#fx-tpl-forum-hdr-btns:15-29`, `#fx-forum-search-btn:16-21`, `#fx-forum-plus-btn:22-28`, `#fx-tpl-forum-popover:31-55`, `#fx-forum-popover:32-54`, `#fx-frm-pop-sort:33-37`
<!-- AUTO-GEN:END -->
