/**
 * Auto-Tracking Module (Refactored with Finite State Machine)
 * 
 * Automatically detects and tracks important events in conversation:
 * - Decisions ("I decided", "conclusion")
 * - Completions ("successfully completed", "finished")
 * - Error fixes ("fixed the bug", "resolved")
 * 
 * Runs silently in background when enabled. Detected actions are buffered in-memory
 * and flushed to persistent context storage either:
 * 1. Automatically when token threshold is reached (with user confirmation prompt)
 * 2. Manually via flushActionsToMemory() if needed
 */

import { z } from 'zod';
// UNIFIED LANGUAGE v2 (step 4, 27.10): pure helpers + the English bundle for the identity-based locale probe below —
// extensionless relative imports mirror src/locales/index.ts's own convention; jest transpiles this file directly to CJS
// require('./locales/en') → resolves to en.ts without any moduleNameMapper entry (verified: no locales-mapper entry exists).
import { fillTemplate, getRuntimeTexts } from './locales';
import type { RuntimeTexts } from './locales/types.js'; // type-only — erased at runtime (RC#4-avoidance: never jest-resolved)
// Type-only ARC-C view of the canonical session-summary record (owner request 05.12): erased at runtime, so it adds NO
// module edge and is never Jest-resolved — same RC#4 pattern as the RuntimeTexts import above.
import type { SessionSummaryData } from './tools/contextManagementTools.js'; // type-only — erased at runtime (RC#4-avoidance: never jest-resolved)
import { persistGeneratedSessionSummary } from './sessionSummaryPersist.js';

// ==================== CONSTANTS ====================

/** Fixed token overhead added by ContextGuard.countTokens() for BOS/system structure */
const CONTEXT_GUARD_OVERHEAD = 8;
// 🔹 F2 (17.09 D-1 fix): re-fire hysteresis floor for guardMidLoopThreshold() — after a mid-loop save, only re-fire
// once usage has grown by at least this much SINCE that save. Previously ANY growth past the guarded level
// re-fired (~14 full checkpoint saves in one 17.09 session; each = disk write + new persistent context entry).
// Floor = the LARGER of the two bounds below; the FIRST threshold crossing after a reset still fires immediately.
const MID_LOOP_HYSTERESIS_MIN_TOKENS = 4096; // est tokens — absolute floor for any model context size
const MID_LOOP_HYSTERESIS_CTX_FRACTION = 0.05; // or 5% of the model context window, whichever is larger

/** Maximum buffer size before forced auto-flush (safety cap) */
const MAX_BUFFER_SIZE = 50;

// 🔹 P1 Optimization #3: Conditional logging to reduce stderr I/O in production
const DEBUG_MODE = !!process.env.AI_TOOLBOX_DEBUG;

function debugLog(...args: unknown[]): void {
  if (DEBUG_MODE) console.log('[AutoTracker]', ...args);
}

// ==================== FSM TYPES ====================

/**
 * Finite State Machine states for AutoTracker's checkpoint flow.
 * Replaces boolean flags (`lastTokenThresholdCheck`) with explicit, traceable state transitions.
 */
export enum AutoTrackState {
  /** Normal operation — threshold not reached this session */
  IDLE = 'IDLE',
  /** Threshold hit, warning generated, awaiting user reply (YES/NO) */
  THRESHOLD_REACHED = 'THRESHOLD_REACHED',
  /** User replied YES to checkpoint prompt; processing save */
  CONFIRMED = 'CONFIRMED',
  /** User replied NO to checkpoint prompt; will reset for next session */
  DECLINED = 'DECLINED',
}

/** Records a state transition for debugging/audit trails */
export interface AutoTrackTransition {
  from: AutoTrackState;
  to: AutoTrackState;
  reason?: string;
  timestamp: number;
}

// ==================== TYPES ====================

export interface IContextStorage {
  addEntry(entry: unknown): Promise<void>;
}

// ==================== ARC-C FULL-SUMMARY VIEWS (owner request 05.12) ====================

/** Structural view of the ContextGuard's Arc-C continuity generator — deliberately structural (method shorthand, no
 * extends) so the real ContextGuard stays assignable WITHOUT importing contextGuard.js here: a static import would close
 * the RC#4-class cycle (contextGuard → autoTracker). Messages are typed structurally because ContextMessage is a private
 * module-local alias in contextGuard.ts (not exported); the generator only reads role/content-like fields. */
export interface ContinuityGuardView {
  generateSessionContinuity?(
    messagesToSummarize: ReadonlyArray<Record<string, unknown>>,
    opts?: { fallbackModelId?: string },
  ): Promise<SessionSummaryData | null>;
}

/** Caller-side wiring for auto-checkpoint triggers: the live turn's messages + model id exist ONLY at trigger sites. */
export interface AutoCheckpointFullSummaryOpts {
  fullSummaryMessages?: ReadonlyArray<Record<string, unknown>>;
  fallbackModelId?: string;
}

export const AutoTrackConfigSchema = z.object({
  autoTrackingEnabled: z.boolean().default(false),
  autoTrackTokenThreshold: z.number().min(10).max(100).default(75),
  autoTrackDecisions: z.boolean().default(true),
  autoTrackCompletions: z.boolean().default(true),
  autoTrackErrors: z.boolean().default(true),
  autoSummaryInterval: z.number().min(10).max(200).default(50),
});

export type AutoTrackConfig = z.infer<typeof AutoTrackConfigSchema>;

export interface AutoTrackAction {
  type: 'decision' | 'completion' | 'error_fix';
  content: string;
  originalMessage: string;
  confidence: number; // 0-1 match confidence
}

export interface TrackResult {
  tracked: boolean;
  action?: AutoTrackAction;
  message?: string;
}

// ==================== PATTERN DEFINITIONS ====================

const DECISION_PATTERNS = [
  { pattern: /decided\s+(to|upon)/i, weight: 0.9 },
  { pattern: /conclusion[:\s]+/i, weight: 0.85 },
  { pattern: /final\s+decision/i, weight: 0.9 },
  { pattern: /going\s+with/i, weight: 0.7 },
  { pattern: /settled\s+on/i, weight: 0.75 },
  { pattern: /chose\s+to/i, weight: 0.7 },
];

const COMPLETION_PATTERNS = [
  { pattern: /successfully\s+(completed|finished)/i, weight: 0.9 },
  { pattern: /done\s+with/i, weight: 0.6 },
  { pattern: /completed\s+the/i, weight: 0.75 },
  { pattern: /finished\s+implementing/i, weight: 0.8 },
  { pattern: /implementation\s+complete/i, weight: 0.85 },
];

const ERROR_FIX_PATTERNS = [
  { pattern: /fixed\s+(the|a)/i, weight: 0.8 },
  { pattern: /resolved\s+the/i, weight: 0.8 },
  { pattern: /bug\s+fix/i, weight: 0.75 },
  { pattern: /error.*solved/i, weight: 0.7 },
  { pattern: /issue\s+(resolved|addressed)/i, weight: 0.75 },
];

// ==================== AUTO-TRACKER CLASS (FSM) ====================

export class AutoTracker {
  private config: AutoTrackConfig;
  private messageCount = 0;
  private readonly MIN_CONFIDENCE = 0.6; // Minimum confidence to trigger tracking
  
  // 🔹 FSM State — replaces boolean `lastTokenThresholdCheck`
  private currentState: AutoTrackState = AutoTrackState.IDLE;
  
  // 🔹 Transition history for debugging (capped at 100 entries)
  private transitionHistory: AutoTrackTransition[] = [];

  // 🔹 In-memory buffer for detected actions (flushed on threshold or manually)
  private actionBuffer: AutoTrackAction[] = [];
  
  // 🔹 Guard to prevent concurrent flushes (I/O concurrency, not FSM state)
  private isFlushing = false;
  
  // 🔹 Holds the pending checkpoint warning prompt until consumed by user
  private pendingCheckpointWarning: string | undefined = undefined;

  // 🔹 Optional injected storage manager for testing (avoids dynamic import issues)
  private testStorageManager: unknown = null;

  // 🔹 P1 Optimization #4: Pre-resolved ContextStorageManager module to avoid per-flush overhead
  private contextStorageModule: { ContextStorageManager: new () => IContextStorage } | null = null;

  // 🔹 Prevent repeated near-threshold console spam — only warn once per IDLE→THRESHOLD cycle
  private _nearThresholdWarned = false;

  // 🔹 FIX #20 (A2): cumulative tokens at which this turn's mid-loop guard already fired.
  // Re-fires only if usage grows beyond that point again (e.g., one more huge tool payload).
  private _midLoopGuardedAt = 0;

  // 🔹 FIX-A (09.10, owner GO): pending one-shot user-visible notice of a mid-loop threshold crossing — armed by
  // guardMidLoopThreshold() on successful checkpoint save and consumed EXACTLY ONCE via takePendingMidLoopNotice(),
  // which preprocess() calls to inject F1-style acknowledgement text into the model input. The FSM stays untouched
  // (documented guard contract), so without this field a crossing that is followed by compression or a context-window
  // increase dropping usage below threshold vanished with ZERO user-visible mention — "notified on next message" was
  // only a console.log promise no state ever carried across turns.
  private _pendingMidLoopNotice: { usagePercent: number; sessionId?: string } | null = null;

  // 🔹 ARC-C FULL-SUMMARY DI (owner request 05.12): one-way getter injected by index.ts at boot (mirrors the existing
  // setContextGuard convention in promptPreprocessor). Stays undefined under Jest / un-booted contexts → the full-summary
  // path degrades to telemetry-only: never throws, never imports contextGuard.js here.
  private continuityGuardGetter: (() => ContinuityGuardView | null) | undefined = undefined;

  /** ARC-C full-summary DI (owner request 05.12): wire the ContextGuard continuity-generator view in from index.ts. */
  setContinuityGuardGetter(getter: () => ContinuityGuardView | null): void {
    this.continuityGuardGetter = getter;
  }

  constructor(config?: Partial<AutoTrackConfig>, testStorageManager?: unknown) {
    this.config = {
      autoTrackingEnabled: true, // ← Matches schema & DEFAULT_CONFIG default (true)
      autoTrackTokenThreshold: 75,
      autoTrackDecisions: true,
      autoTrackCompletions: true,
      autoTrackErrors: true,
      autoSummaryInterval: 50,
      ...config,
    };
    this.testStorageManager = testStorageManager || null; // For testing
    
    debugLog('[INIT] Initialized with config:', this.config);

    // 🔹 P1 #4: Pre-resolve module on construction (cached by V8/module system).
    // SKIPPED under Jest (NODE_ENV=test): tsconfig uses module=NodeNext, so tsc keeps native import()
    // in the CJS output — valid in real Node, but throws ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG
    // inside Jest's vm sandbox without --experimental-vm-modules. Tests inject a mock storage manager
    // via the constructor, so the pre-load is not needed there. In production (LM Studio plugin),
    // NODE_ENV is not 'test' → behavior unchanged.
    if (process.env.NODE_ENV !== 'test') {
      import('./tools/contextManagementTools.js').then(m => {
        this.contextStorageModule = m;
      }).catch(err => {
        console.error('[AutoTracker] Failed to pre-load ContextStorageManager:', err);
      });
    } else {
      debugLog('[INIT] Skipping ContextStorageManager pre-load (test environment — mock storage injected)');
    }
  }

  /** Update configuration dynamically */
  updateConfig(partial: Partial<AutoTrackConfig>): void {
    this.config = { ...this.config, ...partial };
    debugLog('[CONFIG] Config updated:', this.config);
  }

  // ==================== FSM TRANSITION LOGIC ====================

  /**
   * Transition to a new state with logging and history tracking.
   */
  private transitionTo(newState: AutoTrackState, reason?: string): void {
    const oldState = this.currentState;
    
    if (oldState !== newState) {
      debugLog('[STATE]', `${oldState} → ${newState}${reason ? ` (${reason})` : ''}`);
      
      // Append to transition history (capped at 100 entries for memory safety)
      this.transitionHistory.push({ from: oldState, to: newState, reason, timestamp: Date.now() });
      if (this.transitionHistory.length > 100) {
        this.transitionHistory.shift();
      }

      // 🔹 Fix C (removed regression): the blanket "clear pending warning on ANY state change" safety net
      // killed legitimate pending confirmations whenever an unrelated transition fired between the threshold
      // trigger and the user's reply. Warnings are now cleared only at explicit consume sites:
      // consumePendingConfirmation(), processUserReply(), and onContextCompressed(). A stale field in a
      // non-THRESHOLD state is inert because hasPendingWarning() requires currentState === THRESHOLD_REACHED.

      // Reset near-threshold warning flag when leaving IDLE or cycling back to it
      if (this.currentState === AutoTrackState.IDLE || newState === AutoTrackState.IDLE) {
        this._nearThresholdWarned = false;
      }

      this.currentState = newState;
    }
  }

  /**
   * Get current FSM state.
   */
  getState(): AutoTrackState {
    return this.currentState;
  }

  /**
   * Get transition history for debugging/audit (last N entries).
   */
  getTransitionHistory(maxEntries?: number): AutoTrackTransition[] {
    const limit = maxEntries ?? 100;
    return this.transitionHistory.slice(-limit);
  }

  // ==================== TOKEN THRESHOLD CHECKS ====================

  /**
   * Check if token threshold has been reached.
   * @param currentTokens Current token count in the session
   * @param maxTokens Maximum allowed tokens (context window size)
   * @returns true if threshold was triggered and auto-tracking is enabled
   */
  checkTokenThreshold(currentTokens: number, maxTokens: number): boolean {
    if (!this.config.autoTrackingEnabled || !maxTokens || maxTokens <= 0) {
      return false;
    }

    // Subtract ContextGuard's fixed BOS/system overhead for accurate percentage calculation
    const effectiveTokens = Math.max(0, currentTokens - CONTEXT_GUARD_OVERHEAD);
    const usagePercentage = (effectiveTokens / maxTokens) * 100;
    const threshold = this.config.autoTrackTokenThreshold ?? 75;

    // 🔹 P1 #3: Conditional logging in debug mode or near threshold (once per cycle)
    if (DEBUG_MODE) {
      console.log(`[AutoTracker] [THRESHOLD] Check: ${usagePercentage.toFixed(2)}% effective (${currentTokens}/${maxTokens}), limit=${threshold}%`);
    } else if (this.currentState === AutoTrackState.IDLE && usagePercentage >= threshold * 0.95 && !this._nearThresholdWarned) {
      console.log(`[AutoTracker] [THRESHOLD] Near threshold: ${usagePercentage.toFixed(1)}%`);
      this._nearThresholdWarned = true; // Prevent repeated warnings in the same IDLE cycle
    }

    // FSM: IDLE → THRESHOLD_REACHED
    if (this.currentState === AutoTrackState.IDLE && usagePercentage >= threshold) {
      debugLog('[THRESHOLD]', `Threshold reached — transitioning to THRESHOLD_REACHED state`);
      this.transitionTo(AutoTrackState.THRESHOLD_REACHED, `usage=${usagePercentage.toFixed(1)}%`);
      return true;
    }
    // Already in THRESHOLD_REACHED or other states (CONFIRMED, DECLINED) — do not re-trigger per FSM design
    if (this.currentState !== AutoTrackState.IDLE) {
      debugLog('[THRESHOLD]', `Skipped: already in ${this.currentState} state`);
    }

    return false;
  }

  /**
   * Reset token threshold flag (call on new session or after trigger fires).
   */
  resetTokenThreshold(): void {
    if (this.currentState !== AutoTrackState.IDLE) {
      debugLog('[RESET]', `Explicit reset from ${this.currentState} → IDLE`);
      this.transitionTo(AutoTrackState.IDLE, 'explicit_reset');
    } else {
      debugLog('[RESET]', 'Already in IDLE state — no action needed');
    }
  }

  /**
   * Check threshold and generate a user-facing prompt if triggered.
   * Returns { triggered, warning? } instead of auto-saving immediately.
   */
  // 🔹 i18n-CONFIRM arc (06.10): optional display-language word pair for the checkpoint question below —
  // defaults to today's exact wording so every other caller/tests stay byte-identical until wired up.
  private confirmationWords: { yes: string; no: string } = { yes: 'YES', no: 'NO' };

  // UNIFIED LANGUAGE v2 (step 4): language of the LAST rendered warning — a locale SET drift while that warning is
  // still pending gets one console.warn per cycle (flag cleared in onContextCompressed() / resetCounter()).
  private lastWarningLanguage = '';
  private _localeDriftWarned = false;

  checkAndGeneratePrompt(
    currentTokens: number,
    maxTokens: number,
    words?: { yes: string; no: string },
    runtimeTexts?: RuntimeTexts,
  ): { triggered: boolean; warning?: string } {
    // Subtract ContextGuard's fixed BOS/system overhead for accurate percentage calculation
    const effectiveTokens = Math.max(0, currentTokens - CONTEXT_GUARD_OVERHEAD);
    const usagePercentage = (effectiveTokens / maxTokens) * 100;
    const threshold = this.config.autoTrackTokenThreshold ?? 75;
    // i18n-CONFIRM arc (06.10): pick up the display-language words for THIS call (absent → keep current defaults).
    if (words) {
      this.confirmationWords = words;
    }

    if (!this.config.autoTrackingEnabled || !maxTokens || maxTokens <= 0 || usagePercentage < threshold) {
      // 🔹 FIX RC-2: A CONFIRMED state with no live prompt is not a pending warning. If usage dropped
      // below the threshold, the user's previous YES was served — re-arm FSM for the next cycle instead
      // of latching in CONFIRMED until compression/new chat (re-prompt loop / dead trigger).
      if (this.currentState === AutoTrackState.CONFIRMED) {
        debugLog('[PROMPT]', 'CONFIRMED with usage below threshold — resetting to IDLE for next cycle');
        this.transitionTo(AutoTrackState.IDLE, 'confirmed_below_threshold');
      }
      return { triggered: false };
    }

    // 🔹 FIX #21 (re-prompt loop): the checkpoint was ALREADY saved this cycle (user said YES), but
    // context usage is still above threshold — a save does not shrink the context. Re-generating a
    // fresh warning here asked "Save?" again on EVERY subsequent user message until compression ran.
    // While CONFIRMED we stay silent; the one-shot new-session handoff notice (injected by the
    // YES-save path in promptPreprocessor) steers the user to start a fresh session, and the FSM
    // re-arms via onContextCompressed()/resetCounter()/usage-drop below threshold for the next cycle.
    if (this.currentState === AutoTrackState.CONFIRMED) {
      debugLog('[PROMPT]', `CONFIRMED with usage still >= threshold (${usagePercentage.toFixed(1)}%) — NOT re-prompting this cycle`);
      return { triggered: false };
    }

    // FSM transition handled by checkTokenThreshold (called before or in parallel)
    // If we're already in THRESHOLD_REACHED, just return the existing warning
    if (this.currentState === AutoTrackState.THRESHOLD_REACHED && this.pendingCheckpointWarning) {
      debugLog('[PROMPT]', `Returning existing pending warning (${usagePercentage.toFixed(1)}%)`);
      return { triggered: true, warning: this.pendingCheckpointWarning };
    }

    // First trigger — generate new prompt
    this.transitionTo(AutoTrackState.THRESHOLD_REACHED, `first_trigger=${usagePercentage.toFixed(1)}%`);
    
    const bufferedCount = this.actionBuffer.length;
    // UNIFIED LANGUAGE v2 (step 4): render from per-turn RuntimeTexts when supplied — the pre-v2 literal EXACTLY as
    // fallback keeps every caller/test that passes no texts byte-identical (en bundle renders to it by contract).
    let warning: string;
    if (runtimeTexts) {
      const rtLang = (Object.keys({ en: 1, de: 1, es: 1, 'zh-CN': 1, 'zh-TW': 1 }) as Array<'en' | 'de' | 'es' | 'zh-CN' | 'zh-TW'>).find((code) => getRuntimeTexts(code) === runtimeTexts) ?? 'en'; // identity probe for the drift warn below (bundles are singletons per locale — same instances as promptPreprocessor's)
      warning = fillTemplate(runtimeTexts.sessionWarningHead, { pct: usagePercentage.toFixed(0) }) + '\n\n' +
        fillTemplate(runtimeTexts.bufferedEventsLine, { count: String(bufferedCount) }) + '\n\n' +
        fillTemplate(runtimeTexts.contextSaveQuestion, { yes: this.confirmationWords.yes, no: this.confirmationWords.no });
      if (this.pendingCheckpointWarning !== undefined && this.lastWarningLanguage !== rtLang && !this._localeDriftWarned) {
        console.warn(`[AutoTracker] [UL-v2] Locale drift while a checkpoint warning is still pending (${this.lastWarningLanguage} → ${rtLang}) — the pending text keeps its original language until consumed`);
        this._localeDriftWarned = true; // one warn per cycle (cleared in onContextCompressed() / resetCounter())
      }
    } else {
      warning = `⚠️ SESSION WARNING: You have reached ${usagePercentage.toFixed(0)}% of your token limit. It is highly recommended to save session memory before continuing.\n\nAuto-tracked events in buffer (will be saved with checkpoint): ${bufferedCount}\n\nDo you want to proceed with a context save? Reply '${this.confirmationWords.yes}' to trigger the session memory save, or '${this.confirmationWords.no}' to continue.`;
    }

    this.pendingCheckpointWarning = warning;
    debugLog('[PROMPT]', 'Generated checkpoint prompt for user confirmation');

    return { triggered: true, warning };
  }

  /** 
   * Consume and clear the pending warning (call after user replies YES/NO).
   * Returns the warning text so caller can process it.
   */
  consumePendingConfirmation(): string | undefined {
    const warn = this.pendingCheckpointWarning;
    if (warn) {
      debugLog('[CONSUME]', 'Pending warning consumed');
      this.pendingCheckpointWarning = undefined; // 🔹 Clear so it doesn't repeat every turn
    }
    return warn;
  }

  /** Check if a checkpoint warning is currently waiting for user response */
  hasPendingWarning(): boolean {
    const result = !!this.pendingCheckpointWarning && this.currentState === AutoTrackState.THRESHOLD_REACHED;
    debugLog('[HAS_WARNING]', `${result ? 'Yes' : 'No'} (state=${this.currentState})`);
    return result;
  }

  /**
   * Process user reply to checkpoint prompt. Handles FSM transitions for YES/NO paths.
   * @param reply 'YES' or 'NO'
   */
  processUserReply(reply: 'YES' | 'NO'): void {
    if (this.currentState !== AutoTrackState.THRESHOLD_REACHED) {
      debugLog('[REPLY]', `Ignoring ${reply} — not in THRESHOLD_REACHED state`);
      return;
    }

    const replyUpper = reply.toUpperCase();
    
    if (replyUpper === 'YES') {
      // User confirmed → transition to CONFIRMED, caller will trigger checkpoint save
      debugLog('[REPLY]', `YES received — transitioning to CONFIRMED state`);
      this.transitionTo(AutoTrackState.CONFIRMED, 'user_confirmed');
    } else {
      // User declined → transition to DECLINED, then immediately back to IDLE (Bug #3 fix)
      debugLog('[REPLY]', `NO received — transitioning to DECLINED, then IDLE`);
      this.transitionTo(AutoTrackState.DECLINED, 'user_declined');
      this.transitionTo(AutoTrackState.IDLE, 'post_decline_reset');
    }

    // Clear warning regardless of reply
    this.pendingCheckpointWarning = undefined;
  }

  /**
   * FIX #20 (A2) — Mid-loop overflow guard.
   *
   * preprocess() only runs on user messages, so during an agentic tool loop nothing re-evaluates the
   * token threshold while tools keep returning large payloads. This method is called from the tool
   * wrapper after every tool result: when `baselineTokens` (count at turn start) + `deltaEstTokens`
   * (cumulative mid-loop tool payload, A1 bookkeeping in TokenStatsManager) crosses the configured
   * threshold, a proactive session-memory checkpoint is saved — WITHOUT any user prompt (nobody can
   * answer mid-turn). This closes the overflow window that pre-compression checkpoints alone cannot:
   * compression itself still only runs at the next preprocess(), but by then a clean snapshot exists.
   *
   * Deliberately does NOT touch the FSM: the next turn's checkAndGeneratePrompt() evaluates usage on
   * the natively-recalculated count and drives the normal YES/NO prompt flow as if this never happened.
   * Within a cycle it re-fires only once growth since the last save reaches the hysteresis floor (F2, 17.09 D-1 fix);
   * the FIRST threshold crossing after a reset still fires immediately.
   */
  async guardMidLoopThreshold(
    baselineTokens: number,
    deltaEstTokens: number,
    maxTokens: number,
    opts?: AutoCheckpointFullSummaryOpts, // ARC-C full-summary wiring (owner request 05.12) — forwarded to autoSaveSessionMemory() below
  ): Promise<{ fired: boolean; saved?: boolean; sessionId?: string }> {
    if (!this.config.autoTrackingEnabled || !maxTokens || maxTokens <= 0) {
      return { fired: false };
    }

    const cumulative = Math.max(0, baselineTokens + deltaEstTokens);

    // No new growth this call → nothing to evaluate (also covers the very first tool result when
    // the turn started below threshold and only a tiny payload was added).
    if (deltaEstTokens <= 0) {
      return { fired: false };
    }

    const effectiveTokens = Math.max(0, cumulative - CONTEXT_GUARD_OVERHEAD);
    const usagePercentage = (effectiveTokens / maxTokens) * 100;
    const threshold = this.config.autoTrackTokenThreshold ?? 75;

    if (usagePercentage < threshold) {
      return { fired: false };
    }

    // 🔹 F2 (17.09 D-1 fix) re-fire hysteresis: after a mid-loop save, fire again only once usage has grown by at
    // least the floor below since that save — previously ANY growth past _midLoopGuardedAt re-fired (~14 full
    // checkpoint saves in one 17.09 session). The FIRST threshold crossing (guard not yet fired this cycle,
    // i.e. _midLoopGuardedAt === 0) still fires immediately; the baseline resets to 0 on compression / new
    // session (onContextCompressed / resetCounter), so every cycle's first crossing stays immediate.
    const hysteresisFloor = Math.max(MID_LOOP_HYSTERESIS_MIN_TOKENS, Math.round(maxTokens * MID_LOOP_HYSTERESIS_CTX_FRACTION));
    if (this._midLoopGuardedAt > 0 && cumulative - this._midLoopGuardedAt < hysteresisFloor) {
      debugLog('[MIDLOOP]', `Within hysteresis floor: guarded at ${this._midLoopGuardedAt}, current ${cumulative} (+${cumulative - this._midLoopGuardedAt} < floor ${hysteresisFloor}) — skipping`);
      return { fired: false };
    }

    console.log(`[AutoTracker] [CHECKPOINT] ${threshold}% token threshold reached mid-loop (~${usagePercentage.toFixed(1)}% usage, ${baselineTokens} + ${deltaEstTokens} delta / ${maxTokens}) — notifying user on next message`);
    this._midLoopGuardedAt = cumulative;

    // Flush buffered tracked actions together with the snapshot (same pairing as checkAndSaveTokenThreshold).
    const flushedCount = await this.flushActionsToMemory();
    if (flushedCount > 0) {
      debugLog('[MIDLOOP]', `Flushed ${flushedCount} buffered action(s)`);
    }

    const saveResult = await this.autoSaveSessionMemory(cumulative, maxTokens, this.messageCount, opts);
    if (saveResult.saved) {
      // 🔹 FIX-A (09.10, owner GO): arm the one-shot user-visible notice HERE — previously only the console.log below
      // promised "notified on next message" while no state carried that across turns, so a crossing followed by usage
      // dropping below threshold (compression / context-window increase) was never mentioned to the owner. Rendered +
      // consumed once via takePendingMidLoopNotice() in preprocess(); see its docblock for the one-shot contract.
      this._pendingMidLoopNotice = { usagePercent: usagePercentage, sessionId: saveResult.sessionId }; // raw number — toFixed(1) applied at render time in takePendingMidLoopNotice()
      console.log(`[AutoTracker] [CHECKPOINT] threshold marker saved (${saveResult.sessionId}) — user will be notified on next message (FIX-A notice armed)`);
      return { fired: true, saved: true, sessionId: saveResult.sessionId };
    }

    // Save failed — roll the guard back to "not yet guarded" (0): an immediate retry must behave like the FIRST crossing. F2 note: rolling back only to baselineTokens−1 would leave _midLoopGuardedAt > 0 and let the hysteresis floor swallow the retry until further +4k-tok growth — defeating the rollback's purpose.
    console.error('[AutoTracker] [CHECKPOINT] Mid-loop snapshot FAILED — will retry on next evaluation (guard reset to first-crossing)');
    this._midLoopGuardedAt = 0;
    return { fired: true, saved: false };
  }

  /**
   * 🔹 FIX-A (09.10, owner GO) — consume the pending one-shot notice of a mid-loop threshold crossing, rendered as
   * F1-style "briefly acknowledge" instruction text for injection into this user message's model input. Returns
   * null when no crossing armed a notice (the common case). One-shot by contract: consumed on first call whether or
   * not the host actually delivers it — never re-injected on later turns (same semantics as F1's checkpointSavedNotice,
   * which lives in exactly one preprocess() run). Deliberately independent of the FSM and of checkAndGeneratePrompt():
   * a mid-loop crossing must not alter the YES/NO prompt state machine. The percent shown is usage AT CROSSING — not
   * the configured threshold (matches the checkpoint record titles; large tool-result jumps cross well past 75%).
   */
  takePendingMidLoopNotice(): string | null {
    const notice = this._pendingMidLoopNotice;
    if (!notice) return null;
    // Consume on first call — one-shot, no re-injection on later turns.
    this._pendingMidLoopNotice = null;
    console.log(`[AutoTracker] [FIX-A] Mid-loop crossing notice consumed for model-input injection (~${notice.usagePercent.toFixed(1)}% at crossing)`);
    const idPart = notice.sessionId ? ` (checkpoint ${notice.sessionId})` : '';
    return '\n\n🔔 MID-LOOP CONTEXT THRESHOLD NOTICE (one-shot — not a prompt):\n' +
      'During the previous turn, context usage crossed your configured save threshold while tools were running mid-loop' + idPart + '.\n' +
      `The automatic session-memory checkpoint saved at that point recorded ~${notice.usagePercent.toFixed(1)}% of the model context window used.\n` +
      'Briefly acknowledge this to the user (one short sentence); no YES/NO reply or further action is required.';
  }

  /** 🔹 FIX-A (09.10, owner GO) — test/diagnostics hook: true while an unconsumed mid-loop crossing notice is pending. */
  hasPendingMidLoopNotice(): boolean {
    return this._pendingMidLoopNotice !== null;
  }

  /**
   * Flush buffered actions to persistent context storage.
   * Called automatically when token threshold is reached, or manually via tool call.
   */
  async flushActionsToMemory(): Promise<number> {
    // 🔹 FIX #4: Prevent concurrent flushes (race condition with checkpoint save)
    if (this.isFlushing || this.actionBuffer.length === 0) {
      debugLog('[FLUSH]', `Skipped: isFlushing=${this.isFlushing}, bufferLen=${this.actionBuffer.length}`);
      return 0;
    }

    const preFlushCount = this.actionBuffer.length;
    this.isFlushing = true;
    const flushed = this.actionBuffer.splice(0); // 🔹 Clear buffer safely before async I/O
    
    debugLog('[FLUSH]', `Starting flush of ${preFlushCount} action(s)`);

    let savedCount = 0;

    try {
      // Use injected storage manager for testing, otherwise pre-resolved module
      let storage;
      if (this.testStorageManager) {
        const Ctor = this.testStorageManager as unknown as new () => { addEntry(e: unknown): Promise<void> };
        storage = new Ctor();
      } else {
        // 🔹 P1 #4: Direct access — no dynamic import overhead!
        if (!this.contextStorageModule) {
          throw new Error('ContextStorageManager module not loaded');
        }
        const { ContextStorageManager } = this.contextStorageModule;
        storage = new ContextStorageManager();
      }

      for (const action of flushed) {
        await storage.addEntry({
          id: `ctx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          timestamp: Date.now(),
          type: action.type === 'error_fix' ? 'error' : 
                (action.type === 'completion' ? 'summary' : 'decision'),
          title: `${action.type.charAt(0).toUpperCase() + action.type.slice(1)} Auto-Track`,
          content: `Auto-detected ${action.type}: "${action.content}"\nConfidence: ${(action.confidence * 100).toFixed(0)}%\nOriginal context: "${action.originalMessage.slice(0, 200)}"`,
          tags: ['auto_track', action.type],
        });
        savedCount++;
      }

      debugLog('[FLUSH]', `Completed: ${savedCount}/${preFlushCount} actions flushed to persistent memory`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[AutoTracker] [FLUSH] Failed: ${message}`);
    } finally {
      // 🔹 Always reset guard, even on failure
      this.isFlushing = false;
    }

    return savedCount;
  }

  /**
   * Auto-save session memory when token threshold is reached.
   * This creates a context entry capturing the session state to prevent data loss.
   */
  async autoSaveSessionMemory(
    currentTokens: number,
    maxTokens: number,
    messageCount: number,
    opts?: AutoCheckpointFullSummaryOpts, // ARC-C full-summary wiring (owner request 05.12) — live turn messages + model id from the trigger site
  ): Promise<{ saved: boolean; sessionId?: string }> {
    if (!this.config.autoTrackingEnabled) {
      debugLog('[CHECKPOINT]', 'Skipped: autoTracking disabled');
      return { saved: false };
    }

    // Subtract ContextGuard's fixed BOS/system overhead for accurate display
    const effectiveTokens = Math.max(0, currentTokens - CONTEXT_GUARD_OVERHEAD);
    const usagePercentage = ((effectiveTokens / maxTokens) * 100).toFixed(1);
    const threshold = this.config.autoTrackTokenThreshold ?? 75;

    debugLog('[CHECKPOINT]', `Generating checkpoint at ${usagePercentage}% (${currentTokens}/${maxTokens})`);

    // Generate a session checkpoint entry
    const entryId = `ctx_${Date.now()}_checkpoint`;
    const timestamp = Date.now();

    const contextEntry = {
      id: entryId,
      timestamp,
      type: 'summary' as const,
      title: `Session Memory Checkpoint (${usagePercentage}% tokens used)`,
      content: `Threshold reached mid-loop (~${threshold}% of context) — user will be notified on next message.\n\nMachine telemetry record (auto-written; not a manually saved session memory):\n\nCurrent session state:\n- Tokens used: ${currentTokens} / ${maxTokens} (${usagePercentage}%)\n- Messages in session: ${messageCount}\n- Threshold configured: ${threshold}%\n- Auto-tracked events in buffer: ${this.actionBuffer.length}\n\nUser notification (YES/NO save prompt) fires on the next user message — nobody can answer mid-loop.`,
      tags: ['auto_checkpoint', 'token_threshold'],
      // 🔹 FIX-A (14.10): session scope → mergeEntriesWithTiers applies SESSION_TTL_MS (24h) automatically;
      // checkpoints are machine telemetry for ONE session, not durable memory — pre-fix they were written with
      // the default scope 'global' + no TTL and accumulated forever (370 global entries / 92% of store by 14.10).
      scope: 'session' as const,
    };

    // Save to persistent memory via the storage manager (injected for testing or pre-resolved)
    try {
      let storage;
      if (this.testStorageManager) {
        const Ctor = this.testStorageManager as unknown as new () => { addEntry(e: unknown): Promise<void> };
        storage = new Ctor();
      } else {
        // 🔹 P1 #4: Pre-resolved module access
        if (!this.contextStorageModule) {
          throw new Error('ContextStorageManager module not loaded');
        }
        const { ContextStorageManager } = this.contextStorageModule;
        storage = new ContextStorageManager();
      }
      await storage.addEntry(contextEntry);

      // ARC-C FULL-SUMMARY (owner request 05.12): on trigger, persist a live model-generated full session memory via the
      // canonical save path — REPLACING the former hardcoded boilerplate, which clobbered the canonical `session_summary_latest`
      // slot on every auto-checkpoint. Keep-last-10 exclusion before summarization (Arc-C convention); proceed only when >0
      // messages remain after exclusion AND a generator is wired in (undefined under Jest / un-booted contexts → telemetry-only).
      const liveMessages = opts?.fullSummaryMessages ?? [];
      if (liveMessages.length === 0) {
        debugLog('[CHECKPOINT]', `No fullSummaryMessages supplied by trigger site — telemetry-only checkpoint (${entryId}); canonical summary slot untouched`);
      } else {
        const summarizable = liveMessages.slice(0, Math.max(0, liveMessages.length - 10));
        if (summarizable.length === 0) {
          debugLog('[CHECKPOINT]', `Only ${liveMessages.length} live message(s) available — within the keep-last-10 exclusion window; canonical summary slot untouched`);
        } else {
          const guard = this.continuityGuardGetter?.() ?? null;
          if (!guard || typeof guard.generateSessionContinuity !== 'function') {
            debugLog('[CHECKPOINT]', `No continuity generator wired (continuityGuardGetter unset or incomplete) — telemetry-only checkpoint (${entryId})`);
          } else {
            try {
              const summary = await guard.generateSessionContinuity(summarizable, opts?.fallbackModelId ? { fallbackModelId: opts.fallbackModelId } : undefined);
              if (summary) {
                // Canonical persist — same writer the save_session_summary tool uses. Non-fatal by design below.
                await persistGeneratedSessionSummary(summary);
                debugLog('[CHECKPOINT]', `Full model-generated session summary persisted (${summarizable.length} messages summarized, last 10 kept verbatim)`);
              } else {
                // Generator returned null → SKIP persistence entirely; boilerplate must never overwrite a real session summary.
                debugLog('[CHECKPOINT]', `generateSessionContinuity() returned null — canonical summary slot left untouched (telemetry ${entryId} only)`);
              }
            } catch (summaryError) {
              // Non-fatal: a summary failure must never fail the checkpoint itself.
              console.error(`[AutoTracker] [CHECKPOINT] Full-summary generation/persist failed (non-fatal): ${summaryError instanceof Error ? summaryError.message : String(summaryError)}`);
            }
          }
        }
      }

      debugLog('[CHECKPOINT]', `Saved: ${entryId}`);
      return { saved: true, sessionId: entryId };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[AutoTracker] [CHECKPOINT] Failed to save checkpoint: ${message}`);
      return { saved: false };
    }
  }

  async checkAndSaveTokenThreshold(
    currentTokens: number,
    maxTokens: number,
    messageCount?: number,
    opts?: AutoCheckpointFullSummaryOpts, // ARC-C full-summary wiring (owner request 05.12) — forwarded to autoSaveSessionMemory() below
  ): Promise<{ triggered: boolean; saved: boolean; sessionId?: string }> {
    const thresholdTriggered = this.checkTokenThreshold(currentTokens, maxTokens);

    if (!thresholdTriggered) {
      return { triggered: false, saved: false };
    }

    // Threshold triggered — flush buffered actions and save session memory
    debugLog('[CHECKANDSAVE]', 'Threshold triggered — proceeding to checkpoint');
    
    // Flush any buffered actions as part of the checkpoint save
    const flushedCount = await this.flushActionsToMemory();
    if (flushedCount > 0) {
      debugLog('[CHECKANDSAVE]', `Flushed ${flushedCount} buffered action(s)`);
    }

    const msgCount = messageCount ?? 0;
    const saveResult = await this.autoSaveSessionMemory(currentTokens, maxTokens, msgCount, opts);

    if (saveResult.saved) {
      debugLog('[CHECKANDSAVE]', 'Checkpoint saved successfully — transitioning to CONFIRMED');
      // FSM: THRESHOLD_REACHED → CONFIRMED (checkpoint completed)
      this.transitionTo(AutoTrackState.CONFIRMED, 'auto_checkpoint_saved');
      return { triggered: true, saved: true, sessionId: saveResult.sessionId };
    } else {
      console.error(`[AutoTracker] [CHECKANDSAVE] Checkpoint failed — transitioning to DECLINED`);
      // FSM: THRESHOLD_REACHED → DECLINED (save failed, treat as declined)
      this.transitionTo(AutoTrackState.DECLINED, 'auto_checkpoint_failed');
      return { triggered: true, saved: false };
    }
  }

  /**
   * Analyze a message for auto-tracking triggers.
   * Returns array of detected actions (can be multiple).
   * Actions are ALSO buffered in-memory for later flush to persistent storage.
   */
  analyzeMessage(message: string): AutoTrackAction[] {
    const actions: AutoTrackAction[] = [];

    if (!this.config.autoTrackingEnabled) {
      return actions;
    }

    // Track decisions
    if (this.config.autoTrackDecisions) {
      const decisionMatch = this.detectPattern(message, DECISION_PATTERNS);
      if (decisionMatch) {
        actions.push({
          type: 'decision',
          content: this.extractContent(message, decisionMatch.pattern),
          originalMessage: message.slice(0, 500), // Truncate for storage
          confidence: decisionMatch.weight ?? 0,
        });
      }
    }

    // Track completions
    if (this.config.autoTrackCompletions) {
      const completionMatch = this.detectPattern(message, COMPLETION_PATTERNS);
      if (completionMatch) {
        actions.push({
          type: 'completion',
          content: this.extractContent(message, completionMatch.pattern),
          originalMessage: message.slice(0, 500),
          confidence: completionMatch.weight ?? 0,
        });
      }
    }

    // Track error fixes
    if (this.config.autoTrackErrors) {
      const errorMatch = this.detectPattern(message, ERROR_FIX_PATTERNS);
      if (errorMatch) {
        actions.push({
          type: 'error_fix',
          content: this.extractContent(message, errorMatch.pattern),
          originalMessage: message.slice(0, 500),
          confidence: errorMatch.weight ?? 0,
        });
      }
    }

    // 🔹 NEW: Buffer detected actions for later flush to persistent storage
    if (actions.length > 0) {
      this.actionBuffer.push(...actions);
      debugLog('[BUFFER]', `Added ${actions.length} action(s), total=${this.actionBuffer.length}, state=${this.currentState}`);
      
      // 🔹 Safety cap: auto-flush if buffer grows too large (>50 entries)
      if (this.actionBuffer.length > MAX_BUFFER_SIZE && !this.isFlushing) {
        debugLog('[BUFFER]', `Exceeded safety limit (${MAX_BUFFER_SIZE}), flushing early...`);
        this.flushActionsToMemory().catch(err => console.error('[AutoTracker] [BUFFER] Early flush failed:', err)); // Catch to prevent unhandled rejection
      }
    }

    // Increment message counter for session summaries
    this.messageCount++;
    if (this.messageCount % this.config.autoSummaryInterval === 0) {
      debugLog('[COUNT]', `Session summary interval reached: ${this.messageCount} messages`);
    }

    return actions;
  }

  /**
   * Detect if any pattern matches the text.
   * Returns highest-weight match or null.
   */
  private detectPattern(
    text: string,
    patterns: Array<{ pattern: RegExp; weight: number }>
  ): { pattern: RegExp; weight?: number } | null {
    let bestMatch: { pattern: RegExp; weight?: number } | null = null;

    for (const { pattern, weight } of patterns) {
      if (pattern.test(text)) {
        if (!bestMatch || weight > (bestMatch.weight ?? 0)) {
          bestMatch = { pattern, weight };
        }
      }
    }

    return bestMatch?.weight !== undefined && bestMatch.weight >= this.MIN_CONFIDENCE ? bestMatch : null;
  }

  /**
   * Extract meaningful content around the matched pattern.
   */
  private extractContent(text: string, pattern: RegExp): string {
    const match = text.match(pattern);
    if (!match) return text.slice(0, 200);

    // Get context around the match (up to end of sentence)
    const startPos = Math.max(0, (match as RegExpExecArray).index - 50);
    const endPos = text.indexOf('.', match[0].length) + 1;
    
    return text.slice(startPos, endPos || startPos + 200).trim();
  }

  /**
   * Get current message count (for session summary tracking).
   */
  getMessageCount(): number {
    return this.messageCount;
  }

  /**
   * Reset message counter (e.g., new chat session).
   */
  resetCounter(): void {
    this.messageCount = 0;
    this._localeDriftWarned = false; // UNIFIED LANGUAGE v2 (step 4): one drift warn per cycle — new session re-arms it
    this.lastWarningLanguage = '';
    this._midLoopGuardedAt = 0; // FIX #20 A2 — new session, guard re-arms from zero
    debugLog('[RESET]', 'Message counter reset');
    // Also reset FSM to IDLE on new session
    if (this.currentState !== AutoTrackState.IDLE) {
      this.transitionTo(AutoTrackState.IDLE, 'new_session');
    }
  }

  /**
   * Get configuration.
   */
  getConfig(): AutoTrackConfig {
    return { ...this.config };
  }
  
  /**
   * Get the current number of buffered actions (for UI/logging).
   */
  getBufferedActionCount(): number {
    return this.actionBuffer.length;
  }

  /**
   * Get diagnostic summary for monitoring/debugging.
   */
  getDiagnosticSummary(): string {
    return [
      `[AutoTracker] Diagnostic:`,
      `  State: ${this.currentState}`,
      `  Buffer: ${this.actionBuffer.length} actions`,
      `  Messages: ${this.messageCount}`,
      `  Flushing: ${this.isFlushing}`,
      `  Pending Warning: ${this.pendingCheckpointWarning ? 'Yes' : 'No'}`,
      `  Transition History (last ${this.transitionHistory.length}): ${JSON.stringify(this.transitionHistory.slice(-5))}`
    ].join('\n');
  }

  /**
   * Handle ContextGuard compression event — resets threshold tracking after context refresh.
   */
  onContextCompressed(): void {
    debugLog('[COMPRESS]', 'ContextGuard triggered compression — resetting AutoTracker state');
    
    // Clear buffer since old actions are now invalid (context was compressed)
    this.actionBuffer = [];
    this._nearThresholdWarned = false;
    this._localeDriftWarned = false; // UNIFIED LANGUAGE v2 (step 4): one drift warn per cycle — fresh context re-arms it
    this.lastWarningLanguage = '';
    this._midLoopGuardedAt = 0; // FIX #20 A2 — fresh context, guard may re-arm on the new baseline
    
    // 🔹 FIX RC-1/RC-3: A live pending confirmation survives compression. The user was already asked
    // YES/NO (prompt injected into model input) — clearing it here made their reply be silently ignored
    // on the next turn, because Step 9 never re-triggers below threshold after a compress.
    if (this.pendingCheckpointWarning && this.currentState === AutoTrackState.THRESHOLD_REACHED) {
      debugLog('[COMPRESS]', 'Pending confirmation kept across compression — buffer wiped, near-threshold flag reset');
      return;
    }

    // Reset FSM to IDLE so threshold can be re-evaluated on the fresh context
    if (this.currentState !== AutoTrackState.IDLE) {
      debugLog('[RESET]', `Explicit reset from ${this.currentState} → IDLE after compression`);
      this.transitionTo(AutoTrackState.IDLE, 'context_compressed');
    } else {
      debugLog('[RESET]', 'Already in IDLE state — no action needed');
    }

    // Clear pending warning so it doesn't trigger again on the fresh context (only when not live)
    this.pendingCheckpointWarning = undefined;
  }
}

// ==================== SINGLETON INSTANCE ====================

export const autoTracker = new AutoTracker();
