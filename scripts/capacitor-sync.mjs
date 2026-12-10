import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const production = process.argv.includes('--production')
const envFile = production ? '.env.capacitor.production' : '.env.capacitor'
const capacitorEnv = parseEnv(readFileSync(envFile, 'utf8'))
const appId = capacitorEnv.AYANA_APP_ID?.trim()
if (!appId) throw new Error(`Set AYANA_APP_ID in ${envFile} before syncing a native app`)
if (production && appId !== 'club.ayana.one') throw new Error('The production Ayana One bundle ID must be club.ayana.one')
if (production && capacitorEnv.AYANA_OTA_LOCAL === '1') throw new Error('Production OTA cannot use a local server')
if (production) {
  const webEnv = parseEnv(readFileSync('.env.production', 'utf8'))
  for (const key of ['VITE_API_URL', 'VITE_SOCKET_URL']) {
    const url = new URL(webEnv[key] || '')
    if (url.protocol !== 'https:' || url.hostname !== 'api.ayana.club') {
      throw new Error(`${key} must point to the production HTTPS API`)
    }
  }
}

const env = { ...process.env, ...capacitorEnv, AYANA_CAPACITOR_ENV_FILE: envFile }
if (production) env.VITE_APP_ID = appId
const platform = process.argv.find((arg) => ['ios', 'android'].includes(arg))

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', env })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run('npm', ['run', 'build'])
run('npx', ['cap', 'sync', ...(platform ? [platform] : [])])
if (process.argv.includes('--open')) {
  if (!platform) throw new Error('Choose ios or android when using --open')
  run('npx', ['cap', 'open', platform])
}
