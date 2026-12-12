/**
 * E2E resolution proof (08.12 image-processing arc) — runs the REAL tool code path, no mocks:
 *
 *   turn N:    setAttachments([sdk handle])            → attachment registered
 *   turn N+1:  setAttachments([])                      → fresh message WITHOUT attachments
 *              (this exact sequence is what BUG #1 used to orphan; old store cleared on every turn)
 *   proof:     invoke the real describe_image implementation by name → must succeed, resolve the
 *              SDK FileHandle through attachmentManager persistence + validateImageFile Strategy 2,
 *              write a genuine temp file and return verifiable metadata.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// Real modules under test — NOT the toolsProvider mocks (direct relative import bypasses the mapper)
import { registerImageProcessingTools } from '../src/tools/imageProcessingTools';
import { setAttachments, resetAttachments } from '../src/attachmentManager';

/** 1×1 transparent PNG (valid header for getImageDimensions + MIME mapping). */
const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Minimal SDK FileHandle stand-in — the registrar never touches it beyond readFile()/read(). */
interface FakeSdkFileHandle { name: string; readFile: () => Promise<Buffer>; }
const fakeHandle = (name: string, data: Buffer): FakeSdkFileHandle => ({
  name,
  readFile: async () => data,
});

/** Narrow the SDK Tool shape to what toolsProvider itself uses (Tool & { implementation }). */
type InstrumentableTool = { name?: string; implementation?: (...args: never[]) => Promise<unknown> };

afterEach(() => {
  resetAttachments(); // keep other suites' store state pristine
});

describe('image tool attachment resolution — end-to-end through real code (BUG #1/#2 proof)', () => {
  test('turn N+1 with NO attachments still resolves an image attached on turn N via describe_image', async () => {
    const pngBuffer = Buffer.from(PNG_1X1_BASE64, 'base64');
    expect(pngBuffer.length).toBeGreaterThan(0);

    // --- Turn N: user attaches the image (prompt preprocessor behavior) ---
    setAttachments([fakeHandle('proof-turn-one.png', pngBuffer)]);

    // --- Turn N+1: a fresh message with no files — old code cleared everything here ---
    setAttachments([]);
    expect(fs.existsSync(path.join(os.tmpdir(), 'ai-toolbox', 'proof-turn-one.png'))).toBe(false); // not yet materialized

    // --- Proof: the real registered tool resolves it despite the empty current turn ---
    const config = {} as Parameters<typeof registerImageProcessingTools>[0];
    const tools = registerImageProcessingTools(config) as unknown as InstrumentableTool[];
    const describeTool = tools.find((t) => t.name === 'describe_image');
    expect(describeTool).toBeDefined();
    expect(typeof describeTool?.implementation).toBe('function');

    const result = (await describeTool!.implementation!({ imagePath: 'proof-turn-one.png' } as never)) as {
      success: boolean; error?: string;
      data?: { resolvedPath?: string; size?: number; format?: string; dimensions?: { width: unknown; height: unknown }; mimeType?: string };
    };

    // Full-chain assertions: resolution succeeded, real temp file exists with exact byte count, metadata verifiable
    expect(result.success).toBe(true);
    if (!result.success) throw new Error(`describe_image failed: ${result.error}`);
    const resolved = result.data?.resolvedPath ?? '';
    expect(resolved.startsWith(path.join(os.tmpdir(), 'ai-toolbox'))).toBe(true); // Strategy 2 temp materialization
    expect(fs.existsSync(resolved)).toBe(true);
    expect(fs.statSync(resolved).size).toBe(pngBuffer.length); // exact content round-trip through readFile()
    expect(result.data?.format).toBe('PNG');
    expect(result.data?.mimeType).toBe('image/png');

    fs.unlinkSync(resolved); // clean up the temp artifact we just proved
  });

  test('BUG #2 grace window: slow async handle (readFile ~300ms) still resolves without caller-side retry', async () => {
    const pngBuffer = Buffer.from(PNG_1X1_BASE64, 'base64');
    setAttachments([{
      name: 'proof-slow-attachment.png',
      readFile: () => new Promise<Buffer>((resolveWrite) => setTimeout(() => resolveWrite(pngBuffer), 300)),
    }]);

    const config = {} as Parameters<typeof registerImageProcessingTools>[0];
    const tools = registerImageProcessingTools(config) as unknown as InstrumentableTool[];
    const describeTool = tools.find((t) => t.name === 'describe_image')!;

    const result = (await describeTool.implementation!({ imagePath: 'proof-slow-attachment.png' } as never)) as { success: boolean };
    expect(result.success).toBe(true);

    const tempArtifact = path.join(os.tmpdir(), 'ai-toolbox', 'proof-slow-attachment.png');
    if (fs.existsSync(tempArtifact)) fs.unlinkSync(tempArtifact);
  });

  test('genuinely missing attachment fails with the enriched probed-locations error (BUG #3-era UX)', async () => {
    setAttachments([]); // nothing registered anywhere
    const config = {} as Parameters<typeof registerImageProcessingTools>[0];
    const tools = registerImageProcessingTools(config) as unknown as InstrumentableTool[];
    const describeTool = tools.find((t) => t.name === 'describe_image')!;

    const result = (await describeTool.implementation!({ imagePath: 'does-not-exist-proof.png' } as never)) as { success: boolean; error?: string };
    expect(result.success).toBe(false);
    expect(result.error).toContain('Probed locations'); // debug enrichment present in the failure path
  });
});describe('image tool attachment resolution — SDK getFilePath path (BUG #4 live-proof fix, 08.12)', () => {
  test('handle exposing ONLY getFilePath() (current SDK shape) resolves without readFile/read', async () => {
    // Materialize a real PNG on disk that the fake host "owns" — mirrors how LMS serves local attachments
    const pngBuffer = Buffer.from(PNG_1X1_BASE64, 'base64');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-fake-host-'));
    const ownedFile = path.join(dir, 'getfilepath-only.png');
    fs.writeFileSync(ownedFile, pngBuffer);

    setAttachments([{ name: 'getfilepath-only.png', getFilePath: async () => ownedFile } as never]);

    const config = {} as Parameters<typeof registerImageProcessingTools>[0];
    const tools = registerImageProcessingTools(config) as unknown as { name?: string; implementation?: (...args: never[]) => Promise<unknown> }[];
    const describeTool = tools.find((t) => t.name === 'describe_image')!;

    const result = (await describeTool.implementation!({ imagePath: 'getfilepath-only.png' } as never)) as { success: boolean };
    expect(result.success).toBe(true);

    fs.unlinkSync(ownedFile);
    fs.rmdirSync(dir);
  });
});