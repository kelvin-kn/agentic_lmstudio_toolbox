/**
 * AI Toolbox Plugin - Entry Point
 * Main function exported for LM Studio plugin system
 */

import { type PluginContext } from '@lmstudio/sdk';
import { toolsProvider } from './toolsProvider';
import { buildConfigSchematics, configSchematics } from './config';
// UNIFIED LANGUAGE v2 step 5 (27.10): boot-time UI-label bake — panel labels follow the resolved language chain
// (persisted concrete pick → LM Studio host preference → OS locale first tag → English) instead of EN literals only.
import { getUiLabels, readPersistedUiLanguageCode, resolvePanelUiLanguage } from './uiLabelBake'; // persistConcretePick lives in promptPreprocessor (per-turn sync — the only layer with config access)
import { preprocess, setContextGuard, getContextGetter } from './promptPreprocessor';
import { ContextGuard } from './contextGuard';
import { TokenStatsManager } from './tokenStatsManager';
import { cleanupBrowserSession } from './tools/browserAutomationTools';
import { autoTracker } from './autoTracker';
import { restoreLastActiveProjectCwd } from './workingDir.js';

// Export for external use (e.g., in generators or other plugins)
export { TokenStatsManager };

// ✅ FIX: Use structured logging instead of console.log
const logger = {
  info: (msg: string) => typeof process.stdout.write === 'function' && process.stdout.write(`[AI Toolbox] ${msg}\n`),
  warn: (msg: string) => typeof process.stderr.write === 'function' && process.stderr.write(`[AI Toolbox WARN] ${msg}\n`),
  error: (msg: string) => typeof process.stderr.write === 'function' && process.stderr.write(`[AI Toolbox ERROR] ${msg}\n`),
};

/**
 * Main plugin entry point - called by LM Studio
 */
export function main(context: PluginContext) {
  logger.info('Initializing...');
  
  // ⚠️ NO AUTO-REGISTRATION ON STARTUP — projects must be registered explicitly via the manage_projects tool (action='register')
  // This prevents silent registration of wrong/stale paths without user confirmation.

  // Restore last-active project CWD if persisted state is missing/invalid (e.g., after a plugin reinstall).
  // NOT auto-registration — only re-applies projects already known from the registry/session index.
  try {
    const restore = restoreLastActiveProjectCwd();
    if (restore.restored) logger.info(`Restored last-active project CWD: ${restore.project}`);
  } catch (e) {
    logger.warn(`CWD restore failed (non-fatal): ${e instanceof Error ? e.message : String(e)}`);
  }

  // UNIFIED LANGUAGE v2 step 5 (27.10): bake the panel labels from the resolved language chain BEFORE registering
  // the config schematics — persisted concrete pick → LM Studio host preference → OS locale first tag → English
  // ('auto' falls through by construction and can never reach a bundle). EN byte-safety: en resolution renders the
  // pre-v2 literals plus the new 'auto' option only. The panel is registered ONCE at boot, so a concrete pick chosen
  // mid-session takes effect on reload (the per-turn state-file sync in promptPreprocessor keeps that pick durable);
  // prompt texts follow configuration immediately via step 4's per-turn wiring — by design.
  try {
    // Option A (02.11): global scope — settings register app-wide so toggles persist across chats and app restarts.
    const bakedLang = resolvePanelUiLanguage(readPersistedUiLanguageCode());
    context.withGlobalConfigSchematics(buildConfigSchematics(getUiLabels(bakedLang)));
    logger.info(`[UL-v2] Panel UI labels baked for '${bakedLang}' (chain: persisted pick → host locale → OS first tag → en)`);
  } catch (e) {
    // i18n must never block plugin boot — fall back to the pre-v2 EN-literal schematics.
    logger.warn(`[UL-v2] UI-label bake failed (falling back to EN literals): ${e instanceof Error ? e.message : String(e)}`);
    context.withGlobalConfigSchematics(configSchematics); // Option A (02.11): global scope — fallback keeps one registration mode with the primary path above
  }
  
  // Initialize ContextGuard with default settings
  const contextGuard = new ContextGuard({
    tokenLimit: 30000,           // 📊 Fallback effective window (07.10) — used ONLY when the active model does not report its
                                 //   context window; dynamically overridden by SDK model info at runtime. Was 262144 while the menu
                                 //   carried an absolute limit re-seeded each turn; with the percent-only setting this constant IS
                                 //   the unreporting-model default (preserves the former 30k/27k trigger at defaults).
    compressionPercent: 90,      // Compression trigger as % of tokenLimit — mirrors DEFAULT_CONFIG.contextGuardCompressionPercent
    smartReading: true,          // Enables keyword-based file reading
    summaryModel: '',            // Empty = use current chat model for summarization
    terminalFilterEnabled: true, // Truncates long terminal outputs
    terminalFilterLength: 2000,  // Max chars before truncation
  });
  
  // 🔹 Coordinate ContextGuard + AutoTracker: when compression happens, reset AutoTracker state
  contextGuard.onCompression = () => {
    autoTracker.onContextCompressed();
  };

  // Connect ContextGuard to the prompt preprocessor
  setContextGuard(contextGuard);

  // ARC-C full-summary DI (owner request 05.12): one-way getter so autoSaveSessionMemory() can persist a live model-generated
  // session summary on checkpoint triggers — mirrors the setContextGuard convention above; NO import-cycle edge introduced
  // (contextGuard.js is still not imported by autoTracker.ts).
  autoTracker.setContinuityGuardGetter(getContextGetter);
  
  // Register the prompt preprocessor for Document RAG / Chat with Files
  context.withPromptPreprocessor(preprocess);
  
  // Note: LM Studio SDK v1.5.0 doesn't expose getConfig() on PluginContext.
  // Configuration is handled automatically by the SDK's config system.
  // The toolsProvider will use default settings until UI toggles are applied.
  
  // Register the tools provider function
  context.withToolsProvider(toolsProvider);
  
  // Handle plugin unload - cleanup browser session to prevent orphaned processes
  if (typeof process.on === 'function') {
    process.on('SIGTERM', async () => {
      await cleanupBrowserSession();
    });
    process.on('SIGINT', async () => {
      await cleanupBrowserSession();
    });
  }
  
  logger.info('Initialized successfully!');
}
