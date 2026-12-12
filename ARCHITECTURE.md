# Architecture

Deep dive into the AI Toolbox plugin's system architecture, design patterns, and internal workflows.

---

## 📐 System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                         LM Studio Host                              │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │                    Plugin Runner (Node.js)                    │  │
│  │                                                               │  │
│  │  ┌─────────────────────────────────────────────────────────┐  │  │
│  │  │                   AI Toolbox Plugin                     │  │  │
│  │  │                                                         │  │  │
│  │  │  ┌──────────────┐                                      │  │  │
│  │  │  │  index.ts     │◄─── Entry Point (main function)      │  │  │
│  │  │  │  (entry)      │                                      │  │  │
│  │  │  └──────┬───────┘                                      │  │  │
│  │  │         │                                              │  │  │
│  │  │         ▼                                              │  │  │
│  │  │  ┌─────────────────────────────────────────────────┐   │  │  │
│  │  │  │              Core Services                       │   │  │  │
│  │  │  │  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │   │  │  │
│  │  │  │  │ config.ts│ │security  │ │stateManager.ts   │ │   │  │  │
│  │  │  │  │(Zod+UI) │ │ .ts      │ │(persistence)      │ │   │  │  │
│  │  │  │  └──────────┘ │(validators)│ └──────────────────┘ │   │  │  │
│  │  │  │               └──────────┘                        │   │  │  │
│  │  │  │  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │   │  │  │
│  │  │  │  │workingDir│ │performanc│ │promptPreprocessor │ │   │  │  │
│  │  │  │  │ .ts      │ │eUtils.ts │ │     .ts          │ │   │  │  │
│  │  │  │  │(path mgmt│ │(caching) │ │(Document RAG +    │ │   │  │  │
│  │  │  │  └──────────┘ └──────────┘ │ ContextGuard)     │ │   │  │  │
│  │  │  │                            └──────────────────┘ │   │  │  │
│  │  │  └─────────────────────────────────────────────────┘   │  │  │
│  │  │                                                        │  │  │
│  │  │  ┌──────────────────────────────────────────────────┐  │  │  │
│  │  │  │             Tool Registration Layer               │  │  │  │
│  │  │  │  ┌─────────────────┐                              │  │  │  │
│  │  │  │  │ toolsProvider.ts │                               │  │  │  │
│  │  │  │  │  (factory fn)    │                               │  │  │  │
│  │  │  │  └────────┬────────┘                              │  │  │  │
│  │  │  └───────────┼───────────────────────────────────────┘  │  │  │
│  │  │              │                                         │  │  │
│  │  │  ┌───────────┴─────────────────────────────────────┐  │  │  │
│  │  │  │              Tool Modules (22 registered files)      │  │  │  │
│  │  │  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ │  │  │  │
│  │  │  │  │fileSys │ │webRes  │ │browser │ │  git   │ │  │  │  │
│  │  │  │  │ (24)   │ │ (3)    │ │  (5)   │ │ (15)   │ │  │  │  │
│  │  │  │  └────────┘ └────────┘ └────────┘ └────────┘ │  │  │  │
│  │  │  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ │  │  │  │
│  │  │  │  │ datab  │ │backgnd │ │exec    │ │ docParse│ │  │  │  │
│  │  │  │  │ (1)    │ │ cmd(3) │ │  (5)   │ │  (1)    │ │  │  │  │
│  │  │  │  └────────┘ └────────┘ └────────┘ └────────┘ │  │  │  │
│  │  │  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ │  │  │  │
│  │  │  │  │ image  │ │ http   │ │ vector │ │   UI   │ │  │  │  │
│  │  │  │  │ (4)    │ │ (3)    │ │ RAG(7) │ │ Gen(3) │ │  │  │  │
│  │  │  │  └────────┘ └────────┘ └────────┘ └────────┘ │  │  │  │
│  │  │  │  ┌────────┐ ┌────────┐ ┌────────┐            │  │  │  │
│  │  │  │  │ Context │ │textProc│ │AST Ref │ │bgndCmds│ │  │  │  │
│  │  │  │  │ Mgmt(22)│ │ (3)    │ │ factor│ │ (3)    │ │  │  │  │
│  │  │  │  └────────┘ └────────┘ │ (2)     │            │  │  │  │
│  │  │  │                        └─────────┘             │  │  │  │
│  │  │  └─────────────────────────────────────────────┘  │  │  │
│  │  └───────────────────────────────────────────────────┘  │  │
│  └─────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │                  External Dependencies                  │  │
│  │  Puppeteer │ isomorphic-git │ Tesseract.js │ pdf-parse   │  │
│  │  duck-duck-scrape │ node:sqlite │ node-notifier        │  │
│  └─────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Build Configuration

The project uses **Tsup** (esbuild-based bundler) for fast, zero-config compilation to both ESM and CJS formats.

### Path Aliases
- `tsconfig.json` defines `@/*` → `src/*` for IDE and TypeScript support.
- `tsup.config.ts` maps `@` → `path.resolve(__dirname, 'src')` to ensure the bundler resolves aliases correctly in the final output.
- Works identically on Windows, Linux, and macOS. No runtime path resolution plugins required.

### Output Targets
- **Format**: `esm` + `cjs` (dual-package compatibility)
- **Target**: `es2020` / `node` platform
- **External Dependencies**: `@lmstudio/sdk`, `puppeteer`, `sharp`, `tesseract.js`, `isomorphic-git`, `pdf-parse`, `mammoth`, `archiver`, `unzipper`, `node-notifier`, `pixelmatch`, `pngjs`
- **Declarations**: Auto-generated `.d.ts` files via `dts: true`

### Build Commands
```bash
npm run build      # Compiles src/ → dist/ with sourcemaps
npm run typecheck  # Validates types without emitting (tsc --noEmit)
npm run lint       # ESLint static analysis
```

---

## 🔄 Plugin Lifecycle

### 1. Initialization

```typescript
// index.ts
export function main(context: PluginContext) {
  // 1. Register config schematics (UI toggles) — GLOBAL scope since Option A (02.11): settings persist across chats/app restarts
  context.withGlobalConfigSchematics(configSchematics);
  
  // 2. Register prompt preprocessor (Document RAG + ContextGuard)
  context.withPromptPreprocessor(preprocess);
  
  // 3. Register tools provider (all registered categories based on config)
  context.withToolsProvider(toolsProvider);
  
  // 4. Setup cleanup handlers
  process.on('SIGTERM', cleanupBrowserSession);
  process.on('SIGINT', cleanupBrowserSession);
}
```

### 2. Tool Registration Flow (current state · v1.9.26 / manifest rev 1)

```
toolsProvider() called by LM Studio SDK
    │
    ▼
createToolsProvider(config, stateManager, bgCommandManager)
    │
    ├── StateManager(config) ──────► Load state from disk
    ├── BackgroundCommandManager ──► Initialize process tracker
    └── Declarative Registry Pattern (v1.8.2+):
            │
            ├── TOOL_REGISTRIES array (21 in-array `{ key: }` entries; execution tools still registered separately AFTER the loop)
            │   ├── Each entry captures dependencies at definition time
            │   ├── Single for...of loop iterates all entries
            │   └── Config key gating + GOD MODE bypass
            │
            ├── registerFileSystemTools()      ──► 24 tools (enabled by default)
            ├── registerWebResearchTools()     ──► 3 tools (enabled by default)
            ├── registerGitTools()             ──► 15 tools (disabled by default)
            ├── registerBrowserTools()         ──► 5 tools (disabled by default)
            ├── registerDatabaseTools()        ──► 1 tool (disabled by default)
            ├── registerDocumentTools()        ──► 1 tool (enabled by default)
            ├── registerBackgroundCommandTools() ─► 3 tools (disabled by default)
            ├── registerImageProcessingTools() ─► 4 tools (enabled by default)
            ├── registerHttpClientTools()      ──► 3 tools (disabled by default)
            ├── registerRagTools()             ──► 7 tools (enabled by default: rag_index_files/pdf/docx/xlsx, rag_query_vector, rag_clear_index, rag_web_content — since v1.9.2/v1.9.10)
            ├── registerUiGenerationTools()    ──► 3 tools (enabled by default)
            ├── registerContextManagementTools() ─► **22 tools** (12 core memory/session + 9 session-index & project-registry + composite `restore_session_context`; enabled by default)
            ├── registerTextProcessingTools()  ──► 3 tools (enabled by default)
            ├── registerRefactorCodeTools()    ──► **1 tool** (`refactor_code`; `unused_import_cleanup` (a recode-engine rule object) is not a registered tool — audited 05.09, confirmed in the 28.09 re-audit; enabled by default)
            ├── registerExecutionTools()       ──► 5 tools (mixed defaults)
            │
            ▼
        Return Tool[] to SDK ──► **Code-registered total: 113 live tool definitions across the 22 registering module files** (full re-audit 28.09 — `src/toolsProvider.ts` registry + per-module `name:` scan; exposed set is toggle-dependent, GOD MODE max ≈ 113) · **locale data: 115 entries / 113 distinct names in all five locales** (full parity; `read_document` + `rag_web_content` served by two categories each) · **07.11 delta (CLOSED, re-audit done):** + `apply_patch` shipped in `fileSystemTools.ts` → GOD MODE max ≈ 116 (canon); all five locale sets now carry 120 entry lines / 118 distinct names each — every toolName documented in TOOLS_REFERENCE has an entry in all five sets (diff-verified, gap closed)
```

The former tool-discovery **gateway pattern** (`explore_tools`/`execute_gateway_tool`, `src/tools/gatewayTools.ts`; introduced v1.6.0) was abandoned in favor of direct SDK registration; the file was removed from the codebase (v1.9.10, 24.08). No gateway definitions remain under `src/` — grammar-parser compatibility is handled by schema minification (`toolsSchemaMinifier.ts`), not tool-count gating.

---

### 3. Context Management Flow
### Context Management Flow

```
Session Activity Occurs
    │
    ▼
auto_summarize_context() called
    │
    ├── Analyze tool usage patterns
    ├── Detect configuration changes
    ├── Identify important decisions
    └── Generate summary
    
    ▼
ContextStorageManager.addEntry(entry)
    │
    ├── Load existing entries from .ai_toolbox_memory.msgpack (Working Dir → Plugin Root fallback)
    ├── Apply default scope: 'global' (v1.9.1+) unless explicitly specified
    ├── Set TTL for session-scoped entries: 24h (v1.9.1+)
    ├── Increment frequency counter on existing entries with matching ID
    ├── Append new entry to beginning of array
    ├── Limit to 1000 entries (prevent unbounded growth)
    └── Save atomically (temp file + rename)

    ▼
Persistent Storage (.ai_toolbox_memory.msgpack)
    │
    ├── get_context_memory(limit, type?) → Retrieve recent entries
    │   ├── Prune expired session entries (TTL check: 24h threshold, v1.9.1+)
    │   ├── Apply heuristic scoring: Recency(70%) + Frequency(30%) sort
    │   └── Return top N scored entries
    │
    ├── search_context(query, maxResults) → Text-based search
    │   ├── Prune expired session entries (v1.9.1+)
    │   ├── Filter by title/content/tags match
    │   ├── Apply heuristic scoring to results
    │   └── Return top N scored matches
    │
    ├── context_summary() → Statistics & counts
    └── delete_context_entry(id) → Remove specific entry
```

**Context Scoping (v1.9.1+):** Entries tagged with `global`/`project`/`session` scope for future isolation filtering. Session entries expire after 24h and are automatically pruned during retrieval.

**Heuristic Retrieval Ordering (v1.9.1+):** All search/retrieval operations now apply deterministic composite scoring — recent + frequently accessed entries surface first, replacing raw insertion order.
```
Session Activity Occurs
    │
    ▼
auto_summarize_context() called
    │
    ├── Analyze tool usage patterns
    ├── Detect configuration changes
    ├── Identify important decisions
    └── Generate summary
    
    ▼
ContextStorageManager.addEntry(entry)
    │
    ├── Load existing entries from .ai_toolbox_memory.msgpack → .session_context/.ai_toolbox_memory.msgpack
    ├── Append new entry to beginning of array
    ├── Limit to 1000 entries (prevent unbounded growth)
    └── Save atomically (temp file + rename)
    
    ▼
Persistent Storage (.ai_toolbox_memory.msgpack)
    │
    ├── get_context_memory() → Retrieve recent entries
    ├── search_context(query) → Text-based search
    ├── context_summary() → Statistics & counts
    └── delete_context_entry(id) → Remove specific entry
```

---

## 🏗️ Core Modules

### ToolRegistry (`src/toolsProvider.ts`)

Central registry managing all tool instances using a **Declarative Registry Pattern** (v1.8.2+):

```typescript
// Simplified registration pattern (actual implementation uses closure-based registry)
export async function toolsProvider(ctl: ToolsProviderController): Promise<Tool[]> {
  const pluginConfig = ctl.getGlobalPluginConfig(configSchematics); // Option A (02.11): global scope — settings persist across chats/app restarts
  
  // Construct typed PluginConfig from .get() calls
  const config: PluginConfig = { /* ... */ };

  // Initialize managers (singleton pattern)
  if (!stateManager) stateManager = new StateManager(config);
  if (!backgroundCommandManager) backgroundCommandManager = new BackgroundCommandManager(config);

  const tools: Tool[] = [];

  // --- Declarative Registry Definition (v1.8.2+) ---
  const TOOL_REGISTRIES: ToolRegistryEntry[] = [
    { key: 'fileSystem', register: () => registerFileSystemTools(config, stateManager) },
    { key: 'webSearch', register: () => registerWebResearchTools(config) },
    // ... 19 more entries (21 total — audited 05.09; execution tools handled separately, not via the array)
  ];

  // --- Registry Loop (replaces ~80 lines of if/else blocks) ---
  for (const entry of TOOL_REGISTRIES) {
    if (config[entry.key] || isGodMode) {
      tools.push(...entry.register());
    }
  }

  return tools;
}
```

**Key Design Decisions:**
- Tools registered **conditionally** based on config toggles + GOD MODE bypass
- Default states: File System, Web Research, Document Parsing, Image Processing, Vector RAG, Context Management, Text Processing, AST Refactoring, Task Planning, UI Generation — enabled by default (UI Generation flipped from disabled, owner decision 10.10); Git, Browser, Database, Background Commands, HTTP Client — disabled by default
- Execution tools have fine-grained toggles (JS/Python vs Terminal/Shell)
- **Closure-based dependency injection**: Each registry entry captures `config`, `stateManager`, and `backgroundCommandManager` at definition time via arrow functions

### StateManager (`src/stateManager.ts`)

Persistent state management with dynamic path resolution:

```typescript
class StateManager {
  private state: Map<string, StateEntry>;
  private maxSize: number;
  private persistenceEnabled: boolean;
  private memoryFile!: string; // Resolved at runtime
  
  set(key, value): void         // In-memory + async disk write
  get<T>(key): T | undefined    // In-memory retrieval
  delete(key): boolean          // In-memory + async disk update
  getAllKeys(): Promise<string[]> // Waits for initialization
  clear(): void                 // Resets in-memory state
}
```

**Key Features:**
- **Dynamic Path Resolution**: `saveToFile()` re-evaluates `getMemoryFilePath()` on every write, ensuring data persists to the actual current working directory even if directories are changed mid-session via `change_directory`.
- **Persistence-Aware getAllKeys()**: When `persistenceEnabled === false`, returns in-memory keys directly (test isolation). When enabled, reloads from disk before returning (handles working dir changes mid-session).
- Atomic file writes (temp file + rename) with corruption recovery
- Size limit enforcement using O(1) running totals
- Fire-and-forget async persistence (non-blocking tool execution)
- Initialization-wait pattern (`_ready` promise) to prevent race conditions

**Session Summary Tool Flow (v1.5.15+):**
```typescript
// save_session_summary writes:
await stateManager.set(`${summaryId}_data`, compressed); // Base64-encoded gzip stream < 10k chars
await stateManager.set(`${summaryId}_timestamp`, Date.now());

// get_session_summary reads with backward-compatible fallback:
const keys = await stateManager.getAllKeys(); // Waits for loadFromFile(), returns all keys
const compressedData = stateManager.get(summaryKey);

try {
  const decompressed = zlib.gunzipSync(Buffer.from(compressedData, 'base64')).toString('utf-8');
  sessionSummary = JSON.parse(decompressed); // New format (v1.5.15+)
} catch (parseErr) {
  // Fallback for legacy uncompressed summaries (pre-v1.5.15)
  if (typeof compressedData === 'string' && compressedData.startsWith('{')) {
    try {
      sessionSummary = JSON.parse(compressedData); // Legacy format
    } catch (legacyErr) {
      throw new Error(`Legacy summary parsing failed: ${String(legacyErr)}`);
    }
  } else {
    throw parseErr; // Corrupted or unknown format
  }
}
```

**Storage Format:**  
- **New summaries (v1.5.15+):** JSON → `zlib.gzipSync(level: 9)` → base64 encoding → stored in StateManager (typically achieves ~30% size reduction)  
- **Legacy summaries (pre-v1.5.15):** Raw JSON strings (uncompressed, backward-compatible via fallback parser)

**Working Directory Integration:**
- `StateManager` initializes via `getMemoryFilePath()` → resolves to `{current_working_dir}/.session_context/.ai_toolbox_memory.msgpack`
- On every save, the path is re-resolved to catch any runtime directory changes
- After plugin reload/restart, StateManager loads from whatever directory was active at that moment

### ContextStorageManager (`src/tools/contextManagementTools.ts`)

Persistent context storage for session tracking:

```typescript
export type MemoryScope = 'global' | 'project' | 'session';

class ContextStorageManager {
  private storagePath: string; // .ai_toolbox_memory.msgpack
  
  load(): Promise<ContextEntry[]>
  save(entries: ContextEntry[]): Promise<void>
  addEntry(entry: ContextEntry): Promise<void>              // Applies default scope + TTL
  getRecentEntries(limit, type?): Promise<ContextEntry[]>   // Heuristic scoring applied
  searchEntries(query, maxResults): Promise<ContextEntry[]>  // Heuristic scoring applied
  deleteEntry(id): Promise<boolean>
  clearAll(): Promise<void>
  getSummary(): Promise<ContextSummary>
  pruneExpiredSessionEntries(): Promise<number>              // TTL pruning (v1.9.1+)
}

interface ContextEntry {
  id: string;
  timestamp: number;
  date: string;
  type: 'decision' | 'pattern' | 'configuration' | 'file_change' | 'error' | 'summary';
  title: string;
  content: string;
  tags?: string[];
  scope?: MemoryScope;     // NEW (v1.9.1): Context isolation
  frequency?: number;      // NEW (v1.9.1): Access count for scoring
  ttl_ms?: number;         // NEW (v1.9.1): Expiration threshold
}
```
**One-shot checkpoint lifecycle (v1.9.20, ARC-RESTORE 16.10):** entries tagged `verification_checkpoint` are single-use reader instructions - `mergeEntriesWithTiers` defaults no-scope checkpoint-tagged writes to scope `'session'` with a 24 h TTL and inline reap in `addEntry`; explicit writer scope is respected (no silent override). Restore-side rendering adds per-entry age labels, a top-N substantive cap, and the additive `context_stale_fraction` JSON field (fraction of entries >3 d) while preserving the boolean staleness contract.


**Key Features:**
- MessagePack binary format (msgpack) for compact, efficient storage
- Atomic writes with corruption recovery
- Automatic entry limiting (max 1000 entries)
- Text-based search across titles, content, and tags
- **Context Scoping (v1.9.1)**: Entries tagged with `global`/`project`/`session` scope for isolation
- **Deterministic Heuristic Scoring (v1.9.1)**: Composite score = Recency(70%) + Frequency(30%), applied to all retrievals
- **TTL Pruning (v1.9.1)**: Session-scoped entries expire after 24h; pruned automatically before every read operation

**Heuristic Scoring Formula (v1.9.1):**
```typescript
// Recency Decay: Exponential decay based on age (lambda = 1 day)
const recencyFactor = Math.exp(-ageMs / (24 * 60 * 60 * 1000));

// Frequency Saturation: Prevents infinite bias toward frequently accessed entries
const frequencyFactor = freq / (freq + 5);

// Weighted composite score
return (recencyFactor * 0.7) + (frequencyFactor * 0.3);
```

### Security Module (`src/security.ts`)

Multi-layer security pipeline:

```
Input → Path Validation → Binary Detection → Command Sanitization → SQL Validation
         (validatePath)    (isBinaryFile)     (sanitizeCommand)      (validateSQLQuery)
```

### Working Directory Manager (`src/workingDir.ts`)

Mutable base path for all file operations:

```typescript
let currentWorkingDir: string = BASE_DIR;

getWorkingDir(): string
setWorkingDir(newDir: string): boolean
resetWorkingDir(): void
resolvePath(userPath: string): string
getAllowedBases(): string[]
```

---

## 🚀 Gateway Pattern Architecture (Documented — v1.6.5) — ⚠️ ABANDONED

> **⚠️ Status**: `src/tools/gatewayTools.ts` has been removed from the codebase (v1.9.10 session, 24.08) and no longer exists anywhere in the repository. The gateway pattern was abandoned in favor of direct SDK registration + schema minification (v1.8.0+). The following describes the design for historical reference only.

**Purpose**: Prevent LLM tool-bloat crashes by providing a single entry point for tool discovery and execution, reducing the initial grammar schema payload from ~**132 tools** to just 2.

### Problem Solved
Sending all 88+ tools directly to llama.cpp's grammar parser caused `failed to parse grammar` errors due to EBNF recursion limits. The AI also struggled with overwhelming options when deciding which tool to use.

### Solution: Two-Tool Gateway System (Design)

```typescript
// former src/tools/gatewayTools.ts (REMOVED from codebase 24.08; shown for historical reference)
export async function getGatewayTools(
  provider: ToolsProvider, 
  config: PluginConfig
): Promise<Tool[]> {
  const exploreTools = tool({
    name: 'explore_tools',
    description: 'Discover available tools and their categories...',
    parameters: { category: z.string().optional() },
    implementation: async (params) => {
      await provider.getAvailableTools(); // Ensure registry loaded
      return { success: true, categories: [...] }; // Returns category names only
    }
  });

  const executeGatewayTool = tool({
    name: 'execute_gateway_tool',
    description: 'Executes a specific tool by its name...',
    parameters: { 
      toolName: z.string(),
      arguments: z.record(z.unknown())
    },
    implementation: async (params) => {
      return await provider.executeTool(params.toolName, params.arguments); // Delegates to registry
    }
  });

  return [exploreTools, executeGatewayTool];
}
```

### AI Workflow (Design)
```
User Message → AI calls explore_tools(category="fileSystem") 
             → Returns: { success: true, categories: ["read_file", "write_file", ...] }
             → AI decides to use read_file
             → AI calls execute_gateway_tool(toolName="read_file", arguments={file_name: "example.txt"})
             → Gateway delegates to provider.executeTool("read_file", args)
             → Tool executes with full validation, security checks, error handling
```

### Integration Status: Abandoned (v1.8.0+)

The gateway pattern was abandoned because direct SDK registration with schema minification proved more effective. No integration is required — and since 24.08 (v1.9.10 session) `gatewayTools.ts` no longer exists in the repository at all; it was never imported or used, so its removal changes nothing functionally.

---

## 🔐 Security Pipeline

### Path Validation

```
User Path Input
    │
    ├── Empty check ────────────────► Reject
    │
    ├── UNC path check (\\\) ──────► Reject
    │
    ├── Relative path?
    │   │
    │   ├── Yes: Resolve against basePath
    │   │         │
    │   │         ├── Within base? ───► Allow
    │   │         └── Outside base? ──► Reject
    │   │
    │   └── No (absolute):
    │         │
    │         ├── In allowed bases? ──► Allow
    │         └── Outside allowed? ───► Reject
```

### Command Sanitization

```
Command String
    │
    ▼
Layer 1: Dangerous Pattern Blocking
    │
    ├── Null byte injection ─────────► Reject
    ├── IFS tampering ───────────────► Reject
    ├── Dangerous patterns (rm -rf, sudo, etc.) ─► Reject
    ├── Too many pipes (>2) ─────────► Reject
    ├── Multiple semicolons (>1) ─────► Reject
    ├── Command substitution ($(), ``) ─► Reject
    ├── Environment modification ─────► Reject
    │
    ▼
Layer 2: Tool-Category Enforcement
    │
    ├── classifyCommand() → Set<string>
    │       │
    │       ├── git * / api.github.com → 'gitOperations'
    │       ├── duckduckgo / google / bing → 'webSearch'
    │       ├── puppeteer / playwright / chromium → 'browserAutomation'
    │       ├── sqlite3 / mysql / psql → 'databaseQueries'
    │       ├── curl / wget / http → 'httpClient'
    │       └── nohup / disown / & → 'backgroundCommands'
    │       │
    │       ▼
    │   Check against config toggles
    │       │
    │       ├── Category disabled + !godMode ─► Reject
    │       └── Category enabled or godMode ──► Allow
    │
    ▼
    Allow Execution
```

### Code Sandboxing (JavaScript)

```
JavaScript Code
    │
    ├── require() detection ─────────► Reject
    ├── eval() detection ────────────► Reject
    ├── fs/child_process access ─────► Reject
    ├── Function constructor ────────► Reject
    ├── Dynamic import() ────────────► Reject
    └── __proto__ access ────────────► Reject
```

---

## ⚡ Performance Optimizations

### 1. Levenshtein with Early Exit

```typescript
// Stops calculating if minimum possible score drops below threshold
function levenshteinSimilarity(a: string, b: string, minScore: number): number | null {
  // Quick rejection for very different lengths
  if (lenDiff / maxLen > (1 - minScore)) return null;
  
  // Two-row optimization (saves memory vs full matrix)
  // Early exit when row minimum exceeds threshold
}
```

### 2. Caching Strategy

| Cache | TTL | Max Entries | Purpose |
|-------|-----|-------------|---------|
| Fuzzy Search | 60s | 100 | File name similarity results |
| Web Requests | 30s | 50 | HTTP responses |

### 3. Async File Search

```typescript
// Concurrency-controlled batch processing
async function findFilesAsync(dirPath, pattern, maxDepth, concurrencyLimit = 4) {
  // Process directories in batches
  for (const batch of batches) {
    await Promise.all(batch.map(dir => searchDir(dir, depth + 1)));
  }
}
```

### 4. Lazy Loading

Heavy dependencies loaded on first use:
- **Puppeteer** — Browser automation (50MB+)
- **Tesseract.js** — OCR engine
- **SQLite** — Database engine (Node 23+)
- **pdf-parse / mammoth** — Document parsing
- **ripgrep** — worker-isolated scan engine behind the standalone `ripgrep` tool ONLY (WASM build of rg; lazy dynamic import on first use, see §5 below). `pattern_scan` no longer consumes it — B' phase-1 prefilter removed FIX-34a 13.09

### 5. Ripgrep engine (`src/utils/ripgrepEngine.ts`) — current state (standalone `ripgrep` only)

The engine is a self-contained, worker-isolated ripgrep runner with ONE live consumer (its former second consumer — `pattern_scan`'s B' prefilter — was removed in FIX-34a 13.09):

1. **Standalone `ripgrep` tool** (new 14.09 TOOL SWAP — owner directive: full replacement of the removed `grep_files`, AST mode included). The ENTIRE walk + match runs inside ONE worker-isolated rg process off the host thread; there is no JS fallback for this tool.
2. **`pattern_scan`** — pure full-JS walk (no engine call; its B' prefilter was removed in FIX-34a 13.09); scan guard + WALK-ABORT contract: shared grepGuard wall deadline, PARTIAL results on abortREMOVED (FIX-34a 13.09)** — its rg-WASM search ran synchronously on the host thread (the 13.09 wedge class); `pattern_scan` is now a pure full-JS walk whose per-line regex eval runs INLINE on this thread, gated by `isSafeRegex` BEFORE any disk I/O (DE-STRAngle 16.09) with deterministic SIZE bounds (`maxFileSizeBytes`, `maxFileLines`, `maxEvalLineLength`); the former wall cap was removed with it (host-signal-only) and RE-ARMED 24.09 per owner order ("abort after 3 seconds") — the scan now runs under ONE shared grep guard: `PATTERN_SCAN_MAX_RUN_MS = 3_000` wall deadline + host signal converging on one cooperative abort → PARTIAL results + `aborted: true` (**WALK-ABORT 28.09:** the BFS walk phase itself now checks this same guard at every directory boundary — before, only file boundaries were checked, so a slow-FS / deep-tree walk ran unbounded past the deadline; an aborted walk returns a PARTIAL target set); see §5 watchdog note + CHANGELOG entries [24.09] RE-ARM and [28.09] WALK-ABORT. No engine call remains in that path.

Design points (full contracts in the module header):

- **Boot-safe lazy dependency** — `ripgrep` (pithings/ripgrep-node 0.3.1, ESM-only WASM build of rg) is dynamically imported on first use only; a missing or broken package degrades gracefully (the standalone tool reports the failure as a clean result) and never breaks plugin boot.
- **Single wall-clock cap: 3 s watchdog** (`GREP_FILES_MAX_RUN_MS = 3000`, shared constant in `src/utils/grepGuard.ts`) — the engine's budget terminates a wedged worker off-thread → clean timeout result; host aborts are forwarded straight into the engine (pre-aborted settles immediately).
- **Dialect-restricted regexes auto-demote** — Rust-regex parse errors (lookarounds/backreferences) trigger an automatic fixed-string (-F) re-run, disclosed via `pattern_mode: 'fixed-strings'` + hint in the tool result.
- **No result limits on the standalone tool** (owner directive 14.09): every match found in scope is returned; default-pruned dirs are the engine's 12-dir exclusion set (pass `include_glob` to scan them).
- **Depth parity quirk preserved** — `--max-depth` offset +1 inside the engine (rg WASM boundary semantics); omitted = unbounded.
2. **`pattern_scan`** — pure full-JS walk; does not call this engine (B' prefilter removed FIX-34a 13.09); its scan guard + abort contract live in the watchdog note above.

---

## 📊 Data Flow

### Temporal Awareness Flow

```
User Message
    │
    ▼
promptPreprocessor()
    │
    ├── Check temporalAwareness config
    │   │
    │   └── Enabled?
    │       │
    │       ├── Yes: Get cached datetime (5min TTL)
    │       │         │
    │       │         ├── Format: Standard ([Zeit: ...]) or HEUTE IST Mode
    │       │         │
    │       │         └── Append timestamp to message end
    │       │
    │       └── No: Skip
    │
    ▼
Final Prompt sent to LLM (with timestamp suffix)
```

### Prompt Preprocessor Flow (v1.9.8+)

```
User Message Arrives → Step 0: Attachments + Checkpoint Suffix
    │
    ▼
Step 0.5: ContextGuard Token Counting & Auto-Tracker Threshold Check
    │
    ├── Count tokens via History Text Length × 0.25 (+10% buffer)
    ├── autoTracker.checkAndGeneratePrompt() → threshold warning if ≥75% used
    └── Inject checkpointSuffix into all return paths (unified injection)
    │
    ▼
Step 0.6: Auto-Tracker Checkpoint Reply Handling + Message Analysis
    │
    ├── Detect "YES"/"NO" (or German "JA"/"NEIN") reply to pending checkpoint prompt → flush/save memory
    ├── Analyze message for tracking triggers (decisions, completions, errors)
    └── Buffer actions for later flush at next threshold checkpoint
    │
    ▼
Step 0.7: Project Keyword Detection ← NEW (v1.9.8+)
    │
    ├── Read project_registry.json from disk
    ├── Extract candidate words from user message (filter stop-words)
    ├── Match against registered projects with fuzzy normalization (hyphen↔underscore)
    └── If matched → Inject "⚠️ REGISTERED PROJECT DETECTED" confirm-first banner
    │   (Does NOT change CWD this turn; one-shot switch only after an explicit YES/JA reply in a later message)
    │
    ▼
Step 1: Directory Path Detection ← Unchanged
    │
    ├── Detect Windows/Unix/Relative paths in message
    └── If found → Inject "WORKING DIRECTORY DETECTED" confirmation prompt
    │
    ▼
Step 2: Document RAG (if enabled)
            │
            ├── Yes: Load embedding model
            │         │
            │         ├── Process files → chunks
            │         │
            │         ├── Semantic retrieval
            │         │
            │         ├── Filter by affinity threshold
            │         │
            │         └── Inject relevant chunks into prompt
            │
            └── No: Pass through unchanged
```

### Browser Session Flow

```
browser_open_page(url)
    │
    ▼
BrowserSessionManager.getBrowser()
    │
    ├── Browser exists & connected? ───► Reuse
    │
    └── No: Launch new Puppeteer instance
            │
            ├── Retry with exponential backoff (max 2)
            │
            └── Reset inactivity timer (5 min)
            │
            ▼
        Navigate to URL
            │
            ├── Wait for selector (optional)
            │
            ├── Take screenshot (optional)
            │
            └── Extract text content
```

### Context Management Flow

```
Session Activity Detected
    │
    ▼
auto_summarize_context(sessionEvents, configChanges)
    │
    ├── Analyze tool usage patterns (>3 uses = frequent pattern)
    ├── Track configuration changes
    ├── Identify important decisions
    └── Generate session summary
    
    ▼
ContextStorageManager.addEntry(entry)
    │
    ├── Load existing entries from .ai_toolbox_memory.msgpack
    ├── Prepend new entry to array
    ├── Enforce 1000-entry limit
    └── Atomic save (temp file + rename)
    
    ▼
Persistent Storage (.ai_toolbox_memory.msgpack)
    │
    ├── get_context_memory(limit, type?) → Retrieve entries
    ├── search_context(query, maxResults) → Text-based search
    ├── context_summary() → Statistics & counts
    └── delete_context_entry(id) / clearContextMemory(confirm) → Management
```

### Local-First Memory Retrieval (v1.6.6+)

**Priority Order:** `Working Dir` → `Plugin Root` → `In-Memory RAM`

```
User calls get_session_summary() or get_memory()
    │
    ▼
1️⃣ Check Working Directory File:
   {current_working_dir}/.session_context/.ai_toolbox_memory.msgpack
    │
    ├── Found? Decode msgpack → Return ✅ (Local-first hit)
    │
    └── Missing/Empty/Corrupt? Continue...
        │
        ▼
2️⃣ Check Plugin Root File:
   {plugin_root}/.session_context/.ai_toolbox_memory.msgpack
    │
    ├── Found? Decode msgpack → Return ⚠️ (Fallback hit)
    │
    └── Missing/Empty/Corrupt? Continue...
        │
        ▼
3️⃣ Check In-Memory State (RAM):
   stateManager.get('session_summary_latest') or memory_* keys
    │
    ├── Found? Return ⚠️ (Last resort)
    └── Not found? Return ❌ error
```

**Impact:** Eliminates cross-project memory bleed — session summaries and memory entries are always project-specific when available locally. Existing SDK global memory calls preserved as fallbacks for backward compatibility.

### Auto-Tracker Threshold Prompt Wiring (v1.6.6+)

The auto-tracker token threshold system is now fully wired into the prompt preprocessor pipeline, enabling automatic checkpoint prompts when context window usage approaches capacity.

```
User Message Arrives → Step 0.5: ContextGuard Token Counting
    │
    ├── autoTracker.checkAndGeneratePrompt(tokenCount, maxTokens):
    │   ├─ Calculate usagePercentage = (effectiveTokens / maxTokens) * 100
    │   ├─ Compare against threshold (default: 75%)
    │   └─ If >= threshold → Generate warning + FSM: IDLE → THRESHOLD_REACHED
    │
    ▼
Warning injected into user message prompt:
⚠️ SESSION WARNING: You have reached {usage}% of your token limit...

User replies "YES" (German "JA" normalized) → Step 0.6: Checkpoint Reply Detection
    │
    ├── autoTracker.hasPendingWarning()? YES ✓
    ├── replyMatch === 'YES'? YES ✓
    ├── autoTracker.processUserReply('YES') → FSM: THRESHOLD_REACHED → CONFIRMED
    └── autoTracker.checkAndSaveTokenThreshold():
        ├─ flushActionsToMemory() → Save buffered decisions/completions/errors
        └─ autoSaveSessionMemory() → Create checkpoint entry with token stats

User replies "NO" (German "NEIN" normalized) → Step 0.6: Checkpoint Reply Detection
    │
    ├── autoTracker.hasPendingWarning()? YES ✓
    ├── replyMatch === 'NO'? YES ✓
    └── autoTracker.processUserReply('NO') → FSM: THRESHOLD_REACHED → DECLINED → IDLE (reset)
```

**FSM States:** `IDLE` → `THRESHOLD_REACHED` (prompt generated) → `CONFIRMED` (saved) or `DECLINED` → `IDLE` (reset).

Pending checkpoint warnings persist across unrelated state transitions — cleared only on consume/reply/compress paths, and injected into **every** preprocessor return path while pending (Fix C).

**Impact:** Users now receive actionable warnings when token usage approaches context window capacity, with confirmation flow to save session memory before potential overflow. Auto-tracked decisions, completions, and error fixes are flushed to persistent storage during checkpoint saves.

#### Mid-Loop Delta Accounting & `chat used` Log Field (FIX #20, v1.9.9+)

Per-turn tool loops accumulate token deltas without waiting for the next full history count:

```
tool result → tokenStatsManager.recordToolResult()
    ├── measures payload size → running mid-loop delta for this turn
    └── logs [AutoTracker] [DELTA] … | chat used ≈ N tok
        where N = turnBaselineTokens (TokenCheck baseline at turn start) + midLoopEstTokens

next preprocess()/threshold evaluation
    └── compares against historyCount + running deltas (FIX #20),
        so 75% / 90% triggers fire inside long multi-tool turns, not only between messages
```

- **Nested-count semantics:** tool `+delta` ⊆ turn total ⊆ `chat used`.
- **Gating:** the `| chat used ≈ N tok` field is emitted only when the turn-start baseline > 0; it is omitted if the ContextGuard recount fails.

#### TIER 2 — Mid-Loop Forced Session-Memory Save at the Compression Percent (FIX #21)

Two-tier context-save contract: **TIER 1 @75%** (`autoTrackTokenThreshold`) stays an interactive YES/NO prompt on the user's next message (AutoTracker FSM, unchanged above); **TIER 2 @`contextGuardCompressionPercent`** (default 90 — the same value PART B compresses at on the NEXT user message) now also fires a FORCED structured session-memory save *inside* the tool loop, because nobody is listening mid-turn to answer tier-1's prompt and usage can run past 100% before the next `preprocess()` runs. Owner spec: **save ONLY** (no mid-turn history compression — that stays at PART B), **once per turn** (one-shot latch), **non-fatal** (a save failure never breaks or delays a tool call). No new config key — tier 2 rides the existing `contextGuardEnabled` + `contextGuardCompressionPercent`.

```
tool result → toolsProvider wrapper pass (src/toolsProvider.ts, per registered tool)
    │
    ├── shared projection: baseline + midLoopDeltaTokens + this payload's estimate + footer self-size
    │     (computed ONCE per pass and consumed by BOTH the usage-footer gate and tier 2 — one number, two independent gates)
    │
    └── TIER-2 block (sibling of the footer gate inside `baseline > 0`, NOT nested under the contextUsageFooter toggle):
          Gate: !forcedSaveFiredThisTurn                       ← one-shot per turn; re-armed at provider entry (= new turn, resetToolGuard convention)
            AND config.contextGuardEnabled === true             ← strict (undefined/false/0 skip — mirrors PART B)
            AND limit > 0 AND percent is a finite number > 0   ← read LIVE from pluginConfig each pass (UI toggle change takes effect this run)
            AND projected >= limit * percent / 100              ← INCLUSIVE boundary (== threshold fires; pinned by test)
          │
          ├── Gate/guard fails ──► Skip silently (guard instance null pre-startup, or a stub without the method — PART B covers it)
          │
          └── Gate passes → LATCH forcedSaveFiredThisTurn = true BEFORE the first await (a failure must not re-arm mid-turn):
                ▼
            turnMessages = TokenStatsManager.getTurnMessages() ?? []   ← post-compression list published at PART B's single setTurnEvaluation finally point (Step 2 hook); an absent publish coalesces to []
            │
            ├── Span guard: toSummarize = slice(0, len − keepLast=10) on the CALLER side (same exclusion as compressHistory), computed BEFORE its gate `toSummarize.length >= 10` (INCLUSIVE — a 20-message list fires exactly)
            │     └── <10 summarizable messages (short list or absent publish) → deterministic [TIER-2] skip-log ("nothing summarizable yet"), latch still holds
            │
            ├── flushActionsToMemory()                          ← buffered auto-tracked actions durable before the summary spans them (PART B parity)
            ├── guard.generateSessionContinuity(toSummarize)    ← uncast call; same Arc-C machinery PART B uses at compression time
            │     └── no structured summary (no usable model) → [TIER-2] warn, save skipped — compression still pending at next user message
            │
            └── persistGeneratedSessionSummary(summary)         ← canonical save_session_summary writer path (.session_context/)
                  └── saved=true → ✅ telemetry line · saved=false → ⚠️ persist-failed telemetry line (never throws)

every failure inside the block is caught → [TIER-2] console.warn, tool result flows through byte-unchanged (non-fatal by spec)
```

**Wiring:** `promptPreprocessor.ts` publishes a reference to the current message list at the SAME finally point as `TokenStatsManager.setTurnEvaluation()` (post-compression when compression ran; cleared per turn by `resetMidLoopDelta()`) and exposes the guard instance via `getContextGetter()` — a one-way read next to the existing setter-only `setContextGuard()` (sole production setter: index.ts). The wrapper is the first external reader; callers handle null AND keep their own method gate for stubs. Pinned by `tests/tier2MidLoopSave.test.ts`: inclusive boundary, once-per-turn idempotency + re-arm on a new provider run, strict gate matrix, save-failure non-fatality, span-guard skip with latch hold, footer-OFF independence (the pre-fix defect class), and the suppression-warn regression pin.

#### TIER A/B — User-Visible Crossing Notice (FIX A) + Pre-Emptive Mid-Loop Compression at 95% (FIX B)

FIX A closes a gap where threshold crossings armed NO state across turns (usage dropping below threshold after compression/context-increase vanished silently); FIX B fills the mid-loop band between tier-2's @~90% forced SAVE and the model's 100% hard stop — a save never shrinks context:

- **FIX A — one-shot user-visible notice** (`src/autoTracker.ts` + `src/promptPreprocessor.ts`): every SUCCESSFUL mid-loop save arms a pending `{usagePercent, sessionId?}`; `preprocess()` renders it F1-style onto userPrompt via consume-once `takePendingMidLoopNotice()` — "🔔 MID-LOOP CONTEXT THRESHOLD NOTICE … ~X% at crossing (checkpoint id) … briefly acknowledge, no YES/NO reply". The FSM is deliberately untouched (documented guard contract); the notice is independent of and co-exists with checkpointSavedNotice; a failed save arms nothing. Pinned by `tests/fixA_midLoopNotice.test.ts`.
- **FIX B — pre-emptive forced COMPRESSION at FIXED 95%** (`src/contextGuard.ts` + `src/toolsProvider.ts`): when the wrapper's shared projection crosses `PREEMPTIVE_COMPRESSION_PERCENT = 95` (fixed constant by design — no config key; it must stay below the wall even if `contextGuardCompressionPercent` is user-set to its schema max of 100), run the FULL PART-B pipeline mid-loop via NEW `ContextGuard.compressMidLoop()` — store-before-prune → PART-B telemetry snapshot → Arc-C continuity save (strict `===true`, keepLast=10) → `compressHistory()` with the return GATED on `getLastCompressionInfo()?.compressed` (FAIL-LOUD log if its internal recount is below its own trigger; the wrapper's char-heuristic projection can overestimate). On success: host-history pop-to-zero/append swap via duck-typed `ctx.client.llm.history()`, post-compression list republished, and a `countTokens` recount re-published as baseline. INDEPENDENT one-shot latch (`midLoopCompactionFiredThisTurn`) — tier-2's @~90% save must not suppress the @95% compression and vice versa; every failure non-fatal (tool result byte-unchanged). SIBLING of tier-2 AND the footer gate inside `if (baseline > 0)` → fires for every payload shape regardless of the `contextUsageFooter` toggle. Pinned by `tests/tierB_midLoopCompaction.test.ts`.

Full ladder after this arc: **TIER 1 @75%** interactive prompt + Fix-A one-shot notice on successful crossings · **TIER 2 @`contextGuardCompressionPercent` (~90)** forced SAVE mid-loop · **FIX B @95** pre-emptive COMPRESSION mid-loop · **PART B at the next user message** — the boundary path stays untouched for turns that never cross mid-loop.

#### Budget-Guard Payload Protection — M1 / M2 / M3

Deterministic context-limit protection on the READ path + a budget-relative spill cap in the wrapper. Decision core: `src/budgetGuard.ts` (PURE — no fs writes, no store mutation; READ-ONLY + FAIL-OPEN by invariant). All three mechanisms ride the SAME shared projection source as the wrapper's other consumers (`TokenStatsManager.getTurnBaseline()` + mid-loop delta), so the guard fires conservatively BEFORE the hard limit.

```
Config (src/config.ts): nested budgetGuard block {default enabled=true since 06.11 owner order; explicit false ⇒ byte-identical legacy behavior}
  + five flat UI keys (toolsProvider.ts assembles the nested block from them — house pattern)
    🛡️ Budget Guard master switch, advisory/spill/autopause thresholds (1–99 %), safety margin (0–50 %)

M1 — pre-call cost gate on the READ path (src/tools/fileSystemTools.ts read_file + read_file_chunked; src/tools/documentTools.ts):
    projected = baseline + midLoopDelta + estimateTokensFromCharsOfClass(expectedChars, 'highEntropy')
    fires when limit > 0 AND projected > limit × advisory_threshold_pct/100        ← default 80 %
    → self-describing ADVISORY returned INSTEAD of the file dump (what was withheld + numbers
      + controlled re-read hints: read_file_chunked small chunks / ripgrep / pattern_scan)

M2 — budget-aware spill cap in the toolsProvider wrapper 'A spill pattern' block (4th consumer):
    edge = limit × (1 − safety_margin_pct/100)                                     ← default margin 8 ⇔ 92 % edge
    fires when projected (incl. CTX-FOOTER self-size reserve) > edge
    → inline preview capped at budgetChars = floor(remainingBudget / applied high-entropy density);
      STRICTER bound wins: effectiveMax = min(absolute compaction cap, budgetChars); full payload still
      stored verbatim via the existing spillTextIfNeeded() (disk store + SHA-256 locator pointer);
      self-describing 'SPILLED by budget guard' marker line attached ONLY on budget spills —
      absolute-cap spills stay byte-identical

M3 — insurance auto-persist at the autopause edge (latch + Arc-C pipeline in toolsProvider.ts next to its
    tier-2/FIX-B siblings; pure threshold resolution + marker live in src/budgetGuard.ts):
    fires when limit > 0 AND projected ≥ limit × autopause_threshold_pct/100        ← default 85 %
      AND !autoPersistFiredThisSession (session-scoped one-shot latch, deliberately never re-armed per provider run)
    → Arc-C pipeline parity with tier-2: flushActionsToMemory() first, generateSessionContinuity(),
      persistGeneratedSessionSummary(); marker PREPENDED to task_description ('[Budget guard] auto_saved=true …')
      so the NEXT restore_session_context dossier shows it as its own note. M3 checkpoints only —
      it caps nothing and never compresses; every failure non-fatal ([M3-AUTOSAVE] telemetry)
```

**Full protection ladder after this arc (rung order deliberate, stays intact):** TIER 1 @75% interactive prompt → **M1 advisory @80%** (read path only) → **M3 auto-persist @85%** (insurance checkpoint) → TIER 2 @~90% forced save (user-configured) → **M2 budget spill edge @92%** (= limit×(1−margin)) → FIX B @95% pre-emptive compression mid-loop → PART B at the next user message.

**Invariants:** default is `enabled=true`; explicit `enabled=false` ⇒ every entry point short-circuits to legacy behavior byte-identically — rollback without a code revert still available by config alone. No published baseline/limit (`maxContextTokens = 0` before the first `preprocess()`) ⇒ all gates silent, exactly like the wrapper mid-loop gates. M1 fail-open on stat errors / unknown sizes; unexpected exceptions never break an otherwise valid read.

Hermetic gate: `tests/budgetGuard.test.ts` (pinned densities 1.307–1.670 c/tok band, advisory thresholds, pointer completeness, M3 one-shotness, enabled=false byte-equality) + the existing wrapper suites.

### ContextGuard Compression Flow (v1.4.2)

```
User Message Arrives
    │
    ▼
promptPreprocessor()
    │
    ├── Check contextGuardEnabled config
    │   │
    │   └── Enabled?
    │       │
    │       ├── Yes: Count tokens in history
    │       │         │
    │       │         ├── Below 90% threshold? ──► Skip compression
    │       │         │
    │       │         └── Above 90% threshold?
    │       │                 │
    │       │                 ▼
    │       │             compressHistory(messages)
    │       │                 │
    │       │                 ├── Identify messages to compress (all except last 10)
    │       │                 ├── Send to summary model
    │       │                 │   └── Use contextGuardSummaryModel or current chat model
    │       │                 │
    │       │                 ├── Generate summary with preserved file paths/names
    │       │                 │
    │       │                 ├── Calculate tokens saved
    │       │                 │
    │       │                 └── Inject visual indicator:
    │       │                         │
    │       │                         ├── 🧠 Emoji header
    │       │                         ├── Messages compressed count
    │       │                         ├── Tokens before → after (e.g., "~85k → ~42k")
    │       │                         ├── Percentage saved (e.g., "Saved ~43,000 tokens (~51%)")
    │       │                         ├── Timestamp
    │       │                         └── Visual separator lines
    │       │
    │       └── No: Skip ContextGuard processing
    │
    ▼
Final Prompt sent to LLM (with or without compression indicator)
```

**Visual Indicator Example:**
```
🧠 **ContextGuard Compression Active**

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Compressed 15 message(s) into summary
• Tokens before: ~85k → after: ~42k
• **Saved ~43,000 tokens (~51%)**
• Timestamp: 19:15:32
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

### CONTEXT SUMMARY (from 15 messages)
[Summary content here...]
```

#### Forced Structured Session-Memory Save at the Compression Trigger — Arc C (`contextGuardForceSummaryOnCompress`)

When compression fires, an arc-C step runs **after PART B-2's checkpoint-warning settlement and BEFORE `compressHistory()`** (`src/promptPreprocessor.ts`), so a durable structured summary exists before the history it describes is destroyed:

```
Above threshold → PART B-2 settlement (pending checkpoint warning consumed)
    │
    ▼
Gate: contextGuardForceSummaryOnCompress === true          ← strict; undefined/false skips the step entirely
      AND typeof guard.generateSessionContinuity === 'function'  ← legacy/stub guards skip byte-identically to pre-Arc C
      AND safeMessages.length > 10                          ← keepLast=10 exclusion guarantees a non-empty span
    │
    ├── Gate fails ──► Skip (legacy path, unchanged)
    │
    └── Gate passes (all failures below are caught → compression still runs):
            ▼
        flushActionsToMemory()                              ← buffered auto-tracked actions durable first
            ▼
        generateSessionContinuity(safeMessages.slice(0, len-10), { fallbackModelId, abortSignal })
            │   (summary model = contextGuardSummaryModel or current chat model)
            ├── Summary ──► persistGeneratedSessionSummary() via the canonical save_session_summary writer
            │       ├── saved → log ✅
            │       └── not durable → telemetry warn (fallback)
            ├── null (unparsable / no usable model) ──► telemetry warn (fallback)
            └── throw ──► caught, telemetry warn (non-fatal)
            ▼
        compressHistory(safeMessages, ctl.abortSignal)      ← history destruction strictly last — runs in every case
```

Non-fatal by design: PART B's telemetry snapshot + F1 checkpoint notice remain byte-identical on the arc-C path; ordering and all failure sides are pinned by `tests/arcCCompressionWiring.test.ts`.

---

#### 🔹 History Text Length × 0.24 Token Counting (v1.8.5+)

In v1.8.5, ContextGuard's `countTokens()` method was upgraded to use LM Studio's native history API for accurate token counting, replacing the previous SDK-native tokenizer approach that overestimated by ~45k tokens. The new method matches LM Studio sidebar counts exactly through empirical calibration.

```
User Message Arrives (ContextGuard Enabled)
    │
    ▼
promptPreprocessor() → Native History API Iteration
    │
    ├── history.getLength() — Get message count
    ├── For each message i from 0 to length-1:
    │   ├── msg = history.at(i) — Retrieve message by index
    │   ├── msg.getText() — Extract text content via getter method
    │   ├── msg.getToolCallRequests() — Serialize tool calls if present
    │   └── msg.getToolCallResults() — Serialize tool results if present
    │
    ▼
contextGuard.countTokens(messages, imageCount, modelId, systemPrompt, historyTextLength)
    │
    ├── PRIMARY METHOD: History Text Length × 0.25 ratio (v1.8.8+) — effective ~0.275 with +10% buffer
    │   ├── If historyTextLength provided from native API iteration:
    │   │         │
    │   │         ├── primaryTokenCount = Math.ceil(historyTextLength * 0.25)
    │   │         ├── Add image tokens if applicable (+500 per image)
    │   │         └── Return totalTokens ← ✅ Matches LM Studio sidebar exactly
    │   │
    │   └── Verified at ~130K tokens for 544,578 chars — <0.5% deviation from sidebar
    │
    └── VERIFIED at ~130K tokens for 544,578 chars — <0.3% deviation from sidebar (improved from <0.5%)
    ├── FALLBACK: SDK-native countTokens() × calibration (if history unavailable)
    │   ├── Format messages into prompt string
    │   ├── Call model.countTokens(promptString) via LM Studio SDK
    │   └── Apply TOKEN_SCALING_FACTOR = 1 for overhead calibration ← ⚠️ Legacy fallback
    │
    ▼
Threshold Check: totalTokens >= tokenLimit * 0.9?
    │
    ├── Yes: compressHistory(messages) → Uses History Text Length × 0.24 for compressedPreview too
    └── No: Skip compression
```

**Engineering Notes:**
- **Native history API pattern** (from vibe-lm reference): `getLength()`, `at(i)`, `getText()` properly extract all message content including tool calls — no more silent zeros from broken `.content` casting.
- **Token counting priority**: 1) History Text Length × 0.24 (primary, matches sidebar), 2) SDK-native countTokens() × calibration factor (fallback when history unavailable), 3) Tiktoken estimation (legacy fallback).
- The `historyTextLength` parameter is passed from `promptPreprocessor.ts` after native API iteration in Step 0.5, ensuring ContextGuard receives the accurate character count without re-parsing messages.

**Impact on AutoTracker:**
AutoTracker's token threshold checks (`checkTokenThreshold(currentTokens, maxTokens)`) receive the accurate History Text Length-derived count directly from ContextGuard via `promptPreprocessor.ts`. No additional changes were required in `autoTracker.ts` — the end-to-end threshold pipeline now fires precisely at configured percentages (e.g., 75% auto-track trigger, 90% compression trigger), with token counts verified to match LM Studio sidebar within <0.5% deviation.

---

#### 🔹 Why REST API Is Not a Viable Alternative for Token Counting

The LM Studio local REST endpoint (`src/lmStudioApi.ts`) was evaluated early and rejected: server availability is fragile (port detection, model load/switch/context-clear windows), failures throw into production logs, and it adds an external network dependency where the native history API always succeeds while a model is loaded. The native history API + empirical ratio approach replaced it for deterministic accuracy.

The native history API approach was chosen because it provides **deterministic accuracy** without introducing fragile network dependencies. The `× 0.24` ratio is not a hack — it's an empirically calibrated bridge between the raw character count and LM Studio's internal token counting logic, verified across thousands of real-world interactions with <0.5% deviation from sidebar display.

---

#### 🔹 Token Counting Compensation Factor & SDK Content Blocks (v1.8.0) — Legacy Fallback

Used only when history data is unavailable (rare edge case); primary method remains History Text Length × 0.24.

- **SDK-native counting compensation:** LM Studio adds internal overhead the raw SDK count misses (chat templates/BOS-EOS, hidden system prompts, JSON serialization). `src/contextGuard.ts` carries a live `TOKEN_SCALING_FACTOR = 1` calibration constant applied to the fallback count — at 1 it is identity; non-1 values scale per `Plugin Count × factor ≈ Sidebar Display`.
- **Array-based content blocks (SDK v1.x):** extraction priority chain — raw strings direct (`typeof m.content === 'string'` → array blocks: join each block's `.text` with newlines → ChatMessage objects: `.getText()` first, then `.text`, `JSON.stringify()` only as absolute last resort. Keeps the `promptString` passed to `model.countTokens()` semantically complete on the fallback path.

## 🧩 Module Dependencies

```
index.ts
├── toolsProvider.ts
│   ├── config.ts
│   ├── stateManager.ts
│   ├── backgroundCommands.ts
│   └── tools/*.ts (22 live registration modules + helpers — audited 05.09)
│       ├── security.ts (shared)
│       ├── workingDir.ts (shared)
│       └── performanceUtils.ts (shared)
├── config.ts
└── promptPreprocessor.ts
    └── config.ts
```

### Circular Dependency Prevention

- `security.ts` imports from `workingDir.ts` (not vice versa)
- `stateManager.ts` has minimal logger (no index.ts import)
- Tool modules import only from shared utilities

---

## 🎯 Configuration Schema

The Zod schema (`src/config.ts`) defines all plugin settings:

```
ConfigSchema (Zod)
├── Tool Gating (13 booleans)
├── Execution Tools (4 booleans)
├── Search Settings (3 fields)
├── Browser Settings (2 fields)
├── Git Settings (2 fields)
├── Document RAG (3 fields)
├── Security Settings (4 fields)
├── State Management (2 fields)
├── i18n (1 field)
├── Notifications (1 field)
├── Temporal Awareness (2 fields: temporalAwareness, dateFormatStyle)
├── ContextGuard (7 fields): v1.4.2
    ├── contextGuardEnabled (boolean) — Master toggle
    ├── contextGuardCompressionPercent (int 50–100, default 90) — Compression trigger as % of the effective context window (07.10: replaced absolute contextGuardTokenLimit; built-in 30k fallback when no model window reported)
    ├── contextGuardForceSummaryOnCompress (boolean, default true) — forced structured session-memory save at the compression trigger — flushes auto-tracked actions, then generates + persists a structured SessionSummaryData via the canonical save_session_summary writer BEFORE history destruction; strict `=== true` gate + typeof check on the guard method; non-fatal telemetry fallback on any failure
    ├── contextGuardSmartReading (boolean) — Keyword-based file reading
    ├── contextGuardSummaryModel (string) — Dedicated summary model name
    ├── contextGuardTerminalFilterEnabled (boolean) — Terminal output filtering
    └── contextGuardTerminalFilterLength (number 100-20K) — Max terminal chars
└── BudgetGuard (5 flat UI keys): budgetGuardEnabled (boolean, ON by default (explicit `false` ⇒ byte-identical legacy behavior); all five fields localized), budgetGuardAdvisory/Spill/AutopauseThresholdPct (int 1–99; defaults 80 / 92 / 85) + budgetGuardSafetyMarginPct (int 0–50, default 8 — M2 edge = limit×(1−margin)); the nested consumer-facing `budgetGuard` block is assembled from these five in toolsProvider.ts. Full design: § Budget-Guard Payload Protection above
```

Each field maps to a UI element in LM Studio's settings panel via `createConfigSchematics()`.

---

## 📁 File Structure Reference

```
src/
├── index.ts                    # Plugin entry point
├── toolsProvider.ts            # Tool registration (conditional config gating)
├── config.ts                   # Zod schema + UI schematics
├── security.ts                 # Path/SQL/command validators
├── stateManager.ts             # Persistent state management
├── workingDir.ts               # Working directory manager
├── performanceUtils.ts         # Caching, async search, Levenshtein
├── promptPreprocessor.ts       # Document RAG + ContextGuard integration
├── backgroundCommands.ts       # Background process manager
├── fuzzySearch.ts              # Fuzzy file search implementation
├── locales/                    # i18n subsystem (see "Localization (i18n)" section)
│   ├── types.ts                # LanguageCode, Translation, ToolCategoryTranslations, FullTranslationSet
│   ├── en.ts                   # English — reference locale (order + coverage baseline)
│   ├── de.ts                   # German
│   ├── es.ts                   # Spanish (added 04.09 with the i18n Tier-2 epic)
│   ├── zh-CN.ts                # Simplified Chinese
│   ├── zh-TW.ts                # Traditional Chinese
│   └── i18n.ts                 # I18nManager (language switching + accessors)
├── tools/                      # Tool category modules (26 source files — audited 05.09 vs v1.9.15 rev 27: 22 live register fns; utilityTools.ts exports 2 more but neither is ever called [dead]; patternScan/fileModTracker/toolPriority = helper-only)
│   ├── fileSystemTools.ts      # File system operations (24 tools — REGISTERED, incl. pattern_scan; + line_operations folded in 23.09, Q6)
│   ├── patternScan.ts          # pattern_scan search engine (clean-room module, ReDoS-gated; tool registered in fileSystemTools.ts)
│   ├── webResearchTools.ts     # Web research & search (3 tools — REGISTERED; rag_web_content served by vectorRagTools.ts since v1.9.10)
│   ├── browserAutomationTools.ts # Browser automation (5 tools — REGISTERED)
│   ├── gitGithubTools.ts       # Git local ops + GitHub API (15 tools — REGISTERED)
│   ├── databaseTools.ts        # Database queries (1 tool — REGISTERED)
│   ├── documentTools.ts        # Document parsing (PDF/DOCX) (1 tool — REGISTERED)
│   ├── backgroundCommandTools.ts # Background process management (3 tools — REGISTERED)
│   ├── executionTools.ts       # Code execution JS/Python/Terminal (5 tools — REGISTERED)
│   ├── # utilityTools.ts — REMOVED (flagged dead code in tool-consolidation-draft §7: unregistered registerUtilityTools aggregator + duplicate memory/session tools; its live functions now sit in the dedicated modules listed below, registered under the 'utility' toggle)
│   ├── imageProcessingTools.ts # Image processing & OCR (4 tools — REGISTERED)
│   ├── httpClientTools.ts      # HTTP client operations (3 tools — REGISTERED)
│   ├── vectorRagTools.ts       # Vector RAG semantic search (7 tools — REGISTERED: rag_index_files, rag_index_pdf, rag_index_docx, rag_index_xlsx, rag_query_vector, rag_clear_index, rag_web_content)
│   ├── textProcessingTools.ts  # Text transformation (3 tools — REGISTERED; − line_operations folded to fileSystemTools.ts 23.09, Q6)
│   ├── uiGenerationTools.ts    # UI component generation (3 tools — REGISTERED)
│   ├── contextManagementTools.ts # Context management & tracking (12 tools — REGISTERED)
│   ├── refactorCodeTools.ts    # AST-based code refactoring (2 tools — REGISTERED)
│   ├── dataVisualizationTools.ts # Chart generation (1 tool — REGISTERED under 'utility' toggle)
│   ├── backupTools.ts          # Backup & restore operations (4 tools — REGISTERED under 'utility' toggle)
│   ├── cleanupBackupsTool.ts   # Cleanup backups utility (1 tool — REGISTERED under 'utility' toggle)
│   ├── # lineOperations.ts — REMOVED 23.09 (NEXT-REV: deprecated `delete_lines` alias stub, registered under the `utility` key since Q5=A; module + registration deleted, see docs/tool-consolidation-draft.md §9a)
│   ├── taskPlanningTools.ts    # Task planning & execution tracking (3 tools — REGISTERED)
│   ├── markdownPreviewTools.ts # Markdown preview generation (1 tool — REGISTERED under 'utility' toggle)
│   ├── fileModTracker.ts       # File modification tracker (REGISTERED)
│   ├── # networkToolsRegistry.ts — REMOVED 24.08 (was an orphan file with zero imports; deletion was tracked backlog since v1.9.3 and completed in the rag_web_content fix suite)
│   ├── toolPriority.ts         # Cluster-aware tool priority ranking (REGISTERED)
│   ├── # backupUtils.ts / executionRegistry.ts / toolProtocolWarnings.ts / utilityRegistry.ts — REMOVED 01.09.2026 (Tier-1 dead code: zero referencers; see CHANGELOG_v2.md entry ~18:30)
│   └── restoreFromBak.ts       # Backup restoration utility (REGISTERED)
│   ├── attachmentManager.ts    # ⚠️ audited 05.09: lives in src/, NOT src/tools/ — attachment handling
│   ├── browserActions.ts       # ⚠️ lives in src/ — browser action execution & validation
│   ├── findLMStudioHome.ts     # ⚠️ lives in src/ — LM Studio home directory detection
│   ├── lmStudioApi.ts          # ⚠️ lives in src/ — LM Studio REST API integration layer
│   ├── budgetGuard.ts              # Budget-Guard-Arc decision core (M1/M2/M3 pure gates; lives in src/ — see § Data Flow → Budget-Guard Payload Protection)
    └── tokenStatsManager.ts    # ⚠️ lives in src/ — token statistics tracking (manager, not a tool); C family 24.09: active-turn tracking + bounded drain (`drainActiveToolTurns`, poll 250 ms / cap 15 s)
└── types/                      # Type definitions
    ├── dom-augment.d.ts        # DOM type augmentations for browser automation
    ├── node-notifier.d.ts      # Node.js notifier type declarations
    └── types.d.ts              # Core shared type definitions

tests/                          # Jest test suite — 93 suites / 1376 tests (v1.9.26)
├── security.test.ts            # Core security validation tests
├── security.edge-cases.test.ts # Security boundary & edge case testing
├── config.test.ts              # Zod schema + UI schematics validation
├── stateManager.test.ts        # Persistence, path resolution, atomic writes
├── fileSystemTools.test.ts     # File system operation tests (module now 24 tools after line_operations fold 23.09 Q6; incl. pattern_scan — the folded tool has no dedicated suite yet)
├── webResearchTools.test.ts    # Multi-engine search & fetch tests
├── browserAutomationTools.test.ts # Puppeteer session management tests
├── gitGithubTools.test.ts      # Git local ops + GitHub API tests
├── databaseTools.test.ts       # SQLite query validation tests
├── executionTools.test.ts      # JS/Python/Terminal sandboxed execution tests
├── utilityTools.test.ts        # Utility tools (backup, chart, line ops) tests
├── backgroundCommands.test.ts  # Background process management tests
├── toolsProvider.test.ts       # Declarative registry pattern integration tests
├── performanceUtils.test.ts    # Caching, async search, Levenshtein tests
├── fuzzySearch.test.ts         # Fuzzy file search similarity scoring tests
├── workingDir.test.ts          # Working directory manager path resolution tests
├── findLMStudioHome.test.ts    # LM Studio home detection & fallback tests
├── i18n.test.ts                # Translation file loading & formatting tests
├── autoTracker.test.ts         # Token threshold checkpointing & session memory tests (v1.6.6+)
├── browserActions.test.ts      # Browser action execution & validation tests
├── fileSearch.test.ts          # Recursive file search with exclusion patterns tests
├── ripgrepEngine.test.ts       # Standalone ripgrep tool + engine contract — REAL-timer suite incl. 3 s watchdog cap-fire (new 14.09)
├── ripgrepTools.test.ts        # ripgrep response-shape pins: mode echo, auto-demotion hint gating, no-match pattern_mode (new 14.09; former grep_files suites deleted in the same window)
├── refactorCodeTools.test.ts   # AST-based refactoring & dry-run diff tests (v1.5.30+)
├── hubExclusionClustering.test.ts # Hub-exclusion clustering algorithm verification (83 tests) — NEW v1.9.8
└── projectAutoDetect.test.ts   # Project auto-detection & registration workflow tests — NEW v1.9.8
```

---

## 📂 Additional Module Structure (v1.5.34+)

### Recode Tool Engine (`src/tools/recodeTool/`)

The modular "Recode" architecture was introduced in v1.5.34 to support AST-based code transformations:

```text
src/tools/recodeTool/
├── rules/
│   ├── unusedImports.ts              ← Tier 1: Implemented ✅ (extracted from refactorCodeTools.ts) — the only live rule as of 01.09.2026
│   └── # deadCodeDetection / modulePathNormalization / typeInference / asyncModernizer — REMOVED 01.09.2026 (Tier-1 dead code: never wired into any tool operation; see CHANGELOG_v2.md entry ~18:30)
├── recodeEngine.ts           ← AST transformation orchestrator with dry-run diff support (LCS-based)
└── recodeTypes.ts            ← Shared interfaces & schemas (RuleContext, RuleResult, RecodeRule)
```

**Engine Features:**
- ✅ Modular rule architecture — new rules can be added as separate files without modifying core engine
- ✅ Sequential rule application via `runRecodeEngine()` function
- ✅ Dry-run mode with unified diff output using Longest Common Subsequence (LCS) algorithm
- ✅ Backup & rollback support via automatic `.bak` file creation before modifications
- ✅ TypeScript-aware parsing (`plugins: ['typescript']`)
- ✅ Configurable rules via `RecodeConfig.ruleConfigs` object

**Integration:** The existing `refactor_code` tool delegates `unused_import_cleanup` operation to the new engine via lazy-load import in `toolsProvider.ts`.

### Pending Rule Files (Tier 2/3)

The following rule files are defined in the proposal but NOT yet created:
- ⏳ `rules/securityHardener.ts` — Security pattern hardening
- ⏳ `rules/duplicateCodeExtraction.ts` — Duplicate code detection & extraction

### Rule Files Removed 01.09.2026 (formerly "Implemented Rule Files (v1.9.8+)")

The following rule files were implemented in the v1.9.8 window but never wired into any tool operation — removed as Tier-1 dead code on 01.09.2026 (`rules/unusedImports.ts` is the only live rule; see CHANGELOG_v2.md entry [01.09.2026 ~18:30]):
- 🗑️ `rules/deadCodeDetection.ts`, `rules/modulePathNormalization.ts`, `rules/typeInference.ts`, `rules/asyncModernizer.ts`

---

## 📊 Tool Registration Summary (v1.8.2+)

All tool categories are now fully registered in `toolsProvider.ts` using the declarative registry pattern:

| Category | File(s) | Tool Count | Registered? | Default State |
|----------|---------|------------|-------------|---------------|
| File System | fileSystemTools.ts (+ patternScan.ts engine; + line_operations folded in from textProcessingTools.ts, 23.09 Q6) | 24 | ✅ Yes | Enabled |
| Web Research | webResearchTools.ts | 3 | ✅ Yes | Enabled (rag_web_content under Vector RAG since v1.9.10) |
| Browser Automation | browserAutomationTools.ts | 5 | ✅ Yes | Disabled |
| Git & GitHub | gitGithubTools.ts | 15 | ✅ Yes | Disabled |
| Database | databaseTools.ts | 1 | ✅ Yes | Disabled |
| Document Parsing | documentTools.ts | 1 | ✅ Yes | Enabled |
| Background Commands | backgroundCommandTools.ts | 3 | ✅ Yes | Disabled |
| Image Processing | imageProcessingTools.ts | 4 | ✅ Yes | Enabled |
| HTTP Client | httpClientTools.ts | 3 | ✅ Yes | Disabled |
| Vector RAG | vectorRagTools.ts | 7 | ✅ Yes | Enabled |
| UI Generation | uiGenerationTools.ts | 3 | ✅ Yes | Enabled (flipped from disabled, owner decision 10.10) |
| Context Management | contextManagementTools.ts | **22** (re-audited 28.09 vs live registry: 12 core memory/session + session-index & project-registry 9 + composite `restore_session_context`; was "12" → "20" at the 05.09 audit) | ✅ Yes | Enabled |
| Text Processing | textProcessingTools.ts (− line_operations folded to fileSystemTools.ts, 23.09 Q6) | 3 | ✅ Yes | Enabled |
| AST Refactoring | refactorCodeTools.ts | 1 (was "2" — `unusedImports` is a recode-engine rule object, not a registered tool; audited 05.09) | ✅ Yes | Enabled |
| Execution | executionTools.ts | 5 | ✅ Yes | Mixed (JS/Python: enabled, Terminal/Shell: disabled) |
| Backup Operations | backupTools.ts + cleanupBackupsTool.ts (typo ".js" fixed 05.09) | 5 | ✅ Yes | Utility toggle |
| Data Visualization | dataVisualizationTools.ts | 1 | ✅ Yes | Utility toggle |
| Markdown Preview | markdownPreviewTools.ts | 1 | ✅ Yes | Utility toggle |
| Task Planning | taskPlanningTools.ts | 3 | ✅ Yes | Enabled (default) |
| **Total Registered** | | **Code-defined total (full re-audit 28.09): **113** live tool definitions across the 22 registered module files; exposed set is toggle-dependent — GOD MODE max ≈ 113 (`read_document`, `rag_web_content` are each served by two categories)** · locale data: **115 entries / 113 distinct names in all five locales** (29.09 ghost purge + unlisted-tool entries — as of that audit) · **07.11 delta (CLOSED, re-audit done):** `apply_patch` shipped (+1 definition → GOD MODE max ≈ 116); locale sets re-measured and updated to 120 entry lines / 118 distinct names per set (all five), apply_patch entries added — every toolName documented in TOOLS_REFERENCE now has an entry in all five sets | | |

> **Locale ↔ code parity**: the locale sets (all five) carry 115 entries / 113 distinct names — full parity with live code (`read_document` + `rag_web_content` are served by two categories each; four ghost entries purged, four utility tools added in the 29.09 closure). Locale entries are data, not behavior. **07.11 delta (CLOSED, re-audit done):** `apply_patch` entries added to all five sets — each set now carries 120 entry lines / 118 distinct names; every toolName documented in TOOLS_REFERENCE has an entry in all five sets (diff-verified).

> **Note**: all previously "unregistered" utility tool categories (backup, data visualization, line operations, markdown preview) are registered under the `utility` config key. The former gateway file (`gatewayTools.ts`) no longer exists — direct SDK registration + schema minification handles grammar-parser compatibility.

---

## 🧠 Graphify-Inspired Architectural Intelligence (v1.9.8)

Five major architectural improvements inspired by graphify repository analysis — confidence-tagged results, hub-exclusion clustering, project auto-detection, context tier provenance, and cluster-aware tool priority ranking.

### 1. Confidence-Tagged Results (`src/types/confidenceTypes.ts`)

**Typed confidence metadata for all tool execution outputs following graphify's confidence-tagging pattern.**

#### Design
```typescript
export type Confidence = 'EXTRACTED' | 'INFERRED' | 'AMBIGUOUS';

interface ToolResultMetadata {
  confidence: Confidence;        // EXTRACTED (deterministic), INFERRED (semantic), AMBIGUOUS (uncertain)
  provenance?: string;           // e.g., "file:src/utils.ts L42", "rag_query_vector"
  note?: string;                 // Additional context for confidence assessment
}

// Helper functions
function determineConfidence(operationType, success, fallbackUsed): Confidence;
function createToolResult<T>(data: T, confidence: Confidence, options?): { success: true; data: T & ToolResultMetadata };
function createErrorResult(message: string, provenance?): { success: false; error: string; data: ToolResultMetadata };
```

#### Usage Patterns
- **EXTRACTED**: File reads, grep matches, direct API responses, successful executions — deterministic results with 100% reliability
- **INFERRED**: RAG queries (semantic similarity), heuristic scoring, analysis results — derived insights requiring interpretation
- **AMBIGUOUS**: Error conditions with partial data, multiple fallback attempts, ambiguous matches — uncertain results requiring caution

**Root Cause Addressed**: Prior to this fix, LLMs had no way to distinguish between deterministic results and inferred outputs, leading to over-trusting of low-confidence semantic similarity scores or fallback-path results. This pattern follows graphify_integration_analysis.md Section 1 (Confidence-Tagged Results).

### 2. Hub-Exclusion Clustering (`src/utils/hubExclusionClustering.ts`)

**Louvain community detection with hub-exclusion for architectural transparency and refactoring guidance.**

#### Algorithm Flow
```
Build Dependency Graph → Calculate Degrees → Identify Hubs (80th percentile) → Create Non-Hub Subgraph → Louvain Community Detection → Majority-Vote Hub Reattachment → Cluster Density & Modularity Calculation
```

#### Core Functions
```typescript
function buildDependencyGraph(sourceDirs: string[]): Map<string, Set<string>>;
function addEdge(adjacency, source, target): void;
function calculateDegrees(adjacency): Map<string, number>;
function identifyHubs(degrees, hubThresholdPercentile = 80): Set<string>;
function louvainCommunityDetection(adjacency): Map<string, number>;
function reattachHubsByMajorityVote(hubs, adjacency, nonHubCommunities): Record<string, number>;
function calculateClusterDensity(members, adjacency): number;
function calculateModularity(edges, nodeDegrees, clusterAssignments): number;
function performHubExclusionClustering(adjacency, hubThresholdPercentile = 80): HubExclusionResult;
function analyzeAiToolboxDependencies(): HubExclusionResult;
```

#### Output Structure
```typescript
interface HubExclusionResult {
  nodes: ModuleNode[];              // All modules with degrees (sorted by degree descending)
  edges: Edge[];                    // All connections in the graph
  hubs: string[];                   // Identified hub module IDs
  nonHubs: string[];                // Non-hub modules for clustering
  clusters: ClusterInfo[];          // Community clusters with density metrics
  hubAssignments: Record<string, number>;  // Hub → cluster ID mapping via majority-vote
  hubThresholdPercentile: number;   // Threshold used (default: 80th percentile)
  modularity?: number;              // Overall clustering quality [0-1]
}

interface ClusterInfo {
  clusterId: number;                // Sequential cluster identifier (0-indexed)
  members: string[];                // Module IDs in this cluster
  size: number;                     // Number of members
  density?: number;                 // Internal edge density [0-1]
}
```

#### Use Cases
- **Architectural transparency**: Visualize module dependency structure to understand coupling patterns
- **Refactoring guidance**: Identify modules that should be refactored together (same cluster)
- **ContextGuard optimization**: Compress related clusters efficiently during context management
- **Tool priority ranking**: Cluster centrality informs importance scoring (see Feature 5 below)

**Root Cause Addressed**: Prior to this feature, there was no systematic way to analyze module dependency structure. Hub-exclusion clustering enables architectural visibility with modularity scoring, cluster density metrics, and hub identification — all running synchronously under 10ms for typical plugin dependency graphs.

#### Verification
- All 83 tests pass across clustering suites including:
  - Graph construction from known edges (24 test cases)
  - Hub identification at various percentiles (10th, 50th, 80th, 95th)
  - Louvain convergence on synthetic graphs (small/large/connected/disconnected)
  - Majority-vote reattachment correctness
  - Cluster density and modularity calculations
  - Edge case handling (empty graph, single node, isolated nodes)

### 3. Project Auto-Detection (`src/projectAutoDetect.ts`)

**Automatically detects and registers projects in the cross-project registry when searches return empty results.**

#### Detection Confidence Scoring
```typescript
interface ProjectDetectionResult {
  path: string;                    // Absolute path to detected project
  isValid: boolean;                // Whether this looks like a valid project (≥0.3 confidence)
  name?: string;                   // Detected project name from package.json or fallback
  sourceDirs?: string[];           // Source directories within the project
  confidence: number;              // Detection confidence score [0-1]
}

// Confidence signals:
// - package.json exists: +0.4 (strongest signal)
// - src/ or lib/ directory exists: +0.3
// - .git directory exists: +0.1
// - tsconfig.json or jest.config.* exists: +0.2
```

#### Name Normalization & Fuzzy Matching
```typescript
function normalizeProjectName(name: string): string;  // "ai-toolbox" → "ai_toolbox", "@lmstudio/ai-toolbox" → "lmstudio_ai_toolbox"
function generateNameVariants(name: string): string[];  // "aitoolbox" → ["aitoolbox", "ai-tool-box"]
```

#### ⚠️ Deprecated: `searchWithAutoRegister()` & `initializeProjectDetection()` (v1.9.8+)
```typescript
async function searchWithAutoRegister(query, cwd, maxResults = 10): Promise<Array<{ name: string; path: string }>> {
  let results = await enhancedSearchProjects(query, maxResults);
  
  if (results.length === 0) {
    const autoDetected = autoDetectAndRegister(cwd, query, true /* explicitConfirmation */);
    
    if (autoDetected.registered) {
      results = await enhancedSearchProjects(query, maxResults);
    }
  }
  
  return results;
}

function initializeProjectDetection(cwd: string): void;  // ⚠️ DEPRECATED (v1.9.8+): No longer called from index.ts at startup. Registration requires explicitConfirmation=true via register_project tool. See src/index.ts comment: "NO AUTO-REGISTRATION ON STARTUP"
```

Both functions are **deprecated** as of v1.9.8+:
- `searchWithAutoRegister()`: No longer called from any code path. Registration now requires explicit user confirmation via the `register_project` tool with confirmed path.
- `initializeProjectDetection()`: Removed from startup flow in `index.ts`. Added explanatory comment: "NO AUTO-REGISTRATION ON STARTUP". Projects must be registered explicitly.

#### ✅ New Flow: Project Keyword Detection (`promptPreprocessor.ts`) + Registry Sync (`_syncFromSessionMemory()`)
```typescript
// Step 0.7 in promptPreprocessor.ts (v1.9.8+) — NEW
async function detectProjectKeywords(message: string): Promise<string | null> {
  // 1. Read project_registry.json from disk
  const registry = await readProjectRegistry();
  
  // 2. Extract candidate words from user message
  const words = extractCandidateWords(message); // Filter stop-words, lowercase
  
  // 3. Fuzzy-match against registered projects (hyphen↔underscore normalization)
  for (const word of words) {
    for (const project of registry.projects) {
      if (normalizeProjectName(word) === normalizeProjectName(project.name)) {
        return `REGISTERED PROJECT DETECTED: ${project.name} at ${project.path}`;
      }
    }
  }
  
  return null; // No match → fall through to directory detection (Step 1)
}

// _syncFromSessionMemory() in registry manager — NEW (v1.9.8+)
async function _syncFromSessionMemory(): Promise<void> {
  // Read .ai_toolbox_memory.msgpack from working dir and plugin root
  const entries = await loadContextEntries();
  
  for (const entry of entries) {
    if ('decision' in entry.data && typeof entry.data.decision === 'string') {
      const decision = entry.data.decision as string;
      
      // Match project names from past decisions (e.g., "switched to ai-toolbox")
      const match = extractProjectNameFromDecision(decision);
      
      if (match) {
        await registerProject(match.name, match.path);
      }
    }
  }
}
```

This two-layer approach eliminates the clarification loop:
1. **Step 0.7**: Immediate keyword detection on every message — no registry lookup needed at tool execution time
2. **`_syncFromSessionMemory()`**: Lazy auto-sync from session memory when `search_projects` or `get_project_info` is called — ensures registered projects are always up-to-date without explicit user confirmation

**Root Cause Addressed**: Prior to this fix, the "ai-toolbox not found" issue occurred when cross-project registry searches returned empty results — no auto-discovery mechanism existed. User-mentioned project names were not used as registration signals, causing failed lookups even when the project was clearly present in CWD.

### 4. Context Tier Provenance (`src/contextTiers.ts`)

**Typed provenance markers for tier-scoped context replacement following graphify's `build_merge` pattern.**

#### Origin Types & Node Structure
```typescript
export type ContextOrigin = 'ast' | 'semantic';

interface ContextNode {
  id: string;
  _origin: ContextOrigin;         // "ast" (raw file/AST) or "semantic" (derived insight)
  label?: string;                 // Human-readable label
  source_file?: string;           // Original file path (for ast origin)
  data?: unknown;                 // Payload/data
  timestamp?: number;             // Optional timestamp for ordering
}

function replaceTier(oldNodes: ContextNode[], newNodes: ContextNode[]): ContextNode[] {
  const oldAst = oldNodes.filter(n => n._origin === 'ast');
  const oldSem = oldNodes.filter(n => n._origin === 'semantic');
  
  const newAst = newNodes.filter(n => n._origin === 'ast');
  const newSem = newNodes.filter(n => n._origin === 'semantic');
  
  return [
    ...oldAst.filter(a => !newAst.some(n => n.id === a.id)),  // Old AST not replaced
    ...newAst,                                                  // New AST
    ...oldSem.filter(s => !newSem.some(n => n.id === s.id)),  // Old Sem not replaced
    ...newSem                                                   // New Sem
  ];
}

function createAstNode(id: string, data: unknown, sourceFile?: string): ContextNode;
function createSemanticNode(id: string, data: unknown, label?: string): ContextNode;
```

**Root Cause Addressed**: Prior to this feature, context updates replaced entire node sets without tracking data origin. This caused silent overwrites of unchanged tiers (e.g., AST nodes replaced even when only semantic insights changed). The tier-provenance system follows graphify_integration_analysis.md Section 2 (Context Tier Provenance) to enable incremental, lossless context updates.

### 5. Cluster-Aware Tool Priority (`src/tools/toolPriority.ts`)

**Five-tier priority ranking with hub-exclusion clustering integration for intelligent tool filtering.**

#### Priority Tiers
```typescript
export type PriorityTier = 'critical' | 'high' | 'standard' | 'optional' | 'background';

const PRIORITY_TIER_VALUES: Record<PriorityTier, number> = {
  critical: 1,      // File system tools (module now 24 after 23.09 Q6 fold; line_operations deliberately kept 'standard' — owner flag)
  high: 2,          // Web research, execution, git operations (30+ tools — essential workflows)
  standard: 3,      // Browser automation, image processing, RAG, HTTP client (25+ tools — useful but not essential)
  optional: 4,      // Context management tools (12 tools — specialized or low-usage)
  background: 5     // Backup, cleanup, chart generation, markdown preview (8+ tools — utility/maintenance)
};

interface ClusterAwarePriority extends ToolPriority {
  moduleDegree?: number;           // Number of dependencies/connections
  isHub?: boolean;                 // Whether this tool's module is identified as a hub
  clusterId?: number;              // Assigned cluster ID from Hub-Exclusion clustering
  centralityScore?: number;        // Centrality score [0-1] — higher = more architecturally important
}

function computeCentralityScores(tools: ToolPriority[], clusteringResult: HubExclusionResult): Map<string, number>;
function sortToolsByClusterAwarePriority(tools: { name: string }[], clusteringResult?: HubExclusionResult): typeof tools;
function generateClusterAwareFilterReport(tools: { name: string }[], limit: number, clusteringResult?: HubExclusionResult): string;

const CATEGORY_TO_MODULE: Record<string, string | readonly string[]> = {
  fileSystem: ['fileSystemTools.ts', 'tools/fileSystemTools.ts'],
  webResearch: ['webResearchTools.ts', 'tools/webResearchTools.ts'],
  // ... 20 categories mapped to source files with dual-name support (bare + path-prefixed)
};
```

**Root Cause Addressed**: Prior to this feature, all enabled tools were sent to the LLM without priority ordering. When tool count exceeded grammar parser limits (llama.cpp EBNF recursion), there was no intelligent way to decide which tools to prune — alphabetical sorting was arbitrary and could exclude critical file system tools while keeping low-usage backup tools. The cluster-aware priority system ensures architecturally important modules (high centrality) are retained first.

#### Integration with Schema Minification
The tool priority system integrates with existing schema minification pipeline (`toolsSchemaMinifier.ts`) for intelligent filtering when needed:
1. All enabled tools registered via `toolsProvider()` (declarative registry pattern, v1.8.2+)
2. If tool count exceeds limit → sort by cluster-aware priority → retain top N tools → minify schemas
3. Falls back to standard alphabetical sorting within tier if no clustering data available (no runtime dependency on hub-exclusion module)

---

### 6. Cross-Project Registry Sync (`src/tools/projectAutoDetect.ts` + `registryManager`) — NEW (v1.9.8+)

**Automatic synchronization of project registry entries from session memory decisions.**

#### Design
```typescript
// _syncFromSessionMemory() — Called lazily when search_projects or get_project_info is invoked
async function _syncFromSessionMemory(): Promise<void> {
  // Load context entries from working dir + plugin root
  const entries = await loadContextEntries();
  
  for (const entry of entries) {
    if ('decision' in entry.data && typeof entry.data.decision === 'string') {
      const decisionText = entry.data.decision as string;
      
      // Extract project names from past decisions
      // e.g., "switched to ai-toolbox at C:\Source Code\..." 
      const match = extractProjectNameFromDecision(decisionText);
      
      if (match) {
        await registerProject(match.name, match.path);
      }
    }
  }
}

// Called from search_projects tool — ensures registry is up-to-date before querying
async function searchProjects(query: string): Promise<ProjectInfo[]> {
  await _syncFromSessionMemory(); // Lazy sync ← NEW
  return enhancedSearchProjects(query, 10);
}
```

#### Trigger Points (v1.9.8+)
| Tool | Sync Trigger | Purpose |
|------|-------------|---------|
| `search_projects` | `_syncFromSessionMemory()` before query | Ensures registry includes projects from past decisions |
| `get_project_info` | `_syncFromSessionMemory()` before lookup | Same — prevents stale registry entries |

#### Integration with Step 0.7 (Prompt Preprocessor)
```
promptPreprocessor() → detectProjectKeywords(message)
    │
    ├── If match found → Inject confirmation prompt
    │   ("REGISTERED PROJECT DETECTED: ai-toolbox at C:\...")
    │
    └── User replies "YES" → AI calls register_project(workingDir, confirmed=true)
        │
        ▼
        registryManager._syncFromSessionMemory() ← Ensures future searches find it
```

**Root Cause Addressed**: Prior to this fix, projects detected via keyword matching in Step 0.7 were registered only once (via `register_project` tool). If the user's session memory contained references to a project but the registry was empty, the AI would still fail to find it. The `_syncFromSessionMemory()` lazy sync ensures that any project mentioned in past decisions is automatically added to the registry when needed — eliminating false negatives from stale registries.
---

## 📦 v1.9.8 New Files & Modules Added

### Core Source Files (`src/`)
- `projectAutoDetect.ts` — Project Auto-Detection & Registration module (automatic CWD detection, name normalization, fuzzy matching)
- `contextTiers.ts` — Context Tier Provenance System (typed `_origin: 'ast' | 'semantic'` markers for tier-scoped replacement)

### Tool Modules (`src/tools/`)
- `toolPriority.ts` — Cluster-Aware Tool Priority System (5-tier ranking with hub-exclusion clustering integration, centrality scoring)

### Type Definitions (`src/types/`)
- `confidenceTypes.ts` — Confidence-Tagged Results types (`EXTRACTED | INFERRED | AMBIGUOUS` + provenance tracking)

### Utility Modules (`src/utils/`)
- `hubExclusionClustering.ts` — Hub-Exclusion Clustering algorithm (Louvain community detection, hub identification, majority-vote reattachment)
- 🗑️ `simulation.ts` REMOVED (self-executing dev script, Tier-1 dead code — clustering assertions live on in `tests/hubExclusionClustering.test.ts`)
- `toolPayloadCompaction.ts` — C compaction family policy (PURE): pre-summarization prune of oversized role-`tool` payloads (>16384 UTF-8 bytes strict) into head-2048 + tail-512 preview under the `[ai_toolbox compaction]` marker, opaque locator `compaction://<sha256hex>`; digest-pairing fail-loud skip (never mints fake digests); in-place prune with byte-savings accounting. Contract: docs/tool-consolidation-draft.md §9c.
- `toolPayloadStorage.ts` — C compaction family storage backend: verbatim `<cwd>/.ai_toolbox/compaction/<sha256>.payload`, `0o600` `'wx'` exclusive create + symlink refusal on every path segment, EEXIST → byte-compare idempotent reuse (mismatched bytes throw); store-before-prune default ON in `promptPreprocessor.ts` — any store failure aborts that turn's prune.
- `ToolExecutionPipeline.ts` — tool-execution pipeline (PURE): outcome taxonomy success/error/deny/abstain; full contract in the Pipeline Hygiene section below.
- `withPipeline.ts` — process-level pipeline wiring; detail in the Pipeline Hygiene section below.

### Updated Module Dependencies
```typescript
// New cross-module relationships:
toolPriority.ts → hubExclusionClustering.js (centrality scoring integration)
contextTiers.ts → (standalone — used by ContextStorageManager for tier-provenance)
projectAutoDetect.ts — DEPRECATED: No longer called from index.ts at startup. Registration requires explicitConfirmation=true via register_project tool. See src/index.ts comment: "NO AUTO-REGISTRATION ON STARTUP"
confidenceTypes.ts → all tool modules (via createToolResult<T>() helper functions)
hubExclusionClustering.ts → analysis utility (analyzeAiToolboxDependencies() pre-populated graph)
```

### New Test Suites Added
- `tests/confidenceTypes.test.ts` — Confidence-tagged results validation (determineConfidence, createToolResult, createErrorResult)
- `tests/hubExclusionClustering.test.ts` — Hub-exclusion clustering algorithm verification (83 tests covering graph construction, hub identification, Louvain convergence, majority-vote reattachment, density/modularity calculations)
- `tests/projectAutoDetect.test.ts` — Project auto-detection and registration workflow (name normalization, confidence scoring, fuzzy matching, auto-registration flow)

---

## 🧯 Tool Execution Pipeline Hygiene (`src/utils/`)

**One pipeline enforcing the outcome taxonomy and the finalizeContent invariant across tool execution (replaces ad-hoc per-tool error handling).**

### Outcome Taxonomy & Invariants
- Every execution settles into exactly ONE kind — `success | error | deny | abstain` (`ToolOutcome = ToolSuccess | ToolError | ToolDeny | ToolAbstain`).
- **finalizeContent invariant** — tool-owned content is always finalized (per-tool registered finalizer > pipeline default) before surfacing; a `success` that finalizes to empty content raises a FAIL-LOUD `[ToolExecutionPipeline]` console.warn (non-blocking by design).
- **FAIL-LOUD at load** — the constructor throws if `defaultFinalizer` is not a function.

### `ToolExecutionPipeline.ts` (PURE — no fs/SDK/globals)
```typescript
execute(toolName, args, impl, finalizer?) → { success, data?, error?, kind }
  ├── monotonic guard: canonical key = tool name + deep-stable sorted-key JSON of args;
  │   identical call already seen this turn → kind "abstain" (no re-execution)
  ├── legacy { success, data/error } return shapes normalized into the taxonomy
  │   (error text rendered by describeError() — see below)
  └── unhandled impl exceptions caught → kind "error" + code "UNHANDLED_EXCEPTION"
registerFinalizer(toolName, fn) // per-tool finalizeContent hook
resetGuard()                    // clears the monotonic seen-set (per-turn reset seam)
// module-level helpers: deny(reason), abstain(reason)
```
- **`describeError()`** (25.09 lint close): safe rendering of unknown error values — string passthrough / `Error → "name: message"` / `JSON.stringify` (circular-safe fallback) / 'Unknown error'. Never relies on Object default stringification (`[object Object]` would mask real tool errors; the prior String(err ?? …) form also tripped `@typescript-eslint/no-base-to-string`).

### `withPipeline.ts` (process-level wiring)
- Lazily-created shared pipeline singleton (`getPipeline()`); exports `withPipeline()`, `registerToolFinalizer(toolName, fn)`, `resetToolGuard()`.
- **Current production wiring:** `toolsProvider.ts` calls `resetToolGuard()` on EVERY provider invocation — the monotonic seen-set is per-turn by construction (turn = one toolsProvider call; test suites get isolation for free).
- **Adoption status:** registered and unit-tested; no tool implementation wrapped via `withPipeline()` yet (behavior-neutral until wired).
- **Jest note:** the static import './utils/withPipeline.js' in `toolsProvider.ts` requires a per-file `moduleNameMapper` entry in `jest.config.cjs` — same convention as every other `.js`-suffixed relative import; generic rules remain banned.

---
## 🛡️ Crash-Resilient Atomic Writes (v1.9.8+)

**All file-modifying tools now use the shared `atomicWrite` utility (`src/utils/atomicWrite.ts`) for crash-resilient, async file operations.**

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                   Atomic Write Utility                      │
│                  (src/utils/atomicWrite.ts)                 │
│                                                             │
│  ┌──────────────────┐    ┌──────────────────┐              │
│  │ atomicWrite()    │    │ atomicWriteBinary│              │
│  │ (text files)     │    │ File()           │              │
│  │                  │    │ (binary files)   │              │
│  └────────┬─────────┘    └────────┬─────────┘              │
│           │                       │                        │
│           ▼                       ▼                        │
│  ┌─────────────────────────────────────────────┐            │
│  │ 1. Generate random temp filename            │            │
│  │    crypto.randomBytes(9) → 72-bit entropy   │            │
│  │    Format: {original}.{hex}.tmp              │            │
│  └────────────────────┬────────────────────────┘            │
│                       │                                     │
│                       ▼                                     │
│  ┌─────────────────────────────────────────────┐            │
│  │ 2. Write content to temp file               │            │
│  │    fs.promises.writeFile(tempPath, data)   │            │
│  │    (text: UTF-8 | binary: raw buffer)       │            │
│  └────────────────────┬────────────────────────┘            │
│                       │                                     │
│                       ▼                                     │
│  ┌─────────────────────────────────────────────┐            │
│  │ 3. Atomic rename (survives crashes)         │            │
│  │    fs.promises.rename(tempPath, original)  │            │
│  │    OS-level atomic operation                │            │
│  └────────────────────┬────────────────────────┘            │
│                       │                                     │
│                       ▼                                     │
│  ┌─────────────────────────────────────────────┐            │
│  │ 4. Cleanup on failure (if rename fails)     │            │
│  │    fs.promises.unlink(tempPath)             │            │
│  └─────────────────────────────────────────────┘            │
└─────────────────────────────────────────────────────────────┘

         Original file remains intact even if process crashes
         between steps 2 and 3 — temp file orphaned but safe.
```

### Implementation Details

#### Text Files (`atomicWrite`)
```typescript
import * as crypto from 'crypto';
import { writeFile, rename, unlink } from 'fs/promises';

export async function atomicWrite(filePath: string, content: string): Promise<void> {
  // Generate randomized temp filename (72-bit entropy)
  const tempFile = `${filePath}.${crypto.randomBytes(9).toString('hex')}.tmp`;
  
  try {
    await writeFile(tempFile, content, 'utf-8');      // Step 1: Write to temp
    await rename(tempFile, filePath);                  // Step 2: Atomic rename
  } catch (err) {
    await unlink(tempFile).catch(() => {});            // Step 3: Cleanup on failure
    throw err;                                         // Re-throw original error
  }
}
```

#### Binary Files (`atomicWriteBinaryFile`)
```typescript
export async function atomicWriteBinaryFile(
  filePath: string, 
  buffer: Buffer
): Promise<void> {
  const tempFile = `${filePath}.${crypto.randomBytes(9).toString('hex')}.tmp`;
  
  try {
    await writeFile(tempFile, buffer);                 // Raw buffer write (no encoding)
    await rename(tempFile, filePath);                  // Atomic rename
  } catch (err) {
    await unlink(tempFile).catch(() => {});            // Cleanup on failure
    throw err;                                         // Re-throw original error
  }
}
```

### Rollback-on-Failure Pattern (refactorCodeTools & recodeEngine)

For source code safety, `refactorCodeTools` and `recodeEngine` implement rollback-on-failure:

```typescript
// BEFORE atomic write attempt — create .bak backup
await fs.copyFile(originalPath, `${originalPath}.bak`);

try {
  await atomicWrite(originalPath, newContent);         // Attempt async atomic write
} catch (err) {
  // Rollback: restore from .bak backup
  await fs.copyFile(`${originalPath}.bak`, originalPath);
  throw new Error(`Atomic write failed — restored from backup: ${err.message}`);
}
```

### Module Conversion Summary (v1.9.8)

All previously synchronous file-write tools converted to async with shared `atomicWrite`:

| Module | Tools Affected | Write Pattern | Rollback? |
|--------|---------------|---------------|-----------|
| `lineOperations.ts` — REMOVED 23.09 NEXT-REV | delete_lines [deleted]; line_operations already lived in textProcessingTools.ts per v1.8.9 changelog (prior attribution here was incorrect) | async → atomicWrite | No |
| `refactorCodeTools.ts` | rename_identifier, move_function, extract_function, unused_import_cleanup | async → atomicWrite + .bak backup | ✅ Yes |
| `utilityTools.ts` | ~25 tools (backup, chart, etc.) | All async → atomicWrite | No |
| `dataVisualizationTools.ts` | generate_chart | async → atomicWriteBinaryFile | No |
| `imageProcessingTools.ts` | attachment temp-file materialization (`resolveAttachmentFile`) | async → atomicWriteBinaryFile | No |
| `markdownPreviewTools.ts` | markdown_preview HTML save | async → atomicWrite | No |
| `imageProcessingTools.ts` | screenshot_desktop PNG/JPEG save | written directly by the external platform process (PowerShell/screencapture/gnome-screenshot) — no Node-side write | n/a |
| `uiGenerationTools.ts` | UI component saves | async → atomicWrite | No |
| `recodeEngine.ts` (recodeTool/) | AST transformation output | async → atomicWrite + .bak backup | ✅ Yes |

### Verification

- ✅ **Zero `writeFileSync` remaining** in `src/tools/` directory
- ✅ **Zero `renameSync` remaining** in `src/tools/` directory  

---

## 🌐 Localization (i18n) — current state (refreshed 30.10: UL-v2 runtime integration; prior audit v1.9.15 / rev 27, 04.09.2026)

The plugin carries a localization subsystem under `src/locales/` providing tool descriptions in five languages: **English (`en`, reference), German (`de`), Spanish (`es` — added 04.09 with the i18n Tier-2 epic), Simplified Chinese (`zh-CN`) and Traditional Chinese (`zh-TW`)**.

### Components

| File | Role |
|------|------|
| `src/locales/types.ts` | Shared types: `LanguageCode = 'en' \| 'de' \| 'es' \| 'zh-CN' \| 'zh-TW'`; `Translation { toolName, description, parameters[], example? }`; `ToolCategoryTranslations { categoryTitle, tools[] }`; `FullTranslationSet` — **19 per-category blocks** (audited 05.09 — was "20"; lineOperations & markdownPreview have no category of their own) + a `general` block (`pluginName`, `enabledTools`, `disabledTools`, `errorPrefix`, `successPrefix`). Since the Tier-2 completion (04.09) all 19 categories are REQUIRED in every locale set. |
| `src/locales/en.ts` / `de.ts` / `es.ts` / `zh-CN.ts` / `zh-TW.ts` | One complete translation set per language (`enTranslations`, …). Coverage: **locale data re-audited 28.09 against live code; ghosts purged + unlisted tools added 29.09 → full parity**: each locale set carries exactly **115** toolName entries (**113** distinct names — `read_document` and `rag_web_content` are each served by two categories); order + coverage remain parity-verified against `en` via the `tests/i18n.test.ts` guards; locale↔code drift fully closed 29.09 (see drift note in § Tool Registration Summary). |
| `src/locales/i18n.ts` | The `I18nManager` class (API below). |

### I18nManager (`src/locales/i18n.ts`)

```typescript
class I18nManager {
  // constructor: registers all five locale sets in a Map<LanguageCode, FullTranslationSet>; default 'en'
  setLanguage(language: LanguageCode): void   // throws Error on unsupported language code
  getTranslations(): FullTranslationSet       // the active translation set
  get(category: keyof FullTranslationSet, key?: string): unknown  // whole category block, or one tool entry by name
  getAvailableLanguages(): LanguageCode[]     // ['en', 'de', 'es', 'zh-CN', 'zh-TW']
  getCurrentLanguage(): LanguageCode
}
```

### Settings-panel wiring (`src/config.ts`)

- **Zod schema**: `language: z.enum(['en', 'de', 'es', 'zh-CN', 'zh-TW']).default('en')` in the `// i18n Settings` block; `DEFAULT_CONFIG.language = 'en'`.
- **UI field**: `.field('language', 'select', { displayName: '🌐 Language', options: [English, Deutsch (German), Español, Simplified Chinese, Traditional Chinese] }, DEFAULT_CONFIG.language)` is the **first** field of `createConfigSchematics()` — and because schematics declaration order defines LM Studio's settings-menu order, 🌐 Language sits at the **top of the menu by design** (no HTML involved; the panel is generated from these declarations).

### Test guards (`tests/i18n.test.ts`)

Translation-file loading + formatting suite including the four parity guard tests added with the Tier-2 epic — all five locale sets must stay at full live-tool coverage and in exact `en` order, so adding or removing a tool breaks CI until every locale is updated.

### Integration status (honest state as of this refresh)

- ✅ **Complete & guarded**: locale data (5 sets × 115 entries / 113 distinct names each — re-audited 28.09; ghosts purged + unlisted tools added 29.09 → full parity with live code), `I18nManager`, Zod config field, settings-panel entry, parity test guards — all committed (`90f7a66` zh Tier-1, `6ddb7a8` es + Tier-2 full coverage).
- ✅ **Runtime application (UL-v2)**: `src/locales/` is consumed from production code at two points — **(a) per-turn**: `promptPreprocessor.ts` resolves the active language (`resolveTurnLanguage()`: configured → host locale → OS first tag → `en`) and renders S-banners + answer-language line; **(b) boot**: `uiLabelBake.ts` bakes settings-panel labels from the same chain via a state file. The config enum includes 'auto'; parity is regression-locked by byte-pin tests (`tests/ulv2BytePin.test.ts`).