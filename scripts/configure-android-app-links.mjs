import { readFile, writeFile } from 'node:fs/promises'

const fingerprints = (process.env.ANDROID_APP_LINK_SHA256 ?? '')
  .split(',')
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean)

if (!fingerprints.length) {
  console.warn('ANDROID_APP_LINK_SHA256 is unset; only the Android debug certificate is associated with Ayana One.')
  process.exit(0)
}
if (fingerprints.some((value) => !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value))) {
  throw new Error('ANDROID_APP_LINK_SHA256 must contain comma-separated SHA-256 certificate fingerprints.')
}

const file = new URL('../dist/.well-known/assetlinks.json', import.meta.url)
const statements = JSON.parse(await readFile(file, 'utf8'))
const app = statements.find((statement) => statement.target?.package_name === 'club.ayana.one')
if (!app) throw new Error('No Android App Links statement found for club.ayana.one.')
app.target.sha256_cert_fingerprints = [...new Set([
  ...(app.target.sha256_cert_fingerprints ?? []).map((value) => value.toUpperCase()),
  ...fingerprints,
])]
await writeFile(file, `${JSON.stringify(statements, null, 2)}\n`)
