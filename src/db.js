import fs from 'fs'
import { CONFIG } from './config.js'

const defaultUser = () => ({
  stats: {
    werewolfWin: 0,
    werewolfLose: 0
  }
})

const defaultGroup = () => ({
  prefix: CONFIG.PREFIX,
  users: {},
  ww: null
})

const defaultDb = {
  groups: {},
  userMeta: {}
}

function normalizeUser(user) {
  const base = defaultUser()
  const merged = {
    ...base,
    ...(user || {}),
    stats: { ...base.stats, ...(user?.stats || {}) }
  }
  delete merged.wallet
  delete merged.bank
  delete merged.inventory
  delete merged.lastDaily
  delete merged.lastWork
  return merged
}

function normalizeGroup(group) {
  const base = defaultGroup()
  const merged = {
    ...base,
    ...(group || {})
  }
  delete merged.trades
  delete merged.counters
  if (!merged.users || typeof merged.users !== 'object') merged.users = {}
  if (merged.ww === undefined) merged.ww = null
  return merged
}

function normalizeDb(raw) {
  const db = {
    ...structuredClone(defaultDb),
    ...(raw || {})
  }

  if (!db.groups || typeof db.groups !== 'object') db.groups = {}
  if (!db.userMeta || typeof db.userMeta !== 'object') db.userMeta = {}

  delete db.users
  delete db.legacyUsers

  for (const [groupJid, group] of Object.entries(db.groups)) {
    const normalizedGroup = normalizeGroup(group)
    for (const [userJid, user] of Object.entries(normalizedGroup.users)) {
      normalizedGroup.users[userJid] = normalizeUser(user)
    }
    db.groups[groupJid] = normalizedGroup
  }

  return db
}

function loadDb() {
  try {
    if (!fs.existsSync(CONFIG.DB_PATH)) {
      fs.writeFileSync(CONFIG.DB_PATH, JSON.stringify(defaultDb, null, 2))
      return structuredClone(defaultDb)
    }
    const text = fs.readFileSync(CONFIG.DB_PATH, 'utf8').trim()
    const raw = text ? JSON.parse(text) : {}
    return normalizeDb(raw)
  } catch (err) {
    console.error('Gagal load db, pakai default:', err)
    return structuredClone(defaultDb)
  }
}

export const db = loadDb()

export function saveDb() {
  const normalized = normalizeDb(db)
  Object.assign(db, normalized)
  fs.writeFileSync(CONFIG.DB_PATH, JSON.stringify(normalized, null, 2))
}

export function ensureGroup(groupJid) {
  if (!db.groups[groupJid]) {
    db.groups[groupJid] = defaultGroup()
    saveDb()
  } else {
    db.groups[groupJid] = normalizeGroup(db.groups[groupJid])
  }
  return db.groups[groupJid]
}

export function ensureGroupUser(groupJid, userJid) {
  const group = ensureGroup(groupJid)
  if (!group.users[userJid]) {
    group.users[userJid] = defaultUser()
    saveDb()
  } else {
    group.users[userJid] = normalizeUser(group.users[userJid])
  }
  return group.users[userJid]
}

export function ensureUserMeta(userJid) {
  if (!db.userMeta[userJid]) {
    db.userMeta[userJid] = { wwGroup: null, nickname: null }
    saveDb()
  } else {
    const meta = db.userMeta[userJid]
    let changed = false
    if (meta.wwGroup === undefined) {
      meta.wwGroup = null
      changed = true
    }
    if (meta.nickname === undefined) {
      meta.nickname = null
      changed = true
    }
    if (changed) saveDb()
  }
  return db.userMeta[userJid]
}
