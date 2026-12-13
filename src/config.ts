import { z } from 'zod';

import { createConfigSchematics } from '@lmstudio/sdk';
import type { UiLabels } from './locales/types.js'; // UL-v2 step-5 (27.10): type-only — erased at runtime, never jest-resolved (same convention as hostLanguage.ts)



// ==================== Zod Schema (validation) ====================



export const ConfigSchema = z.object({

  // Tool Categories (enable/disable individual tools)

  fileSystem: z.boolean().default(true),

  webSearch: z.boolean().default(true),

  browserAutomation: z.boolean().default(false),

  gitOperations: z.boolean().default(false),

  packageManage: z.boolean().default(false).describe('⚠️ Enable package manager (npm/pip/cargo) operations. Disabled by default for security.'),

  databaseQueries: z.boolean().default(false),

  documentParsing: z.boolean().default(true),

  backgroundCommands: z.boolean().default(false),



  // ── 🆕 NEW TOOL CATEGORIES ──────────────────────────────────────

  imageProcessing: z.boolean().default(true).describe('Enable image OCR, screenshot, and comparison tools'),

  httpClient: z.boolean().default(false).describe('Enable generic HTTP client for REST API calls'),

  vectorRAG: z.boolean().default(true).describe('Enable semantic search with vector embeddings'),
  uiGeneration: z.boolean().default(true).describe('Enable interactive UI generation and rendering tools (ON by default since 10.10, owner decision — aligns with DEFAULT_CONFIG / schematics)'),
  contextManagement: z.boolean().default(true).describe('Enable automatic context tracking and memory management'),

  textProcessing: z.boolean().default(true).describe('Enable text processing tools (sed/awk equivalents)'),

  refactorCode: z.boolean().default(true).describe('Enable AST-based code refactoring tools (rename, move, extract, unused import cleanup)'),

  utility: z.boolean().default(true).describe('Enable Utility & Maintenance Tools (backup, chart generation, markdown preview, line operations)'),

  // ── 📋 TASK PLANNING TOOLS ───────────────────────────────────────
  taskPlanning: z.boolean().default(false).describe('Enable structured multi-step workflow tools (create_plan, update_plan_step, get_plan)'),

  // ── 🧭 TOOL ORDERING (cluster-aware, wired 18.09) ───────────────────────

  clusterAwareToolOrder: z.boolean().default(true).describe('Sort exposed tools by priority tier + module centrality instead of alphabetically'),


  // ── 📚 DOCUMENT RAG / CHAT WITH FILES ───────────────────────────

  documentRAG: z.boolean().default(true).describe('Enable file indexing and semantic search for chat'),

  retrievalLimit: z.number().min(1).max(20).default(5).describe('Maximum number of relevant chunks to retrieve'),

  retrievalAffinityThreshold: z.number().min(0.0).max(1.0).default(0.5).describe('Minimum similarity score for a chunk to be considered relevant (0-1)'),

  // Execution tools — individual toggles (granular control)

  executionJavaScript: z.boolean().default(true).describe('Allow run_javascript tool'),

  executionPython: z.boolean().default(true).describe('Allow run_python tool'),

  executionTerminal: z.boolean().default(true).describe('Allow run_in_terminal tool (workspace-scoped; run LM Studio through lmstudio-sandbox to contain it)'),

  executionShell: z.boolean().default(false).describe('Allow execute_command tool'),

  executionTests: z.boolean().default(false).describe('⚠️ Allow run_tests tool. Disabled by default for security.'),



  // ── Web Search Settings ───────────────────────────────────────

  searchFallbackChain: z.enum(['ddg-api', 'ddg-fetch', 'google', 'bing']).default('ddg-api').describe('Primary search engine (auto-fallback to others)'),

  maxSearchResults: z.number().min(1).max(50).default(10),

  safesearch: z.enum(['0', '1', '2']).default('1'),



  // ── Browser Settings ──────────────────────────────────────────

  browserTimeout: z.number().min(1000).max(30000).default(5000),

  headlessMode: z.boolean().default(false).describe('Run browser without GUI'),



  // Git Settings

  gitAutoCommit: z.boolean().default(false),

  defaultBranch: z.string().default('main'),



  // Security Settings

  pathValidationEnabled: z.boolean().default(true),

  binaryFileDetection: z.boolean().default(true),

  regexReDoSProtection: z.boolean().default(true),

  maxRegexLength: z.number().min(1).max(1000).default(500),

  // ── Sandbox & safety ─────────────────────────────────────────────
  /** Only user tree writable inside the cage. Empty = ~/AI-Workspace. */
  workspaceRoot: z.string().default('').describe('Root directory the model may read and write. Leave empty for ~/AI-Workspace. Everything outside it is denied by the path jail.'),
  /** Extra roots to trust, one per line. They must also be bound by the sandbox launcher. */
  allowedRoots: z.string().default('').describe('Additional allowed roots, one per line (e.g. ~/Projects). The sandbox launcher must bind them too.'),
  /** Extra protected path patterns, one per line. */
  protectedPaths: z.string().default('').describe('Extra protected path patterns, one per line (basenames, path fragments or *.ext). Defaults already deny .ssh, .gnupg, .env, keys and credential stores.'),
  /** Destructive tools require an explicit confirm:true argument. */
  confirmDestructive: z.boolean().default(true).describe('Require confirm:true before delete_path / delete_files_by_pattern. Deleted items move to .trash, never rm -rf.'),
  /** Tool exposure profile: keep 143 schemas out of small context windows. */
  toolProfile: z.enum(['core', 'dev', 'full']).default('core').describe('core = essentials only (fastest), dev = common development tools, full = every tool. find_tools/call_tool reach the rest in any profile.'),
  /** Local JSONL audit ledger. */
  auditLog: z.boolean().default(true).describe('Write a local audit.jsonl record for every tool call (paths and hosts only; content is hashed). Never uploaded.'),
  /** Secondary agent endpoint must be loopback unless explicitly allowed. */
  allowRemoteSecondaryAgent: z.boolean().default(false).describe('Allow consult_secondary_agent to call a non-loopback endpoint. Off by default so local data cannot be sent to a remote server.'),



  // State Management

  statePersistenceEnabled: z.boolean().default(true),

  // 🔹 SPEC-C (20.09, memory-store incident): default raised 51200 → 262144 (256 KiB) — the old value left ~3.5 KB headroom after a normal session and one more write poisoned the store permanently.
    stateMaxSize: z.number().min(1024).max(1048576).default(262144),



  // i18n Settings

  // 🌐 UNIFIED LANGUAGE v2 (step 5, 27.10): 'auto' = follow the chain — LM Studio host language → OS locale first tag → English.
  // Per-turn prompt texts resolve fresh each turn in promptPreprocessor.resolveTurnLanguage() ('auto' falls through by
  // construction — it is not a shipped locale code); panel labels are baked ONCE per boot from the same chain (src/uiLabelBake.ts).
  language: z.enum(['auto', 'en', 'de', 'es', 'zh-CN', 'zh-TW']).default('auto').describe("'auto' follows the LM Studio host language, then your OS locale, and falls back to English. Pick a concrete language to pin both prompt texts and panel labels."),



  // Notification Settings

  notificationsEnabled: z.boolean().default(false),

  // Temporal Awareness (merged from up_to_date)
  temporalAwareness: z.boolean().default(true).describe('Enable automatic date/time injection into prompts'),
  dateFormatStyle: z.enum(['standard', 'heuteIst']).default('standard').describe('Date format style for temporal awareness'),

  // ── 🧠 CONTEXT GUARD SETTINGS ───────────────────────────────────
  contextGuardEnabled: z.boolean().default(false).describe('Enable ContextGuard token management and history compression — OFF by default for speed; enable if you want auto-compression'),
  contextGuardCompressionPercent: z.number().min(50).max(100).default(90).describe('History compression triggers at this percentage of the effective context window (the active model\'s reported window; built-in 30k fallback when unavailable)'),
  contextGuardAgenticDensity: z.number().min(1).max(20).default(3.6).describe('Chars-per-token density used to estimate token counts from character length for agentic content (prose + tool output mix; live-measured band ~3.2-3.4, see provenance in tokenStatsManager.ts)'),
  // Budget-Guard-Arc (05.11, owner ruling 04.11): deterministic context-limit protection — M1 pre-call cost gate on the
  // read path (advisory_threshold_pct), M2 budget-aware spill (spill_threshold_pct; consistent with safety_margin: limit×(1−margin)=limit×0.92),
  // M3 auto-persist session memory at the 85% edge (autopause_threshold_pct). enabled=false ⇒ byte-identical legacy
  // behavior — rollback without a code revert. Provenance: src/budgetGuard.ts + RESEARCH_budget-guard.md (freigegeben 04.11).
  budgetGuard: z.object({
    enabled: z.boolean().default(true).describe('Master switch for the Budget Guard (M1 pre-call gate, M2 spill cap, M3 auto-persist). Default true since 06.11 (owner order); set false to restore byte-identical legacy behavior.'),
    advisory_threshold_pct: z.number().min(1).max(99).default(80).describe('M1: projected context usage above this % of the limit ⇒ read tools return a self-describing advisory instead of the full payload (owner ruling 04.11).'),
    spill_threshold_pct: z.number().min(1).max(99).default(92).describe('M2: tool results are spilled to disk beyond this % of the limit (budget-relative cap; the stricter of absolute vs budget wins) (owner ruling 04.11).'),
    autopause_threshold_pct: z.number().min(1).max(99).default(85).describe('M3: automatic session-memory persist at this % edge, max once per session, marker auto_saved=true (owner ruling 04.11).'),
    safety_margin_pct: z.number().min(0).max(50).default(8).describe('M2: reserve kept out of the context limit for M2 budget math — limit×(1−margin/100); default 8 ⇒ spill at 92%, consistent with spill_threshold_pct.'),
  }).default({ enabled: true, advisory_threshold_pct: 80, spill_threshold_pct: 92, autopause_threshold_pct: 85, safety_margin_pct: 8 }), // Budget-Guard-Arc (05.11 Triage): object-level .default() — a LEGACY saved config omits the block entirely; child defaults alone do not make an ABSENT key optional (zod required-object ⇒ ConfigSchema.parse({}) ZodError path:['budgetGuard'], broke config.test.ts + ulv2BytePin.test.ts on the 05.11 full run). enabled flipped false→true 06.11 per owner order (default ON; legacy behavior only when explicitly OFF)
  // Budget-Guard-Arc (05.11) flat host-facing keys: getGlobalPluginConfig().get() is typed over FLAT scalar schematics field
  // names only — the nested budgetGuard block above is assembled from these five in toolsProvider.ts (house pattern, cf. L241).
  // No UI label objects are attached: plain literals keep the change out of the UiLabels/locale surface entirely.
  budgetGuardEnabled: z.boolean().default(false), // OFF by default for speed; enable in LM Studio settings if you want context-limit protection
  budgetGuardAdvisoryThresholdPct: z.number().min(1).max(99).default(80),
  budgetGuardSpillThresholdPct: z.number().min(1).max(99).default(92),
  budgetGuardAutopauseThresholdPct: z.number().min(1).max(99).default(85),
  budgetGuardSafetyMarginPct: z.number().min(0).max(50).default(8),
  contextGuardForceSummaryOnCompress: z.boolean().default(false).describe('Forced cross-session continuity save (07.10 arc C): OFF by default — when compression triggers, a structured session summary is generated via the Summary Model and persisted BEFORE history is compressed'),
  contextGuardSmartReading: z.boolean().default(false).describe('Enable keyword-based smart file reading'),
  contextGuardSummaryModel: z.string().default('').describe('LM Studio model name for summarization (leave empty to use current chat model)'),
  contextGuardTerminalFilterEnabled: z.boolean().default(false).describe('Enable terminal output filtering'),
  contextGuardTerminalFilterLength: z.number().min(100).max(20000).default(2000).describe('Max chars before terminal output is filtered'),

  // ── C COMPACTION FAMILY (24.09): pre-summarization pruning of oversized tool payloads ──
  compactionEnabled: z.boolean().default(false).describe('Prune oversized tool payloads BEFORE history summarization; verbatim copies are stored in .ai_toolbox/compaction/ — OFF by default for speed'),
  compactionMaxResultBytes: z.number().min(1024).max(1048576).default(16384).describe('Byte budget per tool-result payload before pre-summarization pruning (default 16 KiB)'),
  contextUsageFooter: z.boolean().default(false).describe('LLM-side limit awareness: surface a compact context-usage footer on tool results once projected chat usage crosses half the window — appended to string results and added as an additive ctx_footer field on plain-object results (format A, near-limit advisory at >=90%)'),

  // ── 🤖 AUTO-TRACKING SETTINGS ────────────────────────────────────
  autoTrackingEnabled: z.boolean().default(false).describe('Automatically tracks decisions, completions, and bug fixes in the background. — OFF by default for speed'),
  autoTrackTokenThreshold: z.number().min(10).max(100).default(75).describe('Trigger session memory save when token usage reaches this percentage (default: 75%)'),
  autoTrackDecisions: z.boolean().default(true).describe('Auto-track decisions and conclusions ("I decided", "conclusion")'),
  autoTrackCompletions: z.boolean().default(true).describe('Auto-track task completions ("successfully completed", "finished")'),
  autoTrackErrors: z.boolean().default(true).describe('Auto-track bug fixes and error resolutions ("fixed the bug")'),
  autoSummaryInterval: z.number().min(10).max(200).default(50).describe('Messages between automatic session summaries'),

});



export type PluginConfig = z.infer<typeof ConfigSchema>;



/**

 * Default configuration object

 */

export const DEFAULT_CONFIG: PluginConfig = {

  fileSystem: true,

  webSearch: true,

  browserAutomation: false,

  gitOperations: false,

  packageManage: false,

  databaseQueries: false,

  documentParsing: true,

  backgroundCommands: false,

  imageProcessing: true,

  httpClient: false,

  textProcessing: true,

  refactorCode: true,

  utility: true,

  uiGeneration: true,

  contextManagement: true,

  vectorRAG: true,

  documentRAG: true,

  retrievalLimit: 5,

  retrievalAffinityThreshold: 0.5,

  executionJavaScript: true,

  executionPython: false,

  executionTerminal: true,

  executionShell: false,

  executionTests: false,

  searchFallbackChain: 'ddg-api',

  maxSearchResults: 10,

  safesearch: '1',

  browserTimeout: 5000,

  headlessMode: false,

  gitAutoCommit: false,

  defaultBranch: 'main',

  pathValidationEnabled: true,

  // Sandbox & safety defaults — see the schema for the full description.
  workspaceRoot: '',
  allowedRoots: '',
  protectedPaths: '',
  confirmDestructive: true,
  toolProfile: 'core',
  auditLog: true,
  allowRemoteSecondaryAgent: false,

  binaryFileDetection: true,

  regexReDoSProtection: true,

  maxRegexLength: 500,

  statePersistenceEnabled: true,

  // 🔹 SPEC-C (20.09): matches the zod default above — 262144 (was 51200). See spec C / memory-store incident.
stateMaxSize: 262144,

  // 🌐 UL-v2 step-5 (27.10): default raised 'en' → 'auto' — follows the host app / OS locale chain; concrete picks persist to .ai_toolbox_state.json (see uiLabelBake.ts)
  language: 'auto',

  notificationsEnabled: false, // OFF by default — no update checks or network calls unless you enable them

  temporalAwareness: true,

  dateFormatStyle: 'standard',

  contextGuardEnabled: false, // OFF by default so the plugin is fast out of the box; enable in LM Studio settings if you want auto-compression

  contextGuardCompressionPercent: 90, // 📊 ContextGuard: compression trigger as % of effective context window (replaces absolute contextGuardTokenLimit, 07.10)
  contextGuardAgenticDensity: 3.6, // 🔢 agentic chars-per-token density (user-editable menu field, 15.10) — default raised 3.4→3.6 on 15.10 owner instruction (ABOVE the live-measured band ~3.2-3.4; not probe-justified); provenance in tokenStatsManager.ts
  budgetGuardEnabled: false,                  // Budget-Guard-Arc (05.11) master switch — OFF by default for speed
  budgetGuard: {                             // nested consumer-facing block (assembled from the flat keys in toolsProvider.ts); both sets are part of PluginConfig
    enabled: false, advisory_threshold_pct: 80, spill_threshold_pct: 92, autopause_threshold_pct: 85, safety_margin_pct: 8,
  },
  budgetGuardAdvisoryThresholdPct: 80,       // M1 pre-call cost gate edge on the read path (owner ruling 04.11)
  budgetGuardSpillThresholdPct: 92,          // M2 budget-aware spill edge — stricter of absolute vs budget wins
  budgetGuardAutopauseThresholdPct: 85,      // M3 auto-persist session-memory edge, max once per session
  budgetGuardSafetyMarginPct: 8,             // M2 reserve ⇒ limit×(1−margin)=limit×0.92 — consistent with spill threshold (default 8 ⇒ budget = limit × 0.92)
  contextGuardForceSummaryOnCompress: false, // 💾 Arc C (07.10): OFF by default — structured summary generation only when compression triggers and this is enabled

  contextGuardSmartReading: false,

  contextGuardSummaryModel: '',

  contextGuardTerminalFilterEnabled: false,

  contextGuardTerminalFilterLength: 2000,

  compactionEnabled: false,   // OFF by default — payload pruning only when explicitly enabled
  compactionMaxResultBytes: 16384,

  // LLM-side limit awareness (02.10; widened 03.10 per option B): context-usage footer — OFF by default for speed
  contextUsageFooter: false,

  autoTrackingEnabled: false, // OFF by default — background decision/completion tracking only when enabled

  autoTrackTokenThreshold: 75,

  autoTrackDecisions: true,

  autoTrackCompletions: true,

  autoTrackErrors: true,

  autoSummaryInterval: 50,

  taskPlanning: false,

  clusterAwareToolOrder: true,

};



/**

 * Check if ANY execution tool is enabled (legacy compatibility)

 */

export function hasAnyExecutionTool(config: PluginConfig): boolean {

  return config.executionJavaScript || config.executionPython || 

         config.executionTerminal || config.executionShell || config.executionTests;

}



// ==================== LM Studio UI Schematics ====================

// These define the toggle switches that appear in LM Studio's settings panel.



/**
 * UNIFIED LANGUAGE v2 (step 5, 27.10): settings-panel schematics builder. When a locale's UiLabels bundle is
 * passed, every panel label (displayName/subtitle/hint + localized select options) comes from it; without one the
 * English literals below are used — byte-identical to the pre-v2 panel text. Field KEYS, types and default values
 * never change between builds: only human-readable strings do. The 'language' row gains the step-5 'auto' option.
 * searchFallbackChain options stay English by design (brand/engine names — see types.ts UiLabels docblock).
 */
export function buildConfigSchematics(ui?: UiLabels) {
  return createConfigSchematics()



  // 🌐 LANGUAGE (top of menu by design)

  .field('language', 'select', {

    displayName: ui?.languageRow.displayName ?? '🌐 Language',

    options: [      { value: 'auto', displayName: ui?.languageRow.options.auto ?? 'Automatic (follows LM Studio)' },
      { value: 'en', displayName: ui?.languageRow.options.en ?? 'English' },
      { value: 'de', displayName: ui?.languageRow.options.de ?? 'Deutsch (German)' },
      { value: 'es', displayName: ui?.languageRow.options.es ?? 'Español' },
      { value: 'zh-CN', displayName: ui?.languageRow.options.zhCN ?? 'Simplified Chinese' },
      { value: 'zh-TW', displayName: ui?.languageRow.options.zhTW ?? 'Traditional Chinese' },
    ],

  }, DEFAULT_CONFIG.language)



  // 🎛️ TOOL CATEGORIES (Hauptschalter) 🎛️

  .field('fileSystem', 'boolean', { displayName: ui?.fileSystem.displayName ?? '📁 File System Tools', hint: ui?.fileSystem.hint ?? 'Enable file read/write/search operations' }, DEFAULT_CONFIG.fileSystem)

  .field('webSearch', 'boolean', { displayName: ui?.webSearch.displayName ?? '🌐 Web & Research Tools', hint: ui?.webSearch.hint ?? 'Enable DuckDuckGo/Wikipedia search' }, DEFAULT_CONFIG.webSearch)

  // 🐙 GIT & GITHUB TOOLS (visuelle Gruppierung) 🐙

    .field('packageManage', 'boolean', { 
    displayName: ui?.packageManage.displayName ?? 'Package Management Tools', 
    subtitle: ui?.packageManage.subtitle ?? 'npm/pip/cargo operations',
    hint: ui?.packageManage.hint ?? 'Enable package manager tools. Disabled by default for security.',
  }, DEFAULT_CONFIG.packageManage)

  .field('gitOperations', 'boolean', { 

    displayName: ui?.gitOperations.displayName ?? '🐙 Git & GitHub Tools', 

    subtitle: ui?.gitOperations.subtitle ?? 'Version Control & API',

    hint: ui?.gitOperations.hint ?? 'Enable git operations and GitHub API access.',

  }, DEFAULT_CONFIG.gitOperations)

  .field('gitAutoCommit', 'boolean', { 

    displayName: ui?.gitAutoCommit.displayName ?? '💾 Git Auto-Commit', 

    subtitle: ui?.gitAutoCommit.subtitle ?? '⚙️ Part of Git & GitHub Tools',

    hint: ui?.gitAutoCommit.hint ?? 'Automatically commit changes after operations',

  }, DEFAULT_CONFIG.gitAutoCommit)

  .field('defaultBranch', 'string', { 

    displayName: ui?.defaultBranch.displayName ?? '🌿 Default Branch', 

    placeholder: 'main',

    subtitle: ui?.defaultBranch.subtitle ?? '⚙️ Part of Git & GitHub Tools',

    hint: ui?.defaultBranch.hint ?? 'Branch name for new repositories and git operations',

  }, DEFAULT_CONFIG.defaultBranch)



  .field('databaseQueries', 'boolean', { displayName: ui?.databaseQueries.displayName ?? '🗄️ Database Queries', hint: ui?.databaseQueries.hint ?? 'Enable read-only SQLite queries' }, DEFAULT_CONFIG.databaseQueries)

  .field('documentParsing', 'boolean', { displayName: ui?.documentParsing.displayName ?? '📄 Document Parsing', hint: ui?.documentParsing.hint ?? 'Enable PDF/DOCX document reading' }, DEFAULT_CONFIG.documentParsing)

  .field('backgroundCommands', 'boolean', { displayName: ui?.backgroundCommands.displayName ?? '⏳ Background Commands', hint: ui?.backgroundCommands.hint ?? 'Enable long-running process tracking' }, DEFAULT_CONFIG.backgroundCommands)



  // 🆕‍❀ NEW TOOL CATEGORIES 🆕‍❀

  .field('imageProcessing', 'boolean', { 

    displayName: ui?.imageProcessing.displayName ?? '🖼️ Image Processing Tools', 

    subtitle: ui?.imageProcessing.subtitle ?? 'OCR, Screenshots & Comparison',

    hint: ui?.imageProcessing.hint ?? 'Enable image OCR (Tesseract.js), screenshot capture, and image comparison tools.',

  }, DEFAULT_CONFIG.imageProcessing)

  

  .field('httpClient', 'boolean', { 

    displayName: ui?.httpClient.displayName ?? '🔌 HTTP Client Tools', 

    subtitle: ui?.httpClient.subtitle ?? 'Generic REST API Client',

    hint: ui?.httpClient.hint ?? 'Enable generic HTTP client for making requests to any REST API (GET, POST, PUT, DELETE).',

  }, DEFAULT_CONFIG.httpClient)

  

  .field('vectorRAG', 'boolean', { 

    displayName: ui?.vectorRag.displayName ?? '📊 Vector RAG / Semantic Search', 

    subtitle: ui?.vectorRag.subtitle ?? 'Semantic Document Search',

    hint: ui?.vectorRag.hint ?? 'Enable semantic search with vector embeddings for intelligent document retrieval.',

  }, DEFAULT_CONFIG.vectorRAG)
  .field('uiGeneration', 'boolean', { 
    displayName: ui?.uiGeneration.displayName ?? '🎨 Interactive UI Generation Tools', 
    subtitle: ui?.uiGeneration.subtitle ?? 'Generate and render interactive UI components',
    hint: ui?.uiGeneration.hint ?? 'Enable tools for generating HTML/CSS/JS components (buttons, forms, charts, dashboards) and rendering them in the browser.',
  }, DEFAULT_CONFIG.uiGeneration)
  .field('contextManagement', 'boolean', { 
    displayName: ui?.contextManagement.displayName ?? '🧠 Auto-Context Management Tools', 
    subtitle: ui?.contextManagement.subtitle ?? 'Automatic session tracking and memory management',
    hint: ui?.contextManagement.hint ?? 'Enable tools for automatically saving important decisions, patterns, and configurations to persistent memory.',
  }, DEFAULT_CONFIG.contextManagement)



  // 📚 DOCUMENT RAG / CHAT WITH FILES 📚



  // 📚 DOCUMENT RAG / CHAT WITH FILES 📚

  .field('documentRAG', 'boolean', { 
    displayName: ui?.documentRAG.displayName ?? '📚 Document RAG / Chat with Files', 
    subtitle: ui?.documentRAG.subtitle ?? 'Enable file indexing and semantic search for chat',
    hint: ui?.documentRAG.hint ?? 'Attach documents to your chat messages. The plugin will automatically retrieve relevant content from attached files using semantic search.',
  }, DEFAULT_CONFIG.documentRAG)


  .field('textProcessing', 'boolean', { 
    displayName: ui?.textProcessing.displayName ?? '📝 Text Processing Tools (sed/awk equivalents)', 
    subtitle: ui?.textProcessing.subtitle ?? 'Regex-based text transformations and field extraction',
    hint: ui?.textProcessing.hint ?? 'Enable tools for bulk text replacement, pattern matching, and structured data extraction without shell dependencies.',
  }, DEFAULT_CONFIG.textProcessing)

  .field('refactorCode', 'boolean', { 
    displayName: ui?.refactorCode.displayName ?? '🔧 AST Code Refactoring Tools', 
    subtitle: ui?.refactorCode.subtitle ?? 'Rename, move, extract functions & clean unused imports',
    hint: ui?.refactorCode.hint ?? 'Enable AST-based code refactoring tools (rename_identifier, move_function, extract_function, unused_import_cleanup).',
  }, DEFAULT_CONFIG.refactorCode)

  .field('utility', 'boolean', {
    displayName: ui?.utility.displayName ?? '🛠️ Utility & Maintenance Tools',
    subtitle: ui?.utility.subtitle ?? 'Backup, chart generation, markdown preview, line operations',
    hint: ui?.utility.hint ?? 'Enable utility tools (create_backup, list_backups, restore_backup, delete_backup, cleanup_backups, generate_chart, markdown_preview).',
    }, DEFAULT_CONFIG.utility)


  // ── 📋 TASK PLANNING TOOLS ───────────────────────────────────────

  .field('taskPlanning', 'boolean', {

    displayName: ui?.taskPlanning.displayName ?? '📋 Task Planning Tools',

    subtitle: ui?.taskPlanning.subtitle ?? 'Structured multi-step workflow tools',

    hint: ui?.taskPlanning.hint ?? 'Enable create_plan, update_plan_step, and get_plan tools for structured task execution.',

  }, DEFAULT_CONFIG.taskPlanning)

  // ── 🧭 CLUSTER-AWARE TOOL ORDERING (18.09) ───────────────────────

  .field('clusterAwareToolOrder', 'boolean', {

    displayName: ui?.clusterAwareToolOrder.displayName ?? '🧭 Cluster-Aware Tool Ordering',

    subtitle: ui?.clusterAwareToolOrder.subtitle ?? 'Sort exposed tools by priority tier + module centrality instead of alphabetically.',

    hint: ui?.clusterAwareToolOrder.hint ?? 'Uses the static ARCHITECTURE.md dependency graph (no fs I/O). Disable to restore legacy alphabetical order.',

  }, DEFAULT_CONFIG.clusterAwareToolOrder)




  

  .field('retrievalLimit', 'numeric', { 

    displayName: ui?.retrievalLimit.displayName ?? '🔢 Retrieval Limit', 

    subtitle: ui?.retrievalLimit.subtitle ?? 'Max chunks to return per query',

    min: 1, max: 20, int: true,

    hint: ui?.retrievalLimit.hint ?? 'Maximum number of relevant document chunks to retrieve for each query.',

  }, DEFAULT_CONFIG.retrievalLimit)

  

  .field('retrievalAffinityThreshold', 'numeric', { 

    displayName: ui?.retrievalAffinityThreshold.displayName ?? '🎯 Retrieval Affinity Threshold', 

    subtitle: ui?.retrievalAffinityThreshold.subtitle ?? 'Minimum relevance score (0-1)',

    min: 0.0, max: 1.0, step: 0.01,

    hint: ui?.retrievalAffinityThreshold.hint ?? 'Chunks below this similarity score will be filtered out. Lower = more results but potentially less relevant.',

  }, DEFAULT_CONFIG.retrievalAffinityThreshold)

  // ⚡ EXECUTION TOOLS (Gefährlich!) ⚡

  .field('executionJavaScript', 'boolean', {

    displayName: ui?.executionJavaScript.displayName ?? '⚡ Allow JavaScript Execution',

    subtitle: ui?.executionJavaScript.subtitle ?? "Enables the 'run_javascript' tool",

    hint: ui?.executionJavaScript.hint ?? 'WARNING: code runs on your machine.',

  }, DEFAULT_CONFIG.executionJavaScript)

  .field('executionPython', 'boolean', {

    displayName: ui?.executionPython.displayName ?? '🐍 Allow Python Execution',

    subtitle: ui?.executionPython.subtitle ?? "Enables the 'run_python' tool",

    hint: ui?.executionPython.hint ?? 'WARNING: code runs on your machine.',

  }, DEFAULT_CONFIG.executionPython)

  .field('executionTerminal', 'boolean', {

    displayName: ui?.executionTerminal.displayName ?? '💻 Allow Terminal Execution',

    subtitle: ui?.executionTerminal.subtitle ?? "Enables the 'run_in_terminal' tool",

    hint: ui?.executionTerminal.hint ?? 'Opens real terminal windows.',

  }, DEFAULT_CONFIG.executionTerminal)

  .field('executionShell', 'boolean', {

    displayName: ui?.executionShell.displayName ?? '🔧 Allow Shell Command Execution',

    subtitle: ui?.executionShell.subtitle ?? "Enables the 'execute_command' tool",

    hint: ui?.executionShell.hint ?? 'WARNING: commands run on your machine.',

  }, DEFAULT_CONFIG.executionShell)


  .field('executionTests', 'boolean', {
    displayName: ui?.executionTests.displayName ?? '🧪 Allow Test Execution',
    subtitle: ui?.executionTests.subtitle ?? "Enables the 'run_tests' tool",
    hint: ui?.executionTests.hint ?? 'WARNING: runs npm jest / pytest / go test — can install packages and execute code.',
  }, DEFAULT_CONFIG.executionTests)




  // 🔍 SEARCH SETTINGS 🔍

  .field('searchFallbackChain', 'select', {

    displayName: ui?.searchFallbackChain.displayName ?? '🔍 Search Fallback Chain',

    hint: ui?.searchFallbackChain.hint ?? 'Primary search engine. Auto-falls back to others if unavailable.',

    options: [

      { value: 'ddg-api', displayName: 'DuckDuckGo API' },

      { value: 'ddg-fetch', displayName: 'DuckDuckGo Fetch' },

      { value: 'google', displayName: 'Google' },

      { value: 'bing', displayName: 'Bing' },

    ],

  }, DEFAULT_CONFIG.searchFallbackChain)

  .field('maxSearchResults', 'numeric', { min: 1, max: 50, int: true }, DEFAULT_CONFIG.maxSearchResults)

  .field('safesearch', 'select', {

    displayName: ui?.safesearch.displayName ?? '🛡️ Safe Search',

    options: [      { value: '0', displayName: ui?.safesearch.options.off ?? 'Off' },
      { value: '1', displayName: ui?.safesearch.options.moderate ?? 'Moderate' },
      { value: '2', displayName: ui?.safesearch.options.strict ?? 'Strict' },
    ],

  }, DEFAULT_CONFIG.safesearch)



  // 🖥️ BROWSER AUTOMATION TOOLS 🖥️

  .field('browserAutomation', 'boolean', { 

    displayName: ui?.browserAutomation.displayName ?? '🖥️ Browser Automation Tools', 

    subtitle: ui?.browserAutomation.subtitle ?? 'Headless browser control & automation',

    hint: ui?.browserAutomation.hint ?? 'Enable Puppeteer-based headless browser automation for web scraping, testing, and UI interaction.',

  }, DEFAULT_CONFIG.browserAutomation)

  

  .field('browserTimeout', 'numeric', { 

    displayName: ui?.browserTimeout.displayName ?? '⏱️ Browser Timeout', 

    subtitle: ui?.browserTimeout.subtitle ?? '⚙️ Part of Browser Automation Tools',

    min: 1000, max: 30000, int: true,

    hint: ui?.browserTimeout.hint ?? 'Maximum time (ms) to wait for browser operations before timing out.',

  }, DEFAULT_CONFIG.browserTimeout)

  

  .field('headlessMode', 'boolean', { 

    displayName: ui?.headlessMode.displayName ?? '👻 Headless Mode', 

    subtitle: ui?.headlessMode.subtitle ?? '⚙️ Part of Browser Automation Tools',

    hint: ui?.headlessMode.hint ?? 'Run browser without GUI (recommended for automation).',

  }, DEFAULT_CONFIG.headlessMode)



  // 🔒 SECURITY SETTINGS 🔒

  .field('pathValidationEnabled', 'boolean', { displayName: ui?.pathValidationEnabled.displayName ?? '🔒 Path Validation', hint: ui?.pathValidationEnabled.hint ?? 'Prevent directory traversal attacks' }, DEFAULT_CONFIG.pathValidationEnabled)

  // ── Sandbox & safety ─────────────────────────────────────────────
  .field('workspaceRoot', 'string', { displayName: '📁 Workspace Root', hint: 'Only tree the model may read/write. Empty = ~/AI-Workspace. The sandbox launcher binds this directory.' }, DEFAULT_CONFIG.workspaceRoot)
  .field('allowedRoots', 'string', { displayName: '📂 Attached Roots', hint: 'Extra allowed roots, one per line. They must also be bound by the launcher.' }, DEFAULT_CONFIG.allowedRoots)
  .field('protectedPaths', 'string', { displayName: '🔐 Protected Patterns', hint: 'Extra protected patterns, one per line (.ssh, .env, *.pem, …). Defaults already deny secrets and keys.' }, DEFAULT_CONFIG.protectedPaths)
  .field('confirmDestructive', 'boolean', { displayName: '🗑️ Confirm Destructive Ops', hint: 'Require confirm:true. Deletions move to .trash, never rm -rf.' }, DEFAULT_CONFIG.confirmDestructive)
  .field('toolProfile', 'select', {
    displayName: '🧰 Tool Profile',
    options: [
      { value: 'core', displayName: 'Core — smallest context' },
      { value: 'dev', displayName: 'Development — recommended' },
      { value: 'full', displayName: 'Full — every tool' },
    ],
    hint: 'Controls how many tool schemas are sent. find_tools/call_tool reach hidden tools in every profile.',
  }, DEFAULT_CONFIG.toolProfile)
  .field('auditLog', 'boolean', { displayName: '📝 Audit Log', hint: 'Local JSONL record of every tool call (paths/hosts only, content hashed). Never uploaded.' }, DEFAULT_CONFIG.auditLog)
  .field('allowRemoteSecondaryAgent', 'boolean', { displayName: '🌐 Remote Secondary Agent', hint: 'Allow consult_secondary_agent to use a non-loopback endpoint. Off keeps local data on this machine.' }, DEFAULT_CONFIG.allowRemoteSecondaryAgent)

  .field('binaryFileDetection', 'boolean', { displayName: ui?.binaryFileDetection.displayName ?? '📁 Binary File Detection', hint: ui?.binaryFileDetection.hint ?? 'Detect binary files via null byte check' }, DEFAULT_CONFIG.binaryFileDetection)

  .field('regexReDoSProtection', 'boolean', { displayName: ui?.regexReDoSProtection.displayName ?? '🛡️ ReDoS Protection', hint: ui?.regexReDoSProtection.hint ?? 'Protect against regex denial-of-service' }, DEFAULT_CONFIG.regexReDoSProtection)

  .field('maxRegexLength', 'numeric', { min: 1, max: 1000, int: true }, DEFAULT_CONFIG.maxRegexLength)



  // 💽 STATE MANAGEMENT 💽

  .field('statePersistenceEnabled', 'boolean', { displayName: ui?.statePersistenceEnabled.displayName ?? '💽 State Persistence', hint: ui?.statePersistenceEnabled.hint ?? 'Persist tool execution state between sessions' }, DEFAULT_CONFIG.statePersistenceEnabled)

  .field('stateMaxSize', 'numeric', { min: 1024, max: 1048576, int: true }, DEFAULT_CONFIG.stateMaxSize)



  .field('notificationsEnabled', 'boolean', { displayName: ui?.notificationsEnabled.displayName ?? '🔔 Desktop Notifications', hint: ui?.notificationsEnabled.hint ?? 'Show system notifications' }, DEFAULT_CONFIG.notificationsEnabled)

  // ⏰ TEMPORAL AWARENESS (from up_to_date)
  .field('temporalAwareness', 'boolean', {
    displayName: ui?.temporalAwareness.displayName ?? '⏰ Temporal Awareness',
    subtitle: ui?.temporalAwareness.subtitle ?? 'Injects current date/time into every message',
    hint: ui?.temporalAwareness.hint ?? 'Enables the AI to know the current time.',
  }, DEFAULT_CONFIG.temporalAwareness)
  .field('dateFormatStyle', 'select', {
    displayName: ui?.dateFormatStyle.displayName ?? '📅 Date Format Style',
    options: [      { value: 'standard', displayName: ui?.dateFormatStyle.options.standard ?? 'Standard ([Zeit: ...])' },
      { value: 'heuteIst', displayName: ui?.dateFormatStyle.options.heuteIst ?? 'HEUTE IST Mode (Prominent)' },
    ],
  }, DEFAULT_CONFIG.dateFormatStyle)


  // ── 🧠 CONTEXT GUARD SETTINGS ───────────────────────────────────
  .field('contextGuardEnabled', 'boolean', {
    displayName: ui?.contextGuardEnabled.displayName ?? '🧠 ContextGuard Token Management',
    subtitle: ui?.contextGuardEnabled.subtitle ?? 'Automatic history compression & smart reading',
    hint: ui?.contextGuardEnabled.hint ?? 'Automatically compresses chat history when token limit is reached. Enables smart file reading and terminal output filtering.',
  }, DEFAULT_CONFIG.contextGuardEnabled)

  .field('contextGuardCompressionPercent', 'numeric', {
    displayName: ui?.contextGuardCompressionPercent.displayName ?? '📊 Compression Trigger (% of Context Window)',
    subtitle: ui?.contextGuardCompressionPercent.subtitle ?? '⚙️ ContextGuard Setting',
    min: 50, max: 100, int: true,
    hint: ui?.contextGuardCompressionPercent.hint ?? 'History compression triggers when context usage reaches this percentage of the active model\'s context window. If LM Studio reports the model\'s real window it is used; otherwise a built-in 30k fallback applies.',
  }, DEFAULT_CONFIG.contextGuardCompressionPercent)

  // 🔢 Agentic chars-per-token density (15.10 owner request "make it user editable"): reseeded per turn into the
  // tokenStatsManager live state by promptPreprocessor.preprocess(); changing it here NEVER requires a test edit.
  .field('contextGuardAgenticDensity', 'numeric', {
    displayName: ui?.contextGuardAgenticDensity.displayName ?? '🔢 Agentic Chars-per-Token Density',
    subtitle: ui?.contextGuardAgenticDensity.subtitle ?? '⚙️ ContextGuard Setting',
    min: 1, max: 20, step: 0.1,
    hint: ui?.contextGuardAgenticDensity.hint ?? 'Chars per token used to estimate tokens from character length (agentic mix of prose + tool output; live-measured band ~3.2-3.4 — default 3.6 is owner-set above that band). Higher = denser content = fewer estimated tokens; lower estimates more and triggers compaction earlier.',
  }, DEFAULT_CONFIG.contextGuardAgenticDensity)

  // 💾 Arc C (07.10): forced structured session-memory save at the compression trigger — generated + persisted BEFORE history destruction (see persistGeneratedSessionSummary); non-fatal by design, the telemetry checkpoint stays as fallback.
  .field('contextGuardForceSummaryOnCompress', 'boolean', {
    displayName: ui?.contextGuardForceSummaryOnCompress.displayName ?? '💾 Force Session-Memory Save Before Compression',
    subtitle: ui?.contextGuardForceSummaryOnCompress.subtitle ?? '⚙️ ContextGuard Setting',
    hint: ui?.contextGuardForceSummaryOnCompress.hint ?? "When context reaches your Compression Trigger, a structured session summary (task description, accomplishments, pending tasks) is generated with the Summary Model and persisted BEFORE history is compressed. Non-fatal: on any failure the previous telemetry checkpoint still runs.",
  }, DEFAULT_CONFIG.contextGuardForceSummaryOnCompress)

  .field('contextGuardSmartReading', 'boolean', {
    displayName: ui?.contextGuardSmartReading.displayName ?? '🔍 Smart File Reading',
    subtitle: ui?.contextGuardSmartReading.subtitle ?? '⚙️ ContextGuard Setting',
    hint: ui?.contextGuardSmartReading.hint ?? 'Extracts keywords from user queries to read only relevant portions of files. Saves tokens and speeds up responses.',
  }, DEFAULT_CONFIG.contextGuardSmartReading)

  .field('contextGuardSummaryModel', 'string', {
    displayName: ui?.contextGuardSummaryModel.displayName ?? '🤖 Summary Model Name',
    subtitle: ui?.contextGuardSummaryModel.subtitle ?? '⚙️ ContextGuard Setting',
    placeholder: '(leave empty for current chat model)',
    hint: ui?.contextGuardSummaryModel.hint ?? 'LM Studio model name used for history summarization. Leave empty to use your current chat model.',
  }, DEFAULT_CONFIG.contextGuardSummaryModel)

  .field('contextGuardTerminalFilterEnabled', 'boolean', {
    displayName: ui?.contextGuardTerminalFilterEnabled.displayName ?? '📌 Terminal Output Filtering',
    subtitle: ui?.contextGuardTerminalFilterEnabled.subtitle ?? '⚙️ ContextGuard Setting',
    hint: ui?.contextGuardTerminalFilterEnabled.hint ?? 'Automatically truncates long terminal outputs to save tokens.',
  }, DEFAULT_CONFIG.contextGuardTerminalFilterEnabled)

  .field('contextGuardTerminalFilterLength', 'numeric', {
    displayName: ui?.contextGuardTerminalFilterLength.displayName ?? '📏 Max Terminal Output Length',
    subtitle: ui?.contextGuardTerminalFilterLength.subtitle ?? '⚙️ ContextGuard Setting',
    min: 100, max: 20000, int: true,
    hint: ui?.contextGuardTerminalFilterLength.hint ?? 'Maximum characters before terminal output is truncated and summarized.',
  }, DEFAULT_CONFIG.contextGuardTerminalFilterLength)

  // ── C COMPACTION FAMILY (24.09): pre-summarization pruning of oversized tool payloads ──
  .field('compactionEnabled', 'boolean', {
    displayName: ui?.compactionEnabled.displayName ?? '✂️ Compaction Pre-Summarization Pruning',
    subtitle: ui?.compactionEnabled.subtitle ?? '⚙️ C Compaction Family',
    hint: ui?.compactionEnabled.hint ?? 'Before history is summarized, tool payloads above the byte budget are replaced by a head/tail preview plus an opaque locator; the full result stays stored verbatim in .ai_toolbox/compaction/.',
  }, DEFAULT_CONFIG.compactionEnabled)

  .field('compactionMaxResultBytes', 'numeric', {
    displayName: ui?.compactionMaxResultBytes.displayName ?? '📏 Max Tool Result Before Pruning (bytes)',
    subtitle: ui?.compactionMaxResultBytes.subtitle ?? '⚙️ C Compaction Family',
    min: 1024, max: 1048576, int: true,
    hint: ui?.compactionMaxResultBytes.hint ?? 'Byte budget per tool-result payload in chat history. Results above this are pruned to preview + locator before summarization (verbatim copy stored on disk).',
  }, DEFAULT_CONFIG.compactionMaxResultBytes)

  // ── LLM-SIDE LIMIT AWARENESS (02.10; widened 03.10 per option B): context-usage footer on ALL tool results ──
  .field('contextUsageFooter', 'boolean', {
    displayName: ui?.contextUsageFooter.displayName ?? '📊 Context Usage Footer in Tool Results',
    subtitle: ui?.contextUsageFooter.subtitle ?? '⚙️ LLM-side Limit Awareness',
    hint: ui?.contextUsageFooter.hint ?? "Once projected context usage crosses half of the model's window, every tool result gains a short footer like [ctx ~48.3k/64k = 76%] — appended to string results and added as an additive ctx_footer field on plain-object results (every registered tool returns one) — so the model always sees current token usage. At >=90% a near-limit advisory is added.",
  }, DEFAULT_CONFIG.contextUsageFooter)

  // ── 🤖 AUTO-TRACKING SETTINGS ───────────────────────────────────
  .field('autoTrackingEnabled', 'boolean', {
    displayName: ui?.autoTrackingEnabled.displayName ?? '🤖 Auto-Tracking Enabled',
    subtitle: ui?.autoTrackingEnabled.subtitle ?? 'Automatically remember important events',
    hint: ui?.autoTrackingEnabled.hint ?? 'Silently tracks decisions, completions, and bug fixes in the background. Enabled by default.',
  }, DEFAULT_CONFIG.autoTrackingEnabled)

  .field('autoTrackTokenThreshold', 'numeric', {
    displayName: ui?.autoTrackTokenThreshold.displayName ?? 'Auto-Track Token Threshold',
    subtitle: ui?.autoTrackTokenThreshold.subtitle ?? 'Auto-Tracking Setting',
    min: 10, max: 100, int: true,
    hint: ui?.autoTrackTokenThreshold.hint ?? 'Trigger session memory save when token usage reaches this percentage (default: 75%). Helps prevent context overflow.',
  }, DEFAULT_CONFIG.autoTrackTokenThreshold)

  .field('autoTrackDecisions', 'boolean', {
    displayName: ui?.autoTrackDecisions.displayName ?? '📌 Track Decisions Automatically',
    subtitle: ui?.autoTrackDecisions.subtitle ?? '⚙️ Auto-Tracking Setting',
    hint: ui?.autoTrackDecisions.hint ?? 'Detects phrases like "I decided", "conclusion", "going with".',
  }, DEFAULT_CONFIG.autoTrackDecisions)

  .field('autoTrackCompletions', 'boolean', {
    displayName: ui?.autoTrackCompletions.displayName ?? '✅ Track Completions Automatically',
    subtitle: ui?.autoTrackCompletions.subtitle ?? '⚙️ Auto-Tracking Setting',
    hint: ui?.autoTrackCompletions.hint ?? 'Detects phrases like "successfully completed", "finished implementing".',
  }, DEFAULT_CONFIG.autoTrackCompletions)

  .field('autoTrackErrors', 'boolean', {
    displayName: ui?.autoTrackErrors.displayName ?? '🐛 Track Bug Fixes Automatically',
    subtitle: ui?.autoTrackErrors.subtitle ?? '⚙️ Auto-Tracking Setting',
    hint: ui?.autoTrackErrors.hint ?? 'Detects phrases like "fixed the bug", "resolved the issue".',
  }, DEFAULT_CONFIG.autoTrackErrors)

  .field('autoSummaryInterval', 'numeric', {
    displayName: ui?.autoSummaryInterval.displayName ?? '📊 Session Summary Interval',
    subtitle: ui?.autoSummaryInterval.subtitle ?? '⚙️ Auto-Tracking Setting',
    min: 10, max: 200, int: true,
    hint: ui?.autoSummaryInterval.hint ?? 'Number of messages between automatic session summaries. Higher = less frequent.',
  }, DEFAULT_CONFIG.autoSummaryInterval)
    // Budget-Guard-Arc (05.11): flat host-facing keys — getGlobalPluginConfig().get() is typed over these field names;
    // toolsProvider.ts assembles the nested budgetGuard block from them. i18n wired 06.11 per owner rule „alle Tool-Beschreibungen
    // IMMER übersetzt“: ui?.… ?? EN-literal (supersedes the original arc's deliberate 'no UiLabels/locale surface' decision).
    .field('budgetGuardEnabled', 'boolean', { displayName: ui?.budgetGuardEnabled.displayName ?? '🛡️ Budget Guard (context-limit protection)', hint: ui?.budgetGuardEnabled.hint ?? 'Master switch for the deterministic context budget guard — M1 pre-call read gate, M2 budget-aware spill cap, M3 auto-persist at 85% edge. ON by default (06.11); turn OFF to restore byte-identical legacy behavior.' }, DEFAULT_CONFIG.budgetGuardEnabled)
    .field('budgetGuardAdvisoryThresholdPct', 'numeric', { displayName: ui?.budgetGuardAdvisoryThresholdPct.displayName ?? '🔢 Budget Guard Advisory Threshold (%)', subtitle: ui?.budgetGuardAdvisoryThresholdPct.subtitle ?? '⚙️ Budget Guard Setting', hint: ui?.budgetGuardAdvisoryThresholdPct.hint ?? 'M1 pre-call read gate: above this % of the context limit, read tools return a self-describing budget advisory instead of the full payload.', min: 1, max: 99, int: true }, DEFAULT_CONFIG.budgetGuardAdvisoryThresholdPct)
    .field('budgetGuardSpillThresholdPct', 'numeric', { displayName: ui?.budgetGuardSpillThresholdPct.displayName ?? '✂️ Budget Guard Spill Threshold (%)', subtitle: ui?.budgetGuardSpillThresholdPct.subtitle ?? '⚙️ Budget Guard Setting', hint: ui?.budgetGuardSpillThresholdPct.hint ?? 'M2 spill cap: tool results are spilled to disk beyond this % of the limit (the stricter of absolute vs budget-relative bound wins).', min: 1, max: 99, int: true }, DEFAULT_CONFIG.budgetGuardSpillThresholdPct)
    .field('budgetGuardAutopauseThresholdPct', 'numeric', { displayName: ui?.budgetGuardAutopauseThresholdPct.displayName ?? '💾 Budget Guard Auto-Persist Edge (%)', subtitle: ui?.budgetGuardAutopauseThresholdPct.subtitle ?? '⚙️ Budget Guard Setting', hint: ui?.budgetGuardAutopauseThresholdPct.hint ?? 'M3: automatic session-memory persist at this % edge, max once per session.', min: 1, max: 99, int: true }, DEFAULT_CONFIG.budgetGuardAutopauseThresholdPct)
    .field('budgetGuardSafetyMarginPct', 'numeric', { displayName: ui?.budgetGuardSafetyMarginPct.displayName ?? '🧮 Budget Guard Safety Margin (%)', subtitle: ui?.budgetGuardSafetyMarginPct.subtitle ?? '⚙️ Budget Guard Setting', hint: ui?.budgetGuardSafetyMarginPct.hint ?? 'Reserve kept out of the context limit for M2 budget math — limit × (1 − margin/100); default 8 ⇒ spill at 92 %.', min: 0, max: 50, int: true }, DEFAULT_CONFIG.budgetGuardSafetyMarginPct)


  // ── 🛠️ GRAMMAR PARSER LIMITS (P0 Fix) ──────────────────────────────

  .build();
}


// ==================== Utility Functions ====================

/**
 * Validates a config object against the schema.
 * Returns the validated config if valid, throws on invalid input.
 */
export function validateConfig(config: Partial<PluginConfig>): PluginConfig {
  const result = ConfigSchema.safeParse(config);
  if (!result.success) {
    throw new Error(
      `Invalid configuration:\n${result.error.errors.map((e) => `  - ${e.path.join('.')}: ${e.message}`).join('\n')}`
    );
  }
  return result.data;
}

/**
 * Checks if a specific tool category is enabled in the config.
 * @param config - The plugin configuration object
 * @param category - The tool category to check (must be a key of PluginConfig)
 * @returns true if the category is enabled, false otherwise
 */
export function isToolEnabled(config: PluginConfig, category: keyof PluginConfig): boolean {
  const value = config[category];
  return typeof value === 'boolean' && value === true;
}

/** Module-level English build — consumed by promptPreprocessor.ts and the tests. Keys/types/defaults are identical across all locale builds; only label strings differ (see buildConfigSchematics above). */
export const configSchematics = buildConfigSchematics(); // EN literals (byte-identical to the pre-v2 panel text except the new auto option + default)