/**
 * Local-only JSONL audit ledger for every tool call that touches the filesystem, the network
 * or a subprocess. One record per call; rotation at 20 MB, three generations.
 *
 * Privacy rules:
 *   - never uploaded, never printed to the model;
 *   - free-form arguments (file contents, prompts, search queries) are hashed, not stored;
 *   - paths and hosts are stored because they are the security-relevant facts.
 */

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

import { getDataDir } from './dataDir.js';

export type AuditDecision = 'allow' | 'deny' | 'error';

export interface AuditEntry {
  ts: string;
  tool: string;
  decision: AuditDecision;
  paths?: string[];
  hosts?: string[];
  durationMs?: number;
  exitCode?: number | null;
  bytes?: number;
  error?: string;
  /** Hash of the full argument object (never the raw content). */
  argsHash?: string;
}

const MAX_BYTES = 20 * 1024 * 1024;
const GENERATIONS = 3;
const CONTENT_KEYS = new Set([
  'content',
  'contents',
  'text',
  'query',
  'prompt',
  'code',
  'script',
  'body',
  'data',
  'replacement',
  'old_string',
  'new_string',
  'search',
  'message',
]);

let cachedEnabled: boolean | null = null;

export function isAuditEnabled(): boolean {
  if (cachedEnabled !== null) return cachedEnabled;
  cachedEnabled = process.env.AGENTIC_AUDIT !== '0';
  return cachedEnabled;
}

export function setAuditEnabled(enabled: boolean): void {
  cachedEnabled = enabled;
}

function auditPath(): string {
  return path.join(getDataDir(), 'audit.jsonl');
}

function rotateIfNeeded(file: string): void {
  try {
    const stat = fs.statSync(file);
    if (stat.size < MAX_BYTES) return;
  } catch {
    return; // not there yet
  }
  for (let i = GENERATIONS - 1; i >= 1; i--) {
    const from = `${file}.${i}`;
    const to = `${file}.${i + 1}`;
    try {
      if (fs.existsSync(from)) fs.renameSync(from, to);
    } catch {
      /* rotation is best effort */
    }
  }
  try {
    fs.renameSync(file, `${file}.1`);
  } catch {
    /* best effort */
  }
}

/** Stable, non-reversible fingerprint of an argument object. */
export function hashArgs(args: unknown): string {
  const scrubbed = scrub(args);
  return crypto.createHash('sha256').update(JSON.stringify(scrubbed)).digest('hex').slice(0, 16);
}

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth]';
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (CONTENT_KEYS.has(k) && typeof v === 'string') out[k] = `<${v.length} chars>`;
      else out[k] = scrub(v, depth + 1);
    }
    return out;
  }
  return value;
}

/** Extract security-relevant facts from tool arguments without storing free-form content. */
export function describeArgs(params: unknown): { paths: string[]; hosts: string[] } {
  const paths: string[] = [];
  const hosts: string[] = [];
  if (!params || typeof params !== 'object') return { paths, hosts };
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (typeof value !== 'string') continue;
    const lower = key.toLowerCase();
    if (lower.includes('path') || lower.includes('file') || lower.includes('dir') || lower === 'root') {
      paths.push(value.slice(0, 500));
    } else if (lower.includes('url') || lower.includes('endpoint') || lower.includes('host')) {
      try {
        const u = new URL(value);
        hosts.push(u.host);
      } catch {
        hosts.push(value.slice(0, 200));
      }
    }
  }
  return { paths, hosts };
}

export function audit(entry: AuditEntry): void {
  if (!isAuditEnabled()) return;
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = auditPath();
    rotateIfNeeded(file);
    const record = JSON.stringify({ ...entry, ts: entry.ts || new Date().toISOString() });
    fs.appendFileSync(file, record + '\n', { encoding: 'utf-8', mode: 0o600 });
  } catch (e) {
    // Auditing must never break a tool call; surface once per process on stderr.
    if (!warned) {
      warned = true;
      console.warn(`[audit] write failed (non-fatal): ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
let warned = false;

/** Read the most recent entries for the workspace_info meta tool. */
export function readRecentAudit(limit = 50): AuditEntry[] {
  try {
    const file = auditPath();
    if (!fs.existsSync(file)) return [];
    const lines = fs.readFileSync(file, 'utf-8').trim().split('\n').filter(Boolean);
    return lines.slice(-Math.max(1, Math.min(limit, 200))).map((line) => {
      try {
        return JSON.parse(line) as AuditEntry;
      } catch {
        return { ts: '', tool: 'invalid', decision: 'error' as AuditDecision, error: 'unparsable record' };
      }
    });
  } catch {
    return [];
  }
}
