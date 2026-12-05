import type { CapacitorConfig } from '@capacitor/cli'
import { existsSync } from 'node:fs'

if (existsSync('.env.capacitor')) process.loadEnvFile('.env.capacitor')

const appId = 'club.ayana.one'
const updateUrl = process.env.AYANA_OTA_URL

if (!updateUrl) throw new Error('Set AYANA_OTA_URL in .env.capacitor before syncing the native app')

const parsedUpdateUrl = new URL(updateUrl)
if (parsedUpdateUrl.protocol !== 'https:' && !(process.env.AYANA_OTA_LOCAL === '1' && parsedUpdateUrl.protocol === 'http:')) {
  throw new Error('AYANA_OTA_URL must use HTTPS, or set AYANA_OTA_LOCAL=1 for local testing')
}

const config: CapacitorConfig = {
  appId,
  appName: 'Ayana One',
  webDir: 'dist',
  plugins: {
    CapacitorUpdater: {
      appId,
      autoUpdate: 'atBackground',
      updateUrl,
      statsUrl: new URL('stats', parsedUpdateUrl).toString(),
      channelUrl: '',
      httpsOnly: parsedUpdateUrl.protocol === 'https:',
      keepUrlPathAfterReload: true,
    },
  },
}

export default config
