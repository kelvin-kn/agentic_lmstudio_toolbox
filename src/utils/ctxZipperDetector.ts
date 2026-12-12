/**
 * CTX-ZIPPER DETECTOR (11.12, owner directive) — installation probe for the companion plugin
 * `ai-toolbox-ctx-zipper` (owner crunch3r).
 *
 * WHY: LM Studio core forbids tools-provider + predictionLoopHandler inside one plugin, so context
 * compression lives in a SECOND package that hooks the generation loop and compresses IN PLACE —
 * the only mechanism that can actually shrink what reaches the model. When it is installed,
 * ai_toolbox's own compression machinery (PART B boundary compression, oversized-tool-result spill
 * cap) becomes redundant spectator work and defers to it; when it is NOT installed, ai_toolbox
 * keeps its native behavior unchanged (solo operation stays fully supported).
 *
 * Detection method: LM Studio installs plugins under <home>/.lmstudio/extensions/plugins/<owner>/<name>/
 * with a manifest.json — verified on the owner machine 11.12 (crunch3r/ai-toolbox-ctx-zipper present).
 * There is NO official cross-plugin discovery API in @lmstudio/sdk, so this filesystem scan IS the
 * detection; it is memoized once per process lifetime (plugin installs do not change mid-session —
 * a plugin reload re-evaluates), and ANY failure (missing dir, permissions, unexpected layout)
 * resolves to NOT-installed = the safe default that preserves ai_toolbox's native behavior.
 */

import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Plugin name as published (manifest.json `name` field) — the scan target under any owner dir. */
const CTX_ZIPPER_PLUGIN_NAME = 'ai-toolbox-ctx-zipper';

/** null = not yet probed this process; true/false = memoized probe result. */
let cachedInstalled: boolean | null = null;

/** True when an installed ai-toolbox-ctx-zipper plugin directory (with manifest.json) is found. */
export function isCtxZipperInstalled(): boolean {
  if (cachedInstalled !== null) return cachedInstalled;
  try {
    const pluginsRoot = join(homedir(), '.lmstudio', 'extensions', 'plugins');
    for (const owner of readdirSync(pluginsRoot)) {
      const candidate = join(pluginsRoot, owner, CTX_ZIPPER_PLUGIN_NAME, 'manifest.json');
      if (existsSync(candidate)) {
        cachedInstalled = true;
        console.log(`[AI Toolbox] [CTX-ZIPPER-DETECT] ai-toolbox-ctx-zipper detected under "${owner}" — deferring compression duties (PART B boundary compression + tool-result spill cap) to it`);
        return true;
      }
    }
  } catch {
    // No plugins dir / unreadable layout — fall through to the safe default below.
  }
  cachedInstalled = false;
  return false;
}

/** Test hook (house convention): force or clear the memoized probe result for hermetic suites. */
export function setCtxZipperDetectedForTests(installed: boolean | null): void {
  cachedInstalled = installed;
}