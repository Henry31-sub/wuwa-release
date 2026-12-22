---
name: wuwa-swarm-dev
description: >-
  Autonomous end-to-end /swarm coding workflow for WuWaWorks V2 (`src_v2/`).
  Use on BOTH trigger paths: (1) whenever the user explicitly invokes `/swarm`
  for a WuWaWorks coding task, and (2) automatically for complex multi-file
  (>=3 files), cross-module/cross-package, new UI tab/panel/feature, structural
  refactor, or UX-heavy visual+logic changes even without `/swarm`. Skip for
  small bugfixes, 1-2 file minor tweaks, copy edits, or isolated CSS adjustments
  (handle those directly without swarm overhead).
---

# WuWaWorks Complex Coding Swarm Workflow (`wuwa-swarm-dev`)

> **Explicit `swarm` Tool Authorization & Dual-Trigger Autonomous Mandate**
> - **Trigger Path 1 — Explicit `/swarm` Invocation**: Whenever the user explicitly invokes `/swarm` for a WuWaWorks coding task, follow this skill's exact 4-phase pipeline (role-based model split: `gemini-4-neon-xhigh` for research/review, `gemini-4-neon-medium` for impl/capture/fix/sync -> parallel research -> disjoint impl -> 3-role independent review [`code-reviewer` (`xhigh`) + `visual-capture` (`medium`) + `visual-critic` (`xhigh`) 美形细审] + scorecard + 1-2 polish ideas -> iterative polish loop -> `v2:index` + `v2:check` + `dev_card` sync).
> - **Trigger Path 2 — Automatic Complex-Task Routing (No `/swarm` Typed)**: Reading this skill explicitly instructs and authorizes the main agent (Coordinator) to call the `swarm` tool directly for qualifying complex coding tasks — satisfying the `swarm` tool's *"a skill you read explicitly instructs you to call it"* gate even when the user did not type `/swarm`.
> - **End-to-End Autonomous Execution**: This workspace authorizes running the full pipeline **without pausing mid-way for `/plan` approval or user confirmation**, delivering a verified result ready for user acceptance.
> - **Exception — When to Pause**: Only pause to ask the user on genuinely irreversible/destructive choices or unresolvable product-level ambiguity.
> - **Production Gate (Always Preserved)**: Never run `npm run v2:deploy:beta` or `npm run github:push` automatically unless the user explicitly asks to release/push. Default finish line is local `dev_card` (`WuWa Solaris-3 MVU Dev`) synced and verified.
> - **Recursion Guard**: If the current session is already a Swarm Worker (`<swarm_worker>`) or subagent, ignore this workflow and execute your assigned brief directly.

---

## 1. Triage Gate (When to Run vs Skip)

| Task Type | Examples | Action |
|---|---|---|
| **Small / Focused Edit** | Single bugfix, 1-2 file local patch, minor CSS tweak, copy fix, isolated test addition (when user did not invoke `/swarm`) | **Skip Swarm** — edit directly, run `npm run v2:check`, sync `dev_card`. |
| **Explicit `/swarm` Coding Task** | User explicitly typed `/swarm` for a WuWaWorks code/UI task | **Run this Swarm Workflow** as the standard WuWaWorks 4-phase pipeline. |
| **Complex Coding Task (Auto)** | `>=3` files or cross-module/cross-package changes, new UI tab/panel/feature, visual+state+test refactor, layout/theme overhaul, or user asks for "大改 / 重构 / 上 swarm" | **Run this Swarm Workflow** autonomously end-to-end without waiting for `/swarm` or `/plan`. |

---

## 2. Swarm Setup, Model Policy & Coordinator Discipline

1. **Role-Based Model Policy (Exact Model IDs)**:
   - **Research & Review (`gemini-4-neon-xhigh` / `Gemini Neon (XHigh)`)**: Default for `research-*`, `audit-*`, `code-reviewer*`, and `visual-critic*`（美形细审专员）.
   - **Execution / Impl / Capture / Fix / Sync (`gemini-4-neon-medium` / `Gemini Neon (Medium)`)**: Default for `impl-*`, `fix-*`, `visual-capture*`（专职截图与粗检）, `docs-*`, and `sync-*`.
   - Pin the role's model explicitly in `swarm{action:"add", model:"..."}` (omit `model` only when that role's default matches the Coordinator's own model; call `swarm{action:"models", all:true}` first if needed).
   - **User Override**: If the user explicitly specifies another model for the current run, honor the user's explicit model choice.
   - **Quota / Capacity Fallback**: If any tier hits quota or capacity limits, switch the worker in-place with `swarm{action:"model", ...}` — **never** `kill` + `add`.
2. **Swarm Initialization**:
   - Name the swarm immediately: `swarm{action:"title", title:"<concise goal>"}`.
   - **Swarm UI Overview (`swarm_pane`)**: If `swarm_pane` is in the skill list, read it before briefing workers and maintain `<appData>/brain/<your-conversation-id>/.system_generated/swarm/plan.json` (`goal.{title,line}`, `tasks`, `threads`) whenever workers or phases change.
   - **Stall Monitor (`swarm_monitor`)**: If `swarm_monitor` is in the skill list, add `monitor` in the initial setup turn (omit `model`, brief instructs it to load `swarm_monitor` and post only to break a stall). Do **not** add `narrator` unless the user asks for one.
   - **Board Link**: On the turn that creates the swarm, if `add`/`status` returns a non-empty `open_board` value, include it verbatim on its own line at the end of the turn.
3. **Coordinator Discipline**:
   - Coordinator splits work, freezes contracts, reviews outputs, makes triage calls, and reports to the user — **never writes production code inline**.
   - Reference prior board posts by `#seq` (e.g., `see #7`) instead of copy-pasting long outputs across agents.

---

## 3. Context Window Hygiene (>300k Guard) & Per-Phase Progress Reports

1. **Worker Context Hygiene & >300k Hard Rotation**:
   - Gemini reasoning and instruction adherence degrade once context grows too large, so the Coordinator MUST actively watch for context bloat across long runs (worker self-flag, multi-phase reuse across research + impl + multiple fix rounds, heavy screenshot/log loops, or worker `.system_generated/logs/transcript.jsonl` size).
   - **Include Self-Flag in Worker Briefs**: Instruct workers to tag `[context-heavy]` in their board post whenever heavy file reads, terminal logs, or multi-round screenshots accumulate.
   - **300k Hard Rotation Rule**: Whenever a worker approaches or exceeds **300k tokens**:
     1. Confirm all its edits/findings are landed on disk and summarized in a `#seq` board post.
     2. Call `swarm{action:"kill", name:"<worker>"}`.
     3. Spawn a **fresh replacement worker** (e.g., `<name>-2`) with a clean, concise handoff brief citing `#seq`. **NEVER pass `fork`** when rotating a bloated worker (forking copies the bloated history).
2. **Coordinator Context Guard (`/compact` Reminder)**:
   - Keep Coordinator lean (no inline large file reads; cite `#seq` rather than pasting logs or diffs).
   - When Coordinator's own context approaches the high-context degradation zone (`>250k-300k` tokens, or after heavy multi-round visual reviews), **explicitly remind the user to manually compress context with `/compact`** — keeping current progress intact in `plan.json` and board `#seq` posts so work resumes seamlessly afterward.
3. **Mandatory Per-Phase Concise Progress Reports (Non-Blocking — NEVER Skip)**:
   - At **EVERY phase transition** (`Phase 1 Research -> Phase 2 Impl -> Phase 3 Independent Review -> Phase 4 Polish Loop -> Final Acceptance`, plus between polish rounds if multiple rounds occur), the Coordinator **MUST** output a concise, scannable progress report directly to the user **in the same turn as dispatching the next phase** (never pausing for mid-way approval):
     - **当前进度 / 本阶段完成**：key findings, files changed, or review/capture conclusions from the completed phase.
     - **下一阶段计划**：exact workers being dispatched next and what they will execute.
   - Skipping phase reports leaves the user blind during autonomous runs — treat per-phase reporting as a mandatory Coordinator gate.

---

## 4. Four-Phase Autonomous Pipeline

### Phase 1 — Parallel Read-Only Research (`gemini-4-neon-xhigh`)
Spawn 2-3 focused read-only research workers in parallel (default `model:"gemini-4-neon-xhigh"`, tailored to task scope):
- **`research-arch`**: Architecture, state/data flow, cross-package references, unit test assertions/caps, and port `6620` watch status.
- **`research-visual`** (when UI/CSS/DOM is involved): Templates, CSS tokens/themes (Dark & Day + region tints), responsive breakpoints, collapsed/expanded & minimal-mode states, and line-count budgets.
- **Optional domain researcher**: Only when a distinct third subsystem (e.g., build tooling, worldbook/regex, workspace config) is part of the request.

Every researcher brief must enforce the `CLAUDE.md` 4-step low-context reading protocol:
1. `src_v2/INDEX.md` (L0) -> `src_v2/MODULE_INDEX.md` (L1, cross-package only) -> target `src_v2/packages/<pkg>/INDEX.md` & `SPEC.md` (L2; for `terminal`, read only the 1 relevant `terminal/index/<domain>.md`) -> line-sliced reads (`read_file(StartLine, EndLine)`).
2. Keep searches scoped to `src_v2/`; never full-read black-hole files listed in `CLAUDE.md`.
3. Report exact file paths, line numbers, edge cases, and hard line caps (`verify.mjs`: 400L warn / 500L hard cap; `packages/status-bar/`: **450L hard cap** in `src_v2/tests/statusbar-plot-entry.test.mjs`).

### Phase 2 — Parallel Disjoint Implementation (`gemini-4-neon-medium`)
Synthesize Phase 1 reports into a **frozen contract** (IDs, themes, CSS class names, event/delegate hooks, exported signatures, test expectations) and dispatch 2-4 implementation workers in parallel (default `model:"gemini-4-neon-medium"`):
- **Strict Disjoint File Ownership**: Every brief MUST explicitly list `OWNERSHIP (STRICT — edit ONLY these files)` and `MUST NOT TOUCH`. Zero two workers may edit the same file.
- **Workspace Mode**: Use `workspace:"inherit"` when file ownership is cleanly disjoint so workers edit the shared tree without merge overhead; use `workspace:"share"` only when parallel workers need concurrent conflicting builds.
- **Mandatory Code & Workspace Red Lines** (include in every implementation brief):
  - File line caps: `<= 500L` hard / `<= 400L` warn (`packages/status-bar/` `<= 450L` hard).
  - Zero inline event handlers (`onclick=`, `onchange=`, etc.) — use `data-action` + `DisposableStore` delegation or `addEventListener`.
  - Cross-module globals registered in `src_v2/shared/contracts/registry.js`; script entrypoints use `mountSingletonRuntime` with idempotent `teardown()`.
  - Prefer native SillyTavern / TavernHelper / MVU APIs; silent loader startup (no normal-path `toastr`).
  - Plain, restrained Chinese UI copy (no chuunibyou phrasing, self-praise, or technical metadata).
  - Update/add unit tests under `src_v2/tests/` covering new behavior and regressions.
  - Update root `changelog.md` per `AGENTS.md` Iron Rule 10 (merge under today's `## YYYY-MM-DD`, group features by module `### `, put bugfixes in `### 问题修复`, player-visible changes only, 1 concise sentence per item).

### Phase 3 — Independent Review & Real Visual Verification (3-Role Split)
After Phase 2 lands and `npm run v2:build` succeeds, run independent review with **non-author** workers. For pure logic/non-UI changes, `code-reviewer` alone suffices. Whenever **any UI / visual / CSS / DOM change** is involved, strictly split Phase 3 into **THREE distinct independent roles**:

1. **`code-reviewer`（代码与逻辑黑脸审查 — `gemini-4-neon-xhigh`）**：
   - Audits architecture, state/data flow, edge cases, workspace red lines (file line caps, zero inline events, global registry, silent startup, `changelog.md`), unit test coverage, and copy hygiene.
   - Issues code-side **`P0 / P1 / P2`** findings:
     - `P0` (Blocker): Broken behavior, crashes, data loss, failing tests/checks, broken cross-package links, or violated hard caps/red lines.
     - `P1` (Major): Edge-case glitches, state sync bugs, missing test coverage, or awkward/chuunibyou copy.
     - `P2` (Minor): Cleanup, small refactor, or non-blocking refinements.
   - Scores code dimensions (1–10): **Architecture & Correctness** | **Edge-Case Resilience** | **Maintainability & Tests**.

2. **`visual-capture`（专职截图与粗检员 — `gemini-4-neon-medium`）**：
   - Builds and renders the real compiled UI in **headless Chrome** across all required **themes** (Dark & Day + relevant region tints), **viewports** (Desktop / Tablet / Mobile), and **states** (collapsed/expanded, minimal mode, modals, settings/toggles):
     - `terminal` / `worldbook-ctrl`: `npm run v2:preview` -> `dist_card/terminal-preview.html`
     - `plot-logic`: `node src_v2/tools/build-plot-preview.mjs` -> `dist_card/preview/plot-trail-preview.html`
     - `status-bar`: `npm run v2:build` -> self-contained HTML harness mounting `<div id="wuwa-preview-mount"></div>` (`PREVIEW_MOUNT_ID`) + `dist_card/debug/status_bar.bundle.js` with minimal Tavern/MVU mocks
   - **Mandatory 2x–3x Zoomed Detail Crops**: In addition to full-view captures, generate **2x–3x zoomed crops of critical visual regions** (avatars, typography contrast, borders/dividers, mobile breakpoints, modals/popovers, icons/badges).
   - Performs a **fast sanity pass** (no blank screens, broken assets, severe clipping/overflow, missing states, or console errors).
   - Saves all screenshots under its own `<appData>/brain/<worker-conv-id>/` directory, emits `Screenshot: <absolute path> | <what changed, <=10 words>` lines for key views, and posts the organized **Screenshot Manifest** to the board handing off to `@visual-critic` (staying available to shoot closer crops on request).

3. **`visual-critic`（专职美形细审员 / 美形审查 — `gemini-4-neon-xhigh`）**：
   - **Strict One-Image-Per-Turn Discipline**: **NEVER** batch-read all screenshots in one turn. Strictly inspect **ONE image (or ONE small pair of 2 direct comparison images, e.g., Dark vs Day or Before vs After) per turn**.
   - **Write-Before-Next Rule**: **MUST write down its detailed critique for the current image to a disk report file BEFORE opening the next image** (preserving crisp detail across turns and enabling zero-loss rotation if context approaches 300k).
   - **Mandatory Detail Zoom Inspection**: MUST inspect `visual-capture`'s 2x–3x detail crops; if any edge, contrast, border, or alignment detail is unclear, explicitly ping `@visual-capture` for a closer crop before concluding.
   - **Mandatory Dual-Dimension Judgment** — EVERY visual finding MUST cover both dimensions:
     1. **视觉观感（视觉上为什么好看 / 哪里丑）**：proportion, whitespace/breathing room, contrast, typographic/visual hierarchy, restraint, and side-by-side gap vs benchmarks/references;
     2. **代码实现（代码上如何精确落地）**：exact CSS properties, selectors, `px` values, `color-mix()`/`rgba()`, or DOM structure fixes.
   - Publishes **aesthetic `P0 / P1 / P2`** (referencing the disk report), scores visual dimensions (1–10: **Visual Polish** | **Responsive & Theme Fidelity** — combined with `code-reviewer` into the 5-dimension scorecard), and proposes **1–2 thoughtful, restrained polish ideas ("小巧思")** that elevate craft without bloating code or violating visual/copy restraint.

### Phase 4 — Iterative Polish Loop & `dev_card` Delivery
1. **Coordinator Triage & Phase Report**:
   - Emit the concise Phase 3 -> Phase 4 progress report to the user (merged scorecard, P0/P1/P2 summary, and selected "小巧思").
   - Must fix all **P0** and **P1** items (from both `code-reviewer` and `visual-critic`, plus any `visual-capture` sanity blockers); adopt high-ROI **P2** items and 1–2 worthwhile "小巧思".
   - Dispatch targeted fixes back to owning implementation/fix workers (`gemini-4-neon-medium`) referencing `#seq` (strictly disjoint file ownership).
2. **Independent Re-Verification & Full Automated Gate**:
   - After fixes land, re-verify fixed code/tests via `code-reviewer`.
   - Whenever UI/CSS/DOM changed in the fix round, have `visual-capture` re-shoot the affected views + 2x–3x detail crops and have `visual-critic` re-inspect them following the exact same **one-image-per-turn + write-before-next + dual-dimension** protocol (rotate `visual-critic` cleanly without `fork` if approaching 300k).
   - Run full automated verification sequence:
     ```powershell
     npm run v2:index
     npm run v2:check
     ```
     Plus `npm run check:html` whenever regex/HTML templates are touched.
   - **Sync Local Test Card (`WuWa Solaris-3 MVU Dev`)**:
     - Check whether port `6620` is already running `dev_card` watch (`WuWa_MVU_Dev`):
       - If listening -> run `npm run dev:build` (auto hot-pushes; do not spawn a second watch).
       - If not listening -> run `npm run dev:push`.
3. **Exit Criteria & Wrap-Up**:
   - Repeat the polish loop until **0 P0**, **0 P1** (across both code and visual reviews), all automated checks pass (`0 errors`), visual re-verification is clean, and `dev_card` is synced.
   - Post an unaddressed `[done] <concise summary>` on the board (so `monitor` stops polling and sleeps).
   - `kill` finished workers cleanly (only after confirming all work is landed in the workspace).
   - Deliver a concise acceptance summary to the user (changes made, verification results, visual highlights & 5-dimension scorecard, and confirmation that `WuWa Solaris-3 MVU Dev` is synced and ready for acceptance before any `v2:deploy:beta` or `github:push`).

---

## 5. Graceful Fallback (When `swarm` Tool Is Unavailable or Blocked)

If the current host environment does not expose the `swarm` tool or blocks `swarm` without an explicit `/swarm` invocation (e.g., IDE, non-swarm tier, or strict host policy), execute the exact same 4 phases without stalling or asking for `/plan`:
1. Research via read-only `invoke_subagent` (or parallel file reads) following `CLAUDE.md` index rules.
2. Implement cleanly with tests and `changelog.md` updates.
3. Run independent review via fresh `invoke_subagent` calls preserving the same 3-role separation for UI tasks (`code-reviewer` for code/tests/P0-P1-P2, `visual-capture` for headless Chrome renders + 2x–3x detail crops + sanity pass, and `visual-critic` inspecting strictly 1 image/pair per turn, writing critique to disk before the next image, judging both 视觉观感 and 代码实现, plus scorecard & 1–2 polish ideas), emitting a concise progress report at every phase transition.
4. Fix all P0/P1, run `npm run v2:index`, `npm run v2:check`, `npm run check:html` (if applicable), and sync `dev_card`.
5. In the final summary, briefly note that the user can type `/swarm` next time if they want the native Swarm board UI.
