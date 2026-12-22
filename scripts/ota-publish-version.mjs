import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareVersions } from './ota-version.mjs';
import { currentRelease, releaseWasOffered, withReleaseLock } from './ota-release.mjs';

const root = process.cwd();
const configuredVersion = (await readFile(join(root, 'OTA_VERSION'), 'utf8')).trim();
if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(configuredVersion)) throw new Error('OTA_VERSION must be X.Y.Z');
const storage = process.env.AYANA_OTA_DIR || join(root, '.ota');
const dist = process.env.AYANA_OTA_DIST || join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error(`Missing OTA build: ${dist}/index.html`);
await mkdir(storage, { recursive: true });

const current = await withReleaseLock(storage, () => currentRelease(storage));
const autoIncrement = process.env.AYANA_OTA_AUTO_INCREMENT === '1';
const version = autoIncrement && current && compareVersions(configuredVersion, current.version) <= 0
  ? current.version.replace(/([0-9]+)$/, (patch) => String(Number(patch) + 1))
  : configuredVersion;
if (autoIncrement) console.log(`Publishing next OTA version ${version} (configured ${configuredVersion}, current ${current?.version || 'none'}).`);
if (current && compareVersions(version, current.version) === 0) {
  console.log(`OTA ${version} is already published; leaving it unchanged.`);
  process.exit(0);
}
if (current && (compareVersions(version, current.version) ?? -1) < 0) {
  throw new Error(`OTA_VERSION ${version} is below the published version ${current.version}`);
}

const candidate = process.env.AYANA_OTA_CANDIDATE || join(storage, `.candidate-${process.pid}.zip`);
if (!process.env.AYANA_OTA_CANDIDATE) {
  const result = spawnSync('zip', ['-q', '-r', candidate, '.'], { cwd: dist, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Could not package the OTA build');
} else if (!existsSync(candidate)) throw new Error(`Missing OTA archive: ${candidate}`);
try {
  const checksum = createHash('sha256').update(await readFile(candidate)).digest('hex');
  await withReleaseLock(storage, async () => {
    const previous = await currentRelease(storage);
    if (previous && (compareVersions(version, previous.version) ?? -1) <= 0) {
      throw new Error(`OTA_VERSION ${version} must be above the published version ${previous.version}`);
    }
    const file = `ayana-admin-${version}.zip`;
    if (existsSync(join(storage, file))) throw new Error(`${file} already exists`);
    await rename(candidate, join(storage, file));
    const manifest = { version, file, checksum, tracked: true };
    const temporaryManifest = join(storage, `latest.json.${process.pid}.tmp`);
    await writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(temporaryManifest, join(storage, 'latest.json'));
    if (previous && !(await releaseWasOffered(storage, previous))
      && /^ayana-admin-[0-9]+\.[0-9]+\.[0-9]+\.zip$/.test(previous.file)) {
      await rm(join(storage, previous.file), { force: true });
    }
  });
  console.log(`Published OTA ${version} (${checksum}).`);
} finally {
  await rm(candidate, { force: true });
}
