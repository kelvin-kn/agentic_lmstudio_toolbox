/**
 * CTX-ZIPPER DEFER (11.12) — regression pins for the ai_toolbox → crunch3r/ai-toolbox-ctx-zipper deferral.
 *
 * Contract under test (owner directive 11.12): when ai-toolbox-ctx-zipper is detected on disk,
 * ai_toolbox stops duplicating compression duties:
 *   1. promptPreprocessor PART B wire-affecting stages are SKIPPED — C-prune, compressHistory + the
 *      pop/append history rebuild, FIX-1A fresh recount (no pullHistory verdict path), FIX-1B verdict/latch/notice;
 *   2. the session-memory half STILL RUNS — checkpoint/Arc-C structured save (flush → generateSessionContinuity →
 *      persistGeneratedSessionSummary) fires exactly like native, because ctx-zipper archives messages/offloads
 *      payloads but does NOT write ai_toolbox's session memory;
 *   3. toolsProvider's inline tool-result spill cap is DEFERRED — spillTextIfNeeded() is never invoked while the
 *     companion plugin owns toolOffload (>8 KB → hashed file + pointer); solo/native operation keeps it.
 *
 * Hermeticity: BOTH directions are pinned via setCtxZipperDetectedForTests (this suite pins TRUE at module top —
 * the mirror-native suites arcCCompressionWiring/precompressSnapshot pin FALSE) plus a mocked toolPayloadSpill so
 * no disk writes happen here. Test 2 flips detection to FALSE mid-suite on purpose: production reads
 * isCtxZipperInstalled() once per preprocess call (const compressionSuppressed = ...), NOT at import time — the
 * flip proves the gate keys off live detector output, not a captured-at-import constant.
 */

jest.mock('../src/sessionSummaryPersist', () => ({ persistGeneratedSessionSummary: jest.fn() }));

// CTX-ZIPPER DEFER spill-surface mock: the GATE is what we pin (invoked vs not invoked) — the real impl writes
// payload files to disk, so a call-counting fake keeps this suite side-effect-free. toolsProvider imports exactly
// one symbol from this module ('spillTextIfNeeded', src/toolsProvider.ts line 71) — factory stays minimal.
jest.mock('../src/utils/toolPayloadSpill.js', () => ({
  spillTextIfNeeded: jest.fn(async (text: string): Promise<string> => `[spill-mock:${String(text).length}]`),
}));

const PROBE_TOOL = {
  name: 'ctxdefer_probe_tool',
  description: 'Test-only probe for the ctx-zipper deferral pins (fake, no side effects).',
  parameters: { type: 'object', properties: {} },
} as const;

jest.mock('./__mocks__/textProcessingTools.js', () => ({
  registerTextProcessingTools: jest.fn((): Array<Record<string, unknown>> => [
    { ...PROBE_TOOL, implementation: async (): Promise<Record<string, unknown>> => ({ success: true }) },
  ]),
}));

import { preprocess, setContextGuard } from '../src/promptPreprocessor';
import { autoTracker } from '../src/autoTracker';
import * as sessionSummaryPersist from '../src/sessionSummaryPersist';
import type { SessionSummaryData } from '../src/tools/contextManagementTools';
import { setCtxZipperDetectedForTests } from '../src/utils/ctxZipperDetector';
import { toolsProvider } from '../src/toolsProvider.js';
import { TokenStatsManager } from '../src/tokenStatsManager.js';
import { DEFAULT_CONFIG } from '../src/config.js';

const mockTextProcessingTools = require('./__mocks__/textProcessingTools.js') as {
  registerTextProcessingTools: jest.Mock;
};
const spillMock = (require('../src/utils/toolPayloadSpill.js') as { spillTextIfNeeded: jest.Mock }).spillTextIfNeeded;
const persistMock = () => (sessionSummaryPersist.persistGeneratedSessionSummary as jest.Mock);

// Deferral-contract suite: pin the detector INSTALLED at module top. Every test re-pins explicitly anyway —
// module-level state must never be an implicit input to a behavioral assertion in this house.
setCtxZipperDetectedForTests(true);

/** Minimal summary payload for persist-equality assertions — shape is irrelevant to the wiring under test. */
const SAMPLE_SUMMARY = { task_description: 'ctx-zipper defer pin' } as unknown as SessionSummaryData;

interface HarnessOpts {
  tokenCount: number;
  maxTokens: number;
  seedMessages?: number;
  forceSummary?: boolean;
  continuity?: SessionSummaryData | null;
}

/** Trimmed mirror of arcCCompressionWiring's harness — same guard/history/ctl shapes, fewer knobs. */
function createHarness(opts: HarnessOpts): {
  guard: Record<string, unknown>;
  ctl: unknown;
  calls: string[];
  compressHistory: jest.Mock;
  resetTokenCache: jest.Mock;
  userMessage: Parameters<typeof preprocess>[1];
  liveMessages: Array<{ role?: string; content?: unknown; getText?: () => string }>;
} {
  const seedCount = opts.seedMessages ?? 14; // 14 seeds + the current user message = 15 total (gate's >10 floor met)
  const calls: string[] = [];

  const liveMessages: Array<{ role?: string; content?: unknown; getText?: () => string }> = Array.from(
    { length: seedCount },
    (_, i) => ({ role: 'user', content: `seed-${i}` }),
  ).map((m) => ({ ...m, getText: () => String(m.content ?? '') }));

  const history = {
    append: (m: unknown) => void liveMessages.push(m as { role?: string; content?: unknown }),
    pop: (): unknown => {
      calls.push('history.pop');
      return liveMessages.pop();
    },
    getLength: () => liveMessages.length,
    at: (i: number): unknown => liveMessages[i],
    // MANDATORY — preprocess() calls this right after append (pinned-harness note carried over from arcC suite).
    getMessagesArray: () => liveMessages as unknown[],
  };

  const compressHistory = jest.fn(async (_messages: unknown[]) => {
    calls.push('compressHistory');
    return [{ role: 'assistant', content: '[compressed]' }];
  });
  const resetTokenCache = jest.fn(() => void calls.push('resetTokenCache'));

  const guardStub: Record<string, unknown> = {
    countTokens: async (..._args: unknown[]) => opts.tokenCount,
    getTokenLimit: () => opts.maxTokens,
    getThreshold: () => Math.floor(opts.maxTokens * 0.9),
    compressHistory,
    resetTokenCache,
  };
  if (opts.continuity !== undefined) {
    guardStub.generateSessionContinuity = jest.fn(async (_msgs: unknown[]) => opts.continuity ?? null);
  }

  const ctl = {
    pullHistory: async () => history,
    getGlobalPluginConfig: (_schematics: unknown) => ({
      get: (key: string): unknown => {
        switch (key) {
          case 'autoTrackingEnabled': return true;
          case 'documentRAG': return false; // fast return path after Step 0.6 — deterministic prompt
          case 'temporalAwareness': return false;
          case 'contextGuardForceSummaryOnCompress': return opts.forceSummary;
          default: return undefined;
        }
      },
    }),
    client: {}, // no .llm → model auto-detection skipped (matches production catch-path)
  };

  const userMessage = { getText: async () => 'hello there', getFiles: () => [] } as unknown as Parameters<typeof preprocess>[1];
  return { guard: guardStub, ctl, calls, compressHistory, resetTokenCache, userMessage, liveMessages };
}

/** One-shot swap of what the probe tool returns (tierB convention). */
function stubProbeImplementation(implementation: (...args: unknown[]) => Promise<unknown>): void {
  mockTextProcessingTools.registerTextProcessingTools.mockImplementationOnce(() => [
    { ...PROBE_TOOL, implementation },
  ]);
}

/** Hermetic controller for the toolsProvider surface — everything OFF except textProcessing + compaction (tierB shape). */
function createHermeticController(opts: { compaction?: boolean } = {}): unknown {
  const base: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_CONFIG)) base[key] = false;
  base.textProcessing = true;
  if (opts.compaction !== undefined) base.compactionEnabled = opts.compaction;
  return {
    getGlobalPluginConfig: jest.fn().mockReturnValue({
      get: (key: string) => base[key],
      set: jest.fn(),
      subscribe: jest.fn(),
      getAll: () => ({ ...base }),
    }),
    stateManager: { getState: jest.fn().mockReturnValue({}), setState: jest.fn() },
    logger: { info: jest.fn(), error: jest.fn(), debug: jest.fn(), warn: jest.fn() },
    context: {},
  } as unknown;
}

async function getProbeImplementation(controllerOpts?: Parameters<typeof createHermeticController>[0]): Promise<(...args: unknown[]) => Promise<unknown>> {
  const tools = (await toolsProvider(createHermeticController(controllerOpts) as never)) as Array<{ name?: string; implementation?: (...a: unknown[]) => Promise<unknown> }>;
  const probe = tools.find((t) => t.name === PROBE_TOOL.name);
  expect(probe).toBeDefined(); // loud failure if the mock registry ID ever diverges from toolsProvider's import
  return (probe as { implementation: (...args: unknown[]) => Promise<unknown> }).implementation!;
}

describe('CTX-ZIPPER DEFER (11.12) — PART B boundary compression', () => {
  afterEach(() => {
    setContextGuard(null);
    persistMock().mockReset();
    spillMock.mockClear();
    mockTextProcessingTools.registerTextProcessingTools.mockClear();
    TokenStatsManager.resetMidLoopDelta();
    jest.restoreAllMocks();
  });

  it('detection TRUE: wire-affecting stages skipped while the session-memory half still fires exactly once', async () => {
    setCtxZipperDetectedForTests(true); // explicit re-pin — no implicit module state in behavioral assertions
    const harness = createHarness({ tokenCount: 31500, maxTokens: 30000, forceSummary: true, continuity: SAMPLE_SUMMARY }); // > threshold (27000) → PART B block entered
    setContextGuard(harness.guard as never);

    expect.assertions(9);
    const flushSpy = jest.spyOn(autoTracker, 'flushActionsToMemory').mockImplementation(async () => 0);
    try {
      await preprocess(harness.ctl as never, harness.userMessage);

      // SESSION-MEMORY HALF (KEEP list): checkpoint/Arc-C structured save runs under deferral — ctx-zipper does not write ai_toolbox session memory.
      expect(flushSpy).toHaveBeenCalledTimes(1);
      const generate = harness.guard.generateSessionContinuity as jest.Mock;
      expect(generate).toHaveBeenCalledTimes(1);
      expect(persistMock()).toHaveBeenCalledTimes(1);
      expect(persistMock().mock.calls[0][0]).toEqual(SAMPLE_SUMMARY);

      // WIRE-AFFECTING STAGES (DEFER list): nothing compression-shaped ran, and the host history was never touched.
      expect(harness.compressHistory).not.toHaveBeenCalled();
      expect(harness.resetTokenCache).not.toHaveBeenCalled(); // post-compression recount belongs to a compression that did not happen
      expect(harness.calls).not.toContain('history.pop'); // no pop/append rebuild — wire history intact (ctx-zipper owns the wire)
      expect(harness.calls).not.toContain('compressHistory');
      expect(harness.liveMessages[0]?.content ?? null).toBe('seed-0'); // first seed survived in place — history NOT rebuilt to '[compressed]'
    } finally {
      flushSpy.mockRestore();
    }
  });

  it('detection FALSE (mid-suite flip): native behavior intact in the SAME process — compressHistory + rebuild fire', async () => {
    // Proves production keys off LIVE detector output per preprocess call, not an import-time capture: flipping the
    // hook flips behavior with no module re-creation. Native-path detail pins live in arcCCompressionWiring/precompressSnapshot.
    setCtxZipperDetectedForTests(false);
    const harness = createHarness({ tokenCount: 31500, maxTokens: 30000, forceSummary: false, continuity: SAMPLE_SUMMARY });
    setContextGuard(harness.guard as never);

    expect.assertions(4);
    await preprocess(harness.ctl as never, harness.userMessage);

    expect(harness.compressHistory).toHaveBeenCalledTimes(1); // PART B compression ran natively
    expect(harness.calls).toContain('history.pop'); // the pop/append rebuild fired — wire history WAS touched
    expect(harness.resetTokenCache).toHaveBeenCalledTimes(1); // post-compression recount reset ran
    expect(harness.liveMessages.map((m) => m.content)).toEqual(['[compressed]']); // rebuilt to exactly the compressed marker array
  });
});

describe('CTX-ZIPPER DEFER (11.12) — toolsProvider inline spill cap', () => {
  beforeEach(() => {
    TokenStatsManager.resetMidLoopDelta(); // fresh turn state — no baseline/delta leaks between cases
    TokenStatsManager.setUnrecoverableWindowForTests(false); // latch hygiene regardless of what earlier tests left behind
  });

  it('detection TRUE: oversized string result passes through byte-identical; spillTextIfNeeded NEVER invoked (ctx-zipper toolOffload owns it)', async () => {
    setCtxZipperDetectedForTests(true);
    const BIG = 'x'.repeat(20_000); // safely above any plausible inline cap — the GATE decides, not the size math
    stubProbeImplementation(async () => BIG);

    const call = await getProbeImplementation({ compaction: true }); // compactionEnabled !== false conjunct open; guard stays OFF (spill gate is structurally independent of it)
    const result = await call({}, undefined);

    expect(typeof result).toBe('string'); // string payloads flow through untouched (no object envelope → no executedTool stamp)
    expect(result).toBe(BIG); // byte-identical pass-through — deferred to the companion plugin's offload store
    expect(spillMock).not.toHaveBeenCalled(); // the inline cap is fully deferred, not merely bypassed by size math
  });

  it('detection FALSE: native inline spill fires — spillTextIfNeeded invoked with the full payload', async () => {
    setCtxZipperDetectedForTests(false);
    const BIG = 'x'.repeat(20_000);
    stubProbeImplementation(async () => BIG);

    const call = await getProbeImplementation({ compaction: true });
    const result = await call({}, undefined);

    expect(spillMock).toHaveBeenCalledTimes(1); // native path keeps its own cap — one spill owner, never two at once
    expect(String(spillMock.mock.calls[0][0])).toBe(BIG); // full payload handed over; compaction/preview decisions stay inside the real impl
    expect(result).toBe('[spill-mock:20000]'); // the mocked return flows back through the wrapper untouched
  });
});