import { CONFIG } from './config.js'
import { db, ensureGroup, ensureGroupUser, ensureUserMeta, saveDb } from './db.js'
import { bareNumber, getTargetJid, sendText } from './utils.js'

const ROLE_TEAM = {
  alpha_wolf: 'evil',
  werewolf: 'evil',
  wolf_seer: 'evil',
  seer: 'good',
  doctor: 'good',
  hunter: 'good',
  bodyguard: 'good',
  escort: 'good',
  prince: 'good',
  vigilante: 'good',
  jester: 'neutral',
  survivor: 'neutral'
}

const ROLE_INFO = {
  alpha_wolf: { label: 'Alpha Wolf', summary: 'Pemimpin kubu evil. Pakai /ww kill <nickname> tiap malam.' },
  werewolf: { label: 'Werewolf', summary: 'Backup killer. Pakai /ww maul <nickname> kalau Alpha Wolf sudah mati.' },
  wolf_seer: { label: 'Wolf Seer', summary: 'Mata-mata evil. Pakai /ww sniff <nickname> untuk lihat role target.' },
  seer: { label: 'Seer', summary: 'Investigasi kubu baik. Pakai /ww check <nickname> untuk lihat alignment.' },
  doctor: { label: 'Doctor', summary: 'Pelindung. Pakai /ww protect <nickname> untuk cegah target mati malam ini.' },
  hunter: { label: 'Hunter', summary: 'Kalau mati, dapat 1 tembakan terakhir via /ww shoot <nickname> atau /ww skip.' },
  bodyguard: { label: 'Bodyguard', summary: 'Pengawal. Pakai /ww guard <nickname>; kamu mati menggantikan target.' },
  escort: { label: 'Escort', summary: 'Roleblocker kubu baik. Pakai /ww block <nickname> untuk matikan skill target.' },
  prince: { label: 'Prince', summary: 'Pasif. Vote mati pertama akan gagal.' },
  vigilante: { label: 'Vigilante', summary: 'Eksekutor kubu baik. Punya 1 peluru via /ww shoot <nickname>.' },
  jester: { label: 'Jester', summary: 'Netral. Menang kalau digantung lewat vote siang.' },
  survivor: { label: 'Survivor', summary: 'Netral. Punya 1 vest via /ww vest dan menang kalau masih hidup saat game selesai.' }
}

const ROLE_COMPOSITIONS = {
  4: ['werewolf', 'seer', 'doctor', 'hunter'],
  5: ['werewolf', 'seer', 'doctor', 'hunter', 'jester'],
  6: ['alpha_wolf', 'seer', 'doctor', 'hunter', 'escort', 'jester'],
  7: ['alpha_wolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'jester'],
  8: ['alpha_wolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'escort', 'jester'],
  9: ['alpha_wolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'vigilante', 'jester', 'survivor'],
  10: ['alpha_wolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'escort', 'vigilante', 'jester', 'survivor'],
  11: ['alpha_wolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'escort', 'prince', 'vigilante', 'jester', 'survivor'],
  12: ['alpha_wolf', 'werewolf', 'wolf_seer', 'seer', 'doctor', 'hunter', 'bodyguard', 'escort', 'prince', 'vigilante', 'jester', 'survivor']
}

function resetNightActions() {
  return {
    evilKill: null,
    doctorProtect: null,
    bodyguardGuard: null,
    escortBlock: null,
    seerChecks: {},
    wolfSeerChecks: {},
    vigilanteShot: null,
    survivorVest: null,
    skips: {}
  }
}

function wwTemplate() {
  return {
    owner: null,
    phase: 'lobby',
    day: 0,
    players: [],
    alive: [],
    roles: {},
    votes: {},
    log: [],
    nightActions: resetNightActions(),
    pending: {
      hunterShots: {},
      afterPhase: null
    },
    states: {
      princeSaved: {},
      vigilanteBullets: {},
      survivorVests: {}
    }
  }
}

function hydrateWw(ww) {
  if (!ww) return null
  ww.owner = ww.owner || ww.players?.[0] || null
  ww.phase = ww.phase || 'lobby'
  ww.day = Number(ww.day || 0)
  ww.players = Array.isArray(ww.players) ? ww.players : []
  ww.alive = Array.isArray(ww.alive) ? ww.alive : []
  ww.roles = ww.roles || {}
  ww.votes = ww.votes || {}
  ww.log = Array.isArray(ww.log) ? ww.log : []
  ww.nightActions = { ...resetNightActions(), ...(ww.nightActions || {}) }
  ww.nightActions.seerChecks = ww.nightActions.seerChecks || {}
  ww.nightActions.wolfSeerChecks = ww.nightActions.wolfSeerChecks || {}
  ww.nightActions.skips = ww.nightActions.skips || {}
  ww.pending = ww.pending || {}
  ww.pending.hunterShots = ww.pending.hunterShots || {}
  ww.pending.afterPhase = ww.pending.afterPhase || null
  ww.states = ww.states || {}
  ww.states.princeSaved = ww.states.princeSaved || {}
  ww.states.vigilanteBullets = ww.states.vigilanteBullets || {}
  ww.states.survivorVests = ww.states.survivorVests || {}
  return ww
}

function shuffle(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function buildRoles(playerCount) {
  const composition = ROLE_COMPOSITIONS[playerCount]
  return composition ? shuffle(composition) : null
}

function roleLabel(role) {
  return ROLE_INFO[role]?.label || role
}

function buildWwHelp() {
  const p = CONFIG.PREFIX
  const roleLines = Object.entries(ROLE_INFO)
    .map(([role, info]) => `- ${info.label} [${ROLE_TEAM[role]}]: ${info.summary}`)
    .join('\n')
  const compositionLines = Object.entries(ROLE_COMPOSITIONS)
    .map(([count, roles]) => `- ${count}p: ${roles.map((role) => roleLabel(role)).join(', ')}`)
    .join('\n')

  return [
    '*WW HELP*',
    '',
    '*Flow*',
    `- ${p}ww create`,
    `- ${p}ww join`,
    `- ${p}ww start`,
    `- Aksi malam lewat DM pakai nickname`,
    `- Voting siang di grup pakai ${p}ww vote @user`,
    '',
    '*Command*',
    `- ${p}ww status`,
    `- ${p}ww end`,
    `- ${p}ww kill <nickname>`,
    `- ${p}ww maul <nickname>`,
    `- ${p}ww sniff <nickname>`,
    `- ${p}ww check <nickname>`,
    `- ${p}ww protect <nickname>`,
    `- ${p}ww guard <nickname>`,
    `- ${p}ww block <nickname>`,
    `- ${p}ww shoot <nickname>`,
    `- ${p}ww vest`,
    `- ${p}ww skip`,
    '',
    '*Role Roster*',
    roleLines,
    '',
    '*Komposisi 4-12 Pemain*',
    compositionLines
  ].join('\n')
}

function playerDisplay(jid) {
  const nickname = db.userMeta?.[jid]?.nickname
  return nickname ? `${nickname} (${bareNumber(jid)})` : bareNumber(jid)
}

function lobbyPlayerLine(jid, index) {
  const nickname = db.userMeta?.[jid]?.nickname || bareNumber(jid)
  return `${index + 1}. @${bareNumber(jid)} - ${nickname}`
}

function buildLobbyMessage(ww, prefix) {
  const owner = ww.owner || ww.players[0]
  const ownerText = owner ? `@${bareNumber(owner)}` : '-'
  const players = ww.players.length
    ? ww.players.map((jid, index) => lobbyPlayerLine(jid, index)).join('\n')
    : '- belum ada pemain'
  return `Lobby WW dibuat oleh ${ownerText}.\nPemain join pakai *${prefix}ww join*.\nMode ini pakai full unique roles untuk 4-12 pemain.\n\nPemain:\n${players}`
}

function aliveByRole(ww, role) {
  return ww.alive.filter((jid) => ww.roles[jid] === role)
}

function getEvilKillerRole(ww) {
  if (aliveByRole(ww, 'alpha_wolf').length) return 'alpha_wolf'
  if (aliveByRole(ww, 'werewolf').length) return 'werewolf'
  return null
}

function normalizeNickname(nickname) {
  return (nickname || '').trim().toLowerCase()
}

function resolveNicknameInGroup(groupJid, nickname) {
  const group = ensureGroup(groupJid)
  const ww = hydrateWw(group.ww)
  if (!ww) return { jid: null, multiple: false }
  const needle = normalizeNickname(nickname)
  if (!needle) return { jid: null, multiple: false }
  const matches = ww.players.filter((jid) => normalizeNickname(db.userMeta?.[jid]?.nickname) === needle)
  if (matches.length === 1) return { jid: matches[0], multiple: false }
  return { jid: null, multiple: matches.length > 1 }
}

function findActiveWwGroupsByPlayer(playerJid) {
  return Object.entries(db.groups)
    .filter(([, group]) => group?.ww && group.ww.players?.includes(playerJid))
    .map(([jid]) => jid)
}

function resolveUserWwGroup(playerJid) {
  const user = ensureUserMeta(playerJid)
  const preferred = user.wwGroup
  if (preferred && db.groups[preferred]?.ww?.players?.includes(playerJid)) {
    return { groupJid: preferred, multiple: false }
  }
  const candidates = findActiveWwGroupsByPlayer(playerJid)
  if (candidates.length === 1) {
    return { groupJid: candidates[0], multiple: false }
  }
  return { groupJid: null, multiple: candidates.length > 1 }
}

function isAlive(ww, jid) {
  return ww.alive.includes(jid)
}

function aliveCountByTeam(ww, team) {
  return ww.alive.filter((jid) => ROLE_TEAM[ww.roles[jid]] === team).length
}

function buildTeamWinners(ww, team) {
  const winners = ww.players.filter((jid) => ROLE_TEAM[ww.roles[jid]] === team)
  const survivorBonus = ww.alive.filter((jid) => ww.roles[jid] === 'survivor')
  return [...new Set([...winners, ...survivorBonus])]
}

function evaluateWinnerResult(ww) {
  const evil = aliveCountByTeam(ww, 'evil')
  const good = aliveCountByTeam(ww, 'good')
  const neutralAlive = ww.alive.filter((jid) => ROLE_TEAM[ww.roles[jid]] === 'neutral')

  if (evil <= 0 && good <= 0 && neutralAlive.length) {
    return { label: 'Neutral', winners: [...neutralAlive] }
  }
  if (evil <= 0 && good > 0) {
    return { label: 'Good', winners: buildTeamWinners(ww, 'good') }
  }
  if (evil > 0 && evil >= ww.alive.length - evil) {
    return { label: 'Evil', winners: buildTeamWinners(ww, 'evil') }
  }
  return null
}

function hasPendingHunterShot(ww, jid) {
  return Boolean(ww.pending?.hunterShots?.[jid])
}

function pendingHunterCount(ww) {
  return Object.keys(ww.pending?.hunterShots || {}).length
}

function addDeath(ww, jid, deaths, cause) {
  if (!isAlive(ww, jid)) return false
  ww.alive = ww.alive.filter((player) => player !== jid)
  const death = { jid, role: ww.roles[jid], cause }
  deaths.push(death)
  if (ww.roles[jid] === 'hunter') {
    ww.pending.hunterShots[jid] = { cause }
  }
  return true
}

function isBlocked(ww, jid) {
  const action = ww.nightActions.escortBlock
  if (!action) return false
  if (!isAlive(ww, action.by)) return false
  return action.target === jid
}

function getLivingRoleHolder(ww, role) {
  return ww.alive.find((jid) => ww.roles[jid] === role) || null
}

function getNightActors(ww) {
  const actors = []
  const evilRole = getEvilKillerRole(ww)
  if (evilRole) {
    const killer = getLivingRoleHolder(ww, evilRole)
    if (killer) actors.push(killer)
  }

  for (const role of ['wolf_seer', 'seer', 'doctor', 'bodyguard', 'escort']) {
    const holder = getLivingRoleHolder(ww, role)
    if (holder) actors.push(holder)
  }

  const vigilante = getLivingRoleHolder(ww, 'vigilante')
  if (vigilante && Number(ww.states.vigilanteBullets[vigilante] || 0) > 0) {
    actors.push(vigilante)
  }

  const survivor = getLivingRoleHolder(ww, 'survivor')
  if (survivor && Number(ww.states.survivorVests[survivor] || 0) > 0) {
    actors.push(survivor)
  }

  return actors
}

function hasNightDecision(ww, jid) {
  if (ww.nightActions.skips[jid]) return true
  const role = ww.roles[jid]
  switch (role) {
    case 'alpha_wolf':
    case 'werewolf':
      return ww.nightActions.evilKill?.by === jid || getEvilKillerRole(ww) !== role
    case 'wolf_seer':
      return Boolean(ww.nightActions.wolfSeerChecks[jid])
    case 'seer':
      return Boolean(ww.nightActions.seerChecks[jid])
    case 'doctor':
      return ww.nightActions.doctorProtect?.by === jid
    case 'bodyguard':
      return ww.nightActions.bodyguardGuard?.by === jid
    case 'escort':
      return ww.nightActions.escortBlock?.by === jid
    case 'vigilante':
      return Number(ww.states.vigilanteBullets[jid] || 0) <= 0 || ww.nightActions.vigilanteShot?.by === jid
    case 'survivor':
      return Number(ww.states.survivorVests[jid] || 0) <= 0 || ww.nightActions.survivorVest?.by === jid
    default:
      return true
  }
}

function isNightReady(ww) {
  return getNightActors(ww).every((jid) => hasNightDecision(ww, jid))
}

function clearNightSkip(ww, jid) {
  delete ww.nightActions.skips[jid]
}

function clearActorNightAction(ww, sender) {
  const role = ww.roles[sender]
  switch (role) {
    case 'alpha_wolf':
    case 'werewolf':
      if (ww.nightActions.evilKill?.by === sender) ww.nightActions.evilKill = null
      break
    case 'wolf_seer':
      delete ww.nightActions.wolfSeerChecks[sender]
      break
    case 'seer':
      delete ww.nightActions.seerChecks[sender]
      break
    case 'doctor':
      if (ww.nightActions.doctorProtect?.by === sender) ww.nightActions.doctorProtect = null
      break
    case 'bodyguard':
      if (ww.nightActions.bodyguardGuard?.by === sender) ww.nightActions.bodyguardGuard = null
      break
    case 'escort':
      if (ww.nightActions.escortBlock?.by === sender) ww.nightActions.escortBlock = null
      break
    case 'vigilante':
      if (ww.nightActions.vigilanteShot?.by === sender) {
        ww.nightActions.vigilanteShot = null
        ww.states.vigilanteBullets[sender] = 1
      }
      break
    case 'survivor':
      if (ww.nightActions.survivorVest?.by === sender) {
        ww.nightActions.survivorVest = null
        ww.states.survivorVests[sender] = 1
      }
      break
    default:
      break
  }
}

async function trySendRole(sock, userJid, role, groupJid) {
  const team = ROLE_TEAM[role]
  const teamLabel = team === 'evil' ? 'Evil' : team === 'good' ? 'Good' : 'Neutral'
  const summary = ROLE_INFO[role]?.summary || 'Role tidak punya deskripsi.'
  try {
    await sendText(
      sock,
      userJid,
      `Game WW dimulai di grup ${groupJid}.\nRole kamu: ${roleLabel(role)} (${teamLabel})\n${summary}`
    )
  } catch (err) {
    console.warn('Gagal kirim role ke', userJid, err?.message)
  }
}

async function notifyHunterShot(sock, groupJid, deaths) {
  for (const death of deaths) {
    if (death.role !== 'hunter') continue
    await sendText(
      sock,
      death.jid,
      `Kamu mati sebagai Hunter di grup ${groupJid}.\nGunakan ${CONFIG.PREFIX}ww shoot <nickname> untuk balas tembak atau ${CONFIG.PREFIX}ww skip untuk lewati.`
    )
  }
}

async function sendNightResults(sock, ww) {
  for (const [seerJid, targetJid] of Object.entries(ww.nightActions.seerChecks || {})) {
    if (isBlocked(ww, seerJid)) {
      await sendText(sock, seerJid, `Aksi kamu malam ${ww.day} gagal karena diblok.`)
      continue
    }
    await sendText(
      sock,
      seerJid,
      `Hasil check malam ${ww.day}: ${playerDisplay(targetJid)} adalah ${(ROLE_TEAM[ww.roles[targetJid]] || 'good').toUpperCase()}.`
    )
  }

  for (const [wolfSeerJid, targetJid] of Object.entries(ww.nightActions.wolfSeerChecks || {})) {
    if (isBlocked(ww, wolfSeerJid)) {
      await sendText(sock, wolfSeerJid, `Aksi kamu malam ${ww.day} gagal karena diblok.`)
      continue
    }
    await sendText(
      sock,
      wolfSeerJid,
      `Hasil sniff malam ${ww.day}: ${playerDisplay(targetJid)} adalah ${roleLabel(ww.roles[targetJid])}.`
    )
  }
}

async function continueAfterPending(sock, groupJid) {
  const group = ensureGroup(groupJid)
  const ww = hydrateWw(group.ww)
  if (!ww || pendingHunterCount(ww) > 0) return

  const afterPhase = ww.pending.afterPhase
  ww.pending.afterPhase = null

  const winner = evaluateWinnerResult(ww)
  if (winner) {
    saveDb()
    await finishWerewolf(sock, groupJid, winner)
    return
  }

  if (afterPhase === 'night') {
    ww.phase = 'day'
    ww.votes = {}
    ww.nightActions = resetNightActions()
    ww.log.push(`Night ${ww.day} resolved`)
    saveDb()
    await sendText(sock, groupJid, `Siang ${ww.day} dimulai. Gunakan *${CONFIG.PREFIX}ww vote @user* untuk voting.`)
    return
  }

  if (afterPhase === 'day') {
    ww.day += 1
    ww.phase = 'night'
    ww.votes = {}
    ww.nightActions = resetNightActions()
    ww.log.push(`Day ${ww.day - 1} resolved`)
    saveDb()
    await sendText(sock, groupJid, `Malam ${ww.day} dimulai. Aksi role dikirim via DM bot.`)
  }
}

async function resolveNight(sock, groupJid) {
  const group = ensureGroup(groupJid)
  const ww = hydrateWw(group.ww)
  if (!ww || ww.phase !== 'night') return

  const deaths = []
  const notes = []

  await sendNightResults(sock, ww)

  const doctorTarget = ww.nightActions.doctorProtect?.by && !isBlocked(ww, ww.nightActions.doctorProtect.by)
    ? ww.nightActions.doctorProtect.target
    : null
  const bodyguardAction = ww.nightActions.bodyguardGuard?.by && !isBlocked(ww, ww.nightActions.bodyguardGuard.by)
    ? ww.nightActions.bodyguardGuard
    : null
  const vestedSurvivor = ww.nightActions.survivorVest?.by && !isBlocked(ww, ww.nightActions.survivorVest.by)
    ? ww.nightActions.survivorVest.by
    : null

  const killAttempts = []
  if (ww.nightActions.evilKill?.by && !isBlocked(ww, ww.nightActions.evilKill.by) && isAlive(ww, ww.nightActions.evilKill.by)) {
    killAttempts.push({
      by: ww.nightActions.evilKill.by,
      target: ww.nightActions.evilKill.target
    })
  }

  if (ww.nightActions.vigilanteShot?.by && !isBlocked(ww, ww.nightActions.vigilanteShot.by) && isAlive(ww, ww.nightActions.vigilanteShot.by)) {
    killAttempts.push({
      by: ww.nightActions.vigilanteShot.by,
      target: ww.nightActions.vigilanteShot.target
    })
  }

  for (const attempt of killAttempts) {
    if (!isAlive(ww, attempt.target)) continue

    if (vestedSurvivor && vestedSurvivor === attempt.target) {
      notes.push(`${playerDisplay(attempt.target)} selamat karena memakai vest.`)
      continue
    }

    if (bodyguardAction && isAlive(ww, bodyguardAction.by) && bodyguardAction.target === attempt.target) {
      addDeath(ww, bodyguardAction.by, deaths, { type: 'bodyguard', saved: attempt.target, by: attempt.by })
      notes.push(`${playerDisplay(bodyguardAction.by)} mati menggantikan ${playerDisplay(attempt.target)}.`)
      continue
    }

    if (doctorTarget && doctorTarget === attempt.target) {
      notes.push(`${playerDisplay(attempt.target)} selamat karena dilindungi Doctor.`)
      continue
    }

    addDeath(ww, attempt.target, deaths, { type: 'night_kill', by: attempt.by })
  }

  let message = `Malam ${ww.day} selesai.\n`
  if (deaths.length) {
    for (const death of deaths) {
      message += `- ${playerDisplay(death.jid)} mati.\n`
    }
  } else {
    message += '- Tidak ada yang mati.\n'
  }

  if (notes.length) {
    message += `\nInfo malam:\n${notes.map((note) => `- ${note}`).join('\n')}`
  }

  await sendText(sock, groupJid, message.trim())
  await notifyHunterShot(sock, groupJid, deaths)

  ww.pending.afterPhase = 'night'
  saveDb()

  if (pendingHunterCount(ww) > 0) {
    await sendText(sock, groupJid, `Hunter yang mati harus menembak via DM sebelum game lanjut.`)
    return
  }

  await continueAfterPending(sock, groupJid)
}

async function resolveDay(sock, groupJid) {
  const group = ensureGroup(groupJid)
  const ww = hydrateWw(group.ww)
  if (!ww || ww.phase !== 'day') return

  const counts = {}
  for (const voter of Object.keys(ww.votes)) {
    const target = ww.votes[voter]
    if (!isAlive(ww, voter) || !isAlive(ww, target)) continue
    counts[target] = (counts[target] || 0) + 1
  }

  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1])
  if (!entries.length) return

  const [target, votes] = entries[0]
  const isTie = entries.filter(([, count]) => count === votes).length > 1
  const deaths = []

  let message = `Hasil voting siang ${ww.day}:\n`
  for (const [jid, count] of entries) {
    message += `- ${playerDisplay(jid)}: ${count} vote\n`
  }

  if (isTie) {
    message += '\nVote seri. Tidak ada yang digantung.'
  } else if (isAlive(ww, target)) {
    if (ww.roles[target] === 'prince' && !ww.states.princeSaved[target]) {
      ww.states.princeSaved[target] = true
      message += `\n${playerDisplay(target)} ternyata Prince dan lolos dari vote pertama.`
    } else {
      addDeath(ww, target, deaths, { type: 'vote' })
      message += `\n${playerDisplay(target)} digantung. Role-nya ${roleLabel(ww.roles[target])}.`
      if (ww.roles[target] === 'jester') {
        saveDb()
        await sendText(sock, groupJid, message)
        await finishWerewolf(sock, groupJid, {
          label: 'Jester',
          winners: [...new Set([target, ...ww.alive.filter((jid) => ww.roles[jid] === 'survivor')])]
        })
        return
      }
    }
  }

  await sendText(sock, groupJid, message)
  await notifyHunterShot(sock, groupJid, deaths)

  ww.pending.afterPhase = 'day'
  saveDb()

  if (pendingHunterCount(ww) > 0) {
    await sendText(sock, groupJid, `Hunter yang mati harus menembak via DM sebelum malam berikutnya.`)
    return
  }

  await continueAfterPending(sock, groupJid)
}

async function finishWerewolf(sock, groupJid, result) {
  const group = ensureGroup(groupJid)
  const ww = hydrateWw(group.ww)
  if (!ww) return

  const winners = new Set(result.winners || [])
  const roleLines = Object.entries(ww.roles)
    .map(([jid, role]) => `- ${playerDisplay(jid)} => ${roleLabel(role)}`)
    .join('\n')

  for (const player of ww.players) {
    const user = ensureGroupUser(groupJid, player)
    if (winners.has(player)) {
      user.stats.werewolfWin += 1
    } else {
      user.stats.werewolfLose += 1
    }
  }

  group.ww = null
  saveDb()

  await sendText(
    sock,
    groupJid,
    `Game selesai. Pemenang: ${result.label}\n\nRole list:\n${roleLines}\n\nLihat ranking grup: ${CONFIG.PREFIX}leaderboard`
  )
}

function ensureNightRoleReady(ww, sender, role) {
  return ww.roles[sender] === role
}

function canHunterAct(ww, sender) {
  return !isAlive(ww, sender) && hasPendingHunterShot(ww, sender)
}

function canVigilanteShoot(ww, sender) {
  return isAlive(ww, sender)
    && ww.roles[sender] === 'vigilante'
    && (Number(ww.states.vigilanteBullets[sender] || 0) > 0 || ww.nightActions.vigilanteShot?.by === sender)
}

export async function handleWerewolf(sock, meta, args) {
  const { sender, chatJid, isGroup, message } = meta
  const p = CONFIG.PREFIX
  const sub = (args[0] || '').toLowerCase()
  const skillCommands = ['kill', 'maul', 'check', 'protect', 'guard', 'block', 'sniff', 'shoot', 'vest', 'skip']
  const isSkill = skillCommands.includes(sub)

  if (!sub || sub === 'help' || sub === 'roles') {
    await sendText(sock, chatJid, buildWwHelp())
    return true
  }

  let groupJid = chatJid
  let replyJid = chatJid

  if (!isGroup) {
    if (!isSkill) {
      await sendText(sock, chatJid, `Command WW selain skill harus dipakai di grup. Skill malam dikirim via DM pakai nickname.`)
      return true
    }
    const resolved = resolveUserWwGroup(sender)
    if (!resolved.groupJid) {
      if (resolved.multiple) {
        await sendText(sock, chatJid, 'Kamu ikut lebih dari satu game WW aktif. Jalankan command ini di grup yang sesuai.')
      } else {
        await sendText(sock, chatJid, `Kamu belum ada game WW aktif. Jalankan ${p}ww create di grup dulu.`)
      }
      return true
    }
    groupJid = resolved.groupJid
  } else {
    const user = ensureUserMeta(sender)
    if (user.wwGroup !== chatJid) {
      user.wwGroup = chatJid
      saveDb()
    }
  }

  const group = ensureGroup(groupJid)
  group.ww = hydrateWw(group.ww)

  if (isGroup && sub === 'create') {
    if (group.ww) {
      await sendText(sock, replyJid, 'Sudah ada game WW aktif atau lobby di grup ini.')
      return true
    }
    group.ww = wwTemplate()
    group.ww.owner = sender
    group.ww.players.push(sender)
    saveDb()
    await sendText(sock, replyJid, buildLobbyMessage(group.ww, p), group.ww.players)
    return true
  }

  if (!group.ww) {
    await sendText(sock, replyJid, isGroup ? `Belum ada lobby WW. Buat dulu pakai *${p}ww create*.` : `Belum ada game WW aktif di grup kamu.`)
    return true
  }

  const ww = group.ww

  if (isGroup && sub === 'join') {
    if (ww.phase !== 'lobby') {
      await sendText(sock, replyJid, 'Game sudah dimulai.')
      return true
    }
    if (ww.players.includes(sender)) {
      await sendText(sock, replyJid, 'Kamu sudah join.')
      return true
    }
    ww.players.push(sender)
    saveDb()
    await sendText(sock, replyJid, buildLobbyMessage(ww, p), ww.players)
    return true
  }

  if (isGroup && sub === 'leave') {
    if (ww.phase !== 'lobby') {
      await sendText(sock, replyJid, 'Tidak bisa leave setelah game dimulai.')
      return true
    }
    ww.players = ww.players.filter((jid) => jid !== sender)
    if (!ww.players.length) group.ww = null
    else if (ww.owner === sender) ww.owner = ww.players[0]
    saveDb()
    await sendText(sock, replyJid, group.ww ? buildLobbyMessage(ww, p) : 'Lobby WW dibubarkan karena tidak ada pemain tersisa.', group.ww ? ww.players : [])
    return true
  }

  if (isGroup && sub === 'start') {
    if (ww.phase !== 'lobby') {
      await sendText(sock, replyJid, 'Game sudah berjalan.')
      return true
    }
    const roles = buildRoles(ww.players.length)
    if (!roles) {
      await sendText(sock, replyJid, `${buildLobbyMessage(ww, p)}\n\nFull unique roles mendukung 4-12 pemain.`, ww.players)
      return true
    }

    ww.day = 1
    ww.phase = 'night'
    ww.alive = [...ww.players]
    ww.roles = {}
    ww.votes = {}
    ww.nightActions = resetNightActions()
    ww.pending = { hunterShots: {}, afterPhase: null }
    ww.states = { princeSaved: {}, vigilanteBullets: {}, survivorVests: {} }

    ww.players.forEach((jid, index) => {
      const role = roles[index]
      ww.roles[jid] = role
      if (role === 'prince') ww.states.princeSaved[jid] = false
      if (role === 'vigilante') ww.states.vigilanteBullets[jid] = 1
      if (role === 'survivor') ww.states.survivorVests[jid] = 1
    })

    ww.log.push(`Started with ${ww.players.length} players`)
    saveDb()

    for (const player of ww.players) {
      await trySendRole(sock, player, ww.roles[player], groupJid)
    }

    await sendText(
      sock,
      replyJid,
      `Role dibagikan via DM.\nMalam 1 dimulai.\nPeran aktif pakai nickname di DM:\n- ${p}ww kill <nickname>\n- ${p}ww maul <nickname>\n- ${p}ww sniff <nickname>\n- ${p}ww check <nickname>\n- ${p}ww protect <nickname>\n- ${p}ww guard <nickname>\n- ${p}ww block <nickname>\n- ${p}ww shoot <nickname>\n- ${p}ww vest\n- ${p}ww skip`
    )
    return true
  }

  if (isGroup && sub === 'status') {
    if (ww.phase === 'lobby') {
      await sendText(sock, replyJid, buildLobbyMessage(ww, p), ww.players)
      return true
    }
    const players = ww.players
      .map((jid) => `- ${playerDisplay(jid)}${isAlive(ww, jid) ? '' : ' (mati)'}`)
      .join('\n')
    await sendText(
      sock,
      replyJid,
      `WW Status\nPhase: ${ww.phase}\nDay: ${ww.day}\nAlive: ${ww.alive.length}/${ww.players.length}\nPending hunter shot: ${pendingHunterCount(ww)}\n\nPemain:\n${players}`
    )
    return true
  }

  if (isGroup && sub === 'end') {
    group.ww = null
    saveDb()
    await sendText(sock, replyJid, 'Game WW dihentikan.')
    return true
  }

  if (pendingHunterCount(ww) > 0 && !canHunterAct(ww, sender)) {
    await sendText(sock, replyJid, 'Game sedang menunggu Hunter yang mati menyelesaikan tembakan via DM.')
    return true
  }

  if (!isAlive(ww, sender) && !canHunterAct(ww, sender)) {
    await sendText(sock, replyJid, 'Kamu sudah mati atau tidak ikut game ini.')
    return true
  }

  let target = isGroup ? getTargetJid(message, args, 1) : null
  if (!isGroup && sub !== 'vest' && sub !== 'skip') {
    const nickname = args.slice(1).join(' ').trim()
    if (nickname) {
      const resolved = resolveNicknameInGroup(groupJid, nickname)
      if (resolved.multiple) {
        await sendText(sock, replyJid, 'Nickname dipakai lebih dari satu pemain. Target harus ganti nickname.')
        return true
      }
      if (!resolved.jid) {
        await sendText(sock, replyJid, `Nickname "${nickname}" tidak ditemukan di game ini.`)
        return true
      }
      target = resolved.jid
    }
  }

  if (sub === 'skip') {
    if (canHunterAct(ww, sender)) {
      delete ww.pending.hunterShots[sender]
      saveDb()
      await sendText(sock, replyJid, 'Tembakan Hunter dilewati.')
      await continueAfterPending(sock, groupJid)
      return true
    }

    if (ww.phase !== 'night' || !isAlive(ww, sender)) {
      await sendText(sock, replyJid, 'Skip hanya dipakai untuk aksi malam atau tembakan Hunter.')
      return true
    }

    if (!getNightActors(ww).includes(sender)) {
      await sendText(sock, replyJid, 'Role kamu tidak punya aksi malam yang bisa di-skip sekarang.')
      return true
    }

    clearActorNightAction(ww, sender)
    ww.nightActions.skips[sender] = true
    saveDb()
    await sendText(sock, replyJid, 'Aksi malam kamu di-skip.')
    if (isNightReady(ww)) await resolveNight(sock, groupJid)
    return true
  }

  if (sub === 'shoot' && canHunterAct(ww, sender)) {
    if (!target || !isAlive(ww, target) || target === sender) {
      await sendText(sock, replyJid, 'Target tembakan Hunter tidak valid.')
      return true
    }
    const deaths = []
    addDeath(ww, target, deaths, { type: 'hunter_shot', by: sender })
    delete ww.pending.hunterShots[sender]
    saveDb()
    await sendText(sock, replyJid, `Tembakan Hunter mengenai ${playerDisplay(target)}.`)
    await sendText(sock, groupJid, `Hunter terakhir menembak ${playerDisplay(target)}.`)
    await notifyHunterShot(sock, groupJid, deaths)
    await continueAfterPending(sock, groupJid)
    return true
  }

  if (ww.phase === 'night') {
    if (sub === 'kill' || sub === 'maul') {
      const currentEvilRole = getEvilKillerRole(ww)
      if (!currentEvilRole || ww.roles[sender] !== currentEvilRole) {
        await sendText(sock, replyJid, currentEvilRole === 'alpha_wolf' ? 'Hanya Alpha Wolf yang bisa kill malam ini.' : 'Hanya Werewolf yang bisa maul malam ini.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target kill tidak valid.')
        return true
      }
      ww.nightActions.evilKill = { by: sender, target }
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Target kill diset ke ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'sniff') {
      if (!ensureNightRoleReady(ww, sender, 'wolf_seer')) {
        await sendText(sock, replyJid, 'Hanya Wolf Seer yang bisa sniff.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target sniff tidak valid.')
        return true
      }
      ww.nightActions.wolfSeerChecks[sender] = target
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Sniff disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'check') {
      if (!ensureNightRoleReady(ww, sender, 'seer')) {
        await sendText(sock, replyJid, 'Hanya Seer yang bisa check.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target check tidak valid.')
        return true
      }
      ww.nightActions.seerChecks[sender] = target
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Check disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'protect') {
      if (!ensureNightRoleReady(ww, sender, 'doctor')) {
        await sendText(sock, replyJid, 'Hanya Doctor yang bisa protect.')
        return true
      }
      if (!target || !isAlive(ww, target)) {
        await sendText(sock, replyJid, 'Target protect tidak valid.')
        return true
      }
      ww.nightActions.doctorProtect = { by: sender, target }
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Protect disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'guard') {
      if (!ensureNightRoleReady(ww, sender, 'bodyguard')) {
        await sendText(sock, replyJid, 'Hanya Bodyguard yang bisa guard.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target guard tidak valid.')
        return true
      }
      ww.nightActions.bodyguardGuard = { by: sender, target }
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Guard disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'block') {
      if (!ensureNightRoleReady(ww, sender, 'escort')) {
        await sendText(sock, replyJid, 'Hanya Escort yang bisa block.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target block tidak valid.')
        return true
      }
      ww.nightActions.escortBlock = { by: sender, target }
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Block disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'shoot') {
      if (!canVigilanteShoot(ww, sender)) {
        await sendText(sock, replyJid, 'Hanya Vigilante yang bisa shoot malam ini.')
        return true
      }
      if (!target || !isAlive(ww, target) || target === sender) {
        await sendText(sock, replyJid, 'Target shoot tidak valid.')
        return true
      }
      ww.nightActions.vigilanteShot = { by: sender, target }
      ww.states.vigilanteBullets[sender] = 0
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, `Tembakan Vigilante disimpan untuk ${playerDisplay(target)}.`)
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }

    if (sub === 'vest') {
      if (!ensureNightRoleReady(ww, sender, 'survivor')) {
        await sendText(sock, replyJid, 'Hanya Survivor yang bisa pakai vest.')
        return true
      }
      if (Number(ww.states.survivorVests[sender] || 0) <= 0) {
        await sendText(sock, replyJid, 'Vest kamu sudah habis.')
        return true
      }
      ww.nightActions.survivorVest = { by: sender }
      ww.states.survivorVests[sender] = 0
      clearNightSkip(ww, sender)
      saveDb()
      await sendText(sock, replyJid, 'Vest dipakai untuk malam ini.')
      if (isNightReady(ww)) await resolveNight(sock, groupJid)
      return true
    }
  }

  if (sub === 'vote') {
    if (!isGroup) {
      await sendText(sock, replyJid, 'Vote hanya bisa dilakukan di grup.')
      return true
    }
    if (ww.phase !== 'day') {
      await sendText(sock, replyJid, 'Vote hanya saat siang.')
      return true
    }
    if (!target || !isAlive(ww, target) || target === sender) {
      await sendText(sock, replyJid, 'Target vote tidak valid.')
      return true
    }
    ww.votes[sender] = target
    saveDb()
    const current = Object.values(ww.votes).filter((jid) => jid === target).length
    await sendText(sock, replyJid, `@${bareNumber(sender)} vote @${bareNumber(target)}. Total vote target: ${current}`, [sender, target])

    const majority = Math.floor(ww.alive.length / 2) + 1
    const everyoneVoted = Object.keys(ww.votes).length >= ww.alive.length
    if (current >= majority || everyoneVoted) await resolveDay(sock, groupJid)
    return true
  }

  await sendText(sock, replyJid, `Subcommand WW tidak dikenal. Cek ${p}menu.`)
  return true
}
