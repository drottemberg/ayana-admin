module.exports = {
  apps: [{
    name: 'ayana-one-ota',
    cwd: '/data/project/ayana-admin-ota',
    script: 'scripts/ota-server.mjs',
    interpreter: 'node',
    env: {
      NODE_ENV: 'production',
      AYANA_OTA_LOCAL: '0',
      AYANA_OTA_HOST: '127.0.0.1',
      AYANA_OTA_PORT: '8788',
      AYANA_OTA_PUBLIC_URL: 'https://api.ayana.club/ota/ayana-one',
      AYANA_OTA_DIR: '/data/project/ayana-admin-ota/.ota',
    },
  }],
}
