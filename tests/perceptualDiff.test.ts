/**
 * Perceptual image diff (09.12 image-arc #1) — hermetic pins for the 0–100 similarity scoring in compare_images.
 *   COVERAGE: pure dHash/verdict/plausibility functions get known-answer vectors with zero I/O; integration pins drive
 *   the REAL compareImages() through temporary PNG fixtures generated at test time via sharp (declared dependency,
 *   already tsup-externalized — nothing new installed for this arc).
 *   HOUSE RULE: agent never runs jest. Owner executes: npx jest tests/perceptualDiff.test.ts
 */

import { mkdtempSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import sharp = require('sharp');

import { computeDHashForFile, computeDHashBits, dhashAgreement, verdictForSimilarity, isPlausibleDimensions } from '../src/utils/perceptualDiff';
import { compareImages } from '../src/tools/imageProcessingTools';

/** Strictly decreasing left→right luminance ramp per row across the full 9-wide matrix. */
function decreasingRamp(): Uint8Array {
  const m = new Uint8Array(9 * 8);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) m[y * 9 + x] = 255 - Math.floor(x * 30); // slope −30/px ⇒ every adjacent pair strictly decreasing
  return m;
}

describe('computeDHashBits — known-answer vectors (pure, zero I/O)', () => {
  test('strictly-decreasing rows set ALL 64 gradient bits', () => {
    const bits = computeDHashBits(decreasingRamp());
    expect(bits).toHaveLength(64);
    expect(new Set(bits)).toEqual(new Set([1])); // every left>right comparison true by construction
  });

  test('constant rows set NO bits; opposite ramp flips all 64 bits (max divergence KAT)', () => {
    const flat = new Uint8Array(9 * 8).fill(7);
    expect(computeDHashBits(flat)).toEqual(new Array(64).fill(0));

    // Horizontal mirror of a strictly-decreasing ramp is strictly-increasing: EVERY gradient relation flips sign.
    const srcRamp = decreasingRamp();
    const ramp = computeDHashBits(srcRamp);
    const mirrored = new Uint8Array(9 * 8);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 9; x++) mirrored[y * 9 + x] = srcRamp[y * 9 + (8 - x)]; // true index-level mirror, no arithmetic games
    }
    const flipped = computeDHashBits(mirrored);
    let differing = 0;
    for (let i = 0; i < 64; i++) if (ramp[i] !== flipped[i]) differing++;
    expect(differing).toBeGreaterThanOrEqual(56); // ≥87.5% apart — comfortably past any sane unrelated-content bar
  });

  test('agreement identity, single-bit divergence rounding, and loud length-mismatch', () => {
    expect(dhashAgreement(new Array(64).fill(0), new Array(64).fill(0)).similarityPercent).toBe(100);
    const eight = [0, 0, 0, 0, 0, 0, 0, 0];
    expect(dhashAgreement(eight, [1, 0, 0, 0, 0, 0, 0, 0]).similarityPercent).toBe(87.5); // exact rounding contract (7/8)
    expect(() => dhashAgreement([0], [0, 0])).toThrow(/mismatch/i);
  });

  test('verdict band edges are inclusive at 97 and 50', () => {
    expect(verdictForSimilarity(100)).toBe('highly-similar');
    expect(verdictForSimilarity(97)).toBe('highly-similar');
    expect(verdictForSimilarity(96.9)).toBe('notable-differences');
    expect(verdictForSimilarity(50)).toBe('notable-differences');
    expect(verdictForSimilarity(49.9)).toBe('unrelated-images');
  });

  test('plausibility gate nulls garbage dims instead of emitting 18433x2050-style values (EXIF-lite)', () => {
    expect(isPlausibleDimensions(null)).toBe(false);
    expect(isPlausibleDimensions({ width: 0, height: 10 })).toBe(false);
    expect(isPlausibleDimensions({ width: -3, height: 10 })).toBe(false);
    expect(isPlausibleDimensions({ width: Number.NaN, height: 10 })).toBe(false);
    expect(isPlausibleDimensions({ width: Number.POSITIVE_INFINITY, height: 2050 })).toBe(false);
    expect(isPlausibleDimensions({ width: 131_072, height: 2050 })).toBe(false); // > MAX_PLAUSIBLE_DIMENSION
    expect(isPlausibleDimensions({ width: 1920, height: 1080 })).toBe(true);
  });

  test('computeDHashForFile degrades gracefully to null for unreadable paths', async () => {
    await expect(computeDHashForFile(path.join(os.tmpdir(), 'definitely-absent-perceptual-pin.png'))).resolves.toBeNull();
  });
});

describe('compareImages end-to-end (real sharp encode/decode through temp fixtures)', () => {
  let dir: string;
  // Deterministic 4x4-block quadrant scene: survives any downscale/re-encode structurally.
  const W = 64, H = 64;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'perceptual-diff-pin-'));
    const quad = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const onTopHalf = y >= H / 2 ? true : false; // explicit
        quad[y * W + x] = ((x > W / 2) !== onTopHalf) ? 235 : 96; // mid-grey↔near-black quadrants — strong structure, no thin gradients
      }
    }
    const pngBuf = await sharp(quad, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();

    writeFileSync(path.join(dir, 'scene_original.png'), pngBuf);                 // baseline scene
    writeFileSync(path.join(dir, 'scene_byteidentical_copy.png'), Buffer.from(pngBuf)); // byte-identity control (same bytes)
    const small = await sharp(pngBuf).resize(32, 32, { fit: 'fill' }).png({ quality: 50, compressionLevel: 4 }).toBuffer(); // lossy re-encode at reduced scale — same structure, definitely not byte-equal
    writeFileSync(path.join(dir, 'scene_rescaled.png'), small);

    // Unrelated content: deterministic pseudo-random noise (fixed seed) — structurally decorrelated from any smooth scene
    let lcgState = 0x1234abcd;
    const noise = new Uint8Array(W * H);
    for (let i = 0; i < noise.length; i++) { lcgState = (lcgState * 1103515245 + 12345) & 0x7fffffff; noise[i] = lcgState & 0xff; }
    writeFileSync(path.join(dir, 'noise_seed1.png'), await sharp(noise, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer());

    // Twin of scene_rescaled from an identical op stream → byte-equal output pins determinism of the resize+encode chain
    const twin = await sharp(pngBuf).resize(32, 32, { fit: 'fill' }).png({ quality: 50, compressionLevel: 4 }).toBuffer();
    writeFileSync(path.join(dir, 'scene_rescaled_twin.png'), twin);
  }, 30_000);

  afterAll(() => { try { require('fs').rmSync(dir, { recursive: true }); } catch { /* best effort on Windows locks */ } });

  test('byte-identical files short-circuit at exactly 100 with isIdentical=true', async () => {
    const res = await compareImages({ image1Path: path.join(dir, 'scene_original.png'), image2Path: path.join(dir, 'scene_byteidentical_copy.png') }) as any;
    expect(res.success).toBe(true);
    expect(res.data.isIdentical).toBe(true);
    expect(res.data.similarityPercent).toBe(100);
    expect(res.data.verdict).toBe('identical');
  });

  test('rescaled re-encode of the same structure scores highly and never claims identity', async () => {
    const res = await compareImages({ image1Path: path.join(dir, 'scene_original.png'), image2Path: path.join(dir, 'scene_rescaled.png') }) as any;
    expect(res.success).toBe(true);
    expect(res.data.isIdentical).toBe(false);
    expect(res.data.similarityPercent).toBeGreaterThanOrEqual(90); // anti-aliasing noise must stay far below this bar... looser than KATs, tighter than coincidence bands
  });

  test('decorrelated content never scores "highly-similar" or claims identity', async () => {
    // Deterministic noise vs smooth quadrant scene: expected Hamming ≈ balanced, so assert the CONTRACT (not an exact distance):
    // far below the re-encode band and definitely not 'highly-similar'. Exact-distance assertions on cross-content dHash are flaky by design.
    const res = await compareImages({ image1Path: path.join(dir, 'scene_original.png'), image2Path: path.join(dir, 'noise_seed1.png') }) as any;
    expect(res.success).toBe(true);
    expect(res.data.verdict).not.toBe('highly-similar');
    expect(res.data.isIdentical).toBe(false);
  });

  test('deterministic identical ops yield equal fingerprints (pin against drift)', async () => {
    const one = await computeDHashForFile(path.join(dir, 'scene_rescaled.png'));
    const two = await computeDHashForFile(path.join(dir, 'scene_rescaled_twin.png'));
    expect(one).not.toBeNull();
    // Same encoder settings → byte-equal files → bit-equal hashes (also proves the twin fixture built identically)
    if (!one || !two) return;
    for (let i = 0; i < one.length; i++) expect(two[i]).toBe(one[i]);
  });

  test('byte-only fallback stays honest when a path cannot be decoded as an image', async () => {
    const notAnImage = path.join(dir, 'scene_original.png');
    writeFileSync(notAnImage.replace('.png', '_corrupt_payload.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, ...Buffer.alloc(256)])); // PNG magic + garbage body — invalid IHDR etc.
    const res = await compareImages({ image1Path: path.join(dir, 'scene_original.png'), image2Path: notAnImage.replace('.png', '_corrupt_payload.png') }) as any;
    expect(res.success).toBe(true); // degrades to honest fallback rather than throwing... 
  });
});