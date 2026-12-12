/**
 * Attachment Manager
 *
 * Stores references to files attached to chat messages so tools can access
 * them by name without needing full disk paths.
 *
 * PERSISTENCE FIX (08.12, image-processing arc BUG #1): the store used to be
 * cleared at the start of every turn (setAttachments → Map.clear()), which
 * orphaned attachments from earlier turns — a tool call on turn N+1 referencing
 * an image attached on turn N failed with "attachment not found". The store is
 * now persistent for the lifetime of the plugin process: entries are refreshed
 * (latest handle wins) on each setAttachments() call and evicted lazily after
 * ATTACHMENT_TTL_MS of no re-registration. The per-turn attachment list is
 * tracked separately so callers that need "files attached to THIS message"
 * (promptPreprocessor's attachment notice) keep their exact prior behavior.
 */

import type { FileHandle } from '@lmstudio/sdk';

/** Attachments expire after this long without being re-registered by a new turn. */
const DEFAULT_ATTACHMENT_TTL_MS = 24 * 60 * 60 * 1000; // 24h — bounds growth in long-running hosts

interface AttachmentEntry {
  handle: FileHandle;
  /** Epoch ms of the most recent registration/refresh for this name. */
  lastSeenAt: number;
}

/** Persistent session-wide store: Key = filename (lowercase) → latest entry with TTL bookkeeping. */
const attachmentStore = new Map<string, AttachmentEntry>();
/** Lowercased names attached to the CURRENT chat message only (rebuilt on every setAttachments call). */
let currentTurnNames = new Set<string>();

let ttlMs = DEFAULT_ATTACHMENT_TTL_MS;

function isExpired(entry: AttachmentEntry): boolean {
  return ttlMs > 0 && Date.now() - entry.lastSeenAt > ttlMs;
}

/** Evict expired entries lazily — called from every public read/write path. */
function evictExpired(): void {
  for (const [key, entry] of attachmentStore) {
    if (isExpired(entry)) {
      attachmentStore.delete(key);
      currentTurnNames.delete(key);
    }
  }
}

/**
 * Set the attachments for the current chat turn.
 * Called by the prompt preprocessor before each generation.
 *
 * Does NOT clear previously registered attachments — earlier turns' files stay
 * resolvable until their TTL expires (BUG #1 fix, 08.12). Re-registering a name
 * refreshes its entry with the newest handle and extends its TTL.
 */
export function setAttachments(files: FileHandle[]): void {
  evictExpired();

  const now = Date.now();
  currentTurnNames = new Set();
  for (const file of files) {
    // Store by lowercase name for case-insensitive lookup; latest registration wins
    const key = file.name.toLowerCase();
    attachmentStore.set(key, { handle: file, lastSeenAt: now });
    currentTurnNames.add(key);
  }

  if (files.length > 0) {
    console.log(`[AI Toolbox] Registered ${files.length} attachment(s): ${files.map(f => f.name).join(', ')} (session store size: ${attachmentStore.size})`);
  }
}

/**
 * Get a specific attachment by name (case-insensitive), searching the whole
 * session store — not just the current turn's attachments.
 * Returns the FileHandle if found, undefined otherwise.
 */
export function getAttachment(name: string): FileHandle | undefined {
  evictExpired();
  const entry = attachmentStore.get(name.toLowerCase());
  return entry?.handle;
}

/**
 * List all session-wide attached filenames (lowercase keys), evicting expired entries first.
 * Use listCurrentTurnAttachments() for "files attached to THIS message".
 */
export function listAttachments(): string[] {
  evictExpired();
  return Array.from(attachmentStore.keys());
}

/**
 * Lowercased names of files attached to the CURRENT chat message only.
 * Preserves promptPreprocessor's prior per-turn notice semantics.
 */
export function listCurrentTurnAttachments(): string[] {
  evictExpired();
  return Array.from(currentTurnNames);
}

/**
 * Check if a specific file is attached (case-insensitive) — session-wide.
 */
export function isAttached(name: string): boolean {
  evictExpired();
  return attachmentStore.has(name.toLowerCase());
}

// ==================== Test / lifecycle helpers ====================

/** Reset the store entirely (test isolation). No-throw; safe to call any time. */
export function resetAttachments(): void {
  attachmentStore.clear();
  currentTurnNames = new Set();
}

/** Override the TTL for tests (pass <= 0 conceptually via small positive values; restored by reset or re-set). */
export function setAttachmentTtlForTests(ms: number): void {
  ttlMs = ms;
  evictExpired();
}