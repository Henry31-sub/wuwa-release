---
name: worldbook-writer
description: >-
  跨游戏通用的 SillyTavern 世界书（World Info / character_book）全流程一条龙写稿 Skill，重点涵盖角色条目（Pro 标准版与 Lite 精简版，含独立写稿子代理与四层精准精修）、主线/支线剧情大纲（✍️ 与 🎬️）以及普通世界观条目（地区、地点、组织、怪物、物品、食物、NPC），并内置鸣潮官方三站自动抓取脚本与通用语料清洗、质检脚本。当用户说「帮我写 XX 的资料」「写 XX 的 Pro/Lite 条目」「抓 XX 的官方资料和语料」「洗语料库」「把某段剧情写成世界书」「写一个地区/组织/世界观条目」时触发。
---

# Worldbook Writer（世界书全流程一条龙）

本 Skill 用于从「找资料 → 洗语料 → 写世界书条目 → 四层精准精修 → 自动质检」一条龙产出可直接导入 SillyTavern 角色书（`character_book`）的高质量条目。

适用于任意游戏、动漫、小说或原创世界观，内置**鸣潮（Wuthering Waves）**官方数据源自动抓取适配器与通用脚本。

---

## 一、默认执行原则（先看清再动手）

1. **默认全自动一条龙**：当用户说「帮我写 XX 的资料 / 帮我写 XX 的 Pro 条目 / 把某剧情写成条目」时，按流程一次性自动跑完「采集资料 → 清洗完整语料库 → 撰写条目 → 独立子代理写 Pro 性格 → 独立子代理四层精修 → 运行质检脚本 → 保存成品并汇总汇报」。
   - **只在以下情况暂停问用户**：查不到目标角色/剧情、官方材料严重缺失无法佐证、遇到影响全局走向的明显歧义，或用户明确说了「先让我看清单 / 先确认分部再写」。
2. **禁止编造，没线索就不写**：一切设定、经历、外貌和台词都必须来自核准官方资料或用户提供的原始素材。找不到的信息按「材料缺失」处理，直接省略该字段（不写 `未知` / `未公开` / `暂无`），最后在汇报里如实说明缺失项。
3. **纯角色扮演视角，零资料库腔与零幕后词**：世界书是给 AI 扮演用的，全文（含 `声部四·作者`、`<交互修正>`、`近期记忆`）不得出现 `官方资料`、`立绘`、`实机`、`抽卡`、`CV`、`五星`、`语音里`、`原台词`、`旧条目` 等戏外元数据词，严禁抄入检验报告编号（如 `RA123-G`、`EX01`、`A.A-01`、`R-III`、`频谱检验报告`），严禁写入任何提示词话术、幕后工作流词（如 `翻回语料`、`初稿`、`定稿`、`剧透`、`MBTI`、`视奸`、`底色衍生`）或游戏菜单术语（如 `伴星任务`）（`近期记忆`/`近期经历` 中可使用版本锚点如 `v2.1`）。
4. **原台词边界与标点规范**：语料库底本、剧情条目「必然触发台词/梗」、Lite「台词精选」必须逐字保留原文，不改写；清洗语料时须剥离**平行世界/校园活动 AU** 对话（如鸣潮 v3.8 索拉学院）并保护正史重合短句；Pro 性格自述与四声部基于完整干净语料贴合人设自然演绎；角色说话一字一顿的停顿统一用中文分隔号 `·`（如 `保·密~`），严禁用中文间空格表停顿；全文 0 破折号 `——`。
5. **写稿与改稿严格分开（Pro 性格核心要求）**：
   - 写 Pro 性格（`<{角色名}_Personality>`）的独立写稿代理**只看正向指引 + 整理好的行为反应清单 + 简短基本事实 + 完整未抽样语料库**，不要把禁词表、违规审核清单、长篇个人经历或其他角色成品喂给它，也不要让它自己去搜工作区里的其他文件；`性格自述` 严禁复读前面 YAML 已写清的 `人际牵绊` 名单、`个人喜好` 清单或 `个人经历`。
   - 成稿后再交给**独立的改稿与检查代理**做四层精准精修和红线清零。
6. **最强模型调度与锁定原则（强制）**：
   - Pro 性格写稿与四层精细改稿高度依赖文本语感、长文注意力和指令遵循能力，必须锁定最强文本模型（如 `Gemini Carbon (High)` / `Claude Opus 5.5 (High)`）。
   - **严禁盲传 `pro` 档降级**：普通 `invoke_subagent` 仅有 `inherit` / `flash_lite` / `flash` / `pro` 四个固定档位，且 `pro` 档在部分平台会映射到较弱的旧档模型，**严禁在主会话已是新模型时盲传 `pro` 档降级**。
   - **优先方案（`/swarm` 显式锁定最强模型）**：当需要指定 `Gemini Carbon (High)`（`gemini-4-carbon-high`）或 `Claude Opus 5.5 (High)`（`claude-opus-5-5-high`）执行 Pro 性格写稿与四层精修，且环境开放 `/swarm`（或用户已触发 `/swarm`；本 Skill 明确允许在需指定最强模型时调用 `swarm`）时，先调 `swarm{action:"models", all:true}` 获取实时模型 ID，再用 `swarm{action:"add", model:"gemini-4-carbon-high"}`（或 `claude-opus-5-5-high`）分两阶段启动：
     - **阶段一**：仅启动独立隔离的 `pro-writer`（公屏 brief 严禁含禁词表、审核清单或负面反例，要求将产出写入独立临时文件）；
     - **阶段二**：等 `pro-writer` 交稿后，再新增同样锁定最强模型的 `pro-editor` 进行拼装与四层精修，确保写稿阶段零污染。
   - **无 `/swarm` 时的处理**：若环境无法使用 `/swarm`，主会话已是最强模型时传 `inherit`；主会话非最强模型时直接告知用户切换主会话模型或用 `/swarm` 锁定，**严禁悄悄用弱档模型凑合**。GPT 系列、DeepSeek 等仅在确实无高端文本模型可用且获用户知情时作为最后替补。
7. **完整语料，不抽样**：两三万字的干净台词语料对现代模型完全可读，直接整份传给写稿 sub agent，不做随机抽样或强行删减（只做完全相同句的精准去重和元数据清理）。

---

## 二、工作目录约定（自动适配）

开工前先检查当前工作区是否已有 `WorldInfoWriter/` 目录，按所在环境自动落盘：

| 环境判断 | 资料与语料存放目录 | 成品输出目录 |
|---|---|---|
| 当前工作区存在 `WorldInfoWriter/` | `WorldInfoWriter/参考资料/{对象名}/` | `WorldInfoWriter/生成条目/`（或对应任务子目录） |
| 通用新工作区 | `./参考资料/{对象名}/` | `./生成条目/` |

**文件保护约定**：
- 用户放进来的原始素材文件（文件名不带 `_整理`、`_语料库`、`_官方档案`、`_汇编`、`_分析` 后缀）只读不改；
- 修改任何已有成品或草稿前，先在同目录留一份带 `.bak` 或时间戳的备份副本，不直接覆盖原稿（注意：不要在角色卡同步监听目录内放 `.bak` 临时文件）。

---

## 三、任务路由（第一步先判断类型，按需读取对应手册）

不要一次读完所有文档，按本次任务类型只读对应参考文件：

| 任务类型 | 典型触发说法 | 必读参考文件 |
|---|---|---|
| **角色条目（Pro / Lite）** | 帮我写 XX 的资料 / 写 XX 的 Pro 条目 / 写 XX 的 Lite | [references/data-collection.md](./references/data-collection.md) + [references/character-guide.md](./references/character-guide.md) |
| **Pro 性格写稿子代理** | 主代理派发 `<{角色名}_Personality>` 写稿时**专传给写稿子代理** | **仅传** [references/pro-personality-writer.md](./references/pro-personality-writer.md)（禁止传审核清单与禁词表） |
| **主线/支线剧情条目** | 把某版本主线写成剧情条目 / 写 ✍️ 和 🎬️ | [references/data-collection.md](./references/data-collection.md) + [references/story-guide.md](./references/story-guide.md) |
| **普通世界观条目** | 写地区/地点/组织/怪物/物品/食物/NPC 条目 | [references/data-collection.md](./references/data-collection.md) + [references/normal-entry-guide.md](./references/normal-entry-guide.md) |
| **成稿精修与审核子代理** | 成稿后派发改稿/检查子代理，或用户要求审稿/去 AI 味 | [references/post-edit-guide.md](./references/post-edit-guide.md) + [references/audit-checklist.md](./references/audit-checklist.md) + [references/banned-words.md](./references/banned-words.md) |
| **鸣潮数据源与专有规则** | 写鸣潮角色/剧情/设定，或用户未指定其他作品且位于鸣潮工作区 | [references/adapters/wuwa.md](./references/adapters/wuwa.md) |
| **对照格式范例** | 需要核对 Pro / Lite 实际排版结构时 | [examples/character-pro-example.md](./examples/character-pro-example.md) / [examples/character-lite-example.md](./examples/character-lite-example.md) |

---

## 四、角色 Pro 一条龙标准流水线（最常用路径）

当用户说「帮我写 XX 的资料」（未指定 Lite 时，角色默认确认是否写 Pro；若用户明确要 Pro 或直接要完整角色资料，按以下 6 步全自动推进）：

1. **步骤 1 · 收集官方资料与全量台词**
   - 鸣潮角色：直接运行自带零依赖采集脚本（相对本 Skill 根目录）：
     ```bash
     node <skill_dir>/scripts/fetch-wuwa.mjs character "<角色名>" --out "<资料目录>"
     ```
     脚本会自动从三大核准官方数据源拉取完整角色档案、异能力报告、角色故事、珍贵之物、全语音与全版本剧情台词，并输出 `{角色名}_官方档案.md` 与干净的全量 `{角色名}_语料库.md`。若该角色在剧情中曾用化名（如 `？？？`），可加 `--aliases "化名1,化名2"`。
   - 其他游戏/原创角色：读取用户提供的文件，或按 [references/data-collection.md](./references/data-collection.md) 抓取指定官方 Wiki / 文本库，再运行清洗脚本生成纯台词语料库：
     ```bash
     node <skill_dir>/scripts/clean-corpus.mjs --input "<原始文件1>" "<原始文件2>" --speaker "<角色名,别名>" --out "<资料目录>/<角色名>_语料库.md"
     ```
   - 外貌细节尽量结合官方立绘画面核对，避免仅靠文字猜测衣着配色或左右饰品位置。

2. **步骤 2 · 梳理时间线并写前半段档案（YAML + 可选 NSFW）**
   - 先在脑中或分析草稿里把零碎角色故事与剧情按**严格时间先后**排顺，理清「起因 → 行动 → 结果」。
   - 按 [references/character-guide.md](./references/character-guide.md) 写出完整的角色 YAML 档案（`基本信息`、`核心能力`、`外貌`、`个人喜好`、可选独立 `行为习惯`、`个人经历`、`近期记忆`、`人际牵绊`），以及（若用户/当前项目需要）`<{角色名}_NSFW>` 模块。
   - **体量与黄金尺度原则**：日常小动作与反复性行为习惯独立写在 YAML `行为习惯:` 块里，绝不塞进 `<Personality>` 复读；**`个人经历` 对齐黄金尺度（3～4 阶段、约 750～950 字、每条 70～120 字）**，讲清关键转折的完整因果与鲜明画面，既不 2 行干瘪带过，也绝不把五篇官方故事写成 1300～1550 字的小说复述流水账；`近期记忆` 每条约 35～75 字；四声部**每声部硬上限 `≤ 3` 条**；外观描写**抓大放小、少标左右、敬畏 3D 实机盲区**，严禁堆砌「不对称/非对称」和生僻服装黑话（`廓形`/`拼接`/`硬质机能`/`声痕窗` 等）。
   - **性爱经验分区原则（R18 卡适用）**：若角色卡规范在非幼女角色的 `基本信息` 中标明 `性爱经验: 处女`，在 `基本信息` 中保留；但 **`<角色名_NSFW>` 与 `<角色名_Personality>` 块内严禁出现 `处女`/`性爱经验`/`并无经验`/`没有经验`/`第一次`**；用户明确锁定的旧 `<NSFW>` 块（如幼女角色）必须一字不改原样保留。

3. **步骤 3 · 整理完整的「写稿输入清单」（独立落盘，严禁缩写丢项）**
   - 基于步骤 1 的全部资料与语料，整理出一份面向写稿代理的**完整干净输入文件**（例如 `scratch/{角色名}_writer_input.md`，去掉所有「官方」「推断」来源标注，不塞入长篇生平，**严禁在派发 brief 里口头压缩成几行提纲**），必须逐条（bullet points）列齐以下 4 块内容：
     1. **明确自我介绍开场、短段衔接与呼吸感要求**：第一句必须独立起势回应「自我介绍」引导语（如「让我做个自我介绍？……」），紧接着用自然口语衔接过渡到下文；采用**短自然段（约 8～11 段，每段只聊一件事）**，充分保留角色的**口气词、口语虚词和停顿呼吸**，**严禁为了控字数删减口气词与虚词**，也**严禁在自述里复读 YAML 已经写清的 `个人喜好`（爱喝什么、讨厌什么味道、怕冷怕热）或 `行为习惯` 清单**；
     2. **角色内在性格与待人处事法则 + 3～5 条一句话成因**（面对夸赞/说教/强敌/不同人时的态度与反差，聚焦「她怎么看世界、怎么跟人打交道、怎么看待主角」）；
     3. **待自然融入自述的精选原台词（5～8 句）+ 高频标点与说话节奏清单**（标注角色特有的高频标点习惯如省略号 `……`、波浪号 `~`、停顿符 `·` 与口癖，不只泛泛写理念）；
     4. **基本事实摘要（≤10 行）与双时间线/秘密边界**（姓名、公开身份、当前状态、核心关系称呼与态度、常驻段不可提前剧透的支线边界）。
   - 同时准备好完整干净语料库 `{角色名}_语料库.md` 的绝对路径（整份全量，不抽样）。

4. **步骤 4 · 阶段一：派发锁定最强模型的独立「写稿代理」（只写 `<{角色名}_Personality>`）**
   - 按「最强模型调度与锁定原则」启动独立隔离的 `pro-writer`：优先 `swarm{action:"models", all:true}` 后用 `swarm{action:"add", model:"gemini-4-carbon-high"}`（或 `claude-opus-5-5-high`）锁定最强模型；无 `/swarm` 时仅在主会话已是最强模型下用 `invoke_subagent(..., inherit)`，严禁盲传 `pro` 档降级。
   - **硬性阅读顺序 + 严禁偷懒缩写**：必须把 [references/pro-personality-writer.md](./references/pro-personality-writer.md) 原文路径、步骤 3 落盘的完整输入清单文件路径，以及 `{角色名}_语料库.md` 路径**原样全部交给 `pro-writer`**，强制要求它按顺序通读：① `pro-personality-writer.md` 原文 → ② 完整写稿输入清单（逐条覆盖，不得漏项）→ ③ **动笔前的最后一步全量通读 `{角色名}_语料库.md`**。
   - **Carbon 日中双语压古风技巧**：当使用 **Gemini Carbon** 写现代二次元/轻小说风格角色时，为压制 Carbon 易出「半文半白 / 古风评书腔」的毛病，要求 `pro-writer` **先用现代日式轻小说/二次元口语写出日语初稿（写入临时文件），再逐段自然意译为现代轻小说风格中文**（带点轻小说感或微翻译腔无妨，彻底摆脱古风味；若角色本身即古风/传统国风人设则按原声口直写，不强套此法）。
   - **禁止主会话硬塞补丁**：写完后若发现遗漏行为习惯、原台词或开场引导语，严禁由主会话往现成句子里硬插词条缝合（极易写出逻辑断层病句），必须先补全输入清单文件，再重新派发 `pro-writer` 按完整流程重写。
   - 公屏 brief / 任务说明中**严禁包含禁词表、审核清单或负面反例**，明确要求 `pro-writer` **不要读取、搜索或打开工作区里的其他任何文件**，并将产出的 `<{角色名}_Personality>` 写入独立临时文件。
   - 等 `pro-writer` 交稿后，再进入步骤 5。

5. **步骤 5 · 阶段二：派发锁定最强模型的独立「改稿与检查代理」（拼装与四层精准精修）**
   - 等 `pro-writer` 交付后再新增 `pro-editor`（同样通过 `swarm{action:"add", model:"..."}` 锁定最强模型，或无 `/swarm` 时在主会话已是最强模型下用 `inherit`），确保写稿阶段零污染。
   - 把拼装好的完整角色条目初稿（或前半段档案 + `pro-writer` 临时稿）+ 原语料库路径（同样建议在动手改稿前最后通读，用于保护角色原口癖、标点习惯与现代轻小说质感不被洗平或改回古风半文半白）+ 三份成稿检查手册（[references/post-edit-guide.md](./references/post-edit-guide.md)、[references/audit-checklist.md](./references/audit-checklist.md)、[references/banned-words.md](./references/banned-words.md)）交给 `pro-editor`。
   - 若当前环境已安装 `yokenken-editor`、`wenfengyouhua-hesitation`、`qu-ai-wei` 三个文风 Skill，改稿代理优先调用对应原 Skill 执行第 2、3、4 层；未安装时直接按 `post-edit-guide.md` 内置规则逐层精修。
   - 按四层顺序改透并复核：
     - 第 1 层：结构完整、7 维行为落地、`性格自述` 不复读前面 YAML 已写清的 `个人经历`/`个人喜好` 清单/`人际牵绊` 名单、主角人称与视角一致、无舞台旁白括号、四声部各自成立、12 大类违规扫雷，全文（含 `声部四·作者`、`<交互修正>`、`近期记忆`）零提示词话术、零幕后工作流词（`翻回语料`/`初稿`/`定稿`/`剧透`）、零游戏菜单术语（`伴星任务`）；
     - 第 2 层：九种空洞变体与复调八股清零；
     - 第 3 层：H1–H9 犹疑与口吻校准、去报告腔、补足自然口语尾巴词与舒缓词、作者声部内化；
     - 第 4 层：简体中文去 AI 味、禁词表清零、0 破折号 `——`、一字一顿停顿统一用中文分隔号 `·` 不用空格，同时对照语料库守住角色原本的口癖和节奏。

6. **步骤 6 · 自动质检脚本验收与汇报交付**
   - 将精修后的最终稿写入目标成品路径（Pro 舒适体量 **`5600～6800 token`**，基准 5000～7000，含超长原卡高光剧情可宽限至 7500），并运行自动质检脚本：
     ```bash
     node <skill_dir>/scripts/check-entry.mjs "<成品文件路径>" --type pro
     # 配套 Pro 的 Lite 核验（含逐字原台词比对与 <=2000 token 硬检）：
     node <skill_dir>/scripts/check-entry.mjs "<Lite路径>" --type lite --paired-lite --corpus "<语料库路径>"
     ```
   - 质检脚本支持 `--exempt-classical`（豁免古风角色评书词）、`--lite-only`（NPC 单 Lite 模式）、`--locked-nsfw <旧Pro路径>`（锁定 NSFW 块逐字 100% 核验与跳过块内扫描）。报错则立即修正再跑，直到 0 违规通过。
   - **大批量重置/改旧库时**：按 `references/character-guide.md` 第六节执行「先 S/A/B/C/D 分档评估与三类设定差异清查 → 严格一角一命隔离跑写稿/精修完事即销毁 → 全量脚本回归验收」。
   - 向用户一次性汇报：成品路径、资料与语料库路径、采集来源与数据量、未能核实而省略的缺料项、四层精修主要改动点以及脚本质检结果。

---

## 五、其他三类条目速查路径

- **角色 Lite（精简卡：配套 Pro 的女性角色 Lite 硬上限 ≤ 2000 token，目标 1850～1960；无 Pro 纯 Lite ~2500；非核心 NPC 合并为单条无后缀 Lite 1100～1900 token）**：跑步骤 1 抓资料与洗洁净语料（剥离平行 AU）→ 按 [references/character-guide.md](./references/character-guide.md) 写固定 8 模块（不写 `说话方式`、`交互要点` 注水项，`台词精选` 选 8～10 句逐字日常原台词，NPC 单 Lite 可放宽至 5～10 句，严禁混入战斗喊话或 NSFW 台词）→ 派独立检查代理盲读精修 → 跑 `check-entry.mjs --type lite --corpus "<语料库>"` 验收交付。
- **主线/支线剧情（✍️ + 🎬️）**：收集原台词（鸣潮可用 `fetch-wuwa.mjs story "<任务名>"`）+ 可选 ASR / 解说 → 按 [references/story-guide.md](./references/story-guide.md) 补全原台词、正序理顺时间线、自动按篇幅分部写出各 `P{N}.md` 与梗概 `v{版本}_梗概.md` → 过空洞变体、禁词表与 0 破折号 → 跑 `check-entry.mjs --type story` 验收交付。
- **普通世界观条目**：收集设定资料 → 按 [references/normal-entry-guide.md](./references/normal-entry-guide.md) 选定 XML 类型与 Markdown 写法（设定档案式 / 清单式 / NPC 档案式）并配好精准触发关键词（`keys`）→ 去空洞与禁词检查 → 跑 `check-entry.mjs --type normal` 验收交付。

---

## 六、内置脚本速查

三个脚本均只需 **Node.js ≥ 18**，零第三方依赖：

| 脚本 | 用途 | 常用命令 |
|---|---|---|
| `scripts/fetch-wuwa.mjs` | 鸣潮三站官方资料与全量台词自动采集 | `node scripts/fetch-wuwa.mjs character "角色名" --out "./参考资料/角色名"`<br>`node scripts/fetch-wuwa.mjs story "任务名" --out "./参考资料/剧情名"`<br>`node scripts/fetch-wuwa.mjs search "关键词"` |
| `scripts/clean-corpus.mjs` | 跨游戏通用台词语料清洗（去元数据、全量不抽样） | `node scripts/clean-corpus.mjs --input file1.txt file2.txt --speaker "角色名,别名" --out "./参考资料/角色名/角色名_语料库.md"` |
| `scripts/check-entry.mjs` | 通用成稿质检（禁词/破折号/元数据/标签/引号/体量） | `node scripts/check-entry.mjs "./生成条目/角色名_Pro.md" --type pro` |
