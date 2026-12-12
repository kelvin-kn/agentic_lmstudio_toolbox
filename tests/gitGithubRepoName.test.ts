/**
 * 08.12 DEBUG ARC — pins for the getRepoName() remote-extraction defect that killed EVERY gh_* tool:
 *   ROOT CAUSE (proven live against this repo's own .git/config): the old section regex
 *   `\[remote "origin"\][\s\S]*?url\s*=\s*(.+?)(?=\n\[|\$)` never matched — `\$` is a LITERAL dollar sign and
 *   `\n\[` missed git's tab-indented continuation lines (`fetch = …`) — while the SSH regex demanded a literal
 *   backslash (`\\.git`). getRepoName() returned null for valid remotes, so gh_create_issue & friends died with
 *   "Could not determine repository name" before any network call. Fix: pure extractRemoteOriginUrl() +
 *   parseGitHubOwnerRepo() (exported) with structural section matching; token gate added in ghApiRequest;
 *   gh_view_comments type='pr' now really hits /pulls/{n}/comments.
 */

import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { registerGitTools, parseGitHubOwnerRepo, extractRemoteOriginUrl } from '../src/tools/gitGithubTools';
import { setWorkingDir, resetWorkingDir } from '../src/workingDir';

// The real-config SHAPE of THIS repository (tab-indented keys, `fetch =` right below the url line — exactly what broke the old regex).
const REAL_CONFIG_SHAPE = `[core]
\trepositoryformatversion = 0
[remote "origin"]
\turl = https://github.com/TheRealCrunch3r/ai-toolbox.git
\tfetch = +refs/heads/*:refs/remotes/origin/*
[branch "main"]
\tremote = origin
`;

const NO_REMOTE_CONFIG = `[core]
\trepositoryformatversion = 0
[user]
\tname = someone
\temail = x@example.com
`;

describe('extractRemoteOriginUrl (pure, 08.12 regression pins)', () => {
  test('matches the real-config shape that broke the old regex', () => {
    expect(extractRemoteOriginUrl(REAL_CONFIG_SHAPE)).toBe('https://github.com/TheRealCrunch3r/ai-toolbox.git');
  });

  test('origin url with CRLF endings and extra spaces still parses', () => {
    const crlf = REAL_CONFIG_SHAPE.replace(/\n/g, '\r\n').replace('[remote "origin"]\r\n\turl = ', '[remote "origin"]\r\n\turl =   ');
    expect(extractRemoteOriginUrl(crlf)).toBe('https://github.com/TheRealCrunch3r/ai-toolbox.git');
  });

  test('section without a url key (e.g. only pushurl) returns null, never a wrong value', () => {
    const noUrl = '[remote "origin"]\n\tpushurl2 = x\n[branch "main"]\n';
    expect(extractRemoteOriginUrl(noUrl)).toBeNull();
  });

  test('other remotes (upstream) are never picked up as origin', () => {
    const cfg = '[remote "upstream"]\n\turl = https://github.com/other/repo.git\n[remote "origin"]\n';
    expect(extractRemoteOriginUrl(cfg)).toBeNull();
  });

  test('no remote section at all → null', () => {
    expect(extractRemoteOriginUrl(NO_REMOTE_CONFIG)).toBeNull();
  });

  test('empty config content → null', () => {
    expect(extractRemoteOriginUrl('')).toBeNull();
  });
});

describe('parseGitHubOwnerRepo (pure, URL-form matrix)', () => {
  const cases: Array<[string, string | null]> = [
    // The SSH form the OLD regex could NEVER match (double-escaped `\\.git` demanded a literal backslash):
    ['git@github.com:user/repo.git', 'user/repo'],
    ['ssh://git@github.com/user/repo.git', 'user/repo'],
    // HTTPS with and without the .git suffix (old code rejected suffix-less URLs entirely):
    ['https://github.com/user/repo.git', 'user/repo'],
    ['https://github.com/user/repo', 'user/repo'],
    ['http://www.github.com/user/repo.git', 'user/repo'],
    // Non-GitHub hosts must NOT resolve:
    ['https://gitlab.com/user/repo.git', null],
    ['git@gitlab.com:user/repo.git', null],
    // Garbage in, null out (never throw on the parse seam):
    ['', null],
    ['not a url', null],
  ];

  test.each(cases)('parses %j', (url, expected) => {
    expect(parseGitHubOwnerRepo(url)).toBe(expected);
  });
});

describe('getRepoName through real tool invocations (08.12 live-repro pins)', () => {
  const originalFetch = global.fetch;
  let fetchCalls: Array<{ url: string; authHeader?: string }> = [];

  /** Temp working dir with a .git/config carrying REAL_CONFIG_SHAPE content (this repo's exact shape). */
  async function makeTempRepoWithConfig(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ghrepo-'));
    await fs.mkdir(path.join(dir, '.git'));
    await fs.writeFile(path.join(dir, '.git', 'config'), REAL_CONFIG_SHAPE, 'utf-8');
    return dir;
  }

  async function makeTempDirWithoutOrigin(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ghrepo-empty-'));
    await fs.mkdir(path.join(dir, '.git'));
    await fs.writeFile(path.join(dir, '.git', 'config'), NO_REMOTE_CONFIG, 'utf-8');
    return dir;
  }

  const findTool = (name: string) => {
    const tools = registerGitTools({} as never); // house pattern from gitGithubToolsCwd.test.ts — config unused
    const t = tools.find(x => x.name === name);
    if (!t) throw new Error(`tool ${name} not registered`);
    return t.implementation as unknown as (p: Record<string, unknown>) => Promise<{ success: boolean; error?: string }>;
  };

  beforeAll(() => { resetWorkingDir(); });

  beforeEach(() => {
    fetchCalls = [];
    global.fetch = (async (_url: unknown, init?: { headers?: Record<string, string> }) => {
      fetchCalls.push({ url: String(_url), authHeader: init?.headers?.['Authorization'] });
      return { ok: true, status: 200, json: async () => [], text: async () => '' } as unknown as Response;
    }) as typeof global.fetch;
  });

  afterEach(() => { delete process.env.GITHUB_TOKEN; });

  afterAll(async () => {
    resetWorkingDir();
    global.fetch = originalFetch;
  });

  test('resolves owner/repo from .git/config and authenticates with Bearer (old code failed here)', async () => {
    const dir = await makeTempRepoWithConfig();
    try {
      expect(setWorkingDir(dir)).toBe(true);
      process.env.GITHUB_TOKEN = 'test-token';

      const result = await findTool('gh_list_issues')({ state: 'open' });
      expect(result.success).toBe(true);
      expect(fetchCalls[0].url).toContain('/repos/TheRealCrunch3r/ai-toolbox/issues');
      expect(fetchCalls[0].authHeader).toBe('Bearer test-token');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test('missing GITHUB_TOKEN yields an actionable error BEFORE any fetch (old: opaque "Bad credentials")', async () => {
    const dir = await makeTempDirWithoutOrigin(); // no origin remote — use the env fallback so ONLY the token gate is under test
    try {
      expect(setWorkingDir(dir)).toBe(true);
      delete process.env.GITHUB_TOKEN;
      // FIX 08.12 (robust-fallback pins): the resolution chain now ALSO reads a secrets FILE — without this override, any real
      // %USERPROFILE%\.secrets\github_token.txt on the host would silently leak into an isolation test and "unfail" it.
      process.env.GITHUB_TOKEN_FILE = path.join(dir, 'definitely-not-the-token-file.txt');
      // NOTE: restore the repo-env fallback that isolates THIS pin from any .git/config — dropping this line once made it die in getRepoName() before ever reaching the token gate.
      process.env.GITHUB_REPO = 'someone/fallback-repo';

      const result = await findTool('gh_list_issues')({ state: 'open' });
      expect(result.success).toBe(false);
      // Message updated with the fallback arc: gate now names BOTH sources (env var + file) — pin the stable prefix.
      expect(String(result.error)).toContain('No GitHub token found');
      expect(fetchCalls).toHaveLength(0); // hard gate before network — proven by zero recorded calls
    } finally {
      delete process.env.GITHUB_TOKEN_FILE;
      delete process.env.GITHUB_REPO;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test('unparseable origin remote surfaces an explicit error instead of silent null', async () => {
    const dir = await makeTempDirWithoutOrigin();
    try {
      expect(setWorkingDir(dir)).toBe(true);
      // Overwrite with a NON-GitHub https remote → parser must refuse, and the tool must say so:
      await fs.writeFile(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = https://gitlab.com/user/repo.git\n', 'utf-8');

      const result = await findTool('gh_list_issues')({ state: 'open' });
      expect(result.success).toBe(false);
      expect(String(result.error)).toContain('Could not extract "owner/repo"');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test('gh_view_comments type=pr hits /pulls/{n}/comments (fixed identical-branch bug)', async () => {
    const dir = await makeTempRepoWithConfig();
    try {
      expect(setWorkingDir(dir)).toBe(true);
      process.env.GITHUB_TOKEN = 'test-token';

      const result = await findTool('gh_view_comments')({ number: 42, type: 'pr' });
      expect(result.success).toBe(true);
      expect(fetchCalls[0].url).toContain('/pulls/42/comments');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test('gh_view_comments type=issue still hits /issues/{n}/comments', async () => {
    const dir = await makeTempRepoWithConfig();
    try {
      expect(setWorkingDir(dir)).toBe(true);
      process.env.GITHUB_TOKEN = 'test-token';

      const result = await findTool('gh_view_comments')({ number: 7, type: 'issue' });
      expect(result.success).toBe(true);
      expect(fetchCalls[0].url).toContain('/issues/7/comments');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});