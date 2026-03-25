import { CONFIG } from './config.js'
import { db } from './db.js'
import { bareNumber, getMentionedJids, sendText } from './utils.js'

function normalizeJidKey(jid) {
  return bareNumber(jid || '').split(':')[0].replace(/\D/g, '')
}

function isBotMentioned(message, botJid) {
  const botKey = normalizeJidKey(botJid)
  if (!botKey) return false
  return getMentionedJids(message).some((jid) => normalizeJidKey(jid) === botKey)
}

function stripBotMention(text, botJid) {
  const botNumber = normalizeJidKey(botJid)
  if (!botNumber) return (text || '').trim()
  const pattern = new RegExp(`@?${botNumber}\\b`, 'g')
  return (text || '').replace(pattern, '').replace(/\s+/g, ' ').trim()
}

function extractResponseText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim()
  }

  const chunks = []
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if ((content.type === 'output_text' || content.type === 'text') && content.text) {
        chunks.push(content.text)
      }
    }
  }
  return chunks.join('\n').trim()
}

async function generateAiReply(prompt, sender) {
  const nickname = db.userMeta?.[sender]?.nickname || null
  const instructions = [
    'Kamu adalah AI assistant untuk bot WhatsApp grup.',
    'Jawab singkat, jelas, dan natural dalam Bahasa Indonesia.',
    'Kalau pertanyaannya ambigu, minta klarifikasi singkat.',
    'Jangan mengaku bisa melakukan aksi bot kecuali memang diminta lewat command slash.'
  ].join(' ')

  const input = nickname
    ? `Nama user: ${nickname}\nPertanyaan: ${prompt}`
    : `Pertanyaan: ${prompt}`

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${CONFIG.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: CONFIG.OPENAI_MODEL,
      instructions,
      input,
      max_output_tokens: CONFIG.AI_MAX_OUTPUT_TOKENS
    })
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data?.error?.message || `OpenAI API error ${response.status}`)
  }

  return extractResponseText(data)
}

export async function handleAiMention(sock, meta) {
  const { sender, chatJid, isGroup, message, text } = meta
  if (!isGroup || !text || !sock.user?.id) return false
  if (!isBotMentioned(message, sock.user.id)) return false

  const prompt = stripBotMention(text, sock.user.id)
  if (!prompt) {
    await sendText(sock, chatJid, 'Tulis pertanyaan setelah mention bot.')
    return true
  }

  if (!CONFIG.AI_ENABLED || !CONFIG.OPENAI_API_KEY) {
    await sendText(sock, chatJid, 'AI belum aktif. Set `OPENAI_API_KEY` dulu, atau aktifkan `AI_ENABLED=true`.')
    return true
  }

  try {
    const reply = await generateAiReply(prompt, sender)
    await sendText(sock, chatJid, reply || 'Saya belum bisa jawab itu sekarang.')
  } catch (err) {
    console.error('AI reply error:', err)
    await sendText(sock, chatJid, 'AI lagi error sekarang. Coba lagi sebentar.')
  }

  return true
}
