import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compareVersions } from "./ota-version.mjs";

if (existsSync(".env.capacitor")) process.loadEnvFile(".env.capacitor");

const version = process.argv[2];
if (!version || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) {
  throw new Error("Usage: npm run ota:publish -- 1.0.1");
}

const root = process.cwd();
const dist = join(root, "dist");
const storage = process.env.AYANA_OTA_DIR || join(root, ".ota");
const file = `ayana-admin-${version}.zip`;
const target = join(storage, file);
if (existsSync(target))
  throw new Error(`${file} already exists; use a new version`);
const latestPath = join(storage, "latest.json");
if (existsSync(latestPath)) {
  const current = JSON.parse(await readFile(latestPath, "utf8"));
  if ((compareVersions(version, current.version) ?? -1) <= 0) {
    throw new Error(`Version must be higher than ${current.version}`);
  }
}
const build = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
  cwd: root,
  stdio: "inherit",
});
if (build.status !== 0) throw new Error("Build failed; OTA release was not published");
if (!existsSync(join(dist, "index.html"))) throw new Error("Build produced no dist/index.html");
await mkdir(storage, { recursive: true });

const temp = join(storage, `${file}.tmp.zip`);
const result = spawnSync("zip", ["-q", "-r", temp, "."], {
  cwd: dist,
  stdio: "inherit",
});
if (result.status !== 0) {
  await rm(temp, { force: true });
  throw new Error("zip failed");
}
const checksum = createHash("sha256")
  .update(await readFile(temp))
  .digest("hex");
await rename(temp, target);
const release = { version, file, checksum };
const manifestTemp = join(storage, "latest.json.tmp");
await writeFile(manifestTemp, `${JSON.stringify(release, null, 2)}\n`);
await rename(manifestTemp, join(storage, "latest.json"));
console.log(`Published ${file} (${checksum}) in ${storage}`);
