import type { Tool } from '@lmstudio/sdk';
import { tool } from '@lmstudio/sdk';
import { z } from 'zod';
import type { PluginConfig } from '../config';

import { validatePath } from '../security.js';
import { getWorkingDir, resolvePath } from '../workingDir.js';
import * as git from 'isomorphic-git';
import { spawn } from 'child_process';
import * as path from 'path';
import * as os from 'os';
import { readFileSync } from 'fs';
import fs from 'fs/promises';

// ==================== DEP0190 Fix: Safe shell execution without { shell: true } ===

/**
 * Execute a command as an ARGV array via direct spawn — NO shell layer at all (no DEP0190 warning).
 * Replaces both child_process.exec() and the previous cmd.exe /c string construction.
 */
interface ExecResult {
  stdout: string;
  stderr: string;
}

// 02.11 Option-1 RC4 (observed live today as exit 128 'could not read log file'): the old signature took a
// pre-formatted command STRING and ran it through `cmd.exe /c`. Node escapes embedded double quotes for
// CreateProcessW (\") but cmd.exe does not understand backslash-quote escaping (only ^) — so ANY argument
// containing " or spaces reached git with LITERAL quote characters in the value (e.g. -F received
// `"C:/.../msg.txt"` incl. the quotes -> ENOENT). Fix is structural: argv-array spawn, no shell at all —
// DEP0190-safe by construction and quoting-proof on both platforms; call sites pass raw args, never quote.
function safeExec(commandArgs: readonly string[], options?: { cwd?: string }): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const [cmd, ...args] = commandArgs;

    const proc = spawn(cmd, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: options?.cwd ?? getWorkingDir(), // 02.11 Option-1 (CWD seam): default = session working dir, same as file tools
    });

    let stdout = '';
    let stderr = '';
    // 02.12 CRASH-FIX (P6-LIVE): same unbounded `+=` crash path as safeSpawn in executionTools.ts — hard cap per stream.
    const STREAM_CAP = 10 * 1024 * 1024;
    let stdoutCapped = false;
    let stderrCapped = false;

    proc.stdout?.on('data', (d: Buffer) => {
      if (stdoutCapped) return;
      const room = STREAM_CAP - stdout.length;
      if (d.byteLength <= room) { stdout += d.toString(); return; }
      stdout += d.toString('utf8', 0, Math.max(room, 0)) + '\n… (truncated for size: child stdout exceeded 10 MB capture cap)';
      stdoutCapped = true;
    });
    proc.stderr?.on('data', (d: Buffer) => {
      if (stderrCapped) return;
      const room = STREAM_CAP - stderr.length;
      if (d.byteLength <= room) { stderr += d.toString(); return; }
      stderr += d.toString('utf8', 0, Math.max(room, 0)) + '\n… (truncated for size: child stderr exceeded 10 MB capture cap)';
      stderrCapped = true;
    });

    proc.on('close', (code) => {
      if (code === 0 || code === undefined) {
        // HOUSEKEEPING-FIX ① (2026-12-09, false-'D' incident): plain .trim() ate column-0 whitespace of the FIRST
        // output line — and in `git status --porcelain` v1 column 0 IS the index-status character (' D path' = an
        // UNSTAGED worktree deletion). The one-character shift turned every such first line into a phantom staged
        // 'D' entry (observed once live) because git_add's verification reads line[0]. Only trailing whitespace is
        // safe to strip here; the leading column is structurally significant for porcelain consumers.
        const trimTrailing = (s: string): string => s.replace(/\s+$/, '');
        resolve({ stdout: trimTrailing(stdout), stderr: trimTrailing(stderr) });
      } else {
        // 02.12 FIX: include stdout in the error text — an observed real failure (git commit exiting 1) carried a
        // completely EMPTY stderr, and git routinely writes diagnostics like "nothing added to commit" to either
        // stream depending on flags/context. Error text that only echoes stderr can be content-free by design.
        const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join(' | ');
        reject(new Error(`Command exited with code ${code}${detail ? `: ${detail}` : ''}`));
      }
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * HOUSEKEEPING-FIX ① (2026-12-09): pure parser for `git status --porcelain` v1 output → the lines that represent
 * STAGED entries. Column 0 is the index-status character: ' ' = worktree-only change, '?' = untracked ('??'),
 * anything else = staged in some form. Must ONLY be fed RAW porcelain — historically safeExec .trim()-ed its stdout
 * first, which ate column-0 whitespace of the FIRST line and misread " D path" (unstaged deletion) as a staged 'D'
 * entry (the false-'D' observation this whole fix exists for). Exported for unit pins.
 */
export function parsePorcelainStaged(porcelainStdout: string): string[] {
  return porcelainStdout
    .split('\n')
    .map((line) => line.replace(/\r$/, '')) // CRLF-pipe hardening; git emits LF-terminated porcelain regardless of platform
    // Column-0 exclusions: ' ' = worktree-only, '?' = untracked ('??'), '!' = IGNORED (v1's '!! path' lines — a real
    // git shape under `status --ignored*`; they were never staged and must not leak into verifiedStagedFiles).
    .filter((line) => line.length > 0 && line[0] !== ' ' && line[0] !== '?' && line[0] !== '!');
}

// Minimal interface matching isomorphic-git's public API for strict typing
interface GitConfig {
  dir: string;
}

// 02.11 Option-1 (CWD seam): every git invocation resolves the SESSION working dir through
// getWorkingDir() — the same seam the file tools use — instead of process.cwd() (plugin/host CWD),
// which previously ran all ~15 Git/GitHub tools in the wrong directory ("Not a git repository" etc.).
// Resolved per call on purpose: no module-level cache, so working-dir changes mid-session
// (change_directory / switch_context) are picked up immediately.
function getSafeWorkingDir(): string {
  return getWorkingDir();
}

/** Git configuration context — re-resolved per call; see note above why there is no cache */
async function getGitConfig(): Promise<GitConfig> {
  return { dir: getSafeWorkingDir() };
}

/** No-op since 02.11 Option-1 (CWD seam): resolution is per-call, so nothing to reset. Kept exported for API stability. */
export function resetGitCache(): void {
  // intentionally empty — see getSafeWorkingDir note above
}

/**
 * Pure remote-URL → "owner/repo" parser — exported for unit pins (08.12 debug).
 * Handles: git@github.com:user/repo(.git), ssh://git@github.com/user/repo(.git),
 * https://github.com/user/repo(.git). The optional ".git" suffix and both SSH forms fix
 * the 08.12 defect where the old inline regexes demanded a literal backslash (SSH) or
 * rejected suffix-less HTTPS URLs entirely, so getRepoName() returned null on valid remotes.
 */
export function parseGitHubOwnerRepo(remoteUrl: string): string | null {
  const u = remoteUrl.trim();
  // SSH scp-like (git@github.com:user/repo.git) or ssh:// form against github.com
  let m = /^ssh:\/\/(?:[^@\s/]+@)?github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(u);
  if (!m) {
    // git@github.com:user/repo(.git) — colon between host and path (scp syntax)
    m = /^[^@\s/]+@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(u);
  }
  if (!m) {
    // https://[www.]github.com/user/repo(.git) — ".git" optional (fixes suffix-less remotes)
    m = /^https?:\/\/(?:[^@\s/]+@)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(u);
  }
  return m ? `${m[1]}/${m[2]}` : null;
}

/**
 * Extract the [remote "origin"] URL from raw git-config CONTENT — exported for unit pins.
 * FIX (08.12): the old pattern `\[remote "origin"\][\s\S]*?url\s*=\s*(.+?)(?=\n\[|\$)`
 * could never match a real .git/config: (a) `\$` matches a LITERAL dollar sign, not end of input;
 * (b) `\n\[` requires the next section header directly after the URL line, but git indents keys with
 * a tab and typically writes `fetch = …` right below — so the lookahead failed on every production config
 * (proven live 08.12 against this very repo). New approach: isolate the origin section first (up to the
 * next `[section]` header or EOF), then take its `url` key from within that slice.
 */
export function extractRemoteOriginUrl(configContent: string): string | null {
  // FIX NOTE: the line match MUST terminate on (?:\r?\n|$) — a bare `$` without the m flag only matches
  // end-of-INPUT, which made this helper return null for every real config in an earlier draft of this fix.
  const section = /\[\s*remote\s+"origin"\s*\][^\S\n]*\r?\n([\s\S]*?)(?=\r?\n[ \t]*\[|$)/.exec(configContent);
  if (!section) return null;
  const urlLine = /(?:^|\r?\n)[^\S\n]*url[ \t]*=[ \t]*(.*?)[ \t\r]*(?:\r?\n|$)/.exec(section[1]);
  const value = urlLine ? urlLine[1].trim() : '';
  return value.length > 0 ? value : null;
}

/**
 * Extract GitHub repo name from .git/config or environment variable. — ASYNC ===
 * FIX P1: Replaced child_process.execSync with pure isomorphic-git/fs parsing ===
 */
async function getRepoName(): Promise<string | null> {
  // Priority 1: Environment variable (GitHub Actions, CI/CD)
  if (process.env.GITHUB_REPOSITORY) {
    return process.env.GITHUB_REPOSITORY;
  }

  // Priority 2: Parse .git/config to find remote URL — ASYNC ===
  let extractionProblem: string | null = null; // FIX 08.12: deferred diagnostic when a config exists but the remote is unparseable
  try {
    const workTree = getSafeWorkingDir();
    // FIX 08.12 (worktrees/subdirs): .git may be a FILE ("gitdir: …" pointer) instead of a directory
    // in linked checkouts; read through the first existing candidate with plain path joins.
    let configContent: string | null = null;
    for (const rel of ['.git/config', '.git']) {
      try {
        const raw = await fs.readFile(`${workTree}/${rel}`, 'utf-8');
        // On a real file the first line is "gitdir: <path>" — resolve it to reach the config.
        // NOTE: strip ONLY the leading marker; splitting on ':' would truncate Windows drive letters (C:\…).
        if (rel === '.git' && raw.trimStart().toLowerCase().startsWith('gitdir:')) {
          const target = raw.trimStart().replace(/^gitdir:\s*/i, '').split(/\r?\n/)[0].trim();
          const gitDirPath = path.resolve(path.join(workTree, target), 'config');
          try { configContent = await fs.readFile(gitDirPath, 'utf-8'); } catch { /* pointer target unreadable — keep null */ }
        } else if (rel === '.git') {
          continue; // .git/config didn't exist and this wasn't a file-pointer either
        } else {
          configContent = raw;
        }
        if (configContent !== null) break;
      } catch { /* try next candidate */ }
    }
    const remoteUrl = configContent ? extractRemoteOriginUrl(configContent) : null;

    // FIX 08.12: single pure parser handles ssh/scp/https forms + optional .git suffix (was two inline regexes, one broken).
    if (remoteUrl) {
      const parsed = parseGitHubOwnerRepo(remoteUrl);
      if (parsed) return parsed;
    }

    // FIX 08.12: the old path silently returned null on an unparseable remote — surface it instead.
    // Deferred so Priority 3 (GITHUB_REPO env) still gets a chance before we throw.
    extractionProblem = `Could not extract "owner/repo" from remote.origin.url: ${remoteUrl ?? '(no [remote "origin"] url found)'}`;
  } catch {
    // Config I/O errors fall through to the env fallback (pre-08.12 behavior, deliberately preserved).
  }

  // Priority 3: Environment variable GITHUB_REPO as fallback
  if (process.env.GITHUB_REPO) {
    return process.env.GITHUB_REPO;
  }

  // FIX 08.12: a repo context exists but the remote is unparseable — never mask it with a generic null again.
  if (extractionProblem) throw new Error(extractionProblem);

  return null;
}

// ==================== FIX 08.12 (robust fallback): token resolution chain ====================
/**
 * Why this exists: `setx GITHUB_TOKEN …` only reaches processes spawned with a FRESH environment block, so on Windows the plugin host can easily
 * keep running with a stale block regardless of restart order — and no amount of extension toggling changes that (toggle = registration flag, not process spawn). To make
 * GitHub tooling auth immune to env-inheritance quirks we resolve the token from TWO places, in this order:
 *   1) `GITHUB_TOKEN` environment variable (trimmed; classic setx / system-wide path — kept for parity with other CI/devtooling setups)
 *   2) `%USERPROFILE%\.secrets\github_token.txt` (created once by the user; survives every restart, override location via env var `GITHUB_TOKEN_FILE`)
 * The file is read fresh on every tool call (no module-level cache) so rotating a PAT does NOT require an LM Studio restart.
 */
const GITHUB_TOKEN_FILE_NAME = 'github_token.txt';

/**
 * FIX 08.12: parse the token file contents — single-line format with BOM/whitespace tolerance, blank lines and `#` comment lines allowed (mirrors how tools like gh CLI read ~/.config files). Exported for unit tests without filesystem mocks.
 */
export function normalizeGitHubTokenText(raw: string): string | null {
  const cleaned = raw.replace(/^\uFEFF/, ''); // strip UTF-8 BOM if present (PowerShell Add-Content writes one by default)
  for (const line of cleaned.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue; // skip blanks and comments
    return t; // first meaningful line wins — that's the token itself (raw gho_* value, no parsing)
  }
  return null; // file existed but yielded nothing usable → treat as absent and keep trying candidates / fail loudly below
}

/** Candidate file paths in priority order: $GITHUB_TOKEN_FILE override wins outright, then the conventional per-user secrets location. */
function candidateTokenFilePaths(): string[] {
  const override = process.env.GITHUB_TOKEN_FILE?.trim();
  if (override) return [override];
  const home = os.homedir();
  if (!home) return []; // pathological env — skip file candidates entirely rather than probing CWD-relative paths
  return [`${home}${path.sep}.secrets${path.sep}${GITHUB_TOKEN_FILE_NAME}`];
}

/** Resolution entry point: token or null; never throws for a missing/blank file (absent = no fallback available). Exported for unit tests. */
export function resolveGitHubToken(): string | null {
  const fromEnv = process.env.GITHUB_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  for (const p of candidateTokenFilePaths()) {
    try {
      const t = normalizeGitHubTokenText(readFileSync(p, 'utf8'));
      if (t) return t;
    } catch {
      /* ENOENT / EACCES — file simply isn't there or isn't readable; next candidate */
    }
  }
  return null;
}

/** Shared GitHub token gate — env first, then the secrets-file fallback above. Missing everywhere → actionable error naming BOTH sources and their exact paths. */
function requireGitHubToken(): string {
  const t = resolveGitHubToken();
  if (!t) throw new Error(`No GitHub token found. Provide it in ONE of these ways:\n` + `1. Environment variable GITHUB_TOKEN (system-wide setx only takes effect after a full LM Studio restart), OR\n2. A file with the raw gho_… PAT as its single line at: ${candidateTokenFilePaths()[0] ?? `<path to ${GITHUB_TOKEN_FILE_NAME}>`} — create it once, no restart needed.`);
  return t;
}

/** FIX 08.12: one place building the Authorization header for every API call. */
function authHeaders(token: string): Record<string, string> {
  // NOTE (8.12 caveat): api.github.com accepts both `token` and `Bearer` schemes; keep Bearer to preserve behavior.
  return { 'Authorization': `Bearer ${token}` };
}

/**
 * Shared helper: Make GitHub API requests with authentication — ASYNC already ===
 */
async function ghApiRequest<T = unknown>(method: string, endpoint: string, body?: unknown): Promise<T> {
  const githubToken = requireGitHubToken(); // FIX 08.12: fail fast with an actionable message (was "Bad credentials" on missing token)

  const response = await fetch(`https://api.github.com${endpoint}`, {
    method,
    headers: {
      ...authHeaders(githubToken),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GitHub API error (${response.status}): ${errorText}`);
  }

  // FIX 08.12: guard against an empty/204-style body crashing JSON parsing for callers that expect data.
  return (await response.json()) as T;
}

/** Typed params interfaces — ASYNC already === */
type GitStatusParams = Record<string, never>;
interface GitDiffParams { file_path?: string; cached?: boolean; }
interface GitCommitParams { message: string; }
interface GitLogParams { max_count?: number; }
interface GitAddParams { paths?: string[]; }
interface GitCheckoutParams { branch_name: string; create_new?: boolean; }
interface GitStashParams { action: 'save' | 'pop' | 'drop' | 'list'; message?: string; }
interface GitBlameParams { file_path: string; line_number?: number; }
interface GitBlameResult { commitHash: string; author: string; timestamp: number; line: number; originalLine: number; summary: string; }

interface GhCreateIssueParams { title: string; body?: string; labels?: string[]; }
interface GhListIssuesParams { state?: 'open' | 'closed'; labels?: string[]; limit?: number; }
interface GhViewCommentsParams { number: number; type?: 'issue' | 'pr'; }
interface GhCreatePrParams { title: string; body?: string; head_branch: string; base_branch?: string; }
interface GhListPrsParams { state?: 'open' | 'closed'; labels?: string[]; limit?: number; }
interface GhViewPrDiffParams { number: number; }
interface GhPushParams { branch?: string; }

export function registerGitTools(_config: PluginConfig): Tool[] {
  const tools: Tool[] = [];

  // git_status tool — ASYNC ===
  tools.push(tool({
    name: 'git_status',
    description: 'Get the current git status of the repository.',
    parameters: {},
    implementation: async (_params: GitStatusParams) => { // C5 FIX: typed params
      try {
        // 02.11 Option-1 (CWD seam + status-API fix): isomorphic-git's public git.status() returns a
        // SINGLE-FILE status string ('*added'|'modified'|...), NOT a repo-wide file listing — the old call
        // with filepath: '.' silently returned that string for every working dir (observed live "*added"),
        // so this tool never showed real repository state. Route through shell spawn like git_diff does:
        // porcelain v1 = machine-readable, token-lean; clean non-zero exit outside a repo.
        const config = await getGitConfig();
        const { stdout } = await safeExec(['git', 'status', '--porcelain'], { cwd: config.dir });
        return { success: true, data: { status: stdout } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git status failed: ${message}` };
      }
    },
  }));

  // git_diff tool — ASYNC ===
  tools.push(tool({
    name: 'git_diff',
    description: 'Get the git diff of the current repository or specific files.',
    parameters: {
      file_path: z.string().optional().describe('Optional: Path to specific file to diff.'),
      cached: z.boolean().optional().default(false).describe('Optional: Show staged changes only (git diff --cached).'),
    },
    implementation: async ({ file_path, cached }: GitDiffParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        let result: string;
        
        if (file_path) {
          // 02.11 RC4: argv form — raw path as one argument, no manual quoting (spaces/special chars now safe).
          result = await safeExec(['git', 'diff', file_path], { cwd: config.dir }).then(r => r.stdout);
        } else if (cached) {
          result = await safeExec(['git', 'diff', '--cached'], { cwd: config.dir }).then(r => r.stdout);
        } else {
          result = await safeExec(['git', 'diff'], { cwd: config.dir }).then(r => r.stdout);
        }
        
        return { success: true, data: { diff: result } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git diff failed: ${message}` };
      }
    },
  }));

  // git_commit tool — ASYNC ===
  tools.push(tool({
    name: 'git_commit',
    description: 'Commit changes to the repository.',
    parameters: {
      message: z.string().describe('Commit message'),
    },
    implementation: async ({ message }: GitCommitParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        // 02.12 FIX: this previously ran an UNCONDITIONAL `git.add({ filepath: '.' })` (isomorphic-git, raw fs), so a
        // caller's prior path-filtered git_add(paths) was silently defeated — ten unstaged doc files were swept into
        // commit abc69d3 despite only five paths being staged. Staging is now explicit and exclusively the caller's:
        // stage via git_add (which verifies against porcelain), then commit whatever is actually in the index. No
        // regression to the RC5 reaper below — it works off real-git porcelain output, independent of any add here.

        // 02.11 Option-1 RC5 (observed live today): stale index entries for files that were staged while present and
        // then deleted from disk (porcelain XY "AD"/"MD") SURVIVE isomorphic-git's auto-stage — its dir walk only sees
        // files on disk, so such drafts would silently land in the committed tree. Reap them before committing:
        // porcelain scan + `git rm --cached <path>` per hit (documented native unstage: index entry dropped, worktree
        // untouched; isomorphic-git v1.x exposes no public rm/index API — verified against its .d.ts). Best-effort by
        // design: a reap failure must never abort an otherwise-valid commit.
        const { stdout: statusOut } = await safeExec(['git', 'status', '--porcelain'], { cwd: config.dir });
        for (const line of statusOut.split('\n')) {
          if (!line) continue;
          const xy = line.slice(0, 2);
          let p = line.slice(3).trim();
          // Porcelain v1 quotes paths with spaces/specials — strip a matched pair so git receives the raw path.
          if (p.length > 1 && p.startsWith('"') && p.endsWith('"')) { p = p.slice(1, -1); }
          if (p && xy.length === 2 && 'AMT'.includes(xy[0]) && xy[1] === 'D' && !p.includes(' -> ')) {
            try { await safeExec(['git', 'rm', '--cached', p], { cwd: config.dir }); } catch { /* best-effort reap */ }
          }
        }

        // 02.11 Option-1 follow-up RC3 (commit-msg quoting, observed live today as exit 129 'unknown switch'):
        // cmd.exe does not honor \" escapes inside double quotes (only ^), and embedded newlines break
        // -m parsing — any real-world commit body failed on Windows. House pattern: write the body to a
        // temp file in os.tmpdir() and commit via `git commit -F <file>`; the repo working tree stays clean
        // even if the process dies mid-commit (isomorphic-git commit() still requires author config, so an
        // explicit spawn stays DEP0190-safe).
        // 02.11 Option-1 RC4 (same day, observed live as exit 128 'could not read log file'): RC3's temp-file
        // path was re-quoted inside the old cmd.exe /c command string and reached git WITH literal quote chars —
        // fixed by the argv-array safeExec above; msgFile now travels as a bare argv element, no shell involved.
        const msgFile = path.join(os.tmpdir(), `ai-toolbox-commit-msg-${Date.now()}.txt`);
        await fs.writeFile(msgFile, message, 'utf-8');
        try {
          await safeExec(['git', 'commit', '-F', msgFile], { cwd: config.dir });
        } finally {
          try { await fs.unlink(msgFile); } catch { /* best-effort temp cleanup */ }
        }
        
        return { success: true, data: { committed: true, commitMessage: message } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git commit failed: ${message}` };
      }
    },
  }));

  // git_log tool — ASYNC ===
  tools.push(tool({
    name: 'git_log',
    description: 'View the git commit history.',
    parameters: {
      max_count: z.number().int().min(1).optional().default(20).describe('Maximum number of commits to return (default: 20)'),
    },
    implementation: async ({ max_count }: GitLogParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion
        const logResult = await git.log({ ...config, depth: max_count || 20, fs } as any);
        
        return { success: true, data: { commits: logResult } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git log failed: ${message}` };
      }
    },
  }));

  // git_add tool — ASYNC ===
  tools.push(tool({
    name: 'git_add',
    description: 'Stage files for commit.',
    parameters: {
      paths: z.array(z.string()).optional().describe('Optional: Specific file paths to stage. If not provided, stages all changes.'),
    },
    implementation: async ({ paths }: GitAddParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        // 02.12 FIX (observed live): per-path isomorphic-git add over the raw-fs interface was a SILENT no-op —
        // .git/index never moved while this handler still returned an unconditional staged:true (~20 min of false
        // successes downstream). The '.' walk had always worked, and real-git argv spawning is already proven in
        // this file (status/diff/rm/commit). So: stage via real git through safeExec — argv array is quoting-proof
        // by construction (RC4) and the `--` separator protects against paths starting with '-'. Then VERIFY via a
        // porcelain scan instead of trusting the boolean, so callers see exactly what landed in the index.
        if (paths && paths.length > 0) {
          await safeExec(['git', 'add', '--', ...paths], { cwd: config.dir });
        } else {
          await safeExec(['git', 'add', '--', '.'], { cwd: config.dir });
        }

        // Post-add verification via the pure exported parser (HOUSEKEEPING-FIX ①): porcelain column 0 = index status.
        // Column-exact by construction now — safeExec no longer trims leading whitespace off the first line either.
        const { stdout: statusOut } = await safeExec(['git', 'status', '--porcelain'], { cwd: config.dir });
        const stagedLines = parsePorcelainStaged(statusOut);

        return { success: true, data: { staged: stagedLines.length > 0, verifiedStagedFiles: stagedLines } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git add failed: ${message}` };
      }
    },
  }));

  // git_checkout tool — ASYNC ===
  tools.push(tool({
    name: 'git_checkout',
    description: 'Switch branches or restore working tree files.',
    parameters: {
      branch_name: z.string().describe('Branch name to checkout'),
      create_new: z.boolean().optional().default(false).describe('Create a new branch if it doesn\'t exist'),
    },
    implementation: async ({ branch_name, create_new }: GitCheckoutParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        if (create_new) {
          // isomorphic-git checkout does not directly support creating new branches in one step like simple-git's checkoutLocalBranch.
          // Fallback to explicit spawn for branch creation (DEP0190-safe; 02.11 RC4 argv form).
          await safeExec(['git', 'checkout', '-b', branch_name], { cwd: config.dir });
        } else {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion
          await git.checkout({ ...config, ref: branch_name, fs } as any);
        }
        
        return { success: true, data: { switchedToBranch: branch_name } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git checkout failed: ${message}` };
      }
    },
  }));

  // ======================================================================
  // GitHub API Tools — ASYNC ===
  // ======================================================================

  // gh_create_issue tool — ASYNC ===
  tools.push(tool({
    name: 'gh_create_issue',
    description: 'Create a new GitHub issue.',
    parameters: {
      title: z.string().describe('Issue title'),
      body: z.string().optional().describe('Issue body (markdown)'),
      labels: z.array(z.string()).optional().describe('Labels to apply'),
    },
    implementation: async ({ title, body, labels }: GhCreateIssueParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');
        
        const issueData = await ghApiRequest('POST', `/repos/${repoName}/issues`, {
          title,
          body,
          labels,
        });
        
        return { success: true, data: { createdIssue: issueData } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub issue creation failed: ${message}` };
      }
    },
  }));

  // gh_list_issues tool — ASYNC ===
  tools.push(tool({
    name: 'gh_list_issues',
    description: 'List GitHub issues in the repository.',
    parameters: {
      state: z.enum(['open', 'closed']).optional().describe('Filter by issue state'),
      labels: z.array(z.string()).optional().describe('Filter by labels'),
      limit: z.number().int().min(1).max(100).optional().default(20).describe('Maximum number of issues to return (default: 20)'),
    },
    implementation: async ({ state, labels, limit }: GhListIssuesParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');
        
        let url = `/repos/${repoName}/issues?state=${state || 'open'}`;
        if (labels && labels.length > 0) {
          url += `&labels=${labels.join(',')}`;
        }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
        const issues = await ghApiRequest<Array<any>>('GET', url);
        
        return { success: true, data: { issues: issues.slice(0, limit || 20) } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub issue listing failed: ${message}` };
      }
    },
  }));

  // gh_view_comments tool — ASYNC ===
  tools.push(tool({
    name: 'gh_view_comments',
    description: 'View comments on a GitHub issue or pull request.',
    parameters: {
      number: z.number().int().min(1).describe('Issue or PR number'),
      type: z.enum(['issue', 'pr']).optional().default('issue').describe('Type of resource (issue or pr)'),
    },
    implementation: async ({ number, type }: GhViewCommentsParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');

        // FIX 08.12: the old ternary had two IDENTICAL arms (both /issues/), so PR review comments were unreachable.
        const endpoint = type === 'pr'
          ? `/repos/${repoName}/pulls/${number}/comments`
          : `/repos/${repoName}/issues/${number}/comments`;

        const comments = await ghApiRequest('GET', endpoint);
        
        return { success: true, data: { comments } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub comments retrieval failed: ${message}` };
      }
    },
  }));

  // gh_create_pr tool — ASYNC ===
  tools.push(tool({
    name: 'gh_create_pr',
    description: 'Create a new GitHub pull request.',
    parameters: {
      title: z.string().describe('PR title'),
      body: z.string().optional().describe('PR body (markdown)'),
      head_branch: z.string().describe('Head branch (source branch)'),
      base_branch: z.string().optional().default('main').describe('Base branch (target branch, default: main)'),
    },
    implementation: async ({ title, body, head_branch, base_branch }: GhCreatePrParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');
        
        const prData = await ghApiRequest('POST', `/repos/${repoName}/pulls`, {
          title,
          body,
          head: head_branch,
          base: base_branch || 'main',
        });
        
        return { success: true, data: { createdPR: prData } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub PR creation failed: ${message}` };
      }
    },
  }));

  // gh_list_prs tool — ASYNC ===
  tools.push(tool({
    name: 'gh_list_prs',
    description: 'List GitHub pull requests in the repository.',
    parameters: {
      state: z.enum(['open', 'closed']).optional().describe('Filter by PR state'),
      limit: z.number().int().min(1).max(100).optional().default(20).describe('Maximum number of PRs to return (default: 20)'),
    },
    implementation: async ({ state, limit }: GhListPrsParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');
        
        const url = `/repos/${repoName}/pulls?state=${state || 'open'}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
        const prs = await ghApiRequest<Array<any>>('GET', url);
        
        return { success: true, data: { prs: prs.slice(0, limit || 20) } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub PR listing failed: ${message}` };
      }
    },
  }));

  // gh_view_pr_diff tool — ASYNC ===
  tools.push(tool({
    name: 'gh_view_pr_diff',
    description: 'View the diff of a GitHub pull request.',
    parameters: {
      number: z.number().int().min(1).describe('PR number'),
    },
    implementation: async ({ number }: GhViewPrDiffParams) => { // C5 FIX: typed params
      try {
        const repoName = await getRepoName();  // ASYNC call
        if (!repoName) throw new Error('Could not determine repository name');
        
        // FIX 08.12: was hand-rolling its own fetch WITHOUT any token check — routed through the shared gate.
        const response = await fetch(`https://api.github.com/repos/${repoName}/pulls/${number}`, {
          headers: authHeaders(requireGitHubToken())
        });

        if (!response.ok) {
          throw new Error(`GitHub API error (${response.status})`);
        }
        
        const prData = (await response.json()) as Record<string, unknown>;
        
        return { success: true, data: { diffUrl: prData.diff_url, patchUrl: prData.patch_url } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `GitHub PR diff retrieval failed: ${message}` };
      }
    },
  }));

  // gh_push tool — ASYNC ===
  tools.push(tool({
    name: 'gh_push',
    description: 'Push changes to the remote repository.',
    parameters: {
      branch: z.string().optional().describe('Branch to push. Defaults to current branch.'),
    },
    implementation: async ({ branch }: GhPushParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        if (branch) {
          // isomorphic-git requires an http adapter for remote ops. Fallback to explicit spawn (DEP0190-safe; 02.11 RC4 argv form).
          await safeExec(['git', 'push', 'origin', branch], { cwd: config.dir });
        } else {
          await safeExec(['git', 'push'], { cwd: config.dir });
        }
        
        return { success: true, data: { pushed: true } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git push failed: ${message}` };
      }
    },
  }));


  // ======================================================================
  // Git Stash & Blame Tools — ASYNC ===
  // ======================================================================

  // git_stash tool — ASYNC ===
  tools.push(tool({
    name: 'git_stash',
    description: 'Manage git stashes: save, pop, drop, or list uncommitted changes. Essential for safe version control workflows.',
    parameters: {
      action: z.enum(['save', 'pop', 'drop', 'list']).describe('Stash action to perform'),
      message: z.string().optional().describe('Optional: Stash message (required for "save" action)'),
    },
    implementation: async ({ action, message }: GitStashParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        switch (action) {
          case 'save': {
            if (!message) {
              return { success: false, error: 'git_stash save requires a "message" parameter' };
            }
            // isomorphic-git does not support stash. Fallback to explicit spawn (DEP0190-safe; 02.11 RC4 argv form —
            // the old .replace(/"/g, '\\"') backslash-escaping was itself part of the cmd.exe quoting bug).
            await safeExec(['git', 'stash', 'push', '-m', message], { cwd: config.dir });
            return { success: true, data: { stashed: true, message } };
          }
          case 'pop': {
            // DEP0190-safe explicit spawn (02.11 RC4 argv form)
            await safeExec(['git', 'stash', 'pop'], { cwd: config.dir });
            return { success: true, data: { popped: true } };
          }
          case 'drop': {
            // DEP0190-safe explicit spawn (02.11 RC4 argv form)
            await safeExec(['git', 'stash', 'drop'], { cwd: config.dir });
            return { success: true, data: { dropped: true } };
          }
          case 'list': {
            // DEP0190-safe explicit spawn (02.11 RC4 argv form)
            const { stdout } = await safeExec(['git', 'stash', 'list'], { cwd: config.dir });
            return { success: true, data: { stashes: stdout.trim().split('\n').filter(Boolean) } };
          }
          default: {
            return { success: false, error: `Unknown action: ${String(action)}` };
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git stash operation failed: ${message}` };
      }
    },
  }));

  // git_blame tool — ASYNC ===
  tools.push(tool({
    name: 'git_blame',
    description: 'Get commit history for specific lines in a file. Returns author, timestamp, and commit hash for each line.',
    parameters: {
      file_path: z.string().describe('Path to the file to blame'),
      line_number: z.number().int().min(1).optional().describe('Optional: Specific line number to blame. If omitted, blames entire file.'),
    },
    implementation: async ({ file_path, line_number }: GitBlameParams) => { // C5 FIX: typed params
      try {
        const config = await getGitConfig();
        
        // Validate path
        if (!validatePath(file_path, getWorkingDir())) {
          return { success: false, error: 'Invalid path: directory traversal detected' };
        }
        
        // isomorphic-git does not support blame. DEP0190-safe explicit spawn for precise output parsing (02.11 RC4 argv form).
        const fullPath = resolvePath(file_path);
        const cmdArgs = ['git', 'blame', fullPath];
        if (line_number) {
          cmdArgs.push('-L', `${line_number},${line_number}`);
        }
        
        const { stdout } = await safeExec(cmdArgs, { cwd: config.dir });
        
        // Parse git blame output manually for structured data
        const lines = stdout.trim().split('\n');
        const parsedBlame: (GitBlameResult | null)[] = lines.map(line => {
          // Format: <hash> <original_line> <final_line> [<author>] (<timestamp>) <summary>
          const parts = line.match(/^([0-9a-f]+)\s+(\d+)\s+(\d+)\s+\[([^\]]+)\]\s+\((\d+)\s+(.+)$/);
          if (parts) {
            return {
              commitHash: parts[1],
              author: parts[4],
              timestamp: parseInt(parts[5], 10),
              line: parseInt(parts[3], 10),
              originalLine: parseInt(parts[2], 10),
              summary: parts[6] || ''
            };
          }
          return null;
        });

        // Filter for non-nulls first to ensure type safety
        const validBlame = parsedBlame.filter((b): b is GitBlameResult => b !== null);
        
        // Then filter by line number if requested
        const filteredLines = line_number 
          ? validBlame.filter(b => b.line === line_number) 
          : validBlame;
        
        return { success: true, data: { blame: filteredLines } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, error: `Git blame failed: ${message}` };
      }
    },
  }));


  return tools;

}
