# 🛠️ AI Toolbox — Complete Tool Reference

> **Current state:** v1.9.26 · manifest rev 1 · canon **93 suites / 1376 tests** · **117 tools** across the categories (re-counted 16.11: `run_powershell` shipped — shell-binary resolution update 18.11; prior re-count 07.11: `apply_patch`) in the Overview below (two names serve two categories: `read_document`, `rag_web_content`).
> Audited against live code (`src/tools/*.ts` + `toolsProvider.ts`): 115 tool definitions across 23 module files, declarative registry pattern; per-module tables last fully re-audited 28.09 and kept current through v1.9.24.
> Version history: [`CHANGELOG_v5.md`](CHANGELOG_v5.md) (active) · `docs/history/` (older volumes).

---

## 📊 Overview

| Category | Count | Default State | Status |
|----------|-------|---------------|--------|
| File System | 25 | ✅ Enabled | Active | (+ `pattern_scan`; + `line_operations` folded in from Text Processing, 23.09 Q6; + `apply_patch`, 07.11)
| Code Refactoring | 1 | ✅ Enabled | Active |
| Web Research | 3 | ✅ Enabled | Active | (+ `rag_web_content` served by Vector RAG)
| Browser Automation | 5 | ❌ Disabled | Active |
| Git & GitHub | 15 | ❌ Disabled | Active |
| Database | 1 | ❌ Disabled | Active |
| Background Commands | 3 | ❌ Disabled | Active |
| Execution | 5 | ❌ Mixed (JS/Python: enabled) | Active |
| Utilities | 0 live tools in this section (`utilityTools.ts` removed in the 23.09 cleanup; re-audit 28.09 verified every row below dead — see its ⚠️ note) | ✅ Utility toggle | Active | (the `utility` config key hosts the LIVE modules: Backup & Restore, cleanup_backups, Data Visualization, restore_from_bak + list_available_bak_backups, markdown_preview, get_repeat_tool_advice — see their sections)
| Image Processing | 4 | ✅ Enabled | Active |
| Vector RAG | 7 | ✅ Enabled | Active |
| UI Generation | 3 | ✅ Enabled | Active | (default flipped disabled→enabled by owner decision, 10.10)
| Context Management | 22 (12 core + 9 session-index/project-registry + 1 composite resume `restore_session_context`, 25.09) | ✅ Enabled | Active |
| Text Processing | 3 | ✅ Enabled | Active | (− `line_operations` folded to File System, 23.09 Q6)
| Backup & Restore | 6 (incl. `restore_from_bak` — added by the 28.09 re-audit) | ✅ Utility toggle | Active |
| Data Visualization | 1 | ✅ Utility toggle | Active |
| Document Parsing | 1 | ✅ Enabled | Active |
| HTTP Client | 3 | ❌ Disabled | Active |
| Task Planning | 4 (incl. `remove_plan`, added by the PLAN-REMOVAL arc, 05.10) | ✅ Enabled | Active |
| Update Check | 2 (`get_update_info` + `dismiss_update_reminder`; both gated on the `updateCheckEnabled` toggle — default ON; first documented in the 21.10 sync) | ✅ Enabled (default on) | Active (added 19.10) |

> **Note**: All tool categories are fully registered in `toolsProvider.ts` using the declarative registry pattern (v1.8.2+). The former gateway-tools file has been removed from the codebase (v1.9.10 session, 24.08) — direct SDK registration is the sole pattern and handles grammar parser compatibility via schema minification.

---

## 📁 File System (25 — incl. `line_operations` folded in from Text Processing, 23.09 Q6; + `apply_patch`, 07.11)

### Basic Operations

| Tool | Description |
|------|-------------|
| `list_directory` | List files and directories with optional depth control; supports recursive traversal |
| `read_file` | Read file content with auto-chunking for large files; binary detection prevents corrupt output · **Budget-Guard (05.11):** when the projected context usage would cross the advisory threshold (`budgetGuardAdvisoryThresholdPct`, default 80 % of the limit), a self-describing budget advisory is returned INSTEAD of the full dump (with controlled re-read hints: small `read_file_chunked` / ripgrep / pattern_scan); OFF by default — legacy behavior byte-identical |
| `read_file_chunked` | Read files in structured chunks returning start/end indices for streaming control |
| `save_file` | Async atomic write operations via shared `atomicWrite` utility (`src/utils/atomicWrite.ts`) — randomized temp filenames prevent collisions, crash-resilient (original intact if interrupted); parent directory auto-creation; batch save support |

### Text Editing

| Tool | Description |
|------|-------------|
| `replace_text_in_file` | Replace text globally or per-occurrence with async atomic write + backup; line-ending preservation, binary protection, crash-resilient temp-file pattern |
| `insert_at_line` | Insert content at specific 1-indexed line number; CRLF/LF detection preserves Windows line endings; async atomic write via shared utility |
| `append_file` | Append text to file end (or create if missing); combined size limit enforcement (existing + new ≤ 10MB); async atomic write with crash resilience |
| `delete_lines_in_file` | Delete single or range of lines; default backup=true for irreversible operations; async atomic write via shared utility |
| `line_operations` | Insert/delete/reorder lines using awk-like operations without shell dependencies; atomic writes safety + **Three-layer guardrail system (v1.7.0+)** (pattern matching, verification, bounds validation) + MD5 post-write integrity verify — folded in from textProcessingTools.ts 23.09 (Q6); full guardrails section at the end of this category |

| `apply_patch` | Apply unified-diff or binary byte-anchor patches fully in-process (no shell, no git CLI): EOL-preserving byte-accurate anchors with sequential multi-hunk re-anchoring; 64 MiB file / 1 MiB patch caps · **added 07.11** |

### Directory & File Management

| Tool | Description |
|------|-------------|
| `make_directory` | Create directory with recursive parent creation; idempotent (succeeds if exists) |
| `move_file` | Move/rename files or directories using async atomic rename with cross-filesystem copy+delete fallback |
| `copy_file` | Copy file to new location with async atomic write and parent directory auto-creation |
| `delete_files_by_pattern` | Delete multiple files in the current directory matching a regex pattern |

### ⚡ Crash-Resilient Atomic Writes (v1.9.7)

**All file-modifying tools now use the shared `atomicWrite` utility (`src/utils/atomicWrite.ts`) for crash-resilient writes.**

#### How It Works
```typescript
// Atomic write pattern: Write to temp → atomic rename → delete temp on failure
const tempFile = `${originalPath}.${crypto.randomBytes(9).toString('hex')}.tmp`; // 72-bit entropy
await fs.writeFile(tempFile, content);           // Write to randomized temp
await fs.rename(tempFile, originalPath);          // Atomic rename (survives crashes)
// If interrupted: temp file orphaned but original intact
```

#### Key Features
- ✅ **Randomized temp filenames**: `crypto.randomBytes(9)` (72-bit entropy) — collision probability ~1/2^72 even under rapid concurrent writes
- ✅ **Crash resilience**: Original file remains intact if process terminates mid-write; orphaned temp files don't corrupt data
- ✅ **Binary support**: `atomicWriteBinaryFile()` uses raw buffer writes for image attachment temp files and chart generation — no encoding corruption
- ✅ **Rollback-on-failure**: `refactorCodeTools` and `recodeEngine` automatically restore from `.bak` backup if atomic write fails during AST transformations

#### Converted Modules (v1.9.7)
All 9 modules converted from sync writes to async atomic pattern:

| Module | Tools | Pattern |
|--------|-------|---------|
| `lineOperations.ts` — REMOVED 23.09 NEXT-REV | delete_lines [deleted]; line_operations already lived in textProcessingTools.ts (prior attribution here was incorrect) | async → atomicWrite |
| `refactorCodeTools.ts` | rename_identifier, move_function, extract_function, unused_import_cleanup | async → atomicWrite + rollback-on-failure |
| `utilityTools.ts` | ~25 tools (backup, chart, etc.) | All async → atomicWrite |
| `dataVisualizationTools.ts` | generate_chart | async → atomicWriteBinaryFile |
| `imageProcessingTools.ts` | attachment temp-file materialization (`resolveAttachmentFile`) | async → atomicWriteBinaryFile |
| `markdownPreviewTools.ts` | markdown_preview HTML save | async → atomicWrite |
| `imageProcessingTools.ts` | screenshot_desktop PNG/JPEG save | external platform process writes the file directly — no Node-side write |
| `uiGenerationTools.ts` | UI component saves | async → atomicWrite |
| `recodeEngine.ts` (recodeTool/) | AST transformation output | async → atomicWrite + rollback-on-failure |

> **Note**: Zero `writeFileSync`/`renameSync` calls remain in `src/tools/`. All file operations use async `fs.promises` with crash-resilient atomic write pattern.
| `delete_path` | Delete file or recursively delete directory with proper error handling |
| `change_directory` | Set working directory for all subsequent file operations; validates path exists and is a directory |

### Search & Analysis

| Tool | Description |
|------|-------------|
| `find_files` | Recursive filename search with async optimization and configurable depth limit (default: 5) |
| `fuzzy_find_local_files` | Levenshtein-based fuzzy name matching with 60s caching; excludes large directories automatically |
| `get_file_metadata` | Retrieve size, creation/modification/access timestamps via fs.stat(); for files also reports line-ending style (eol=crlf/lf/mixed) and BOM presence — check before editing to avoid EOL/encoding mismatches |
| `analyze_project` | Project-wide analysis: TypeScript diagnostics, circular dependency detection, ESLint, config optimization, import structure (configurable max-imports warning) |
| `file_diff` | Compare two files and return a unified diff with +/− markers and line numbers |
| `directory_tree` | Visualize directory structure in tree format; supports max depth, optional file sizes, automatic exclusion of large directories |
| `ripgrep` | Recursive content search (Rust-regex or literal) across files — **standalone tool, 14.09 TOOL SWAP (owner directive): replaces the removed `grep_files`**. The ENTIRE scan (file walk + pattern match) runs natively inside ONE worker-isolated ripgrep process (`src/utils/ripgrepEngine.ts`) off the host thread; a single wall-clock watchdog at **3 s** (`GREP_FILES_MAX_RUN_MS=3000`, owner directive) terminates wedged workers — `aborted: true` + partial-coverage hint returned, plugin host never freezes (13.09 main-thread wedge class dead by construction). Parameters: `pattern` (Rust regex by default; an invalid pattern auto-retries ONCE as fixed strings, reported via `pattern_mode="fixed-strings"`), `path` (directory **or single file**, default CWD — relative paths resolve against the working dir), `mode` (`regex`/`literal`), `case_insensitive` (**default `true`** — legacy `-i` contract; set `false` for exact case), `include_glob` (positive filter glob — when given, the default exclusions are NOT applied), `exclude_globs` (always appended ON TOP of the defaults), `max_depth` (1–∞; omitted = unbounded). Default directory exclusions (exactly 12: node_modules/.git/dist/build/.next/.nuxt/__pycache__/.cache/vendor/.vscode/.idea/.vs) apply only when no `include_glob` is given. **No result limits** (`maxMatches = Number.MAX_SAFE_INTEGER`) — long scans settle at the 3 s watchdog with an aborted hint rather than truncating results; matched lines are shaped by the engine default (**300** chars + ellipsis, aligned to the pattern_scan contract — F2, 18.09). Host abort signal forwarded (`aborted-in Nms` forensics on pre-abort); spawn failures surface as typed errors, never silent-empty. No AST mode (dropped with grep_files); `-i`-style case-insensitive matching is the default |
| `find_replace_all` | Regex search & replace across multiple files with dry-run preview, `.bak` backups, file-extension filter; **`max_depth`** enforcement (default 10, range 1–50) + `MAX_LINES_PER_FILE=5000` hang prevention (v1.9.8+) |
| `pattern_scan` | Recursive content search returning matching lines as `{file, line, content}` (post-v1.9.11, 30.–31.08 — engine in clean-room module `src/tools/patternScan.ts`, tool registered in `fileSystemTools.ts`). Regex by default; unsafe or syntactically invalid regexes fail fast and are **auto-demoted to literal mode** (reported via `demoted_to_literal`), unlike grep_files which force-escapes with a hint. Fully async with bounded concurrency (`concurrency` 1–16, default 4). Resource caps: per-file size gate `maxFileSizeBytes` (default **256 KB**), line-cap gate `maxFileLines` (default **10,000**) — oversize/over-line files reported in `skipped[]`, never scanned; per-file match cap `maxMatchesPerFile` (default 50); global cap `maxTotalMatches` (default 200) with `stats.truncated=true` when hit. Options: `root` (directory **or single file**, relative paths resolve against the plugin working directory), `mode` (`regex`/`literal`), `caseSensitive` (default true), `includeGlobs`/`excludeGlobs` (a matching exclude dir is pruned whole), `maxDepth` (1–50, default 10), `matchLineLength` truncation (default 300 chars + ellipsis). Directories `node_modules`, `.git`, `dist`, `build`, `out`, `.next`, `.nuxt`, `__pycache__`, `.venv`, `coverage` are always pruned. **Ripgrep phase-1 candidate prefilter (B', 02.09): REMOVED in FIX-34a (13.09)** — its rg-WASM search ran synchronously on the main thread (`await wasi.start()`; all WASI syscalls are sync fs), so while it ran no event-loop turn occurred and NO timer-based hang guard could fire (live host-wedge repro 13.09); `pattern_scan` now always runs the full JS walk above.** **DE-STRAngle arc completed 17.09: wall clock (`PATTERN_SCAN_MAX_RUN_MS=3000`) REMOVED (RE-ARMED 24.09 per owner order "abort after 3 seconds" — see RE-ARM note below) — deterministic size bounds replace time-based watchdogs** (fully-async pipeline since FIX-34a; inline host-thread eval; `maxEvalLineLength` default 10,000 chars); **RE-ARM 24.09 (owner order "abort after 3 seconds"): the wall clock IS armed again — `createGrepGuard(hostSignal, PATTERN_SCAN_MAX_RUN_MS=3_000)`; firing is cooperative at file boundaries → PARTIAL results + `aborted: true` + cap warn, host-signal abort unchanged; **WALK-ABORT 28.09:** the BFS walk phase itself now checks this same guard at every directory boundary (`walkDirectory` signal param — before, only file boundaries checked it, so a slow-FS / deep-tree walk ran unbounded past the deadline), an aborted walk returns PARTIAL targets + `aborted: true`; regression suites ×2: `tests/patternScanWalkAbort.test.ts`, `tests/patternScanWalkAbortSlowTree.test.ts`** (deterministic size bounds kept alongside). Case-sensitivity is honored per call (`caseSensitive`, default true) |

> **REV-24 (28.08, v1.9.10):** Prose alternations with a bare `&` (e.g. `"Backup & Restore|Git & GitHub"`) now correctly stay in **regex mode** — `&` is not a JS regex metacharacter and no longer false-positives the code-signature heuristic. Genuine code-signature patterns are still auto-escaped to literal only when an unescaped `*`, `+` or `?` pairs with a signature indicator; the response then carries `patternMode:"auto_escaped"` **with a hint string** explaining why (no more silent 0-match fallback).

### 🛡️ line_operations Safety Guardrails (v1.7.0+) — now in `fileSystemTools.ts` (folded in from textProcessingTools.ts, 23.09 Q6)
**Resolved recurring issues where LLMs inserted content at wrong lines due to stale line numbers.** Three-layer defense-in-depth:

#### 1. Content-Aware Insertion (Pattern Matching)
Find insertion point by searching file content instead of trusting line numbers — works regardless of current position.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `insert_after_pattern` | `string` | No | Line containing this text → insert AFTER it (max 500 chars) |
| `insert_before_pattern` | `string` | No | Line containing this text → insert BEFORE it (max 500 chars) |

**Example:**
```typescript
// Pattern-based — works regardless of current line number:
line_operations(
  file_name, 
  operation: "insert", 
  insert_after_pattern: "if (width <= 0 || height <= 0)",
  content: "// fix"
)
→ Finds line containing pattern → inserts after it → works correctly even if file changed
```

#### 2. Line Fingerprinting / Verification
Verify expected text exists at target_line before proceeding — blocks operation with error + actual context on mismatch.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `verify_before_insert` | `string` | No | Content expected at target_line; if mismatch → blocked (max 200 chars) |

**Example:**
```typescript
// Verification-based — catches drift errors before corruption:
line_operations(
  file_name, 
  operation: "insert", 
  target_line: 84, 
  content: "// fix",
  verify_before_insert: "return;" // Content expected at line 84
)
→ Checks if line 84 contains "return;" → If no → BLOCKS with error + context shown (±3 lines)
```

#### 3. Bounds Validation & Large Insert Blocking (Auto-detection)
- **Out-of-range rejection**: Rejects `target_line` outside valid range (1 to file length + 1)
- **Multi-line splitting**: Splits content by `\n` into individual array elements (fixed bug where `\n` became literal characters on single line)
- **Large insert blocking**: Blocks inserts >5 lines with suggestion to use `replace_text_in_file` instead

#### 4. Hash-Based Post-Write Integrity Verification (v1.9.8+) — NEW
**MD5 hash verification ensures file content was written correctly.** After writing content, the tool:
1. Computes expected MD5 hash of final content before write (`crypto.createHash('md5')`)
2. Reads back the file after write and computes actual MD5 hash
3. Compares hashes — if mismatch → returns `success: false` with error showing both hashes

**Test Results:** 9/9 test scenarios passed — zero regressions in existing delete/move operations.

---

## 🔧 Code Refactoring (1)

*Requires `"🔧 AST Code Refactoring Tools"` toggle in settings or God Mode.*

### AST-Driven Refactoring Engine (`refactor_code`)

Leverages Babel's Abstract Syntax Tree (AST) parser for safe, syntax-aware code transformations. Replaces fragile line-based string manipulation with proper node traversal and regeneration. Supports TypeScript out-of-the-box.

| Operation | Description |
|-----------|-------------|
| `rename_identifier` | Globally rename variables, functions, or class names across a file using AST binding analysis |
| `move_function` | Extract functions (including Arrow Functions & Class Methods) to another file with proper syntax preservation |
| `extract_function` | Pull selected code blocks into new standalone functions via Babel AST parsing |
| `unused_import_cleanup` | Detect and remove dead imports/specifiers using static analysis; TypeScript-aware (`import type`) |

#### 🏗️ Recode Engine (Modular Rule Architecture)

The `src/tools/recodeTool/` module implements a pluggable rule engine for advanced AST-based code analysis. Rules are applied sequentially with dry-run diff output and backup/rollback support.

| Rule File | Purpose | Status |
|-----------|---------|--------|
| `unusedImports.ts` | Identifies unused imports via cross-reference analysis against usage patterns | ✅ Implemented (Tier 1) — the only live rule as of v1.9.12 rev 23 |

> 🗑️ **Removed 01.09.2026:** The former rules `deadCodeDetection.ts`, `modulePathNormalization.ts`, `typeInference.ts` and `asyncModernizer.ts` (documented in v1.9.8-era entries below) were never wired into any `refactor_code` operation — removed as audited Tier-1 dead code; see the CHANGELOG_v2.md entry [01.09.2026 ~18:30].

#### 📖 Usage Examples

**1. Rename Identifiers**
```jsonc
// Renames 'oldVar' to 'newVar' across the entire file
{
  "file_path": "./src/index.ts",
  "operation": "rename_identifier",
  "old_name": "oldVar",
  "new_name": "newVar"
}
```

**2. Move Functions Between Files**
```jsonc
// Moves 'calculateTotal' from src.ts to utils.ts
{
  "file_path": "./src/operations.ts",
  "operation": "move_function",
  "old_name": "placeholder", // required by schema, ignored for this operation
  "function_name": "calculateTotal",
  "target_path": "./src/utils.ts"
}
```

**3. Extract Code Block into New Function**
```jsonc
// Extracts the provided code block into a function named 'processData'
{
  "file_path": "./src/handler.ts",
  "operation": "extract_function",
  "old_name": "const result = value * 2;\nconsole.log(result);", // raw code to extract
  "new_name": "processData"
}
```

**4. Clean Up Unused Imports**
```jsonc
// Scans file for dead imports and removes them automatically
{
  "file_path": "./src/module.ts",
  "operation": "unused_import_cleanup"
}
```

#### ⚙️ Key Features
- ✅ **AST-Based**: No regex or line-splitting bugs; handles multiline constructs, template literals, and partial statements safely.
- ✅ **TypeScript Support**: Parses `.ts`/`.tsx` natively with `typescript` plugin enabled.
- ✅ **Smart Import Removal**: Handles mixed imports (e.g., `import { used, unused } from 'lib'`) by removing only dead specifiers while preserving formatting.
- ✅ **Backup & Safety**: Automatically creates `.bak` backup before any file modification.

---

## 🌐 Web Research (3)

| Tool | Description |
|------|-------------|
| `web_search` | Multi-engine search (DDG, Google, Bing) with automatic fallback chain configuration |
| `wikipedia_search` | Search Wikipedia summaries supporting multiple languages; returns concise overviews |
| `fetch_web_content` | Clean text extraction from URLs removing ads/navigation; supports custom headers and timeouts |

---

## 🖥️ Browser Automation (5)

| Tool | Description |
|------|-------------|
| `browser_open_page` | Navigate Puppeteer headless browser to URL with optional selector wait and screenshot capture |
| `browser_session_control` | Manage persistent browser session lifecycle including connection state and inactivity timers |
| `browser_session_close` | Gracefully close browser session preventing orphaned Chromium processes |
| `preview_html` | Render raw HTML or existing .html file in default system browser via OS shell command |
| `open_file` | Open files/URLs in system default application (Windows start, macOS open, Linux xdg-open) |

---

## 🐙 Git & GitHub (15)

### Git Operations

| Tool | Description |
|------|-------------|
| `git_status` | Repository status: staged/unstaged files, branch info, ahead/behind counts vs remote |
| `git_diff` | Changes between commits/branches/work-tree with stat summary and name-only options |
| `git_commit` | Commit staged changes; supports --amend for modifying last commit and -a for auto-staging |
| `git_log` | Ordered commit history with max-count, date range, author filtering and custom format output |
| `git_add` | Stage files (individual, directory, or all) returning list of staged items with status |
| `git_checkout` | Switch branches, create new (-b), checkout remote tracking; handles merge conflicts gracefully |

### Git Advanced Features

| Tool | Description |
|------|-------------|
| `git_stash` | Manage uncommitted changes: save, pop, drop, and list stashes via native Git CLI fallback (isomorphic-git does not support stash) |
| `git_blame` | Per-line commit history showing author, timestamp, hash; path validation prevents traversal attacks |

### GitHub API (gh CLI)

| Tool | Description |
|------|-------------|
| `gh_create_issue` | Create repository issues supporting title, body, labels, assignees, milestones |
| `gh_list_issues` | List issues filtered by state (open/closed), labels, assignees with pagination support |
| `gh_view_comments` | Retrieve issue/PR comment threads with author, timestamp, body, and reaction data |
| `gh_create_pr` | Create PRs from current branch with draft status, reviewers, and label assignment |
| `gh_list_prs` | List pull requests filtered by state, author, base branch for lifecycle tracking |
| `gh_view_pr_diff` | Fetch PR diff/patch showing added/removed lines without requiring local checkout |
| `gh_push` | Push commits to remote via gh CLI with automatic auth and force push option support |

#### 🔑 GitHub Authentication (v1.9.26+)

All GitHub API tools resolve the token through a single fail-closed gate (`requireGitHubToken()`), tried in this order:

1. `GITHUB_TOKEN` environment variable (trimmed; blank counts as absent).
2. A raw single-line PAT file at `%USERPROFILE%\.secrets\github_token.txt`, overridable via `GITHUB_TOKEN_FILE`.

The file may be plain `gho_…` on one line, with optional `#` comments and blank lines (UTF‑8 BOM tolerated). It is re-read on every call, so rotating a token never requires restarting LM Studio. If neither source yields a token, the tool fails immediately with an actionable error naming both sources — no opaque "Bad credentials" and no network call is made.

---

## 🗄️ Database (1)

| Tool | Description |
|------|-------------|
| `query_database` | Read-only SQLite queries with SQL injection prevention; parameterized binding for safe input handling |

---

## ⏳ Background Commands (3)

| Tool | Description |
|------|-------------|
| `run_background_command` | Start long-running process continuing independently without blocking the event loop |
| `check_background_command` | Monitor status, stdout, stderr of running/completed background processes with exit codes |
| `cancel_background_command` | Terminate running background command gracefully by PID or session reference |

---

## ⚡ Execution (5)

### Sandboxed Code Execution

| Tool | Description |
|------|-------------|
| `run_javascript` | Execute JS in isolated VM context; blocks eval, require, child_process with 5s timeout default |
| `run_python` | Execute Python in controlled environment; blocks os/subprocess/sys imports with 10s timeout default |

### Shell & Terminal Execution (⚠️ Security-sensitive)

| Tool | Description |
|------|-------------|
| `execute_command` | Run shell commands with multi-layer sanitization: dangerous pattern blocking and pipe limits; on Windows prefer run_powershell (see below) |
| `run_powershell` | PREFERRED shell tool on Windows — run PowerShell scripts via the resolved shell binary (pwsh 7.x preferred when installed, Windows PowerShell 5.1 fallback; result data carries the resolved `shell` path); win32 runs through cmd /s as ONE double-quoted -Command argument whose inner double quotes are escaped and reach PowerShell byte-exact (measured fix for silent grandchild death under direct Electron→pwsh spawn — cmd metacharacters `& | < > ^` inert in it, only `%VAR%` pairs expand; single-quoted literals or $env:-style syntax avoid accidental expansion); -NoProfile/-NonInteractive, PS 5.1 syntax; win32 child env additively enriched — `APPDATA`/`LOCALAPPDATA` derived from `USERPROFILE` when absent (reduced-host-env fix 24.11; existing values never overwritten); ALWAYS use over execute_command for shell/CLI tasks on Windows |
| `run_in_terminal` | Launch OS-native terminal window (cmd/PowerShell/zsh/bash) with env vars and visibility options |
| `run_tests` | Auto-detect test framework from package.json scripts; supports Jest, Mocha, Vitest runners |

---

## 🔧 Utilities — legacy table SUPERSEDED (full re-audit 28.09)

> **⚠️ DEAD-STATUS NOTE (verified against `src/tools/` + `toolsProvider.ts`, 28.09):** none of the tools in this former ~29-row Utilities section is registered anywhere in current code — zero hits per name in `src/tools/*.ts` and no registry entry for any of them (the old host module `utilityTools.ts` was removed in the 23.09 cleanup, after the last full audit on 28.08). Of its former rows, FIVE memory tools are LIVE — but registered under **Context Management** (`src/tools/contextManagementTools.ts`): `save_memory`, `get_memory`, `delete_memory`, `save_session_summary`, `get_session_summary`. Everything else listed below is DEAD (names retained for traceability; locale entries may still reference some of them, e.g. `findLMStudioHome` — see the header gap note). The residual `packageManage` config toggle exists in `config.ts` but gates NO registered tool (stale config residue).
>
> Former rows: Memory & Context — `save_memory`, `get_memory`, ~~`search_memory`~~, `delete_memory`, `save_session_summary`, `get_session_summary` · System & Environment — `get_system_info`, `system_monitor`, `process_list`, `env_inspect`, `detect_os_environment` · Clipboard & Notifications — `read_clipboard`, `write_clipboard`, `send_notification` · File & Data Utilities — `findLMStudioHome`, `get_enabled_tools`, `hash_file`, `token_count`, `convert_format`, `secret_scan`, `port_check`, `package_manage`, `json_query`, `env_update`, `get_current_working_directory`.

---

## 🖼️ Image Processing (4)

| Tool | Description |
|------|-------------|
| `image_to_text` | Tesseract.js OCR extracting text with confidence score, language detection, bounding boxes (50MB max) |
| `describe_image` | Get image metadata: dimensions, format, size, timestamps for PNG/JPG/BMP/GIF/WebP/TIFF |
| `screenshot_desktop` | Cross-platform desktop capture via PowerShell (.NET GDI+), macOS screencapture, or ImageMagick import |
| `compare_images` | Byte-identical fast path plus perceptual 0–100 similarity (dHash via sharp) with verdict bands (`highly-similar` / `notable-differences` / `unrelated-images`, byte-identical ⇒ `isIdentical: true`); EXIF-lite implausible-dimension guard flags header garbage instead of propagating it |

---

## 🔍 Vector RAG (7)

### Indexing Tools (3 new in v1.9.2)

| Tool | Description |
|------|-------------|
| `rag_index_pdf` | Extract PDF text via pdf-parse, chunk by page boundary with page_number metadata; bounded ~300 words/chunk for OOM safety; traceable results per page number |
| `rag_index_docx` | Extract DOCX raw text via mammoth library, word-bounded chunks (default 300 words, 50 overlap); same embedding pipeline as PDF |
| `rag_index_xlsx` | Extract all sheets as row arrays via xlsx package; chunks by rows (default 100), optional sheet-name prefix for traceability; includeSheetNames parameter controls prefix behavior |

### Existing Tools (4)

| Tool | Description |
|------|-------------|
| `rag_index_files` | Index files for semantic search supporting TS/JS/MD/JSON/YAML/text formats with batch processing |
| `rag_query_vector` | Cosine similarity query returning top-k results (default 5, max 20) with chunk content and scores |
| `rag_clear_index` | Clear entire vector index requiring confirm=true for safety; useful before full reindexing |
| `rag_web_content` | RAG pipeline fetching URL content then extracting only text chunks relevant to query |

---

## 🎨 UI Generation (3)

| Tool | Description |
|------|-------------|
| `generate_ui_component` | Create interactive HTML/CSS/JS components (buttons, forms, tables) from user descriptions |
| `render_and_preview_ui` | Render components in browser with live editing and hot reload for rapid prototyping |
| `extract_ui_data` | Extract structured data from pages using CSS selectors/XPath returning tabular output |

---

## 🧠 Context Management (23 — incl. composite `restore_session_context`, 25.09; re-counted in the 28.09 full re-audit: the Session-Index/Project-Registry sub-table lists 9 rows, not 8; +1 read-only ID-first recall tool `memory_recall` added 03.11)

**Note (re-audit 28.09)**: The five memory tools (`save_session_summary`, `get_session_summary`, `save_memory`, `get_memory`, `delete_memory`) are registered EXACTLY ONCE — in `contextManagementTools.ts` under the contextManagement key — and documented here; their former Utilities-section rows were stale duplicates (see §Utilities dead-status note).

| Tool | Description |
|------|-------------|
| `auto_summarize_context` | Analyze session patterns, tool usage frequency, config changes; saves to persistent memory with default `'global'` scope (v1.9.1+) |
| `get_context_memory` | Retrieve past entries filtered by type (decision/pattern/config/error/summary) with deterministic heuristic scoring applied — recent + frequently accessed entries surface first (v1.9.1+) |
| `search_context` | Fuzzy text search across titles, content bodies, tags for efficient retrieval and analysis; expired session entries pruned before search (24h TTL, v1.9.1+) |
| `context_summary` | Statistical overview: total entries, type breakdowns, recent activity counts for auditing |
| `delete_context_entry` | Remove specific context entry by unique ID without clearing entire history |
| `clear_context_memory` | Clear all persistent memory entries (⚠️ irreversible; requires confirm=true) |
| `track_important_event` | Manually record events/decisions/milestones with custom tags for categorized retrieval |
| `save_session_summary` | Save structured summary (accomplishments, pending tasks) with zlib compression bypassing 10k SDK limit |
| `get_session_summary` | Retrieve latest session summary with backward-compatible legacy fallback parser for pre-v1.5.15 data |
| `save_memory` | Persist facts to `.ai_toolbox_memory.msgpack` MessagePack binary for cross-session continuity |
| `get_memory` | Retrieve all saved memory entries with optional type filtering and result limits |
| `delete_memory` | Remove specific memory entry by unique ID returned during save operations |
| `memory_recall` | READ-ONLY, ID-first recall over the memory layer (added 03.11): `mode="index"` lists compact `{id, kind, type, title≤80, date, age_days, est_detail_chars}` rows across context entries + memory facts + sessions index; `mode="fetch"` returns full records for ≤10 ids with self-describing misses (`not_found.reason` ∈ no_such_entry / expired_session_ttl / summary_never_persisted — the last is EXPECTED by design: only the LATEST session summary persists, P0-FIX) |

### Session Index & Project Registry (added in v1.9.8+)

*Documented 28.08 — present in `contextManagementTools.ts` since before the last doc sync.*

| Tool | Description |
|------|-------------|
| `list_sessions` | Browse all saved session summaries with pagination and limit controls |
| `search_sessions` | Keyword search across stored session summaries (newest first) |
| `clear_session_index` | Remove all session index entries (lightweight index only — summaries untouched; requires confirm=true) |
| `manage_projects` | Manage the cross-project registry — mutations AND reads: register / unregister / update / clear_all + info / list / search (single tool for ALL registry operations; destructive actions require confirm=true) |
| `register_project` | [DEPRECATED alias of manage_projects(action="register")] Register or update a project in the cross-project registry by name + working-dir path |
| `get_project_info` | [DEPRECATED alias of manage_projects(action="info")] Retrieve details of one registered project by its working directory path |
| `list_projects` | [DEPRECATED alias of manage_projects(action="list")] List all registered projects with paths, last-accessed time and session counts |
| `search_projects` | [DEPRECATED alias of manage_projects(action="search")] Search registered projects by name or path substring (kept for one release cycle, 12.09) |
| `switch_context` | Switch context storage to another project's working directory (memory/session lookup target) |

**Memory System Enhancements (v1.9.1):**
- 🔒 **Context Scoping**: Entries tagged with `global`/`project`/`session` scope for future isolation filtering
- 📈 **Heuristic Retrieval**: Composite scoring `(Recency × 0.7) + (Frequency × 0.3)` ensures intelligent ordering
- 🧹 **TTL Pruning**: Session-scoped entries expire after 24h and are automatically removed during retrieval

**Cross-Project Registry (v1.9.8+):**
- `search_projects` / `get_project_info` now call `_syncFromSessionMemory()` before lookup — auto-registers projects discovered from session memory decisions (`.ai_toolbox_memory.msgpack`) so the registry never returns stale empty results. Lazy pattern: no startup overhead.
- `manage_projects(action="register")` is the primary explicit registration method (requires confirmed path; register_project remains a deprecated alias, 12.09). Silent auto-registration was removed in v1.9.8; Step 0.7 keyword detection in `promptPreprocessor.ts` surfaces registered projects on mention (confirm-first: banner only — the one-shot CWD switch happens exclusively after an explicit YES/JA reply).

### Session Resume (added 25.09)

| Tool | Description |
|------|-------------|
| `restore_session_context` | Composite **read-only** resume bootstrap ("read session mem", single call): latest session summary (RAM first, then file — same priority as `get_session_summary`) · newest persisted plan with per-step status (`get_plan` selection semantics) · all explicit memory facts · context entries in full (auto-checkpoint noise collapsed to ONE line: count + date range + peak usage %; expired session-scoped entries skipped locally WITHOUT pruning the store, mirroring CSM read-time TTL) · recent sessions index top-8. Output is a Markdown dossier with per-family presence/staleness header (STALE > 3 days flagged), machine `counts` block, hard `max_chars` budget (default 16000, marker + omitted-section list when truncated), self-describing absent/legacy sections on fresh or corrupt stores; no writes anywhere (store files asserted byte-identical pre/post in tests). Params: `include_sessions_index` (default true), `max_chars` (1000–50000) |

---

## 📝 Text Processing (3 — line_operations folded into File System, 23.09 Q6)

| Tool | Description |
|------|-------------|
| `text_transform` | Regex substitution with capture groups ($1, $2), line ranges, global/case-insensitive modes; safer than shell sed |
| `text_extract` | Structured data extraction from delimited text (CSV/TSV/custom) with configurable zero-based field indices |
| `markdown_table_gen` | Generate Markdown tables from object arrays with headers, alignment, truncation, and customizable ellipsis |
<!-- Audit 28.08: `refactor_code` removed here — it belongs to the Code Refactoring section (sole tool of refactorCodeTools.ts). line_operations + its guardrails subsection moved to §File System 23.09 (Q6 fold) -->

---

## 💾 Backup & Restore (6 rows below — incl. `restore_from_bak`, added by the 28.09 re-audit; all registered under the `utility` config key)

| Tool | Description |
|------|-------------|
| `create_backup` | Compressed ZIP backup of entire working directory stored in `.ai_toolbox_backups/`; requires confirm=true |
| `list_backups` | List backups sorted by date newest-first with filename, path, size bytes, and creation timestamp |
| `restore_backup` | Restore full working directory from archive (⚠️ overwrites all files; requires confirm=true) |
| `delete_backup` | Remove specific backup file (⚠️ irreversible; validates existence before deletion) |
| `cleanup_backups` | Recursively list and optionally delete `.bak` edit backups anywhere in the working-dir tree (21.10 fix for missed nested backups; never descends into node_modules / .git / plugin-state dirs; dry-run by default; confirm required to delete) — registered under the `utility` toggle key (`cleanupBackupsTool.ts`) |
| `restore_from_bak` | Restore one file from its `.bak` backup created by a file-modifying tool (named for the original file, without the `.bak` suffix) — same `utility` key (`restoreFromBak.ts`, 28.09 re-audit: previously undocumented here) |

---

## 🔑 Historical Note: Gateway Pattern (v1.6.0+)

**Status**: `src/tools/gatewayTools.ts` has been **removed from the codebase** (v1.9.10 session, 24.08) — no gateway tool definitions remain anywhere under `src/`. Direct SDK registration + schema minification is the active approach; this section documents the historical design only.

The direct SDK registration approach (all tools exposed directly to LLM) has proven more effective for usability. Grammar parser compatibility is now handled via schema minification (`toolsSchemaMinifier.ts`), which compresses descriptions and caps constraints without limiting tool count.

### Original Gateway Design (v1.6.0+ Documentation)

The gateway pattern was originally designed as follows:

#### `explore_tools`
Discovers available tools and their categories without exposing all registered tools at once. Returns category names only to keep schema small.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `category` | `string` | No | Optional: Filter by specific category name (e.g., "fileSystem", "webSearch") |

**Returns**: `{ success: boolean, categories: string[], message?: string }`

#### `execute_gateway_tool`
Executes any registered tool by name with built-in validation and error handling. Delegates to the existing ToolRegistry for execution.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `toolName` | `string` | Yes | Name of the tool to execute (e.g., "read_file", "web_search") |
| `arguments` | `Record<string, unknown>` | Yes | Tool-specific arguments as key-value pairs |

**Returns**: Tool execution result or error message

**Why Gateway Was Designed**: Sending all registered tools directly to llama.cpp's grammar parser caused `failed to parse grammar` errors due to EBNF recursion limits. The gateway pattern was intended to reduce initial schema payload while maintaining full functionality on-demand via delegation.

---

## 📊 Data Visualization (1 — under `utility` toggle; 3 further live sibling tools on this key documented below, re-audit 28.09)

| Tool | Description |
|------|-------------|
| `generate_chart` | Create line/bar/pie/scatter/area charts outputting SVG/PNG with customizable colors, labels, legends. Registered via `dataVisualizationTools.ts` in the utility tools registry. |

### Sibling live tools on the `utility` config key (previously undocumented; re-audit 28.09)

| Tool | Description |
|------|-------------|
| `list_available_bak_backups` | Recursively scan under the working directory for all `.bak` backups created by file-modifying tools (21.10 fix; paths are working-dir-relative, root-level keeps the bare-filename form) — pairs with `restore_from_bak` (`restoreFromBak.ts`) |
| `markdown_preview` | Render a Markdown file to HTML and open it in the default browser (`markdownPreviewTools.ts`) |
| `get_repeat_tool_advice` | Return current repeat-tool reminder state/nudges for one tool (or a summary across tracked calls) — Loop-Hygiene B advisory surface (`repeatToolReminderTools.ts`, rev-3x pile, 24.09 arc) |

---

## 📄 Document Parsing (1)

| Tool | Description |
|------|-------------|
| `read_document` | Read PDF (pdf-parse), DOCX (mammoth), or TXT files; automatic binary detection prevents corrupt output · **Budget-Guard (05.11):** same M1 pre-read advisory gate as `read_file` when the projected context budget would be crossed |

---

## 🌐 HTTP Client (3)

### Security-sensitive: Requires config toggle enablement

| Tool | Description |
|------|-------------|
| `http_request` | Generic GET/POST/PUT/DELETE/PATCH client with retry logic, timeout config, multipart upload support |
| `http_get_json` | GET requests expecting JSON response with automatic parsing and optional schema validation |
| `http_post_json` | POST requests with JSON payload, content-type auto-handling, auth token support, status code return |

---

## 📋 Task Planning (4 — incl. confirm-gated `remove_plan`, PLAN-REMOVAL arc, 05.10)

*Requires `taskPlanning` toggle in settings or God Mode.*

Structured multi-step workflow management tools for creating, tracking, and updating execution plans. Tools persist plan data to `.ai_toolbox_plans.json` using atomic writes with Zod schema validation.

### State Machine
```
pending → in_progress → done (terminal)
any     → blocked      ← blocked → pending (retry)
```

| Tool | Description |
|------|-------------|
| `create_plan` | Create a new execution plan with goal and ordered steps (1-30 steps, 500 chars max each) — steps must be PLAIN TEXT: serialized-JSON-looking fragments are rejected at input time with an actionable error (PLAN-INTEGRITY guard, 07.12). Plans accumulate in the working-state store until closed: auto-removed when the last step reaches `done`; abandoned/superseded plans stay until explicitly removed via `remove_plan`. Returns `planId`, `goal`, and `stepCount`. |
| `get_plan` | Return the most recently created plan's details: goal, all step statuses, completion metrics, elapsed time, and timestamps — plus a non-destructive `staleness` flag when untouched for >7 days (abandoned-arc hint; never removes data). Returns `null` if no plan exists. Read-only: the store is never modified by this call. |
| `update_plan_step` | Update a single step's status according to state machine rules (`pending→in_progress→done`, any→blocked, blocked→pending). Requires `note` when marking as `blocked`. Returns completion metrics including `completedSteps`, `totalSteps`, and `allDone` boolean — **and auto-removes the plan from the working-state store at natural completion** (every step done; blocked/partial plans are never auto-removed, test-pinned). |
| `remove_plan` | Confirm-gated removal of a plan from the working-state store (PLAN-REMOVAL arc, 05.10): dry-run preview by default — set `confirm=true` to actually remove. Use for unfinished plans; naturally completed plans are already auto-removed at completion by `update_plan_step`. Terminal response carries full stats + goal as provenance (house rule: no archive layer). |

**Example Workflow:**
```typescript
// 1. Create plan with goal and steps
create_plan({
  goal: "Refactor authentication module",
  steps: [
    "Read current auth.ts file",
    "Identify refactoring opportunities",
    "Implement changes to separate concerns",
    "Run tests to verify functionality"
  ]
})

// 2. Track progress as you work
update_plan_step({ planId: "...", index: 0, status: "done" })
update_plan_step({ planId: "...", index: 1, status: "in_progress" })

// 3. Check current state
get_plan() // Returns full plan with progress metrics

// 4. Handle blockers if needed
update_plan_step({ planId: "...", index: 2, status: "blocked", note: "Need API documentation for new auth flow" })
```

---

## 🔄 Update Check (2 — added by the update-check arc 19.10; first documented in the 21.10 sync)

*Gated on the `updateCheckEnabled` config key (default ON). The desktop-toast channel is additionally governed by `notificationsEnabled` (channel selection, spec A XOR): exactly ONE surface per session — toast when ON, single in-chat line when OFF.*

Since 19.10 the plugin performs a quiet ≤1/day update check (`src/updateChecker.ts`). Since the HUB .VERSION arc (owner GO 19.10) it reads the **published hub `.VERSION` file** (`https://lmstudio.ai/crunch3r/ai-toolbox/files/.VERSION`; strict `v?x.y.z` parse for raw bodies, noise-tolerant HTML-page extraction as fallback) — NOT GitHub `releases/latest`. State persists in `<dataDir>/update-check.json` (survives reinstalls); non-fatal by design.

| Tool | Description |
|------|-------------|
| `get_update_info` | Read-only update-status surface for the LLM: installed version, whether a strictly-newer published version is known (24h-cached check), and the hub marketplace page URL (`releaseUrl`) when available — render it as a clickable Markdown link in chat. Never throws; zero NEW state writes (the TTL-stamped `getUpdateStatus()` read is quiet on fresh cache) |
| `dismiss_update_reminder` | Record "not now" for an update-reminder version → `<dataDir>/update-check.json` `dismissed[]`; that version stays silent forever, strictly-newer releases still notify. State-only write; non-fatal by construction |

---

## ⚙️ Configuration Summary

All categories toggleable in LM Studio settings panel. Most dangerous tools disabled by default requiring explicit opt-in through the UI. **God Mode** enables all categories instantly — use cautiously.

### Key Settings
- **ContextGuard**: Token limits (default 30k), smart reading, terminal filtering
- **Budget Guard** (NEW 05.11): master switch ON by default since 06.11 owner order (folded into the v1.9.24 move; explicit OFF = byte-identical legacy behavior) + advisory threshold 80 % / spill edge 92 % (= limit × (1 − safety margin)) / auto-persist edge 85 % — deterministic context-limit protection M1 pre-read advisory / M2 budget-aware spill cap / M3 insurance session-memory persist; all five rows localized in every locale since 06.11 (house rule „alle Tool-Beschreibungen IMMER übersetzt“); full design in ARCHITECTURE.md § Budget-Guard Payload Protection
- **Auto-Tracking**: Background tracking of decisions/task completions enabled by default (75% threshold)
- **Search Fallback**: DDG API → DDG Fetch → Google → Bing

---

## 🔒 Security Overview

All tools implement multiple security layers:
- ✅ Path traversal prevention via `validatePath()`
- ✅ Command sanitization blocks dangerous patterns (`rm -rf`, `sudo`)
- ✅ SQL injection prevention in database queries
- ✅ Code sandboxing for JS/Python execution (no `require()`, `eval()`, or `child_process`)
- ✅ SSRF protection blocking private IP ranges via HTTP client
- ✅ Regex ReDoS protection treating unsafe patterns as literals

⚠️ **Important**: Most dangerous tools disabled by default requiring explicit user opt-in through settings panel. God Mode bypasses all category restrictions.

---

*Doc sync 2026-09-28 (pattern_scan WALK-ABORT walk-phase abort + FULL per-module re-audit with count corrections — see header; version stamp now v1.9.18 / manifest revision 33) · reference updated 2026-09-08 (v1.9.17 / manifest rev 29 — Tool Gating Profile shipped: user-level toggle persistence in `%USERPROFILE%\.ai_toolbox\tool_gating_profile.json` (booleans only, sparse store; auto-capture of non-default toggles, sticky across new chats) · previous refresh 08.09 (v1.9.16 / manifest rev 28): version header sync after web_search fix (no tool surface change) · earlier refresh 2026-09-04 (v1.9.15 / manifest rev 27): header totals re-grounded against the live i18n locale reference (`src/locales/en.ts`: **129 registration entries, 127 distinct tool names**). Prior sync: 2026-08-24 (v1.9.10): Web Research count 4→3 after duplicate rag_web_content removal (tool served by Vector RAG module since v1.9.10). Earlier baseline: 2026-08-17 (v1.9.8). FULL per-module re-audit completed **same day (28.09)**: every count above re-verified against the `toolsProvider.ts` registry + per-module `name:` scans in `src/tools/*.ts`; outcomes recorded inline (header gap note, §Utilities superseded, Image Analysis section removed, Context Management 21→22, Backup & Restore 5→6). insert_at_line read-back drift detection documented with v1.8.8 hard fix. Graphify-Inspired Suite features (v1.9.5): Confidence-Tagged Results, Hub-Exclusion Clustering (83 tests), Project Auto-Detection, Context Tier Provenance, Cluster-Aware Tool Priority.*

---

## 🆕 New Features — v1.9.5 (2026-08-10)

### Graphify-Inspired Architectural Intelligence Suite

Five new architectural modules added in v1.9.5 following graphify repository analysis patterns:

#### 1. Confidence-Tagged Results (`src/types/confidenceTypes.ts`)
**Typed confidence metadata attached to all tool execution outputs.**

Three confidence levels for result reliability assessment:
- **EXTRACTED**: Direct, deterministic source match (file reads, grep matches, API responses)
- **INFERRED**: Semantic relevance or computed values (RAG queries, heuristic scoring)
- **AMBIGUOUS**: Uncertain relationships or fallback paths used

Helper functions available for standardized confidence assignment:
```typescript
determineConfidence(operationType: 'extraction'|'inference'|'execution'|'search', success: boolean, fallbackUsed?: boolean): Confidence;
createToolResult<T>(data: T, confidence: Confidence, options?: {provenance?: string; note?: string}): { success: true; data: T & ToolResultMetadata };
createErrorResult(message: string, provenance?: string): { success: false; error: string; data: ToolResultMetadata };
```

#### 2. Hub-Exclusion Clustering (`src/utils/hubExclusionClustering.ts`)
**Louvain community detection with hub-exclusion for architectural transparency.**

Algorithm flow: Build dependency graph → Calculate degrees → Identify hubs (80th percentile) → Louvain clustering on non-hubs → Majority-vote hub reattachment.

Output includes modularity score, cluster density metrics, and hub identification — all running synchronously under 10ms for typical plugin graphs. 83 tests verify correctness across graph construction, hub identification at various percentiles, Louvain convergence, majority-vote reattachment, and edge cases.

Use cases: Architectural visualization, refactoring guidance (identify modules to refactor together), ContextGuard optimization (compress related clusters), tool priority ranking via centrality scoring.

#### 3. Project Auto-Detection (`src/projectAutoDetect.ts`)
**Automatic project registration when cross-project registry searches return empty.**

Confidence scoring signals: `package.json` (+0.4), `src/` or `lib/` (+0.3), `.git` (+0.1), build configs (+0.2). Name normalization handles hyphen↔underscore variants and scoped packages (`@lmstudio/ai-toolbox`). ⚠️ **DEPRECATED (v1.9.8+)**: `initializeProjectDetection()` no longer called from index.ts at startup. Registration requires explicitConfirmation=true via register_project tool. See src/index.ts comment: "NO AUTO-REGISTRATION ON STARTUP".

#### 4. Context Tier Provenance (`src/contextTiers.ts`)
**Typed provenance markers for tier-scoped context replacement.**

Origin types: `_origin: 'ast' | 'semantic'` distinguishes raw file content from derived AI insights. `replaceTier()` replaces only changed tiers while preserving unchanged ones — follows graphify's incremental update pattern to prevent silent overwrites of unchanged nodes.

#### 5. Cluster-Aware Tool Priority (`src/tools/toolPriority.ts`)
**Five-tier priority ranking with hub-exclusion clustering integration.**

Tiers: CRITICAL (1, file system tools), HIGH (2, web research/execution/git), STANDARD (3, browser/image/RAG), OPTIONAL (4, context management), BACKGROUND (5, backup/cleanup). Centrality scoring computed from module degree × hub bonus — used for intelligent tool filtering when grammar parser limits require pruning.

---

## 🖼️ Image Analysis — REMOVED from doc (re-audit 28.09): no `analyze_image` tool exists in code, and there is no `imageAnalysis` config key; **29.09: the former ghost locale entries for this name were purged from all five locales** (they had been recorded in the 28.09 header gap note). The four LIVE image tools (`image_to_text`, `describe_image`, `screenshot_desktop`, `compare_images`) are documented under Image Processing above.

