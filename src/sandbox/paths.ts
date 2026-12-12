/**
 * Path containment for the hardened toolbox.
 *
 * Every filesystem operation must resolve through this module. The rules are deliberately
 * deny-by-default:
 *   1. reject non-strings, empty strings and NUL bytes;
 *   2. resolve relative paths against the current working directory;
 *   3. resolve the deepest existing ancestor with realpath, so a symlink cannot lift the
 *      target outside an allowed root;
 *   4. the final real path must be inside an allowed root (workspace, attached roots,
 *      plugin root, plugin data dir);
 *   5. protected path patterns are denied for reads, writes and deletes.
 *
 * Nothing here talks to the network or to LM Studio; it is pure filesystem policy so it can
 * be unit-tested in isolation.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** Default workspace root: the only user tree writable inside the bwrap cage. */
export const DEFAULT_WORKSPACE_ROOT = path.join(os.homedir(), 'AI-Workspace');

/**
 * Protected path fragments. Checked against every path component and against the basename.
 * Deliberately conservative: these are secrets, private keys and credential stores. Users
 * can extend the list with AGENTIC_PROTECTED_PATTERNS (newline or colon separated).
 */
const DEFAULT_PROTECTED = [
  '.ssh',
  '.gnupg',
  '.aws',
  '.password-store',
  '.config/gh',
  '.git-credentials',
  '.netrc',
  'credentials',
  '.env',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
];

export class PathDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathDeniedError';
  }
}

function splitList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\n:]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Workspace root from the sandbox launcher, falling back to ~/AI-Workspace. */
export function getWorkspaceRoot(): string {
  const fromEnv = process.env.AGENTIC_WORKSPACE_ROOT;
  return path.resolve(fromEnv && fromEnv.trim() ? fromEnv : DEFAULT_WORKSPACE_ROOT);
}

/** Extra roots attached read-only or read-write by the launcher. */
export function getAttachedRoots(): string[] {
  return splitList(process.env.AGENTIC_ALLOWED_ROOTS).map((p) => path.resolve(p));
}

/** Protected patterns from env, otherwise the conservative defaults. */
export function getProtectedPatterns(): string[] {
  const custom = splitList(process.env.AGENTIC_PROTECTED_PATTERNS);
  if (custom.length > 0) return custom;
  return DEFAULT_PROTECTED.slice();
}

/** True when `child` is the same as, or nested inside, `root`. */
export function isInside(root: string, child: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(child));
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

/**
 * Resolve the deepest existing ancestor of `target` and re-attach the non-existing tail.
 * This is what stops `workspace/link-out/new-file` from escaping through a symlinked parent.
 */
function realpathDeepest(target: string): { resolved: string; exists: boolean } {
  const abs = path.resolve(target);
  let current = abs;
  const tail: string[] = [];

  for (;;) {
    try {
      const real = fs.realpathSync(current);
      return { resolved: path.join(real, ...tail.reverse()), exists: tail.length === 0 };
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return { resolved: abs, exists: false };
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

function matchesProtected(relPath: string): string | null {
  const parts = relPath.split(/[\\/]+/).filter(Boolean);
  const basename = parts.length > 0 ? parts[parts.length - 1] : '';
  for (const raw of getProtectedPatterns()) {
    const pattern = raw.replace(/\\/g, '/');
    if (pattern.includes('/')) {
      // Path fragment such as .config/gh — compare the normalized relative path.
      const normalized = parts.join('/');
      if (normalized === pattern || normalized.endsWith('/' + pattern)) return pattern;
      continue;
    }
    if (pattern.startsWith('*.')) {
      const ext = pattern.slice(1); // ".pem"
      if (basename.toLowerCase().endsWith(ext.toLowerCase())) return pattern;
      continue;
    }
    if (parts.some((p) => p === pattern) || basename === pattern) return pattern;
  }
  return null;
}

export interface ResolveOptions {
  /** Base directory for relative paths. Defaults to process.cwd(). */
  baseDir?: string;
  /** Additional allowed roots (plugin root, data dir, attachments). */
  allowedRoots?: string[];
  /** Allow the workspace root itself (needed by list/delete-root guards). */
  allowRootItself?: boolean;
  /** Skip the protected-pattern check (used by internal state writers). */
  allowProtected?: boolean;
}

/**
 * Resolve and validate a user-supplied path.
 * Throws PathDeniedError when the path leaves every allowed root or hits a protected pattern.
 */
export function resolveInRoots(userPath: string, opts: ResolveOptions = {}): string {
  if (typeof userPath !== 'string' || userPath.length === 0) {
    throw new PathDeniedError('Path must be a non-empty string');
  }
  if (userPath.includes('\0')) {
    throw new PathDeniedError('Path contains a NUL byte');
  }
  // Treat backslashes as separators for the traversal check so a Windows-style path cannot
  // slip past a POSIX resolver. A UNC path or a Windows drive is never a valid workspace path.
  const portable = userPath.replace(/\\/g, '/');
  if (/^[a-zA-Z]:\//.test(portable) || portable.startsWith('//')) {
    throw new PathDeniedError(`Absolute or UNC path is not allowed: ${userPath}`);
  }
  if (portable.split('/').some((part) => part === '..')) {
    throw new PathDeniedError(`Path traversal is not allowed: ${userPath}`);
  }

  const baseDir = path.resolve(opts.baseDir ?? process.cwd());
  const roots = [getWorkspaceRoot(), baseDir, ...getAttachedRoots(), ...(opts.allowedRoots ?? [])]
    .map((r) => path.resolve(r))
    // never allow the filesystem root or the home directory itself as a blanket root
    .filter((r) => r !== path.parse(r).root && r !== path.resolve(os.homedir()));

  const lexical = path.isAbsolute(userPath) ? path.resolve(userPath) : path.resolve(baseDir, userPath);
  const real = realpathDeepest(lexical).resolved;

  const matchingRoot = roots.find((root) => {
    const realRoot = realpathDeepest(root).resolved;
    if (real === realRoot) return opts.allowRootItself === true;
    return isInside(realRoot, real);
  });
  if (!matchingRoot) {
    throw new PathDeniedError(`Path escapes the allowed roots: ${userPath}`);
  }

  if (!opts.allowProtected) {
    const relativeToRoot = path.relative(realpathDeepest(matchingRoot).resolved, real);
    const hit = matchesProtected(relativeToRoot);
    if (hit) {
      throw new PathDeniedError(`Path is protected (${hit}): ${userPath}`);
    }
  }

  return real;
}

/** Non-throwing variant for call sites that want to report a denial instead of catch. */
export function tryResolveInRoots(
  userPath: string,
  opts: ResolveOptions = {},
): { ok: true; path: string } | { ok: false; error: string } {
  try {
    return { ok: true, path: resolveInRoots(userPath, opts) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Return the workspace-relative display form of a path (never leaks host layout). */
export function displayPath(target: string): string {
  const root = getWorkspaceRoot();
  const rel = path.relative(root, target);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return path.join('~', 'AI-Workspace', rel);
  return target;
}
