/**
 * attachmentManager regression pins (08.12 image-processing arc).
 *
 * BUG #1 pin: attachments must survive across turns — the old implementation cleared
 * the store on every setAttachments() call, orphaning files attached in earlier turns.
 */

import {
  setAttachments,
  getAttachment,
  listAttachments,
  listCurrentTurnAttachments,
  isAttached,
  resetAttachments,
  setAttachmentTtlForTests,
} from '../src/attachmentManager';

interface FakeHandle { name: string; readFile?: () => Promise<Buffer>; }
const fake = (name: string): FakeHandle => ({ name });

beforeEach(() => {
  resetAttachments();
});

afterAll(() => {
  // restore default TTL in case a test overrode it
  setAttachmentTtlForTests(24 * 60 * 60 * 1000);
});

describe('attachmentManager — cross-turn persistence (BUG #1)', () => {
  test('attachment from an earlier turn remains resolvable after a new turn registers other/no files', () => {
    const shot = fake('screenshot.png');
    setAttachments([shot]); // turn N: user attaches image

    setAttachments([]); // turn N+1: message without attachments — MUST NOT clear the store (old bug)
    expect(getAttachment('screenshot.png')).toBe(shot);
    expect(isAttached('screenshot.png')).toBe(true);

    setAttachments([fake('other.txt')]); // turn N+2: unrelated attachment only
    expect(getAttachment('SCREENSHOT.PNG')).toBe(shot); // still case-insensitive too
  });

  test('re-registering the same name refreshes to the newest handle and extends the turn list', () => {
    const oldShot = fake('img.png');
    setAttachments([oldShot]);
    const newShot = fake('img.png');
    setAttachments([newShot]);

    expect(getAttachment('img.png')).toBe(newShot); // latest wins
    expect(listCurrentTurnAttachments()).toEqual(['img.png']); // no duplicate entries
  });

  test('listCurrentTurnAttachments tracks only THIS message; listAttachments is session-wide', () => {
    setAttachments([fake('a.png'), fake('b.png')]);
    setAttachments([fake('c.png')]);

    expect(listCurrentTurnAttachments()).toEqual(['c.png']); // per-turn semantics preserved for the prompt notice
    expect(listAttachments().sort()).toEqual(['a.png', 'b.png', 'c.png']); // session-wide for tool error hints
  });

  test('TTL eviction removes stale entries (bounded store growth)', async () => {
    setAttachmentTtlForTests(20); // 20ms TTL
    setAttachments([fake('stale.png')]);
    expect(isAttached('stale.png')).toBe(true);

    await new Promise((r) => setTimeout(r, 40)); // outlive the TTL; eviction is lazy on next access
    expect(isAttached('stale.png')).toBe(false);
    expect(getAttachment('stale.png')).toBeUndefined();
    expect(listAttachments()).toEqual([]);

    setAttachmentTtlForTests(24 * 60 * 60 * 1000); // restore for subsequent tests in this file
  });

  test('getAttachment/isAttached/listAttachments remain case-insensitive', () => {
    const shot = fake('My-Image.JPG');
    setAttachments([shot]);
    expect(getAttachment('my-image.jpg')).toBe(shot);
    expect(isAttached('MY-IMAGE.JPG')).toBe(true);
  });

  test('resetAttachments clears both session store and current-turn list', () => {
    setAttachments([fake('a.png')]);
    resetAttachments();
    expect(listAttachments()).toEqual([]);
    expect(listCurrentTurnAttachments()).toEqual([]);
    expect(isAttached('a.png')).toBe(false);
  });
});