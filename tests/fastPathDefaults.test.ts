/**
 * Speed contract: the expensive per-turn scaffolding is opt-in.
 *
 * Regression guard for the "plugin makes models extremely slow" report:
 * preprocess() used to pull history, resolve the model and count tokens on
 * every single turn even when ContextGuard was disabled, and it ran the
 * auto-tracker analysis regardless of autoTrackingEnabled.
 */

import { preprocess, setContextGuard } from '../src/promptPreprocessor';
import { autoTracker } from '../src/autoTracker';

function harness(options: { contextGuardEnabled: boolean; autoTrackingEnabled: boolean }) {
  const countTokens = jest.fn(async () => 42);
  const guard = {
    countTokens,
    getTokenLimit: () => 1000,
    getThreshold: () => 900,
    updateConfig: jest.fn(),
    setLMClient: jest.fn(),
    setTokenLimitFromModel: jest.fn(async () => undefined),
    compressHistory: jest.fn(async () => []),
    resetTokenCache: jest.fn(),
  };

  const values: Record<string, unknown> = {
    contextGuardEnabled: options.contextGuardEnabled,
    autoTrackingEnabled: options.autoTrackingEnabled,
    documentRAG: false,
    temporalAwareness: false,
    language: 'en',
  };

  const ctl = {
    pullHistory: jest.fn(async () => ({
      append: jest.fn(),
      getLength: () => 0,
      at: () => undefined,
      getMessagesArray: () => [],
    })),
    getGlobalPluginConfig: () => ({ get: (key: string) => values[key] }),
    client: {},
  };

  const userMessage = {
    getText: async () => 'hello there',
    getFiles: () => [],
  };

  return { ctl, userMessage, guard, countTokens };
}

describe('fast path defaults', () => {
  afterEach(() => {
    setContextGuard(null);
    jest.restoreAllMocks();
  });

  it('skips history and token counting when ContextGuard is off', async () => {
    const h = harness({ contextGuardEnabled: false, autoTrackingEnabled: false });
    setContextGuard(h.guard as never);
    const analyze = jest.spyOn(autoTracker, 'analyzeMessage');
    const update = jest.spyOn(autoTracker, 'updateConfig');

    const out = await preprocess(h.ctl as never, h.userMessage as never);

    expect(String(out)).toContain('hello there');
    expect(h.ctl.pullHistory).not.toHaveBeenCalled();
    expect(h.countTokens).not.toHaveBeenCalled();
    expect(h.guard.setTokenLimitFromModel).not.toHaveBeenCalled();
    expect(analyze).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ autoTrackingEnabled: false }); // tracker is explicitly parked
  });

  it('runs the existing pipeline when ContextGuard is enabled', async () => {
    const h = harness({ contextGuardEnabled: true, autoTrackingEnabled: false });
    setContextGuard(h.guard as never);

    await preprocess(h.ctl as never, h.userMessage as never);

    expect(h.ctl.pullHistory).toHaveBeenCalledTimes(1);
    expect(h.countTokens).toHaveBeenCalledTimes(1);
  });
});
