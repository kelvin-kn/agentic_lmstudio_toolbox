/**
 * 08.12 ROBUST-FALLBACK arc — pins for the GITHUB_TOKEN resolution chain that replaced the env-only gate.
 *   CONTEXT: `setx GITHUB_TOKEN …` only reaches processes spawned with a FRESH environment block; on Windows the LM Studio plugin host
 *   can easily keep running with a stale (pre-setx) block even after restarts, and extension/tool toggles cannot change that — they are registration flags inside the SAME process, not respawns.
 *   The old gate failed with no recovery path short of fighting Windows env inheritance forever.
 *   FIX: two-source resolution chain, tested directly via the GITHUB_TOKEN_FILE override + a fake temp file (no fs mocks needed):
 *     1) `process.env.GITHUB_TOKEN` (trimmed)                                   — classic path, still first for CI/devtooling parity;
 *     2) `%USERPROFILE%\.secrets\github_token.txt`, overridable via `$GITHUB_TOKEN_FILE`; raw single-line gho_… PAT with BOM/whitespace-tolerant parsing (# comments + blank lines allowed).
 *   Resolution is fresh per call by design (no module cache) so rotating a PAT does not require an LM Studio restart. Owner runs jest per house rule — verified here with tsc --noEmit only.
 */

import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';

import { normalizeGitHubTokenText, resolveGitHubToken } from '../src/tools/gitGithubTools';

describe('normalizeGitHubTokenText (pure parser pins)', () => {
  test('plain single-line token survives untouched', () => {
    expect(normalizeGitHubTokenText('gho_ABCDEF0123456789\n')).toBe('gho_ABCDEF0123456789');
  });

  test('CRLF endings and padded lines are trimmed (Notepad-on-Windows scenario)', () => {
    expect(normalizeGitHubTokenText('   gho_XYZ123 \r\n')).toBe('gho_XYZ123');
  });

  test('UTF-8 BOM prefix (PowerShell Add-Content default) does NOT corrupt the token', () => {
    expect(normalizeGitHubTokenText('\uFEFFgho_BOMed000\n')).toBe('gho_BOMed000');
  });

  test('# comment lines and blank lines are skipped, first real line wins', () => {
    const file = '# paste your raw gho_ PAT below — this whole file stays private\n\n# (line still starts with a hash)\ngho_AFTER_COMMENTS\n';
    expect(normalizeGitHubTokenText(file)).toBe('gho_AFTER_COMMENTS');
  });

  test('empty / comment-only / whitespace-only files yield null (absent, never an empty token)', () => {
    expect(normalizeGitHubTokenText('')).toBeNull();
    expect(normalizeGitHubTokenText('\n   \r\n')).toBeNull();
    expect(normalizeGitHubTokenText('# nothing here\n# really\n')).toBeNull();
  });

  test('only the FIRST meaningful line is taken — trailing junk after a newline is ignored', () => {
    expect(normalizeGitHubTokenText('gho_FIRST\nanything-else-does-not-matter\n')).toBe('gho_FIRST');
  });
});

describe('resolveGitHubToken (resolution-chain pins)', () => {
  const ENV_KEY = 'GITHUB_TOKEN';
  const FILE_KEY = 'GITHUB_TOKEN_FILE';
  let tmpDir = '';
  let tokenFile = '';
  let savedEnv: string | undefined;
  let savedFileEnv: string | undefined;

  beforeEach(() => {
    // Isolate from BOTH ambient sources so a developer machine (or CI) with its own GITHUB_TOKEN/file cannot skew results.
    savedEnv = process.env[ENV_KEY];
    savedFileEnv = process.env[FILE_KEY];
    delete process.env[ENV_KEY];

    tmpDir = mkdtempSync(path.join(os.tmpdir(), 'gh-token-gate-'));
    tokenFile = path.join(tmpDir, 'token.txt');
    // Default: point the override at a NONEXISTENT file inside an empty temp root → nothing resolves unless a test creates it.
    process.env[FILE_KEY] = path.join(tmpDir, 'does-not-exist-' + Date.now() + '.txt');
  });

  afterEach(() => {
    if (savedEnv === undefined) delete process.env[ENV_KEY]; else process.env[ENV_KEY] = savedEnv;
    if (savedFileEnv === undefined) delete process.env[FILE_KEY]; else process.env[FILE_KEY] = savedFileEnv;
    rmSync(tmpDir, { recursive: true, force: true });
  });

  test('no env + no file → null (callers surface the actionable dual-source error)', () => {
    expect(resolveGitHubToken()).toBeNull();
  });

  test('file wins when env is absent', () => {
    writeFileSync(tokenFile, 'gho_FROM_FILE_123\n');
    process.env[FILE_KEY] = tokenFile;
    expect(resolveGitHubToken()).toBe('gho_FROM_FILE_123');
  });

  test('env WINS over the file when both exist (classic setx setups keep their value)', () => {
    writeFileSync(tokenFile, 'gho_SHOULD_LOSE\n');
    process.env[FILE_KEY] = tokenFile;
    process.env[ENV_KEY] = 'gho_FROM_ENV_WINNER '; // deliberately trailing space → trim must kick in
    expect(resolveGitHubToken()).toBe('gho_FROM_ENV_WINNER');
  });

  test('blank/whitespace env is treated as ABSENT and falls through to the file', () => {
    writeFileSync(tokenFile, 'gho_THE_FILE_ONE\n');
    process.env[FILE_KEY] = tokenFile;
    process.env[ENV_KEY] = '   \t ';
    expect(resolveGitHubToken()).toBe('gho_THE_FILE_ONE');
  });

  test('BOM + comment-laden PowerShell-style file still yields the raw PAT', () => {
    writeFileSync(tokenFile, '\uFEFF# my gho_ classic PAT\n\r\n gho_PS_FORMATTED \r\n');
    process.env[FILE_KEY] = tokenFile;
    expect(resolveGitHubToken()).toBe('gho_PS_FORMATTED');
  });

  test('a file containing only comments counts as absent (no silent empty-string auth header)', () => {
    writeFileSync(tokenFile, '# just notes\n# second line\n');
    process.env[FILE_KEY] = tokenFile;
    expect(resolveGitHubToken()).toBeNull();
  });
});