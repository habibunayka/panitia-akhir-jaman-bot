import { CONFIG } from './config.js'

export function now() {
  return Date.now()
}

export function formatRupiah(num) {
  return new Intl.NumberFormat('id-ID').format(Math.max(0, Number(num || 0)))
}

export function getJakartaDateKey(timestamp = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(timestamp))
  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

export function extractText(message) {
  if (!message) return ''
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    ''
  )
}

export function getContextInfo(message) {
  return (
    message?.extendedTextMessage?.contextInfo ||
    message?.imageMessage?.contextInfo ||
    message?.videoMessage?.contextInfo ||
    message?.documentMessage?.contextInfo ||
    {}
  )
}

export function getMentionedJids(message) {
  return getContextInfo(message)?.mentionedJid || []
}

export function getQuotedParticipant(message) {
  return getContextInfo(message)?.participant || null
}

export function parseJidFromArgs(args, startIndex = 0) {
  for (let i = startIndex; i < args.length; i += 1) {
    const raw = args[i]
    if (!raw) continue
    const digits = raw.replace(/\D/g, '')
    if (digits.length >= 5) return `${digits}@s.whatsapp.net`
  }
  return null
}

export function getTargetJid(message, args, startIndex = 0) {
  return getMentionedJids(message)[0] || getQuotedParticipant(message) || parseJidFromArgs(args, startIndex)
}

export function parseCommand(text) {
  if (!text || !text.startsWith(CONFIG.PREFIX)) return null
  const body = text.slice(CONFIG.PREFIX.length).trim()
  const [command, ...args] = body.split(/\s+/)
  return {
    command: (command || '').toLowerCase(),
    args,
    raw: body
  }
}

export function cooldownLeft(last, ms) {
  const diff = now() - (last || 0)
  return diff >= ms ? 0 : ms - diff
}

export function msToText(ms) {
  const sec = Math.ceil(ms / 1000)
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return [h ? `${h}j` : '', m ? `${m}m` : '', s ? `${s}d` : ''].filter(Boolean).join(' ')
}

export function bareNumber(jid) {
  return jid.split('@')[0]
}

export async function sendText(sock, jid, text, mentions = []) {
  await sock.sendMessage(jid, { text, mentions })
}
