/**
 * Destructive operations are never performed in place. Anything the model asks to delete is
 * moved into `<workspace>/.trash/<timestamp>/`, inside the sandbox, where the user can inspect
 * or restore it. Nothing outside the workspace can reach this code because path resolution has
 * already denied it.
 */

import * as fs from 'fs';
import * as path from 'path';

import { getWorkspaceRoot } from './paths.js';

export class DestructiveDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DestructiveDeniedError';
  }
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function assertDeletable(target: string): void {
  const workspace = path.resolve(getWorkspaceRoot());
  const resolved = path.resolve(target);
  if (resolved === workspace) throw new DestructiveDeniedError('Refusing to delete the workspace root');
  if (resolved === path.parse(resolved).root) throw new DestructiveDeniedError('Refusing to delete a filesystem root');
  if (path.basename(resolved) === '.git') throw new DestructiveDeniedError('Refusing to delete a .git directory');
  const rel = path.relative(workspace, resolved);
  if (rel.split(path.sep).includes('.trash')) {
    throw new DestructiveDeniedError('Refusing to delete inside the trash directory');
  }
}

/**
 * Move a file or directory into the workspace trash.
 * Returns the destination path. Refuses workspace roots, `.git` and the trash itself.
 */
export async function moveToTrash(target: string): Promise<string> {
  assertDeletable(target);
  const stats = await fs.promises.lstat(target);
  const trashRoot = path.join(getWorkspaceRoot(), '.trash', timestamp());
  await fs.promises.mkdir(trashRoot, { recursive: true });

  const base = path.basename(target);
  let destination = path.join(trashRoot, base);
  let counter = 1;
  while (fs.existsSync(destination)) {
    destination = path.join(trashRoot, `${base}.${counter++}`);
  }

  try {
    await fs.promises.rename(target, destination);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'EXDEV') throw e;
    // Cross-device (e.g. attached drive): copy then remove the original.
    if (stats.isDirectory()) {
      await fs.promises.cp(target, destination, { recursive: true, verbatimSymlinks: true });
      await fs.promises.rm(target, { recursive: true, force: false });
    } else {
      await fs.promises.copyFile(target, destination);
      await fs.promises.unlink(target);
    }
  }
  return destination;
}
