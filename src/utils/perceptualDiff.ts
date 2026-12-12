/**
 * Perceptual image-diff core (image-arc #1, 09.12 arc).
 *
 * WHY THIS MODULE EXISTS
 *   `compare_images` used to be byte-equality with a hard short-circuit on different dimensions — any
 *   re-encode/resize of the SAME image reported "Different dimensions" / 'Unknown (byte comparison only)'.
 *   This module adds a perceptual 0–100 similarity score so same-source-different-encoding cases score high
 *   while genuinely unrelated images clearly diverge.
 *
 * ALGORITHM — dHash on an 8x9 grayscale downsample:
 *   Resize to width=8+1, height=8 → for each row emit one bit per horizontally ADJACENT pair where the LEFT
 *   pixel is strictly brighter than its right neighbour → 64 gradient bits. Similar images (resized/re-encoded)
 *   share nearly all bits; agreement% = (64 - hammingDistance)/64*100. Chosen over aHash because gradients
 *   survive global brightness/contrast shifts (exposure re-encode, gamma drift) by construction.
 *
 * TESTABILITY CONTRACT (house rule: agent never runs jest):
 *   ALL pure functions below are synchronous, take explicit pixel input and load NOTHING — no native bindings,
 *   no I/O, no sharp. The async `decodeGrayLumaMatrix()` is the ONLY sharp boundary and it lazy-dynamically-loads
 *   sharp inside the function body so unit suites importing this module directly never trigger the native .node load.
 */

/** Width of the luma matrix dHash reads (columns) — 8 pairs + 1 carry for row-gradient comparison. */
export const DHASH_MATRIX_WIDTH = 9;
/** Height of the luma matrix dHash reads (rows) — one bit per horizontal adjacent pair → 64 bits total. */
export const DHASH_MATRIX_HEIGHT = 8;

export interface VerdictBand {
  /** Inclusive lower bound for similarity percent. */
  min: number;
  verdict: PerceptualVerdict;
}

/** Coarse verdict labels attached to every perceptual comparison (agent-consumable, stable strings). */
export type PerceptualVerdict = 'identical' | 'highly-similar' | 'notable-differences' | 'unrelated-images';

/**
 * Similarity-percent band edges (descending min first). Byte-identity is handled upstream (100 exact);
 * these buckets cover everything the perceptual pass scores below 100.
 */
export const VERDICT_BANDS: readonly VerdictBand[] = [
  { min: 97, verdict: 'highly-similar' },      // ≤2 differing bits of 64 — re-encode/resize noise band
  { min: 50, verdict: 'notable-differences' }, // real content divergence (different crops, scenes, heavy edits)
] as const;

/** Result of comparing two dHash bit arrays. */
export interface DhashAgreement {
  /** Matching bits out of 64 (Hamming complement). */
  matchingBits: number;
  /** Differing bits out of 64. */
  differingBits: number;
  /** (matching/total)*100, rounded to one decimal — stable for pinning in tests. */
  similarityPercent: number;
}

/** Minimum plausible dimension for header-parsed images (guard against marker mis-parse garbage). */
const PLAUSIBLE_DIMENSION_MIN = 2;
/** Max plausible pixel dimension — beyond this a hand-rolled parser result is treated as corrupt (09.12 EXIF-lite fix). */
export const MAX_PLAUSIBLE_DIMENSION = 65_536;

/**
 * dHash fingerprint of one grayscale matrix.
 * Pure: input is pre-resampled pixel data, typically exactly DHASH_MATRIX_WIDTH*DHASH_MATRIX_HEIGHT luma values
 * (0–255 scale after decode). Bits are emitted left-to-right per row, top-down; a bit is 1 when the LEFT pixel
 * of the adjacent pair is strictly brighter than its right neighbour.
 */
export function computeDHashBits(grayLuma: ArrayLike<number>): number[] {
  const bits: number[] = [];
  for (let y = 0; y < DHASH_MATRIX_HEIGHT; y++) {
    const rowStart = y * DHASH_MATRIX_WIDTH;
    for (let x = 0; x < DHASH_MATRIX_WIDTH - 1; x++) {
      const left = Number(grayLuma[rowStart + x]);
      bits.push(left > Number(grayLuma[rowStart + x + 1]) ? 1 : 0);
    }
  }
  return bits;
}

/** Hamming-style agreement of two equal-length bit arrays, as a normalized object. */
export function dhashAgreement(bitsA: readonly number[], bitsB: readonly number[]): DhashAgreement {
  if (bitsA.length !== bitsB.length) {
    throw new Error(`dHash bit length mismatch: ${bitsA.length} vs ${bitsB.length}`);
  }
  let matching = 0;
  for (let i = 0; i < bitsA.length; i++) {
    if (bitsA[i] === bitsB[i]) matching++;
  }
  const total = bitsA.length;
  return {
    matchingBits: matching,
    differingBits: total - matching,
    similarityPercent: total === 0 ? 100 : Math.round(((matching / total) * 100 + Number.EPSILON) * 10) / 10,
  };
}

/** Map a similarity percent to its coarse verdict band. Identical images never reach this (upstream short-circuit). */
export function verdictForSimilarity(similarityPercent: number): PerceptualVerdict {
  for (const band of VERDICT_BANDS) {
    if (similarityPercent >= band.min) return band.verdict;
  }
  return 'unrelated-images';
}

/**
 * Decode one image into a DHASH_MATRIX_HEIGHT x DHASH_MATRIX_WIDTH matrix of normalized grayscale luma.
 * Single-row-first column-major flattening: data[y * DHASH_MATRIX_WIDTH + x].
 */
export interface GrayLumaMatrix {
  width: number;
  height: number;
  /** Length = width*height, values in [0,255] range (sharp grayscale output is linear sRGB-referenced luma). */
  data: Uint8Array;
}

/** Minimal structural typing for the ONE call chain used here — keeps every sharp type out of this module's static graph. */
interface SharpImageHandle {
  rotate(): SharpImageHandle;
  resize(width: number, height: number, options?: object): SharpImageHandle;
  flatten(options?: object): SharpImageHandle;
  greyscale(): SharpImageHandle;
  removeAlpha(): SharpImageHandle;
  toBuffer(options: { resolveWithObject: true }): Promise<{ data: Uint8Array }>;
}

type SharpFactory = (input: string) => SharpImageHandle;

/**
 * Async sharp boundary — REQUIRED ONLY at runtime on real files. The lazy dynamic import() keeps the module
 * graph jest-safe (pure functions testable without native bindings). Throws with a clear message when sharp or
 * the source file is unusable; callers in compareImages catch and degrade to byte-comparison-only rather than
 * failing the whole tool call.
 */
export async function decodeGrayLumaMatrix(imagePath: string): Promise<GrayLumaMatrix> {
  // House lazy-load idiom (cf. backupTools.ts `m.default || m`, documentTools.ts `(await import('pdf-parse')).default`).
  // sharp@0.35 dual types: the ESM build exposes `export default`; under CJS require interop the module object itself
  // is the factory — the unwrap below accepts either shape without importing any type from 'sharp' (lint-safe, and
  // native bindings still never load unless this function actually runs).
  // Assertion-free dual-shape unwrap (removes the `(mod as ...)` redundant-assertion finding):
  // under ESM interop the module exposes `default`; under CJS require interop the module object
  // itself is callable. The value flows through one validated local so TS still type-checks every use.
  let mod: unknown;
  try {
    mod = await import('sharp');
  } catch (importErr) {
    // Jest CJS sandbox fix (11.12): without --experimental-vm-modules the native dynamic-import callback
    // throws "A dynamic import callback was invoked without --experimental-vm-modules" — previously this
    // surfaced only as computeDHashForFile → null ("perceptual pass unavailable") in the e2e pins. The
    // package is CJS ("type": "commonjs"), so require interop yields the factory directly and the dual-shape
    // unwrap below accepts it unchanged. Production Node keeps the import() path; this fallback fires only
    // inside that sandbox (and any host where dynamic import is unavailable).
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('sharp');
    } catch {
      throw importErr instanceof Error ? importErr : new Error(String(importErr));
    }
  }
  let factory: SharpFactory | undefined;
  if (typeof mod === 'function') {
    factory = mod as (...args: [string]) => SharpImageHandle; // CJS interop shape
  } else if (mod !== null && typeof mod === 'object' && 'default' in mod) {
    // `Reflect.get` returns `any`; route through an explicitly-typed local so no `any` reaches a typed binding.
    const exported: unknown = Reflect.get(mod, 'default');
    if (typeof exported === 'function') {
      // ESM default export — the sharp@0.35 index.d.mts case; single assertion at this boundary.
      factory = exported as (...args: [string]) => SharpImageHandle;
    }
  }
  if (!factory) {
    // Defensive only — unreachable for the documented ESM/CJS interop shapes above.
    throw new Error(
      'compare_images: dynamic import of "sharp" resolved to an unexpected module shape (no callable default export).'
    );
  }
  const sharp = factory;

  const buf = await sharp(imagePath)
    .rotate()                        // EXIF orientation fix (1/3/6/8 swap pixels accordingly)
    .resize(DHASH_MATRIX_WIDTH, DHASH_MATRIX_HEIGHT, { fit: 'fill' }) // bilinear default; dHash only reads gradients
    .flatten({ background: { r: 255, g: 255, b: 255 } })               // opaque bg behind any alpha (transparent => uniform white)
    .greyscale()                     // ITU-R BT.601 luma; output stays single-channel
    .removeAlpha()                   // defensive no-op post-flatten; keeps the type single-channel by construction
    .toBuffer({ resolveWithObject: true });

  const expected = DHASH_MATRIX_WIDTH * DHASH_MATRIX_HEIGHT;
  if (!buf.data || buf.data.length < expected) {
    throw new Error(`sharp produced an unexpected luma buffer (${buf.data?.length ?? 0} bytes, want >= ${expected})`);
  }
  return { width: DHASH_MATRIX_WIDTH, height: DHASH_MATRIX_HEIGHT, data: buf.data.subarray(0, expected) };
}

/** Convenience wrapper used by compareImages: decode → dHash bits (empty array on failure = byte-only fallback). */
export async function computeDHashForFile(imagePath: string): Promise<number[] | null> {
  try {
    const matrix = await decodeGrayLumaMatrix(imagePath);
    return computeDHashBits(matrix.data);
  } catch {
    // Unreadable/corrupt/missing native — signal graceful degradation; caller keeps prior behavior.
    return null;
  }
}

/** Sanity-check parsed dimensions without emitting garbage like "18433×2050" (EXIF-lite bonus fix, step 6). */
export function isPlausibleDimensions(dims: { width: number; height: number } | null): dims is { width: number; height: number } {
  if (!dims) return false;
  const w = Number.isFinite(dims.width) ? Math.trunc(dims.width) : NaN;
  const h = Number.isFinite(dims.height) ? Math.trunc(dims.height) : NaN;
  return w >= PLAUSIBLE_DIMENSION_MIN && h >= PLAUSIBLE_DIMENSION_MIN &&
         w <= MAX_PLAUSIBLE_DIMENSION && h <= MAX_PLAUSIBLE_DIMENSION;
}