import { CONFIG } from './config.js'
import { db, ensureGroup, ensureUserMeta, saveDb } from './db.js'
import { bareNumber, sendText } from './utils.js'

function helpText() {
  const p = CONFIG.PREFIX
  return [
    '*MENU BOT*',
    `Prefix: ${p}`,
    '',
    '*Akun*',
    `${p}nickname <nama>`,
    `${p}nickname off`,
    '',
    '*Info*',
    `${p}leaderboard`,
    `${p}lb`,
    '',
    '*Werewolf*',
    `${p}ww create`,
    `${p}ww help`,
    `${p}ww join`,
    `${p}ww leave`,
    `${p}ww start`,
    `${p}ww status`,
    `${p}ww vote @user (grup)`,
    `${p}ww kill <nickname> (DM, Alpha Wolf)`,
    `${p}ww maul <nickname> (DM, Werewolf)`,
    `${p}ww sniff <nickname> (DM, Wolf Seer)`,
    `${p}ww check <nickname> (DM, Seer)`,
    `${p}ww protect <nickname> (DM, Doctor)`,
    `${p}ww guard <nickname> (DM, Bodyguard)`,
    `${p}ww block <nickname> (DM, Escort)`,
    `${p}ww shoot <nickname> (DM, Hunter/Vigilante)`,
    `${p}ww vest (DM, Survivor)`,
    `${p}ww skip (DM, lewati aksi / tembakan Hunter)`,
    `${p}ww end`,
    '',
    '*Catatan*',
    `- Set nickname dulu pakai ${p}nickname <nama>`,
    `- Leaderboard dihitung per grup dari statistik WW`,
    '- Mention nomor bot di grup untuk tanya AI',
    '- Nickname 1 kata tanpa spasi',
    '- Full unique roles untuk 4-12 pemain',
    '- Semua pemain dapat role berbeda',
    '- Role roster: Alpha Wolf, Werewolf, Wolf Seer, Seer, Doctor, Hunter, Bodyguard, Escort, Prince, Vigilante, Jester, Survivor',
    '- Team: Evil, Good, Neutral'
  ].join('\n')
}

function leaderboardName(jid) {
  return db.userMeta?.[jid]?.nickname || bareNumber(jid)
}

function leaderboardText(groupJid) {
  const group = ensureGroup(groupJid)
  const rows = Object.entries(group.users)
    .map(([jid, user]) => {
      const wins = Number(user?.stats?.werewolfWin || 0)
      const losses = Number(user?.stats?.werewolfLose || 0)
      return { jid, wins, losses, total: wins + losses }
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.total - a.total || leaderboardName(a.jid).localeCompare(leaderboardName(b.jid), 'id'))

  if (!rows.length) {
    return 'Leaderboard WW di grup ini masih kosong.'
  }

  return [
    '*Leaderboard WW*',
    ...rows.slice(0, 10).map((row, index) => `${index + 1}. ${leaderboardName(row.jid)} - ${row.wins}W/${row.losses}L (${row.total} game)`)
  ].join('\n')
}

export async function handleEconomy(sock, meta, command, args) {
  const { sender, chatJid, isGroup } = meta
  const p = CONFIG.PREFIX

  if (command === 'menu' || command === 'help') {
    await sendText(sock, chatJid, helpText())
    return true
  }

  if (command === 'nickname' || command === 'nick') {
    const raw = args.join(' ').trim()
    if (!raw) {
      await sendText(sock, chatJid, `Format: ${p}nickname <nama>`)
      return true
    }
    const lower = raw.toLowerCase()
    if (lower === 'off' || lower === 'reset') {
      const userMeta = ensureUserMeta(sender)
      userMeta.nickname = null
      saveDb()
      await sendText(sock, chatJid, 'Nickname kamu sudah dihapus.')
      return true
    }
    if (/\s/.test(raw)) {
      await sendText(sock, chatJid, 'Nickname harus 1 kata tanpa spasi.')
      return true
    }
    if (raw.length < 3 || raw.length > 20) {
      await sendText(sock, chatJid, 'Panjang nickname 3-20 karakter.')
      return true
    }
    if (!/^[a-zA-Z0-9_]+$/.test(raw)) {
      await sendText(sock, chatJid, 'Nickname hanya boleh huruf, angka, dan underscore.')
      return true
    }
    const userMeta = ensureUserMeta(sender)
    userMeta.nickname = raw
    saveDb()
    await sendText(sock, chatJid, `Nickname disimpan: ${raw}`)
    return true
  }

  if (command === 'leaderboard' || command === 'lb') {
    if (!isGroup) {
      await sendText(sock, chatJid, 'Leaderboard hanya bisa dilihat di grup.')
      return true
    }
    await sendText(sock, chatJid, leaderboardText(chatJid))
    return true
  }

  return false
}
