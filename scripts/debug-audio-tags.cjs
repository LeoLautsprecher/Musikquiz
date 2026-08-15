const fs = require('fs')
const path = require('path')
const mm = require('music-metadata')
const mmb = require('music-metadata-browser')

const AUDIO_EXT_RE = /\.(mp3|wav|flac|ogg|m4a)$/i

function collectAudioFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectAudioFiles(full, out)
      continue
    }
    if (entry.isFile() && AUDIO_EXT_RE.test(entry.name)) out.push(full)
  }
  return out
}

function pickArtist(common) {
  if (!common || typeof common !== 'object') return null
  if (typeof common.artist === 'string' && common.artist.trim()) return common.artist.trim()
  if (Array.isArray(common.artists)) {
    const artists = common.artists
      .filter((a) => typeof a === 'string' && a.trim())
      .map((a) => a.trim())
    if (artists.length > 0) return artists.join(', ')
  }
  if (typeof common.albumartist === 'string' && common.albumartist.trim()) return common.albumartist.trim()
  return null
}

function pickYear(common) {
  if (!common || typeof common !== 'object') return null
  if (typeof common.year === 'number' && Number.isFinite(common.year)) return String(Math.trunc(common.year))
  if (typeof common.date === 'string' && common.date.trim()) {
    const m = common.date.match(/\b(19|20)\d{2}\b/)
    return m ? m[0] : common.date.trim()
  }
  return null
}

function summarizeCommon(common) {
  return {
    title: typeof common?.title === 'string' && common.title.trim() ? common.title.trim() : null,
    artist: pickArtist(common),
    album: typeof common?.album === 'string' && common.album.trim() ? common.album.trim() : null,
    year: pickYear(common),
  }
}

async function parseWithNode(filePath) {
  try {
    const parsed = await mm.parseFile(filePath)
    return { ok: true, data: summarizeCommon(parsed.common) }
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) }
  }
}

async function parseWithBrowser(filePath) {
  try {
    const bytes = fs.readFileSync(filePath)
    const uint8 = Uint8Array.from(bytes)
    const mimeType = guessMimeType(filePath)

    const fromBuffer = await mmb.parseBuffer(uint8, { mimeType })
    const out = {
      parseBuffer: summarizeCommon(fromBuffer.common),
      parseBlob: null,
    }

    try {
      const blob = new Blob([bytes], { type: mimeType })
      const fromBlob = await mmb.parseBlob(blob)
      out.parseBlob = summarizeCommon(fromBlob.common)
    } catch (blobErr) {
      out.parseBlob = { error: String(blobErr && blobErr.message ? blobErr.message : blobErr) }
    }

    return { ok: true, data: out }
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) }
  }
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === '.mp3') return 'audio/mpeg'
  if (ext === '.wav') return 'audio/wav'
  if (ext === '.flac') return 'audio/flac'
  if (ext === '.ogg') return 'audio/ogg'
  if (ext === '.m4a') return 'audio/mp4'
  return 'application/octet-stream'
}

function missingRequired(tags) {
  return !tags || !tags.title || !tags.artist
}

async function main() {
  const inputDir = process.argv[2] || path.resolve(__dirname, '..', 'Music')
  const limitArg = Number(process.argv[3] || '0')

  if (!fs.existsSync(inputDir)) {
    console.error('[error] input directory not found:', inputDir)
    process.exit(1)
  }

  const files = collectAudioFiles(inputDir)
  const subset = limitArg > 0 ? files.slice(0, limitArg) : files

  if (subset.length === 0) {
    console.log('[info] no audio files found in', inputDir)
    return
  }

  console.log(`[info] checking ${subset.length} audio files in ${inputDir}`)

  let missingNode = 0
  let missingBrowserBuffer = 0
  let missingBrowserBlob = 0

  for (const filePath of subset) {
    const nodeResult = await parseWithNode(filePath)
    const browserResult = await parseWithBrowser(filePath)

    const rel = path.relative(inputDir, filePath).replace(/\\/g, '/')

    const record = {
      file: rel,
      node: nodeResult.ok ? nodeResult.data : { error: nodeResult.error },
      browser: browserResult.ok ? browserResult.data : { error: browserResult.error },
      flags: {
        nodeMissingTitleOrArtist: nodeResult.ok ? missingRequired(nodeResult.data) : true,
        browserBufferMissingTitleOrArtist: browserResult.ok ? missingRequired(browserResult.data.parseBuffer) : true,
        browserBlobMissingTitleOrArtist:
          browserResult.ok && browserResult.data.parseBlob && !browserResult.data.parseBlob.error
            ? missingRequired(browserResult.data.parseBlob)
            : true,
      },
    }

    if (record.flags.nodeMissingTitleOrArtist) missingNode += 1
    if (record.flags.browserBufferMissingTitleOrArtist) missingBrowserBuffer += 1
    if (record.flags.browserBlobMissingTitleOrArtist) missingBrowserBlob += 1

    console.log(JSON.stringify(record, null, 2))
  }

  console.log('---')
  console.log(
    JSON.stringify(
      {
        total: subset.length,
        missingTitleOrArtist: {
          node: missingNode,
          browserParseBuffer: missingBrowserBuffer,
          browserParseBlob: missingBrowserBlob,
        },
      },
      null,
      2
    )
  )
}

main().catch((err) => {
  console.error('[fatal]', err)
  process.exit(1)
})
