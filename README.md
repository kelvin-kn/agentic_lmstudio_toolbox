<div align="center">
<b>English</b> · <a href="README.de.md">Deutsch</a> · <a href="README.es.md">Español</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a><br/>
<h1>AI Toolbox — All-in-One Autonomous AI Agent & Tool Plugin for Local LLMs in LM Studio</h1><hr/>
<b>117 tools. One plugin. Zero cloud required.</b> The most complete LM Studio Hub plugin — turns any local model into a capable, self-managing AI agent.<br/>Self-managing context keeps marathon sessions alive · one plugin, zero glue code, fully offline by default.
<br/><a href="#"><img src="https://img.shields.io/badge/version-v1.9.26-2f80ed?style=plastic" alt="version v1.9.26"/></a> <a href="#the-tool-arsenal-117-tools-across-every-family-all-yours-to-toggle"><img src="https://img.shields.io/badge/tools-117%20ready--made-7c3aed?style=plastic" alt="tools 117 ready-made"/></a> <a href="#quick-start-2-minutes"><img src="https://img.shields.io/badge/tests-93%20suites%20%C2%B7%201376%20green-3fb950?style=plastic" alt="tests 93 suites · 1376 green"/></a> <a href="#"><img src="https://img.shields.io/badge/LM%20Studio-Hub%20plugin-e84393?style=plastic" alt="LM Studio Hub plugin"/></a> <a href="LICENSE"><img src="https://img.shields.io/github/license/TheRealCrunch3r/ai-toolbox?style=plastic" alt="license MIT (live-verified from LICENSE)"/></a> <a href="#"><img src="https://img.shields.io/badge/runtime-Node%20%E2%89%A5%2020-83cd29?style=plastic&logo=node.js" alt="runtime Node ≥ 20"/></a><br/>
<b>Docs:</b> <a href="DOCUMENTATION.md">Documentation</a> · <a href="QUICK_START.md">Quick Start</a> · <a href="ARCHITECTURE.md">Architecture</a> · <a href="TOOLS_REFERENCE.md">Tool Reference</a> · <a href="CHANGELOG_v5.md">Changelog</a><br/>
<a href="CONTRIBUTING.md">Contributing</a> · <a href="SECURITY.md">Security</a><br/>
<br>
<b>🚀 Easy install:</b> <a href="https://lmstudio.ai/crunch3r/ai-toolbox">Get AI Toolbox from the LM Studio Hub</a> <br> OR </br>
<code>Install: copy the <b>dist/</b> folder into LM Studio → enable under Plugins (Node.js 20+)</code>
<br>
</div>

> ### This fork: sandbox-first, fast by default
>
> **Run it contained:** `lmstudio-sandbox` (offline) or `lmstudio-sandbox --online` (web tools). Both live outside the LM Studio install tree, so app updates do not remove them. Desktop entries are installed as **LM Studio (sandboxed, offline)** and **LM Studio (sandboxed, online)**.
>
> **Speed defaults:** the `core` tool profile is the default (the essentials, not 67 schemas) and ContextGuard/auto-tracking/compaction/budget guards are off. `find_tools` + `call_tool` still reach every hidden tool. Turn features back on only when you want them. `run_in_terminal` is on by default so "build this project" works; start LM Studio through `lmstudio-sandbox` to contain commands.
>
> **Settings without the UI:** some LM Studio builds do not expand plugin rows in the Integrations panel. Quit LM Studio and use `lmstudio-toolbox-config list`, `lmstudio-toolbox-config set toolProfile dev`, etc. Stored settings override code defaults; `unset KEY` restores the default.
>
> **Web tools do not use Brave or Firefox.** `web_search`, `fetch_web_content` and the other web tools use the plugin's own HTTP client (SSRF-guarded). They require the `--online` profile; in the offline cage there is no network at all.

**AI agent toolkit for LM Studio** — 117 local-LLM tools: file editing, codebase search, RAG, browser automation, Git & GitHub.

**117 tools. One plugin. Zero cloud required.** The most complete LM Studio Hub plugin — turns any local model into a capable, self-managing AI agent with safe file editing, hang-proof codebase search, background builds, headless browser automation, Git & GitHub workflows, OCR, charting and semantic RAG; **self-managing context** keeps marathon sessions alive. One plugin, zero glue code, fully offline by default.

> `v1.9.26` · `117 ready-made tools` · `1376 tests green (93 suites)` · `5 locales` · `MIT` · `Node 20+`

<div align="center"><table><tr><td style="border-left:4px solid #d1242f; padding:8px 16px;"><b>⚠️ LM Studio does NOT support automatic updates.</b><br/>If you encounter issues, update manually first: remove the current version and re-download from the plugin website. Note that LM Studio may show an "already installed" tooltip even if your version is outdated.</td></tr></table></div>

## Contents

[Why AI Toolbox (vs other plugins)](#why-ai-toolbox-vs-other-lm-studio-plugins) · [Head-to-head comparison](#head-to-head-comparison-vs-beledarians-lm-studio-tools) · [Feature overview](#feature-overview) · [Quick start (2 minutes)](#quick-start-2-minutes) · [Configuration & tool toggles](#configuration--tool-toggles--total-control-zero-code) · [Security posture](#security-posture--built-like-it-matters) · [Architecture](#architecture-under-the-hood-for-the-curious) · [Tool arsenal (117 tools)](#the-tool-arsenal-117-tools-across-every-family-all-yours-to-toggle) · [Release highlights](#release-highlights)

---

## Why AI Toolbox (vs Other LM Studio Plugins)

*Compared against an Aug 2026 survey of ~115 LM Studio Hub plugins (~40 toolboxes, only 9 with real file tools).*
**Legend:** 🥇 unique across the entire field · ⭐ rare (≤ a handful) · 🛡️ standout safety engineering

| Capability | What it does for you | Field position |
|---|---|---|
| 🧠 **Self-managing context** (`AutoTracker` + `ContextGuard`) | Token thresholds fire *mid-tool-chain* (75% / 90%), auto-summarizing and compressing the conversation before overflow — long agent sessions keep working instead of dying. Project-keyword detection in the prompt pipeline. | ⭐ **No surveyed rival has any context/token management** — every other "memory" tool is bare save/list/search CRUD |
| 🌐 **Cross-project memory** (`switch_context`, project registry) | Recall what *another* registered project decided last week. Recency×frequency scoring, TTL pruning, confirm-first switching (Step 0.7). | ⭐ **Absent from every surveyed plugin** |
| 🏷️ **Confidence-tagged results + cluster-aware tool selection** (`confidenceTypes`, `toolPriority`) | Every auto-tracked fact is labeled EXTRACTED vs INFERRED vs AMBIGUOUS — so you can separate what the agent *knows* from what it's guessing; and when 117 tools compete for a turn, cluster-aware priority keeps the right ones in reach under grammar limits. | 🥇 **No surveyed rival tags result confidence** — and none fits this many tools without dropping them at context limits |
| 🧬 **AST-based code refactoring** (`refactor_code`) | Rename / move-function / extract-function / dead-import cleanup — syntax-safe AST transforms with **auto-rollback on failure**, not regex text hacking. | 🥇 **The only AST-based refactoring across ~115 surveyed plugins** |
| 🔍 **Search that cannot hang** (`ripgrep`, `find_replace_all`) | Native ripgrep in an isolated worker off the host thread with a 3 s wall-clock watchdog; Rust-dialect regexes auto-demote to fixed strings and say so via `pattern_mode`; dry-run multi-file replace. | 🛡️ Rivals ship unbounded grep loops — this one physically can't spin forever |
| 💾 **Safe file editing** (`replace_text_in_file`, `line_operations`) | `.bak` backup on every edit, pattern-anchored inserts, line-fingerprint verification, MD5 post-write integrity check. Restore any file in one call (`restore_from_bak`). | 🛡️ **3-layer guardrails** against stale-line-number corruption — rivals offer at best rename-backup shims |
| ⏸️ **Non-blocking background commands** (`run_background_command` + monitor/cancel) | Kick off long builds & jobs, keep chatting, check status anytime, cancel when needed. No Docker required. | ⭐ Nearest rivals **require Docker**; this runs natively in the plugin host |
| 🌍 **Real browser automation** (Puppeteer suite) | Headless Chromium with persistent sessions and UI interaction — not a one-shot "fetch page" call. | Rival "visit-website" plugins are ⚠️ *static scrapers only* |
| 📊 **Local semantic RAG, any format** (`rag_index_pdf/docx/xlsx`, `rag_query_vector`, `rag_web_content`) | Index PDFs, Word docs and spreadsheets for vector search — plus query-relevant web extraction. One toolset replaces rivals' 2–4 separate plugins. Nothing leaves your machine. | 🛡️ Bounded chunking: **no OOM on poison-length documents** (verified vs a 1690-page PDF) |
| 🧪 **Runs your test suite for you** (`run_tests`) | Auto-detects Jest / Mocha / Vitest from `package.json` and executes it, results back in chat. | ⭐ No other toolbox in the field does this |
| 📈 **Data visualization as a tool call** (`generate_chart`) | Bar / line / pie / doughnut / scatter / radar → image file, with HTML fallback when the renderer is unavailable. | 🥇 **Zero data-viz plugins existed in the entire field** at survey time |
| 🗺️ **Structured planning with live progress** (`create_plan`, `get_plan`, `update_plan_step`) | Multi-step plans tracked through a real state machine (pending → in_progress → done, blocked-retry) with completion metrics. | ⭐ Rare — most toolboxes have no planning primitive at all |

---

## Head-to-Head Comparison vs Beledarian's LM Studio Tools

The closest direct competitor on the Hub: same job (tools for local LLMs), very different build. Where AI Toolbox pulls ahead:

| What AI Toolbox has that they don't |
|---|
| ✅ **AST-level refactoring** (rename, move functions, dead-import cleanup) — syntax-safe transforms with auto-rollback, not string edits |
| ✅ **Real RAG:** local vector index over PDF / DOCX / XLSX with page-level provenance — not just keyword search |
| ✅ **Image & data viz:** OCR on screenshots and captures, image metadata + comparison, chart generation |
| ✅ **117 tools** vs ~49 — backed by 1376 passing tests across 93 suites |
| ✅ **Crash-resilient writes + rollback on failure:** a botched edit can never corrupt your file |

Our previous i18n gap is closed: **we now ship 5 locales** (en · de · es · zh-CN · zh-TW), each a full translation set — and anti-stub tests guard the suite so alias/fallback languages can never silently regress. We'd rather tell you than pretend it doesn't exist.

---

## See It Work — One Turn, Ten Tools

> **You:** *"Refactor `auth.ts` — extract the token-refresh logic into its own module, move the helper next to it, run our test suite, and open a PR if it's green."*
>
> → `refactor_code` (AST extract + function move, auto-rollback armed) → `run_tests` (auto-detected **Jest**: all ✅) → `gh_create_pr` — **one turn. Zero copy-paste. Zero hand-holding.**

---

## Feature Overview

### Safe File Editing & Search
In-place replace · line-anchored inserts · chunked reads on huge files · diffs · directory trees — and **every write is backed up first** (`.bak`, one-call restore). Project-wide search that physically cannot hang (`ripgrep`: worker-isolated native scan with a 3 s wall-clock watchdog, default-pruned dirs such as `node_modules`) plus dry-run multi-file replace.

### Syntax-Respecting Code Refactoring
AST-driven renames, function moves & extractions with auto-rollback — the agent refactors like a developer, not like `sed`.

### Long Jobs Without Losing the Thread
Kicks off builds and watchers in the **background**, keeps chatting, polls or cancels on demand. Sandboxed JS/Python for quick logic; full shell (pipes, redirects, env vars) when needed — but *off by default*. Your test suite runs itself: auto-detected runner, results back in chat.

### Web Research & Browser Automation
Multi-engine search with automatic fallback · clean page-text extraction · a **real headless browser** with persistent sessions (not a one-shot scraper) · HTTP client for any GET/POST JSON call — SSRF-guarded.

### Git & GitHub Workflows, Hands-Free
Local: status, diff, add, commit, log, checkout, **stash**, **blame**. Remote: issues, PRs, comments, diffs, push — through the `gh` CLI you already trust.

### Data It Can Actually Read
PDFs, Word docs & spreadsheets → **local semantic vector search** (nothing leaves your machine). OCR on screenshots and desktop captures; image metadata & comparison. Read-only SQLite with injection-proof parameterized queries. Your agent literally *sees* screens.

### Memory That Outlives the Chat Window
Decisions, patterns and configs persist per project — **and across projects**: type-scoped, TTL-pruned, recency×frequency-scored recall, confirm-first switching (`switch_context`). ContextGuard keeps marathon sessions alive: auto-summarize at 75%, compress at 90% — mid-chain.

### Output You Can See
Charts rendered to image files from raw data (bar/line/pie/doughnut/scatter/radar). Live HTML/CSS/JS components generated and previewed in-browser, with data extracted back into the chat.

---

## Quick Start (2 Minutes)

**Prerequisites:** LM Studio (latest) · Node.js 20+ · *optional:* `gh` CLI for GitHub remote operations → https://cli.github.com/

1. **Install** — drop the folder in, enable the plugin in LM Studio's settings
2. **Toggle** — flip on the tool categories you want (Execution & Browser start disabled by design)
3. *(Optional)* `gh auth login` once in a terminal to unlock GitHub remote tools
4. **Chat** — your agent now has **117 tools** in reach, gated exactly as you configured

```bash
# Developing instead of using?
npm install && npm run build   # ESM + CJS via tsup
npm test                        # full suite: 93 suites / 1376 tests green (v1.9.26)
```

---

## Configuration & Tool Toggles — Total Control, Zero Code

| Control | What it does |
|---|---|
| 🎛️ **Granular gating** | Every tool family toggles independently in LM Studio's settings UI |
| 👑 **God Mode** | One switch enables everything (power users only — Execution is disabled by default for a reason) |
| 🔁 **ContextGuard** | Set token thresholds + summarization model; watch auto-compression keep long sessions alive |
| 🧮 **Auto-Tracking** | Background decision & task-completion tracking with confidence-tagged results |

---

## Security Posture — Built Like It Matters

- 🛡️ Every file-modifying tool writes a `.bak` first — restore is one call (`restore_from_bak`)
- 🛡️ `ripgrep` / `find_replace_all`: worker-isolated scanning (the host thread can't wedge), 3 s wall-clock watchdog, Rust-dialect auto-demotion disclosed via `pattern_mode` + hint
- 🛡️ RAG & web paths: bounded reads (250K–500K char budgets), 30 s aborts per fetch attempt, chunking loops that *terminate* — no plugin-host OOM from poison documents
- 🛡️ Sandboxed JS/Python execution; full shell available but **off by default**
- Full threat model & disclosure process → [SECURITY.md](SECURITY.md)

---

## Architecture Under the Hood (for the Curious)

Declarative tool registry with closure-based dependency injection · full async + crash-resilient atomic writes (`atomicWrite` utility, rollback-on-failure) · dynamic context-window detection via native SDK APIs · confidence-tagged results (`EXTRACTED | INFERRED | AMBIGUOUS`) · cluster-aware tool priority for grammar-limit pruning.

Deep dive → [ARCHITECTURE.md](ARCHITECTURE.md) · Dev guide in this file below

---

## The Tool Arsenal: 117 Tools Across Every Family, All Yours to Toggle

One plugin replaces an entire shelf. Here's every family, what it covers, and its default state:

| Family | Count | What it gives your agent | Default |
|---|---|---|---|
| 📁 **File System** | 24 | Read/write/edit/search — path-validated, backed up, chunked reads on huge files, diffs, project trees, worker-isolated `ripgrep` search (3 s watchdog) + structured content scanning (`pattern_scan`) + line surgery with fingerprint guards (`line_operations`, folded in 23.09 Q6) + byte-exact unified/binary patching (`apply_patch`, 07.11) | ✅ |
| 🧬 **Refactoring & Recode engine** | `refactor_code` + rules | AST rename · move-function · extract · dead-import cleanup — plus a pluggable rule engine (dead-code hints, type inference, async modernizer) with dry-run diffs | ✅ |
| 🔍 **Text Processing** | 3 | Regex transforms (`sed`-class), structured extraction (`awk`-class), instant Markdown tables (line surgery moved to File System, 23.09 Q6) | ✅ |
| 📋 **Task Planning** | 4 | Goal + step plans through a real state machine with live completion metrics — blocked steps retry cleanly · confirm-gated `remove_plan` + natural-completion auto-removal (05.10) | ✅ |
| ⚡ **Execution** | 5 | Sandboxed JS & Python (eval/require blocked) · full shell & native terminal (opt-in) · **auto-runs your project's test suite** (Jest/Mocha/Vitest detected) | mixed |
| 🧠 **Context & Memory** | 23 | Auto-summarization, typed memory with TTL pruning & heuristic recall, event tracking — **plus cross-project**: register/search/switch between projects, session index browser + one-call read-only resume bootstrap (`restore_session_context`, 25.09) | ✅ |
| 📊 **Vector RAG** | 7 | Semantic search over your codebase *and* PDFs · Word docs · spreadsheets + query-relevant web extraction — local, bounded, OOM-proof | ✅ |
| 💾 **Backup & Restore** | 5 | Full-directory ZIP snapshots (`create_backup`/`restore_backup`), listing, cleanup — plus the per-edit `.bak` system underneath everything | ✅ |
| 📈 **Data Visualization** | 1 | `generate_chart`: bar / line / pie / doughnut / scatter / radar → image file with HTML fallback · siblings on the same toggle: `markdown_preview`, `get_repeat_tool_advice` (DOC-PIN) | ✅ |
| 🖼️ **Image Processing** | 4 | OCR (`image_to_text`) · metadata inspection (`describe_image`) · desktop capture (`screenshot_desktop`) · perceptual similarity comparison (`compare_images`) | ✅ |
| 📄 **Document Parsing** | 1 | PDF / DOCX / TXT straight into the conversation, binary-safe | ✅ |
| 🌐 **Web Research** | 3 | Multi-engine search with fallback · clean page-text extraction | ✅ |
| 🌍 **Browser Automation** | 5 | Real headless Chromium: open pages, persistent sessions, UI interaction, preview HTML | ✗ opt-in |
| 🐙 **Git & GitHub** | 15 | Full local git incl. **stash & blame** · issues/PRs/comments/diffs/push via your `gh` CLI | ✗ opt-in |
| ⏳ **Background Commands** | 3 | Run long jobs without blocking the chat — monitor stdout/stderr, cancel anytime. No Docker required. | ✗ opt-in |
| 📡 **HTTP Client** | 3 | Any-method requests with retry/timeout, JSON GET/POST helpers — SSRF-guarded | ✗ opt-in |
| 🎨 **UI Generation** | 3 | Build & preview live HTML/CSS/JS components in-browser · extract data back out (default ON since 10.10, owner decision) | ✅ |
| 🗃️ **Database** | 1 | Read-only SQLite with injection-proof parameterized queries | ✗ opt-in |

> *Counts are code-verified (source-of-truth audit, Sep 2026); exposed tool count is always toggle-dependent.*

> *Per-tool parameters, defaults and examples → [TOOLS_REFERENCE.md](TOOLS_REFERENCE.md) (audited against source). Walkthroughs: [DOCUMENTATION.md](DOCUMENTATION.md) · [QUICK_START.md](QUICK_START.md)*

---

## Release Highlights (full history → CHANGELOG_v5.md — active; v1–v4 in docs/history/)

| Version | Headline |
|---|---|
| **v1.9.26** | 🗜️ AB-v2 compression layer removed — runtime compaction owned by ctx-zipper · child-stream 10 MB caps (02.12) · ARC-C: model-generated session summaries at all three auto-checkpoint trigger sites · canon 86 suites / 1314 tests · manifest rev 1 |
| **v1.9.25** | ⚙️ `run_powershell` win32 spawn fix — cmd-intermediated launch via `useShell=true` (direct Electron→pwsh spawn killed native grandchildren) · pwsh 7.x preferred with 5.1 fallback (`resolveShellExe()`) · docs re-stamped |
| **v1.9.24** | 💰 Budget-Guard context-limit protection — M1 pre-read advisory gate (`read_file` / `read_document`: self-describing budget advisory instead of a full dump when projected usage would cross 80 %), M2 budget-aware spill cap (spill edge 92 %, safety margin 8 %), M3 insurance session-memory auto-persist at 85 % — master switch ON by default, explicit OFF restores legacy behavior byte-identically; all five settings rows localized in every locale · 🧪 NEW suite `tests/budgetGuard.test.ts` (+1 suite / +18 tests → canon **83 suites / 1234 tests**, pinned densities 1.307–1.670 c/tok; superseded 07.11 by the apply_patch ship — canon now **84 suites / 1262 tests** · 116 tools) |
| **v1.9.23** | 🧠 `memory_recall` read-only tool — ID-first index/fetch across context entries, memory facts & the sessions index (self-describing misses; hermetic byte-identity-pinned suite) · 📚 all docs re-stamped to live canon *82 suites / 1216 tests* + root-cause MD repair sweep |
| **v1.9.22** | 🏷️ Version-move release closing the CTX-EST A arc — provenance of the shared-density estimator settled by live probe on qwen3.8-27b-ud (band 1.307–1.670 chars/token, `BIAS`/`FLOOR` values unchanged; comments-only delta in `tokenStatsManager.ts`) · 📚 full docs sync to canon **80 suites / 1193 tests** across all live surfaces · 🔒 updateChecker suite hardened — version literals baseline-independent (`offsetLocalVersion()`), so future moves need no test edits |
| **v1.9.21** | 📡 Update-check arc family — desktop toast ↔ in-chat announce mutually exclusive per version (SPEC A XOR; hosts without system.notify always fall back to chat) · 🧾 DEFECT #2 — `update-check.json` rewritten only when content changes · 🏷️ HUB .VERSION source switch — production update check reads the published LM Studio hub `.VERSION` file instead of GitHub `releases/latest`; strict shape-1 / noise-tolerant shape-2 parsing, worst case warn+skip · 🧩 +2 tools with locale parity in all 5 sets (utilities) · version move v1.9.20 → **v1.9.21** — canon **76 suites / 1109 tests**, zero drift |
| **v1.9.20** | 📦 Version-move release — rev-3x pile since the last GitHub publish folds into one move: session-memory arc A/B/C close-out (TTL lifecycle + supersede-on-close-out + index dedupe / artifact strip), pre-emptive mid-loop compression at fixed 95% with a user-visible threshold notice, tier-2 forced save during the tool loop, measured token estimator (`AGENTIC_CHARS_PER_TOKEN` 3.2 → user-editable 3.6) · 🔍 FIX-35c hang-proof ReDoS gate + pattern_scan WALK-ABORT (28.09, archived in CHANGELOG_v3) · 🧾 ARC-RESTORE — one-shot `verification_checkpoint` lifecycle in the context store + restore-side hardening (per-entry age labels, top-N substantive cap, additive `context_stale_fraction`) · canon **74 suites / 1064 tests** |
| **v1.9.19** | 📦 Unreleased label — package.json had already jumped v1.9.18 → v1.9.20 on 06.10 (rev-lock lift); the manifest `version` field stayed at v1.9.19 until the 15.10 version move, which made the accumulated pile detectable for the Hub publish — no code shipped under this label; see v1.9.20 above |
| **v1.9.18** | 🔒 Suite D shared-file lost-write fix — per-path in-process lock on the snap→rename critical section (new `sharedFileLock.ts`, wired into both writers) · 🧾 EOL-FIX v4 — byte-exact line-ending round-trip for `replace_text_in_file` on mixed/CRLF files + pre-edit eol/bom visibility via `get_file_metadata` · 🧯 PIPELINE HYGIENE D 25.09 — unified outcome taxonomy + finalizeContent invariant, per-turn toolsProvider guard reset |
| **v1.9.17** | 💾 Tool Gating Profile — persistent tool toggles · 🔍 ripgrep TOOL SWAP + unified project registry + worker-pool thrash fix (last GitHub publish 15.09) — all rev-31 work (DE-STRAngle, AutoTracker F1+F2, cluster-aware tool ordering, CWD state relocation, SPEC-C) shipped in v1.9.18 |
| **v1.9.16** | 🔍 `web_search` zero-result fallback fix — dead/empty engine no longer stops the chain (blocked `ddg-api` skipped → `ddg-fetch` returned results) |
| **v1.9.15** | ⚡ B' ripgrep phase-1 prefilter for `pattern_scan` (byte-identical JS fallback guarantee) · `ripgrep` promoted to runtime dependency, fixing silent fast-path loss on Hub installs — live-verified on the user machine |
| **v1.9.14** | 🧠 `get_memory` local-file parse guard — keyless auto-context records no longer abort reads (hotfix) |
| **v1.9.13** | 🔍 ripgrep-backed regex engine for `grep_files` (in-process WASM prefilter, transparent fallback keeps every hang guard; tool removed in the 14.09 TOOL SWAP → standalone native `ripgrep`) · `executedTool` ground-truth stamp on all tool results · Tier-1 dead-code removal (~90 KB) |
| **v1.9.12** | 🆕 `pattern_scan` recursive content search (unsafe regex auto-demotes to literal; 256 KB / 10k-line hard caps) · puppeteer `connected` property-read fix · dead-file removal — full MD docs sync |
| **v1.9.10** | 🔧 OOM-hardening suite: bounded web/RAG reads, chunking fixed-point termination, `rag_web_content` dedup — plugin-host heap is now safe under poison payloads |
| **v1.9.9** | ⏱️ Deadline-capped `grep_files` (partial results + `aborted` flag) · AutoTracker token deltas fire thresholds *inside* long tool chains · live `chat used ≈ N tok` DELTA log |
| **v1.9.8** | 🔒 Explicit project registration only · hang prevention (`max_depth`, line caps) · Step-0.7 keyword detection + lazy registry sync kills the "project not found" loop |
| **v1.9.7** | 💾 Crash-resilient atomic writes everywhere — randomized temp filenames, rollback-on-failure, zero blocking I/O |
| **v1.9.5–6** | 🧠 Graphify-inspired intelligence: confidence-tagged results, hub-exclusion clustering, cluster-aware tool priority · `shell:true` deprecation eliminated |
| **v1.8.x** | 🛡️ 3-layer line-edit guardrails · SDK v1.x token-counting accuracy (matches sidebar within <0.3%) · declarative registry refactor (~80 lines of if/else → 20-entry registry) |

---

## Core Dependencies

`@lmstudio/sdk` ^1.5.0 · `puppeteer` ^24 · `isomorphic-git` ^1.38 · `sharp` ^0.35.3 · `tesseract.js` ^7 · `pdf-parse` / `mammoth` / `xlsx` (document pipeline) · `ripgrep` ^0.3.1 (WASM regex engine, lazy-loaded) · `@dqbd/tiktoken` (ContextGuard) · `zod` (runtime validation)

---

## License

**MIT** — free to use, modify, ship. See [LICENSE](LICENSE).

---

*AI Toolbox is an all-in-one LM Studio plugin and AI agent toolkit for local LLMs: safe file tools, hang-proof codebase search, background builds, headless browser automation, Git & GitHub workflows, OCR, data visualization, local semantic RAG over PDF/DOCX/XLSX, cross-project memory, self-managing context windows — 117 ready-made tool calls your model can use with zero glue code.*
