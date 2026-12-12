/**
 * FIX B (09.10, owner GO) — TIER B: pre-emptive mid-loop COMPRESSION at PREEMPTIVE_COMPRESSION_PERCENT = 95% of the
 * model window. Pins the toolsProvider wrapper behavior that fills the rung MISSING between tier-2's ~90% forced SAVE
 * (memory only, never shrinks context) and the model's 100% hard stop — before this a run-away turn crossing 90% mid-loop
 * accumulated straight to the wall (happened twice on 09.10 until the owner enlarged the context window):
 *   - trigger ON/OFF incl. strict `contextGuardEnabled === true` gate + exact 95% boundary (>= inclusive; one token below silent)
 *   - full success path: compressMidLoop() called with PART-parity opts, host history pop/append SWAP via the duck-typed
 *     ctx.client.llm.history() handle, post-compression setTurnMessages republish + recount-based baseline re-publish
 *   - once-per-turn idempotency across many tool results ("two [TIER-2-COMPACT] fires in one turn = defect")
 *   - INDEPENDENCE from tier-2's forced-save latch: at >=95% BOTH tier-2 save and B compaction fire in the SAME turn
 *   - ≤10 published messages → deterministic skip, latch holds even if the list grows same-turn
 *   - stub guard WITHOUT compressMidLoop → silent deterministic skip (tier-2 on the SAME fake still works)
 *   - failure non-fatal: rejecting compressMidLoop never breaks or delays a successful tool call; result + executedTool intact
 *   - outcome.compressed=false (internal recount below trigger) → no swap attempted, deterministic log
 *
 * Harness: same wrapper-integration pattern as tests/tier2MidLoopSave.test.ts — ONE registration module (textProcessingTools)
 * replaced with a probe tool so no real implementation runs; the guard instance swapped via setContextGuard(). Projection math:
 * the wrapper computes projected BEFORE recordToolResult for this pass (first pass delta ≈ 0):
 *   projected = baseline + getMidLoopDeltaTokens() + estimateTokensFromChars(payloadChars) + FOOTER_TOKEN_ESTIMATE(=25).
 */
// Owner-disable (11.12): the swap+recount machinery is DEFAULT-OFF in production — this suite stubs a working host and opts in via setMidLoopHostSwapRecountForTests(true) in beforeEach below.
import { toolsProvider, resetForcedSaveFlagForTests, resetMidLoopCompactionFlagForTests, setMidLoopHostSwapRecountForTests } from '../src/toolsProvider.js';
import { setContextGuard } from '../src/promptPreprocessor.js';
import { TokenStatsManager, estimateTokensFromChars } from '../src/tokenStatsManager.js';
import { getToolOverheadChars } from '../src/toolOverhead.js'; // CTX-EST B2 (31.10): the fresh-count expectation derives tool-def overhead through the SAME function the wrapper reads live — one source of truth, no re-typed literal
import { FOOTER_TOKEN_ESTIMATE } from '../src/utils/contextUsageFooter.js';
import { DEFAULT_CONFIG } from '../src/config.js';

// Probe registration — registry-ID identity per house rule (same as tier2MidLoopSave / contextUsageFooter suites).
const DEFAULT_PROBE_TOOL = {
  name: 'tierb_probe_tool',
  description: 'Test-only probe for FIX B wrapper integration (fake, no side effects).',
  parameters: { type: 'object', properties: {} },
} as const;

jest.mock('./__mocks__/textProcessingTools.js', () => ({
  registerTextProcessingTools: jest.fn((): Array<Record<string, unknown>> => [
    { ...DEFAULT_PROBE_TOOL, implementation: async (): Promise<Record<string, unknown>> => ({ success: true }) },
  ]),
}));

// Canonical persist path — tier-2 can fire in this suite (the independence test WANTS it to); mock keeps writes hermetic.
jest.mock('../src/sessionSummaryPersist.js', () => ({
  persistGeneratedSessionSummary: jest.fn(),
}));

const mockTextProcessingTools = require('./__mocks__/textProcessingTools.js') as {
  registerTextProcessingTools: jest.Mock;
};
const mockPersistModule = require('../src/sessionSummaryPersist.js') as {
  persistGeneratedSessionSummary: jest.Mock;
};
const mockPersist = mockPersistModule.persistGeneratedSessionSummary;

/** One-shot swap of what the probe tool returns, consumed by the NEXT provider run in this test. */
function stubProbeImplementation(implementation: (...args: unknown[]) => Promise<unknown>): void {
  mockTextProcessingTools.registerTextProcessingTools.mockImplementationOnce(() => [
    { ...DEFAULT_PROBE_TOOL, implementation },
  ]);
}

/** Fake ContextGuard exposing the FIX B surface (compressMidLoop + countTokens for the wrapper's recount).
 * CTX-EST B1 (31.10, owner GO): optional `threshold` — when provided the guard ALSO exposes getThreshold(), so the
 * wrapper's intra-turn latch branch (`typeof compactGuard.getThreshold === 'function'`) goes live; absent it keeps
 * its deterministic typeof-gate skip in every pre-existing test (zero behavior delta for them). */
function makeCompactGuard(impl: (...args: unknown[]) => Promise<unknown> | unknown, countResult = 20_000, threshold?: number): {
  guard: Record<string, unknown>;
  compact: jest.Mock;
  count: jest.Mock;
} {
  const compact = jest.fn(impl);
  const count = jest.fn(async () => countResult);
  const surface: Record<string, unknown> = { compressMidLoop: compact, countTokens: count };
  if (threshold !== undefined) surface.getThreshold = () => threshold; // only-when-provided per stored spec — the typeof gate is exactly what production duck-checks
  return { guard: surface as unknown as Record<string, unknown>, compact, count };
}

/** Fake ContextGuard exposing BOTH tier-2 and FIX B surfaces — the independence test needs both on one instance. */
function makeBothGuard(impl: (...args: unknown[]) => Promise<unknown> | unknown): {
  guard: Record<string, unknown>;
  generate: jest.Mock;
  compact: jest.Mock;
} {
  const generate = jest.fn(async () => ({ task_description: 't' }) as never);
  const count = jest.fn(async () => 20_000);
  const compact = jest.fn(impl);
  return { guard: { generateSessionContinuity: generate, compressMidLoop: compact, countTokens: count } as unknown as Record<string, unknown>, generate, compact };
}

/** Duck-typed host history (the shape the wrapper's PluginContextLike hop reaches): mutable length + append log.
 * FIX #2 (30.10): optional `at` view — when present, each i-th message exposes a getText() returning fixed 64-char text
 * so the fresh host-history recount is deterministic (freshChars = len×64 + tool-overhead); absent ⇒ the wrapper takes
 * its documented keep-pre-compression-baseline fallback (pinned below). */
const HOST_MSG_TEXT_LEN = 64; // per-message getText() payload length for the at-view — expected values derive from this, never a re-typed literal
function makeHostHistory(initialLength: number, withAtView = false): { obj: object; appended: unknown[]; state: { len: number } } {
  const state = { len: initialLength };
  const appended: unknown[] = [];
  return {
    state,
    appended,
    obj: {
      at: withAtView ? (() => ({ getText: () => 'H'.repeat(HOST_MSG_TEXT_LEN) })) : undefined, // constant payload — uniform for every index
      getLength: () => state.len,
      pop: (): void => {
        state.len -= 1;
      },
      append: (m: unknown): void => {
        state.len += 1;
        appended.push(m);
      },
    },
  };
}

/** Build a fake turn list of role/content pairs — the wrapper only reads length + passes it through. */
function makeTurnMessages(count: number): Array<Record<string, unknown>> {
  return Array.from({ length: count }, (_, i) => ({ role: 'user', content: `m${i}` }));
}

describe('FIX B (09.10) — pre-emptive mid-loop compression @95% — wrapper integration', () => {
  const LIMIT = 64_000; // tokens — mirrors the 64k window used across tier-2/footer suites
  const PERCENT = 90; // tier-2's default contextGuardCompressionPercent (present so BOTH tiers can fire where intended)
  const B_LINE = (LIMIT * 95) / 100; // 60_800 — PREEMPTIVE_COMPRESSION_PERCENT is a fixed module constant in toolsProvider

  function createHermeticController(opts: {
    guardEnabled?: boolean | undefined;
    percent?: number | string | undefined;
    footer?: boolean;
    compaction?: boolean;
    forceSummary?: boolean | undefined;
  } = {}): unknown {
    const base: Record<string, unknown> = {};
    for (const key of Object.keys(DEFAULT_CONFIG)) {
      base[key] = false; // everything OFF except textProcessing + the toggles under test — hermetic registration
    }
    base.textProcessing = true;
    base.contextGuardEnabled = opts.guardEnabled; // default undefined → strict `=== true` gate must SKIP (pinned below)
    if (opts.percent !== undefined) base.contextGuardCompressionPercent = opts.percent;
    if (opts.compaction !== undefined) base.compactionEnabled = opts.compaction;
    if (opts.forceSummary !== undefined) base.contextGuardForceSummaryOnCompress = opts.forceSummary; // STRICT ===true gate under test
    base.contextUsageFooter = opts.footer ?? false; // OFF by default — B independence from the footer gate is structural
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
    const probe = tools.find((t) => t.name === 'tierb_probe_tool');
    expect(probe).toBeDefined(); // loud failure if the mock registry ID ever diverges from toolsProvider's import
    return (probe as { implementation: (...args: unknown[]) => Promise<unknown> }).implementation!;
  }

  beforeEach(() => {
    TokenStatsManager.resetMidLoopDelta(); // fresh turn state — no baseline/limit/delta/message-list leaks between cases
    TokenStatsManager.setUnrecoverableWindowForTests(false); // CTX-EST B3 (31.10): the LATCH is module state too — every test must start with a provably clear window regardless of what earlier tests left behind
    resetForcedSaveFlagForTests(); // re-arm tier-2's independent latch (module state in toolsProvider.ts)
    resetMidLoopCompactionFlagForTests(); // re-arm FIX B's independent latch
    setMidLoopHostSwapRecountForTests(true); // Owner-disable (11.12) opt-in: production default is OFF — this suite stubs a working host, so the machinery must be explicitly enabled here; module state re-asserted per test (same hygiene convention as the latch resets above)
    setContextGuard(null); // no guard installed unless a test installs its fake explicitly
    mockPersist.mockReset();
    mockTextProcessingTools.registerTextProcessingTools.mockClear();
  });

  afterEach(() => {
    TokenStatsManager.clearActiveToolCallsForTests();
    setContextGuard(null);
    jest.restoreAllMocks(); // release any console spies (probe/factory jest.fn() state is per-test by design)
  });

  it('fires ONCE at projected >= 95%: compressMidLoop with PART-parity opts, host-history swap, republish + recount', async () => {
    const replacement = makeTurnMessages(14); // post-compression array the fake produces (summary msg + keepLast-style tail)

    // FIX #2 (30.10): the keep-baseline fallback WARN is what this re-target pins — console.warn must be spied from the top of the test call
    const warnSpyFixB = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { guard, compact, count } = makeCompactGuard(async () => ({ compressed: true, messages: replacement }), 20_000);
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // +payload est(16 chars)=5 + footer 25 → projected 61_530 ≥ 60_800
    const published = makeTurnMessages(24);
    TokenStatsManager.setTurnMessages(published);

    const host = makeHostHistory(24); // pre-compression host history length (the wrapper pops it to zero first)
    const call = await getProbeImplementation({ guardEnabled: true, percent: PERCENT, compaction: true });
    const result = (await call({}, { client: { llm: { history: async () => host.obj } } })) as Record<string, unknown>;

    expect(result.executedTool).toBe('tierb_probe_tool'); // tool outcome flows through normally
    expect(compact).toHaveBeenCalledTimes(1);
    const [passedMessages, passedOpts] = compact.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(passedMessages).toEqual(published); // the published live list is what gets summarized…
    expect(passedOpts.compactionEnabled).toBe(true); // …pruning ON per controller (forwarding fidelity)
    expect(passedOpts.forceSummaryOnCompress).toBe(false); // strict gate: false base → false forwarded (not truthy-coerced)
    expect(passedOpts.maxTokens).toBe(LIMIT);
    expect(typeof passedOpts.currentTokens).toBe('number');
    expect((passedOpts.currentTokens as number)).toBeGreaterThanOrEqual(B_LINE);

    // Host history swap — EXACTLY PART B's pop-to-zero/append pattern: old 24 gone, the replacement array in.
    expect(host.state.len).toBe(replacement.length);
    expect(host.appended).toEqual(replacement);
    expect(TokenStatsManager.getTurnMessages()).toEqual(replacement);
    // FIX #2 (30.10, owner GO) — contract re-target: the old pin measured the REMOVED compressed-array recount
    // (compactGuard.countTokens(outcome.messages)) — that stale-LOW republish WAS the defect: both per-turn latches already consumed ⇒ rest of turn blind to the 100% wall. New contract on a stub whose host history exposes no .at() view: keep PRE-COMPRESSION baseline (stale-HIGH, conservative) + warn; countTokens must NEVER run now.
    expect(count).not.toHaveBeenCalled();
    expect(TokenStatsManager.getTurnBaseline()).toBe(61_500); // unchanged pre-compression value — stale-HIGH is the conservative direction (PART B catch-path parity)
    expect(TokenStatsManager.getMaxContextTokens()).toBe(LIMIT);
    const fix2Fallback = [...warnSpyFixB.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('[TIER-2-COMPACT]'));
    // Owner-requested disable (11.12): the "recount unavailable" warn was REMOVED from src/toolsProvider.ts — the branch is now silent by design; pin INVERTED to assert SILENCE. Behavior pins above unchanged: stale-HIGH baseline kept, countTokens never runs.
    expect(fix2Fallback.some((l) => l.includes('FIX #2 fresh host-history recount unavailable'))).toBe(false);
  });

  it('fires INCLUSIVELY at exactly projected === limit*95/100 and stays silent one token below', async () => {
    // Exact-threshold construction (tier-2 boundary pattern): probe returns a 100-char STRING, so on the first pass
    // projected = baseline + est(100) + FOOTER_TOKEN_ESTIMATE — exactly the wrapper's math with delta ≈ 0.
    const exactBaseline = B_LINE - (estimateTokensFromChars(100) + FOOTER_TOKEN_ESTIMATE);

    stubProbeImplementation(async () => 'x'.repeat(100));
    const { guard: g1, compact: c1 } = makeCompactGuard(async () => ({ compressed: true, messages: makeTurnMessages(4) }));
    setContextGuard(g1);
    TokenStatsManager.setTurnEvaluation(exactBaseline, LIMIT); // → projected exactly 60_800
    TokenStatsManager.setTurnMessages(makeTurnMessages(20));
    const call1 = await getProbeImplementation({ guardEnabled: true });
    await call1({}, undefined); // no ctx client — the no-swap fallback path (still a valid success outcome)
    expect(c1).toHaveBeenCalledTimes(1); // >= is inclusive at the exact line

    TokenStatsManager.resetMidLoopDelta(); // fresh turn window…
    resetMidLoopCompactionFlagForTests(); // …and re-arm (mirrors the provider-entry convention the new run performs)
    const { guard: g2, compact: c2 } = makeCompactGuard(async () => ({ compressed: true, messages: makeTurnMessages(4) }));
    setContextGuard(g2);
    TokenStatsManager.setTurnEvaluation(exactBaseline - 1, LIMIT); // → projected one token below the line
    TokenStatsManager.setTurnMessages(makeTurnMessages(20));
    const call2 = await getProbeImplementation({ guardEnabled: true });
    await call2({}, undefined);
    expect(c2).not.toHaveBeenCalled(); // strictly below → silent; PART B at the next user message still covers it
  });

  it('stays SILENT in the 90–95% band — tier-2 territory, not B\'s (compaction stays at the boundary or >=95%)', async () => {
    const { guard, compact } = makeCompactGuard(async () => ({ compressed: true, messages: makeTurnMessages(10) }));
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(57_600, LIMIT); // exactly tier-2's default 90% line + payload est+footer ≈ 90.1% < 95%

    const call = await getProbeImplementation({ guardEnabled: true, percent: PERCENT });
    await call({}, undefined);
    expect(compact).not.toHaveBeenCalled(); // B must NOT preempt below its fixed 95 line — that would fight tier-2's design split
  });

  it('is idempotent once per turn across many tool results (two [TIER-2-COMPACT] fires in one turn = defect)', async () => {
    const replacement = makeTurnMessages(10);
    let calls = 0;
    const { guard, compact } = makeCompactGuard(async () => {
      calls += 1;
      return { compressed: true, messages: replacement };
    }, 20_000);
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // above the B line before the first result…
    TokenStatsManager.setTurnMessages(makeTurnMessages(30)); // …and stays above it on every later pass (fresh payload each time)

    const call = await getProbeImplementation({ guardEnabled: true });
    for (let i = 0; i < 3; i += 1) {
      await call({}, undefined);
    }
    expect(compact).toHaveBeenCalledTimes(1); // latch: exactly one pre-emptive compression per turn, no matter how many results
    expect(calls).toBe(1);
  });

  it('fires INDEPENDENTLY of the tier-2 forced save — at >=95% BOTH run in the SAME turn (two latches, two facts)', async () => {
    mockPersist.mockResolvedValue({ saved: true });
    const replacement = makeTurnMessages(10);
    const { guard, generate, compact } = makeBothGuard(async () => ({ compressed: true, messages: replacement }));
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // crosses BOTH the 90% tier-2 line AND the fixed 95% B line
    TokenStatsManager.setTurnMessages(makeTurnMessages(24)); // >10 → both consumers have something to work on

    const call = await getProbeImplementation({ guardEnabled: true, percent: PERCENT });
    await call({}, undefined);

    expect(generate).toHaveBeenCalledTimes(1); // tier-2 forced save fired…
    expect(compact).toHaveBeenCalledTimes(1); // …AND the pre-emptive compaction fired — INDEPENDENT latches by design. A save at ~90%
    // must not suppress compression at ~95%, and vice versa; the republished post-compression baseline drops later
    // projections under both gates for this turn anyway.
  });

  it('skips deterministically when ≤10 messages are published — latch holds even if the list grows same-turn', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const { guard, compact } = makeCompactGuard(async () => ({ compressed: true, messages: [] }));
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // B line crossed…
    TokenStatsManager.setTurnMessages(makeTurnMessages(8)); // …but nothing summarizable past keepLast(10) yet

    const call = await getProbeImplementation({ guardEnabled: true });
    await call({}, undefined);
    expect(compact).not.toHaveBeenCalled();
    const skips = [...logSpy.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('[TIER-2-COMPACT]'));
    expect(skips.some((l) => l.includes('compression skipped this pass'))).toBe(true);

    TokenStatsManager.setTurnMessages(makeTurnMessages(40)); // a later result SAME turn publishes enough…
    await call({}, undefined);
    expect(compact).not.toHaveBeenCalled(); // …the latch still holds — no late fire (same one-shot semantics as tier-2's gate-5)
  });

  it('skips silently on a stub guard WITHOUT compressMidLoop while tier-2 on the SAME fake still fires', async () => {
    mockPersist.mockResolvedValue({ saved: true });
    const generate = jest.fn(async () => ({ task_description: 't' }) as never); // NO compressMidLoop key → typeof gate skips B
    setContextGuard({ generateSessionContinuity: generate } as unknown as Record<string, unknown>);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT);
    TokenStatsManager.setTurnMessages(makeTurnMessages(24));

    const call = await getProbeImplementation({ guardEnabled: true, percent: PERCENT });
    const result = (await call({}, undefined)) as Record<string, unknown>;
    expect(result.executedTool).toBe('tierb_probe_tool'); // no throw on the unimplemented-method path…
    expect(generate).toHaveBeenCalledTimes(1); // …and tier-2 is unaffected — stub-safe by construction for tests + legacy builds
  });

  it('treats a compressMidLoop rejection as non-fatal: warn, result intact with executedTool stamp', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    const boom = new Error('synthetic compression failure');
    const { guard, compact } = makeCompactGuard(async () => {
      throw boom;
    });
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // B line crossed…
    TokenStatsManager.setTurnMessages(makeTurnMessages(24)); // …rejection must not reach the tool caller

    const call = await getProbeImplementation({ guardEnabled: true });
    const result = (await call({}, undefined)) as Record<string, unknown>; // direct await is the no-throw pin (jest 30 lesson)
    expect(result).toMatchObject({ success: true, executedTool: 'tierb_probe_tool' }); // tool outcome fully intact

    const telemetry = [...warnSpy.mock.calls, ...logSpy.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('[TIER-2-COMPACT]'));
    expect(telemetry.some((l) => l.includes('Mid-loop compression failed (non-fatal)'))).toBe(true); // failure names itself in the log
  });

  it('when compressMidLoop reports compressed=false — NO swap, no recount, deterministic "no compression ran" log', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    // compressMidLoop's internal authoritative recount came in below its own trigger — nothing ran (safe direction).
    const { guard } = makeCompactGuard(async () => ({ compressed: false, messages: [] }));
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT);
    const published = makeTurnMessages(24);
    TokenStatsManager.setTurnMessages(published);

    const host = makeHostHistory(24);
    const call = await getProbeImplementation({ guardEnabled: true });
    await call({}, { client: { llm: { history: async () => host.obj } } });

    expect(host.appended).toHaveLength(0); // NO swap attempted — the untouched original history stays authoritative…
    expect(host.state.len).toBe(24); // …and the published list is unchanged (no republish of a no-op)…
    expect(TokenStatsManager.getTurnMessages()).toEqual(published); // …with no recount-driven baseline rewrite.
    const logs = [...logSpy.mock.calls, ...warnSpy.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('[TIER-2-COMPACT]'));
    expect(logs.some((l) => l.includes('no compression ran this pass'))).toBe(true); // wrapper-side deterministic line
  });

  it('skips when contextGuardEnabled is NOT strictly true (undefined/false — even with the B line crossed)', async () => {
    for (const value of [false, undefined]) {
      const { guard, compact } = makeCompactGuard(async () => ({ compressed: true, messages: [] }));
      setContextGuard(guard);

      TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // B line crossed — gate must still refuse
      TokenStatsManager.setTurnMessages(makeTurnMessages(24));
      const call = await getProbeImplementation({ guardEnabled: value as boolean });
      await call({}, undefined);
      expect(compact).not.toHaveBeenCalled(); // strict `=== true` mirrors tier-2/PART B — harness stubs return undefined for unknown keys

      TokenStatsManager.resetMidLoopDelta(); // fresh window per sub-case (module-state hygiene)
    }
  });

  it('forwards the STRICT Arc-C flag: contextGuardForceSummaryOnCompress === true reaches compressMidLoop opts', async () => {
    const replacement = makeTurnMessages(10);
    const { guard, compact } = makeCompactGuard(async () => ({ compressed: true, messages: replacement }), 20_000);
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT);
    TokenStatsManager.setTurnMessages(makeTurnMessages(24));

    const call = await getProbeImplementation({ guardEnabled: true, forceSummary: true });
    await call({}, undefined);

    expect(compact).toHaveBeenCalledTimes(1);
    const [, passedOpts] = compact.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(passedOpts.forceSummaryOnCompress).toBe(true); // strict ===true read forwarded verbatim — Arc C gate parity with PART B
  });

  it('CTX-EST B2 (31.10): at-view FRESH recount is ADOPTED as the baseline and the intra-turn latch ARMS with a model-visible NEW-chat notice', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    // Step 1 — provider run (default probe impl): primes the tool-overhead cache for THIS suite's one-tool signature and yields the wrapped implementation.
    const call = await getProbeImplementation({ guardEnabled: true });

    // freshCount derives EXACTLY like the wrapper does on this path: post-swap length 14 × at-view payload (64 chars) + tool-def overhead, through the shared density estimator — never a re-typed literal.
    const replacement = makeTurnMessages(14);
    const freshChars = 14 * HOST_MSG_TEXT_LEN + getToolOverheadChars();
    const freshCount = estimateTokensFromChars(freshChars);

    // Step 2 — guard WITH getThreshold one token below the projected adoption ⇒ intra-turn window proven unrecoverable.
    const { guard, compact, count } = makeCompactGuard(async () => ({ compressed: true, messages: replacement }), 20_000, freshCount - 1);
    setContextGuard(guard);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT); // +payload est(16 chars)=5 + footer 25 → projected ≈ 61_530 ≥ B_LINE (same construction as the re-targeted pin above)
    const published = makeTurnMessages(24); // > keepLast(10) ⇒ compression runs for real this pass
    TokenStatsManager.setTurnMessages(published);

    const host = makeHostHistory(24, true); // at-view ON: getText() present ⇒ the fresh recount path is LIVE (the whole point of this pin)
    const result = (await call({}, { client: { llm: { history: async () => host.obj } } })) as Record<string, unknown>;

    expect(result.executedTool).toBe('tierb_probe_tool'); // tool outcome flows through normally…
    expect(compact).toHaveBeenCalledTimes(1); // …compression ran…
    expect(host.state.len).toBe(replacement.length); // …the at-view host history was swapped to the 14-message replacement…
    // FRESH adoption: baseline republished from the live recount — NOT the removed compressed-array path (countTokens stays uncalled on this branch by design) and not the pre-compression value.
    expect(count).not.toHaveBeenCalled();
    expect(TokenStatsManager.getTurnBaseline()).toBe(freshCount);
    expect(TokenStatsManager.getMaxContextTokens()).toBe(LIMIT);
    // LATCH TRUE: adopted fresh count ≥ threshold ⇒ window proven unrecoverable intra-turn…
    expect(TokenStatsManager.getUnrecoverableWindow()).toBe(true);
    const latchLines = [...logSpy.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('[TIER-2-COMPACT]'));
    expect(latchLines.some((l) => l.includes('intra-turn unrecoverable window PROVEN'))).toBe(true); // …and the deterministic log line fired…
    // …with a model-visible notice riding this ONE plain-object envelope, telling the user to start a NEW chat.
    const notice = result.context_guard_notice;
    expect(typeof notice).toBe('string');
    expect((notice as string).length).toBeGreaterThan(0);
    expect(notice).toContain('NEW chat');
  });

  it('CTX-EST B2 sub-cases (31.10): getThreshold ABOVE the fresh count ⇒ latch stays FALSE + no notice; getThreshold ABSENT ⇒ branch silent, adoption unchanged', async () => {
    // Sub-case a — threshold present but one token ABOVE the adopted fresh count: the intra-turn condition fails…
    const callA = await getProbeImplementation({ guardEnabled: true });
    const replacementA = makeTurnMessages(14);
    const freshCountA = estimateTokensFromChars(14 * HOST_MSG_TEXT_LEN + getToolOverheadChars());
    const { guard: gA, compact: cA } = makeCompactGuard(async () => ({ compressed: true, messages: replacementA }), 20_000, freshCountA + 50);
    setContextGuard(gA);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT);
    TokenStatsManager.setTurnMessages(makeTurnMessages(24));
    const hostA = makeHostHistory(24, true);
    const resultA = (await callA({}, { client: { llm: { history: async () => hostA.obj } } })) as Record<string, unknown>;

    expect(cA).toHaveBeenCalledTimes(1); // adoption still happens — the fresh recount is independent of the latch math…
    expect(TokenStatsManager.getTurnBaseline()).toBe(freshCountA); // …same adopted baseline…
    expect(TokenStatsManager.getUnrecoverableWindow()).toBe(false); // …but NO latch (fresh count < threshold)…
    expect(resultA.context_guard_notice).toBeUndefined(); // …and NO model-visible notice (the E-house-rule counterpart of the negative branch)

    TokenStatsManager.setUnrecoverableWindowForTests(false); // module-state hygiene between sub-cases inside ONE test — beforeEach cannot see here; the latch flag (not provenance) is what must be provably reset for sub-case b's assertions

    // Sub-case b — getThreshold ABSENT: the wrapper's typeof gate skips the branch silently; adoption is unaffected and no line claims a proven window.
    const callB = await getProbeImplementation({ guardEnabled: true });
    const logSpyB = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const freshCountB = estimateTokensFromChars(14 * HOST_MSG_TEXT_LEN + getToolOverheadChars());
    const { guard: gB, compact: cB } = makeCompactGuard(async () => ({ compressed: true, messages: replacementA }), 20_000); // NO third arg
    setContextGuard(gB);

    TokenStatsManager.setTurnEvaluation(61_500, LIMIT);
    TokenStatsManager.setTurnMessages(makeTurnMessages(24));
    const hostB = makeHostHistory(24, true);
    const resultB = (await callB({}, { client: { llm: { history: async () => hostB.obj } } })) as Record<string, unknown>;

    expect(cB).toHaveBeenCalledTimes(1);
    expect(TokenStatsManager.getTurnBaseline()).toBe(freshCountB); // adoption identical with or without getThreshold…
    expect(TokenStatsManager.getUnrecoverableWindow()).toBe(false); // …latch untouched (no getThreshold ⇒ no proof possible)…
    expect(resultB.context_guard_notice).toBeUndefined(); // …and silence — the [TIER-2-COMPACT] PROVEN line must NOT appear without a threshold to prove against.
    const provenLines = [...logSpyB.mock.calls].map((c) => String(c[0])).filter((l) => l.includes('intra-turn unrecoverable window PROVEN'));
    expect(provenLines).toHaveLength(0);
  });
});
