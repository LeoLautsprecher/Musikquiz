const fs = require('fs')
const path = require('path')
const mm = require('music-metadata')

const MUSIC_DIR = path.resolve(__dirname, '..', 'Music')
const OUT_DIR = path.resolve(__dirname, '..', 'public')
const OUT_FILE = path.join(OUT_DIR, 'songs.json')

// Fixed display order; anything else is sorted alphabetically underneath.
const STEM_ORDER = ['drums', 'bass', 'guitar', 'piano', 'other', 'vocals']

function compareStemNames(a, b) {
  const rankOf = (name) => {
    const idx = STEM_ORDER.indexOf(name.trim().toLowerCase())
    return idx === -1 ? STEM_ORDER.length : idx
  }
  const rankDiff = rankOf(a) - rankOf(b)
  if (rankDiff !== 0) return rankDiff
  return a.localeCompare(b)
}

function slug(str) {
  return str
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function prettyName(filename) {
  const base = filename.replace(/\.[^.]+$/, '').replace(/^\d+[_\s-]?/, '')
  return base.replace(/[_\-]+/g, ' ').trim()
}

function isAudioFile(name) {
  return /\.(wav|mp3|flac|ogg|m4a)$/i.test(name)
}

function collectAudioFiles(dir, root, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectAudioFiles(full, root, out)
      continue
    }
    if (!entry.isFile() || !isAudioFile(entry.name)) continue
    out.push({
      full,
      file: entry.name,
      folder: path.relative(root, path.dirname(full)).replace(/\\/g, '/'),
    })
  }
  return out
}

function deriveTitleFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '')
  const split = base.split(/_STEM_/i)
  const title = split[0] || base
  return title.replace(/[_-]+/g, ' ').trim()
}

function deriveStemFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '')
  const stem = base.match(/_STEM_(.+)$/i)?.[1]
  return stem ? stem.replace(/[_-]+/g, ' ').trim() : prettyName(filename)
}

function normalizeForKey(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function identityKey(artist, title) {
  return `${normalizeForKey(artist)}||${normalizeForKey(title)}`
}

function durationToString(durationSec) {
  if (!Number.isFinite(durationSec)) return null
  const sec = Math.max(0, Math.round(durationSec))
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

async function scan() {
  if (!fs.existsSync(MUSIC_DIR)) {
    console.error('Music folder not found:', MUSIC_DIR)
    process.exit(1)
  }

  const files = collectAudioFiles(MUSIC_DIR, MUSIC_DIR)
  if (files.length === 0) {
    if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true })
    fs.writeFileSync(OUT_FILE, JSON.stringify([], null, 2), 'utf8')
    console.log('Wrote', OUT_FILE, 'with 0 songs')
    return
  }

  const grouped = new Map()
  const songs = []

  for (const file of files) {
    let parsed = null
    try {
      parsed = await mm.parseFile(file.full)
    } catch {
      parsed = null
    }

    const common = parsed?.common || {}
    const artist = (common.artist || '').trim() || 'Unbekannt'
    const title = (common.title || '').trim() || deriveTitleFromFilename(file.file)
    const albumName = (common.album || '').trim() || undefined
    const releaseDate = Number.isFinite(common.year)
      ? String(common.year)
      : (typeof common.date === 'string' && common.date.trim() ? common.date.trim() : undefined)
    const stemName = deriveStemFromFilename(file.file)
    const durationSec = Number.isFinite(parsed?.format?.duration) ? Math.round(parsed.format.duration) : null

    const key = identityKey(artist, title)
    if (!grouped.has(key)) {
      grouped.set(key, {
        artist,
        title,
        albumName,
        releaseDate,
        folder: file.folder,
        durationSec,
        stems: [],
      })
    }

    const group = grouped.get(key)
    group.stems.push({ name: stemName, file: file.file })
    if (!group.albumName && albumName) group.albumName = albumName
    if (!group.releaseDate && releaseDate) group.releaseDate = releaseDate
    if (durationSec && (!group.durationSec || durationSec > group.durationSec)) group.durationSec = durationSec
    if (!group.folder || group.folder.length > file.folder.length) group.folder = file.folder
  }

  const sortedGroups = Array.from(grouped.values()).sort((a, b) => {
    const artistCmp = a.artist.localeCompare(b.artist)
    if (artistCmp !== 0) return artistCmp
    return a.title.localeCompare(b.title)
  })

  for (const group of sortedGroups) {
    group.stems.sort((a, b) => compareStemNames(a.name, b.name))
    const id = slug(`${group.artist}-${group.title}`)
    songs.push({
      id,
      title: group.title,
      folder: group.folder || '.',
      stems: group.stems,
      metadata: {
        artist: group.artist,
        title: group.title,
        albumName: group.albumName,
        releaseDate: group.releaseDate,
        trackCount: group.stems.length,
        duration: durationToString(group.durationSec),
      },
    })
  }

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(songs, null, 2), 'utf8')
  console.log('Wrote', OUT_FILE, 'with', songs.length, 'songs')
}

scan().catch((e) => { console.error(e); process.exit(1) })
