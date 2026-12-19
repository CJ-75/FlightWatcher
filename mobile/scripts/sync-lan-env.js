/**
 * Expo Go on a phone cannot use localhost. Keep EXPO_PUBLIC_API_URL /
 * EXPO_PUBLIC_WEB_ORIGIN on the current PC LAN IP (DHCP often changes it).
 */
const fs = require('fs')
const os = require('os')
const path = require('path')

const ENV_PATH = path.join(__dirname, '..', '.env')
const PRIVATE_HOST =
  /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})$/

function lanIp() {
  const nets = os.networkInterfaces()
  const prefer = []
  const rest = []
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      const family = addr.family === 4 || addr.family === 'IPv4'
      if (!family || addr.internal) continue
      if (String(addr.address).startsWith('169.254.')) continue
      const row = { name, ip: addr.address }
      if (/wi-?fi|wlan|ethernet|^eth/i.test(name)) prefer.push(row)
      else rest.push(row)
    }
  }
  return (prefer[0] || rest[0] || {}).ip || null
}

function rewriteLanUrl(raw, ip) {
  const value = String(raw || '').trim()
  if (!value) return value
  try {
    const url = new URL(value)
    if (!PRIVATE_HOST.test(url.hostname) || url.hostname === ip) return value
    url.hostname = ip
    return url.toString().replace(/\/$/, '')
  } catch {
    return value
  }
}

function main() {
  const ip = lanIp()
  if (!ip) {
    console.warn('[sync-lan-env] no LAN IPv4 found — leaving .env unchanged')
    return
  }
  if (!fs.existsSync(ENV_PATH)) {
    console.warn('[sync-lan-env] mobile/.env missing — skip')
    return
  }
  const original = fs.readFileSync(ENV_PATH, 'utf8')
  const next = original.replace(
    /^(EXPO_PUBLIC_API_URL|EXPO_PUBLIC_WEB_ORIGIN)=(.*)$/gm,
    (line, key, raw) => {
      const rewritten = rewriteLanUrl(raw, ip)
      return `${key}=${rewritten}`
    },
  )
  if (next === original) {
    console.log(`[sync-lan-env] LAN ${ip} already set`)
    return
  }
  fs.writeFileSync(ENV_PATH, next)
  console.log(`[sync-lan-env] updated API/web origin to LAN ${ip}`)
}

main()
