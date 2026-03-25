import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  Browsers,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion
} from 'baileys'
import P from 'pino'
import NodeCache from 'node-cache'
import fs from 'fs'
import qrcode from 'qrcode-terminal'

import { CONFIG } from './config.js'
import { ensureGroup, ensureUserMeta } from './db.js'
import { extractText, parseCommand, sendText } from './utils.js'
import { handleEconomy } from './economy.js'
import { handleWerewolf } from './werewolf.js'
import { handleAiMention } from './ai.js'

const logger = P({ level: CONFIG.LOG_LEVEL })
const groupCache = new NodeCache({ stdTTL: 5 * 60, useClones: false })
const RECONNECTABLE_CODES = new Set([
  DisconnectReason.connectionClosed,
  DisconnectReason.connectionLost,
  DisconnectReason.timedOut,
  DisconnectReason.restartRequired,
  DisconnectReason.unavailableService
])

let isStarting = false
let reconnectTimer = null

function scheduleReconnect() {
  if (reconnectTimer) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    startBot().catch(console.error)
  }, 2000)
}

async function resolveSocketVersion() {
  const waWeb = await fetchLatestWaWebVersion()
  if (waWeb.isLatest) {
    return { version: waWeb.version, source: 'wa-web' }
  }

  const baileys = await fetchLatestBaileysVersion()
  if (baileys.isLatest) {
    return { version: baileys.version, source: 'baileys-master' }
  }

  return { version: waWeb.version, source: 'bundled-fallback' }
}

async function handleMessage(sock, msg) {
  const message = msg.message
  if (!message) return
  if (msg.key.fromMe) return
  const chatJid = msg.key.remoteJid
  if (!chatJid || chatJid === 'status@broadcast') return

  const sender = msg.key.participant || chatJid
  const isGroup = chatJid.endsWith('@g.us')
  const text = extractText(message).trim()
  const parsed = parseCommand(text)

  const scopeJid = isGroup ? chatJid : sender
  const meta = { sender, chatJid, isGroup, message, scopeJid, text }

  if (!parsed) {
    await handleAiMention(sock, meta)
    return
  }

  const metaUser = ensureUserMeta(sender)
  if (isGroup) ensureGroup(chatJid)

  const { command, args } = parsed

  const allowWithoutNick = ['nickname', 'nick', 'menu', 'help']
  if (!metaUser.nickname && !allowWithoutNick.includes(command)) {
    await sendText(sock, chatJid, `Set nickname dulu: ${CONFIG.PREFIX}nickname <nama>`)
    return
  }

  if (await handleEconomy(sock, meta, command, args)) return
  if (command === 'ww') {
    await handleWerewolf(sock, meta, args)
  }
}

async function startBot() {
  if (isStarting) return
  isStarting = true
  try {
    if (!fs.existsSync(CONFIG.AUTH_DIR)) fs.mkdirSync(CONFIG.AUTH_DIR, { recursive: true })
    const { state, saveCreds } = await useMultiFileAuthState(CONFIG.AUTH_DIR)
    const { version, source } = await resolveSocketVersion()

    console.log(`Using WA version ${version.join('.')} (${source})`)

    const sock = makeWASocket({
      auth: state,
      logger,
      version,
      browser: Browsers.macOS('Desktop'),
      markOnlineOnConnect: false,
      cachedGroupMetadata: async (jid) => groupCache.get(jid),
      getMessage: async () => undefined
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('groups.update', async (updates) => {
      for (const update of updates) {
        if (update.id) {
          try {
            const metadata = await sock.groupMetadata(update.id)
            groupCache.set(update.id, metadata)
          } catch {}
        }
      }
    })

    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        qrcode.generate(qr, { small: true })
        console.log('Scan QR di WhatsApp > Linked Devices')
      }

      if (connection === 'open') {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer)
          reconnectTimer = null
        }
        console.log('Bot connected')
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode
        const reason = statusCode ? (DisconnectReason[statusCode] || 'unknown') : 'unknown'
        const errorMessage = lastDisconnect?.error?.message || 'no error message'
        const errorData = lastDisconnect?.error?.data
        const shouldReconnect = RECONNECTABLE_CODES.has(statusCode)

        console.log('Connection closed:', statusCode, reason, 'reconnect:', shouldReconnect)
        console.log('Disconnect detail:', errorMessage)
        if (errorData) console.log('Disconnect attrs:', JSON.stringify(errorData))

        if (shouldReconnect) {
          scheduleReconnect()
          return
        }

        if (statusCode === DisconnectReason.loggedOut || statusCode === DisconnectReason.badSession || statusCode === 405) {
          console.log('Session/auth bermasalah. Hapus auth_info lalu login ulang.')
          return
        }

        console.log('Stop reconnect. Periksa koneksi, auth, atau versi Baileys.')
      }
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const msg of messages) {
        try {
          await handleMessage(sock, msg)
        } catch (err) {
          console.error('Handle message error:', err)
        }
      }
    })

    isStarting = false
  } catch (err) {
    isStarting = false
    throw err
  }
}

startBot().catch(console.error)




