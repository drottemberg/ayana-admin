import type { CapacitorConfig } from '@capacitor/cli'
import { existsSync } from 'node:fs'

const capacitorEnvFile = process.env.AYANA_CAPACITOR_ENV_FILE || '.env.capacitor'
if (existsSync(capacitorEnvFile)) process.loadEnvFile(capacitorEnvFile)

const appId = 'club.ayana.one'
const otaEnabledValue = process.env.AYANA_OTA_ENABLED?.trim() || '1'
const updateUrl = process.env.AYANA_OTA_URL

if (otaEnabledValue !== '0' && otaEnabledValue !== '1') throw new Error('AYANA_OTA_ENABLED must be 0 or 1')
const otaEnabled = otaEnabledValue === '1'
if (otaEnabled && !updateUrl) throw new Error('Set AYANA_OTA_URL in .env.capacitor before syncing the native app')

const parsedUpdateUrl = otaEnabled ? new URL(updateUrl!) : null
if (otaEnabled && parsedUpdateUrl?.protocol !== 'https:' && !(process.env.AYANA_OTA_LOCAL === '1' && parsedUpdateUrl?.protocol === 'http:')) {
  throw new Error('AYANA_OTA_URL must use HTTPS, or set AYANA_OTA_LOCAL=1 for local testing')
}

const config: CapacitorConfig = {
  appId,
  appName: 'Ayana One',
  webDir: 'dist',
  plugins: {
    CapacitorUpdater: {
      appId,
      autoUpdate: otaEnabled ? 'atBackground' : 'off',
      updateUrl: otaEnabled ? updateUrl : '',
      statsUrl: parsedUpdateUrl ? new URL('stats', parsedUpdateUrl).toString() : '',
      channelUrl: '',
      httpsOnly: parsedUpdateUrl?.protocol === 'https:',
      keepUrlPathAfterReload: true,
    },
  },
}

export default config
