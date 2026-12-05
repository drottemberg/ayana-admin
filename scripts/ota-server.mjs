import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { compareVersions } from "./ota-version.mjs";
import { currentRelease, markReleaseOffered, withReleaseLock } from './ota-release.mjs';

if (existsSync(".env.capacitor")) process.loadEnvFile(".env.capacitor");

const port = Number(process.env.AYANA_OTA_PORT);
const host = process.env.AYANA_OTA_HOST || "127.0.0.1";
const storage = process.env.AYANA_OTA_DIR || join(process.cwd(), ".ota");
const publicUrl = process.env.AYANA_OTA_PUBLIC_URL?.replace(/\/$/, "");

if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid AYANA_OTA_PORT");
if (!publicUrl && process.env.AYANA_OTA_LOCAL !== "1") {
  throw new Error(
    "Set AYANA_OTA_PUBLIC_URL, or AYANA_OTA_LOCAL=1 for local development",
  );
}
if (
  publicUrl &&
  new URL(publicUrl).protocol !== "https:" &&
  process.env.AYANA_OTA_LOCAL !== "1"
) {
  throw new Error(
    "AYANA_OTA_PUBLIC_URL must use HTTPS outside local development",
  );
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(data));
}

const server = createServer(async (request, response) => {
  const path = new URL(request.url || "/", "http://localhost").pathname;

  if (path === "/health" && request.method === "GET")
    return sendJson(response, 200, { ok: true });

  if (path === "/stats" && request.method === "POST") {
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 1_048_576)
        return sendJson(response, 413, { error: "request_too_large" });
    }
    response.writeHead(204, { "Cache-Control": "no-store" });
    return response.end();
  }

  if (path === "/updates" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 16_384)
        return sendJson(response, 413, { error: "request_too_large" });
    }
    let appInfo;
    try {
      appInfo = JSON.parse(body);
    } catch {
      return sendJson(response, 400, { error: "invalid_json" });
    }
    if (
      appInfo?.app_id !== "club.ayana.one" ||
      !["ios", "android"].includes(appInfo?.platform)
    ) {
      return sendJson(response, 400, { error: "invalid_app" });
    }
    console.log(
      `Update check: ${appInfo.platform} ${appInfo.version_name || "unknown"}`,
    );

    const release = await withReleaseLock(storage, async () => {
      const latest = await currentRelease(storage);
      if (latest && (compareVersions(appInfo.version_name, latest.version) ?? -1) < 0) {
        await markReleaseOffered(storage, latest);
      }
      return latest;
    });
    if (!release) return sendJson(response, 200, { message: "No update published" });
    if ((compareVersions(appInfo.version_name, release.version) ?? -1) >= 0)
      return sendJson(response, 200, { message: "Already current" });
    const origin = publicUrl || `http://${request.headers.host}`;
    console.log(`Offering ${release.version} to ${appInfo.platform}`);
    return sendJson(response, 200, {
      version: release.version,
      url: `${origin}/bundles/${encodeURIComponent(release.file)}`,
      checksum: release.checksum,
    });
  }

  const match = /^\/bundles\/(ayana-admin-[0-9]+\.[0-9]+\.[0-9]+\.zip)$/.exec(path);
  if (match && request.method === "GET") {
    const file = join(storage, match[1]);
    try {
      const info = await stat(file);
      console.log(`Serving ${match[1]}`);
      response.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Length": info.size,
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      createReadStream(file).pipe(response);
    } catch (error) {
      if (error.code === "ENOENT")
        return sendJson(response, 404, { error: "not_found" });
      throw error;
    }
    return;
  }

  sendJson(response, 404, { error: "not_found" });
});

server.listen(port, host, () =>
  console.log(`Ayana One OTA listening on http://${host}:${port}`),
);
