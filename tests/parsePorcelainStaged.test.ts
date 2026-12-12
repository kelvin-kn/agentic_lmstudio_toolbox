/**
 * HOUSEKEEPING-FIX ① pin (09.12.2026) — false-'D' incident in git_add's porcelain verification.
 *
 * Root cause chain (verified live once, then structurally closed): safeExec resolved stdout through a plain
 * .trim(), which ate the column-0 whitespace of the FIRST line of `git status --porcelain` output. Porcelain v1
 * places the index-status character at column 0 — so an UNSTAGED worktree deletion (' D path') lost its leading
 * space and masqueraded as a staged 'D' entry in git_add's verifiedStagedFiles. Fix: safeExec now trims only
 * trailing whitespace, and the column-exact filter moved into the pure exported parsePorcelainStaged() below-pins.
 */

import { parsePorcelainStaged } from '../src/tools/gitGithubTools';

describe('parsePorcelainStaged (housekeeping-fix ①)', () => {
  test('REGRESSION: leading " D" line (unstaged worktree deletion) is NOT reported as staged', () => {
    // The exact shape safeExec's old .trim() corrupted: first line loses its column-0 space.
    const porcelain = ' D aaa-unstaged-deletion.txt\n?? untracked-probe.txt\n';
    expect(parsePorcelainStaged(porcelain)).toEqual([]);
  });

  test('column-exact classification of the full v1 XY matrix', () => {
    const lines = [
      'A  staged-added.txt',       // X=A → staged
      'M  staged-modified.txt',    // X=M → staged
      'MM staged-both-columns.txt',// staged + worktree change → still staged (X=M)
      'AD staged-deleted-on-disk.txt', // the RC5 reaper shape → X=A counts as staged for git_add reporting
      ' M worktree-only-modified.txt', // X=' ' → NOT staged
      ' D worktree-only-deleted.txt',  // X=' ' → NOT staged (the false-'D' case)
      '?? untracked-something.txt',    // '?' prefix → excluded explicitly
    ];

    // True porcelain-v1 ignore shape: git NEVER lists ignored files as staged — column-0 '!' is excluded by the parser.
    expect(parsePorcelainStaged('!! ignored-by-gitignore/\n')).toEqual([]);
    expect(parsePorcelainStaged(lines.join('\n'))).toEqual([
      'A  staged-added.txt',
      'M  staged-modified.txt',
      'MM staged-both-columns.txt',
      'AD staged-deleted-on-disk.txt',
    ]);
  });

  test('empty output and CRLF-piped input parse cleanly', () => {
    expect(parsePorcelainStaged('')).toEqual([]);
    expect(parsePorcelainStaged('\n\n')).toEqual([]);
    // git emits LF, but a CRLF-translating pipe must not poison the column reads or leave stray \r in paths.
    expect(parsePorcelainStaged('A  crlf.txt\r\n M not-staged.txt\r\n')).toEqual(['A  crlf.txt']);
  });

  test('empty working tree (all-clear porcelain) yields no staged lines', () => {
    expect(parsePorcelainStaged('?? some-clean-marker\n')).toEqual([]);
  });
});