import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withReleaseLock(storage, action) {
  await mkdir(storage, { recursive: true });
  const lock = join(storage, '.release-lock');
  for (let attempt = 0; attempt < 300; attempt++) {
    try {
      await mkdir(lock);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const age = await stat(lock).then((info) => Date.now() - info.mtimeMs).catch(() => 0);
      if (age > 120_000) await rm(lock, { recursive: true, force: true });
      else await pause(100);
      continue;
    }
    try { return await action(); }
    finally { await rm(lock, { recursive: true, force: true }); }
  }
  throw new Error('Timed out waiting for the OTA release lock');
}

export async function currentRelease(storage) {
  try { return JSON.parse(await readFile(join(storage, 'latest.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export async function releaseWasOffered(storage, release) {
  if (!release?.tracked || !/^[a-f0-9]{64}$/.test(release.checksum ?? '')) return true;
  try { await stat(join(storage, 'offered', release.checksum)); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

export async function markReleaseOffered(storage, release) {
  if (!/^[a-f0-9]{64}$/.test(release.checksum ?? '')) throw new Error('Invalid OTA checksum');
  const directory = join(storage, 'offered');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, release.checksum), '', { flag: 'a' });
}
