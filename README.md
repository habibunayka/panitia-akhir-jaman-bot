# WhatsApp Group Bot (Baileys)

MVP bot grup WhatsApp dengan fitur:
- ekonomi sederhana: saldo, daily, work, transfer
- item shop + inventory
- trading antar user
- Werewolf dasar

## Install

```bash
npm install
npm start
```

## Konfigurasi

Gunakan env var berikut bila perlu:

- `BOT_PREFIX` (default: `/`)
- `DB_PATH` (default: `./db.json`)
- `AUTH_DIR` (default: `./auth_info`)
- `LOG_LEVEL` (default: `silent`)

## Struktur Modul

- `bot.js` entry point
- `config.js` konfigurasi
- `db.js` layer database & helper
- `utils.js` helper umum
- `economy.js` fitur ekonomi
- `werewolf.js` fitur werewolf

## Catatan penting

- Ini contoh MVP. Untuk produksi, jangan pakai `useMultiFileAuthState` sebagai auth storage utama.
- Role WW sudah jalan, night action `kill/check/protect` bisa dilakukan lewat chat pribadi bot (DM).
- Ekonomi, uang, dan inventory terpisah per grup. Chat pribadi (DM) memakai data terpisah.
- Command yang melibatkan user lain (mis. `pay` dan `trade`) hanya bisa dipakai di grup.
- Tambahkan database beneran (SQLite/PostgreSQL/Redis) kalau user dan grup sudah banyak.
- Tambahkan rate-limit, anti-spam, dan permission admin.

## Command

Lihat `/menu`.
