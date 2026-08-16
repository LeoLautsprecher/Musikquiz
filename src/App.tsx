import { useState, useEffect, useRef, useMemo } from 'react'
import { flushSync } from 'react-dom'
import WaveSurfer from 'wavesurfer.js'
import * as jsmediatags from 'jsmediatags/dist/jsmediatags.min.js'
import type { Song } from './data/songs'
import { decryptDownloadLink, type EncryptedLinkFile } from './downloadLink'
import logoUrl from '../Icons/Logo.png'

type Metadata = {
  artist: string
  title: string
  trackCount: number
  duration: string
  releaseDate?: string
  albumName?: string
}

type PickedFile = {
  file: File
  relativePath: string
}

type SongIdentity = {
  artist: string
  title: string
}

type PlayedSongsRecord = Record<string, { artist: string; title: string; plays: number }>

type SongCatalogStem = {
  file: string
  name: string
}

type SongCatalogEntry = {
  sourcePrefix: string
  title: string
  artist: string
  albumName?: string
  releaseDate?: string
  duration?: string
  stems: SongCatalogStem[]
}

const PLAYED_SONGS_FILE = 'played-songs.json'
const PLAYED_SONGS_STORAGE_KEY = 'playedSongs:v1'
const SONG_CATALOG_FILE_RE = /^001[_-]songs[_-]catalog\.json$/i
const YEAR_MIN = 1950
const YEAR_MAX = 2030

type FieldVisibility = {
  artist: boolean
  title: boolean
  album: boolean
  year: boolean
  features: boolean
}

type SongTab = 'stems' | 'karaoke-orig' | 'karaoke-trans'

type LyricsMap = Record<string, string>  // songId -> raw lyrics text

type ParsedLyricLine = {
  text: string
  timestampSec: number | null
}

type DiagnosticLevel = 'info' | 'warn' | 'error'

type DiagnosticEntry = {
  ts: number
  level: DiagnosticLevel
  message: string
  data?: unknown
}

type WaveDiag = {
  ready: boolean
  decoded: boolean
  lastEvent: string
  lastError?: string
  containerWidth?: number
}

type AudioDiag = {
  readyState: number
  networkState: number
  currentTime: number
  duration: number
  playbackRate: number
  paused: boolean
  ended: boolean
  srcTail: string
}

const MAX_DIAGNOSTIC_LOGS = 250

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="10" fill="var(--accent, #7dd3fc)" />
      <path d="M10.7 15.85L15.42 13.06C16.2 12.6 16.2 11.4 15.42 10.94L10.7 8.15C9.94 7.71 9 8.29 9 9.21V14.79C9 15.71 9.94 16.29 10.7 15.85Z" fill="#071022" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="10" fill="var(--accent, #7dd3fc)" />
      <rect x="8" y="7" width="3" height="10" rx="1" fill="#071022" />
      <rect x="14" y="7" width="3" height="10" rx="1" fill="#071022" />
    </svg>
  )
}

function ArtistIcon() {
  return (
    <svg viewBox="0 0 174 256" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <path d="M91.7,17.7c-11.2,0-20.2,9.1-20.2,20.2s9.1,20.2,20.2,20.2s20.2-9.1,20.2-20.2S102.8,17.7,91.7,17.7z M168.1,75.9L154,70.1
        l-7.1,21.6c-1.4,4.2-5.2,6.8-9.4,6.8c-0.9,0-1.8-0.1-2.7-0.4l-29.5-8.3l0,0.2l-5.5,54.3l20.9,29.5c1.6,2.2,2.4,4.9,2.4,7.6l0,59.6
        c0,7.2-5.9,13-13.1,13c0,0-0.1,0-0.1,0c-7.2,0-13-5.9-13-13.1l0-55.4l-21.1-29.7l-5.3,2.5l-5.3,39.2c-0.3,2.4-1.3,4.6-2.8,6.5
        l-36.9,45.2c-2.6,3.2-6.3,4.8-10.1,4.8c-2.9,0-5.8-1-8.3-2.9c-5.6-4.6-6.4-12.8-1.9-18.4l34.5-42.3L53.2,76.5L10.5,19.2
        C6.9,14.5,7.9,7.7,12.7,4.1c4.8-3.6,11.5-2.6,15.1,2.2l39.2,52.5L131,76.4l4.6-13.9l-5.3-2.2c-2.6,2-6.2,2.6-9.4,1.3
        c-4.8-2-7.2-7.5-5.2-12.4c2-4.8,7.5-7.2,12.4-5.2c3.3,1.3,5.4,4.3,5.8,7.5l4.7,1.9l0.1-0.2c1.7-5.2,7.3-8,12.5-6.3
        c5.2,1.7,8,7.3,6.3,12.5l-0.5,1.5l14.7,6L168.1,75.9z" fill="currentColor"/>
    </svg>
  )
}

function SongIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <path d="M11.6311 10.4879C12.67 10.4879 13.5122 11.3301 13.5122 12.3689C13.5122 13.4078 12.67 14.25 11.6311 14.25C10.5922 14.25 9.75 13.4078 9.75 12.3689C9.75 11.3301 10.5922 10.4879 11.6311 10.4879Z" fill="currentColor"/>
      <path fill-rule="evenodd" clip-rule="evenodd" d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22ZM14.487 3.28447C14.2592 3.21292 14.0109 3.25412 13.8184 3.39542C13.6259 3.53672 13.5122 3.76123 13.5122 4.00001V9.55906C12.9744 9.19832 12.3274 8.98789 11.6311 8.98789C9.76379 8.98789 8.25 10.5016 8.25 12.3689C8.25 14.2363 9.76379 15.75 11.6311 15.75C13.4984 15.75 15.0122 14.2363 15.0122 12.3689V5.0937C17.0389 6.03733 18.6064 7.80369 19.2845 9.96238C19.4086 10.3576 19.8296 10.5773 20.2247 10.4532C20.6199 10.3291 20.8397 9.90808 20.7155 9.5129C19.7853 6.55129 17.4486 4.21465 14.487 3.28447Z" fill="currentColor"/>
    </svg>
  )
}

function StemsIcon() {
  return (
    <svg viewBox="-0.5 0 25 25" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <path d="M13 22.42C15.2091 22.42 17 20.6292 17 18.42C17 16.2109 15.2091 14.42 13 14.42C10.7909 14.42 9 16.2109 9 18.42C9 20.6292 10.7909 22.42 13 22.42Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M17 18.4099V9.5C16.9991 8.0814 17.5008 6.70828 18.4161 5.62451C19.3315 4.54074 20.6012 3.81639 22 3.57996" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M2 7.42004H12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M2 11.42H12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M2 3.42004H12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  )
}

function CorrectIcon() {
  return (
    <svg viewBox="0 0 200 200" width="24" height="24" xmlns="http://www.w3.org/2000/svg">
      <path d="M100,15a85,85,0,1,0,85,85A84.93,84.93,0,0,0,100,15Zm0,150a65,65,0,1,1,65-65A64.87,64.87,0,0,1,100,165Zm25-91.5-29,35L76,94c-4.5-3.5-10.5-2.5-14,2s-2.5,10.5,2,14c6,4.5,12.5,9,18.5,13.5,4.5,3,8.5,7.5,14,8,1.5,0,3.5,0,5-1l3-3,22.5-27c4-5,8-9.5,12-14.5,3-4,4-9,.5-13L138,71.5c-3.5-2.5-9.5-2-13,2Z" fill="currentColor"/>
    </svg>
  )
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" width="48" height="48" xmlns="http://www.w3.org/2000/svg">
      <path d="M8 6L21 6.00078M8 12L21 12.0008M8 18L21 18.0007M3 6.5H4V5.5H3V6.5ZM3 12.5H4V11.5H3V12.5ZM3 18.5H4V17.5H3V18.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  )
}

function RandomIcon() {
  return (
    <svg viewBox="0 0 32 32" width="48" height="48" xmlns="http://www.w3.org/2000/svg">
      <path d="M0 24q0 0.832 0.576 1.44t1.44 0.576h1.984q2.048 0 3.904-0.8t3.168-2.144 2.144-3.2 0.8-3.872q0-2.464 1.728-4.224t4.256-1.76h4v1.984q0 0.672 0.384 1.152t0.864 0.704 1.12 0.128 1.056-0.544l4-4q0.608-0.64 0.576-1.44t-0.576-1.408l-4-4q-0.48-0.448-1.088-0.544t-1.12 0.128-0.864 0.704-0.352 1.12v2.016h-4q-2.016 0-3.872 0.8t-3.2 2.112-2.144 3.2-0.768 3.872q0 2.496-1.76 4.256t-4.256 1.76h-1.984q-0.832 0-1.44 0.576t-0.576 1.408zM0 8.032q0 0.832 0.576 1.408t1.44 0.576h1.984q1.408 0 2.592 0.608t2.08 1.664q0.672-2.048 1.984-3.68-2.912-2.592-6.656-2.592h-1.984q-0.832 0-1.44 0.608t-0.576 1.408zM13.376 23.456q2.848 2.56 6.624 2.56h4v2.016q0 0.64 0.384 1.152t0.864 0.704 1.12 0.096 1.056-0.544l4-4q0.608-0.608 0.576-1.44t-0.576-1.376l-4-4q-0.48-0.48-1.088-0.576t-1.12 0.128-0.864 0.736-0.352 1.12v1.984h-4q-1.376 0-2.592-0.576t-2.048-1.664q-0.704 2.048-1.984 3.68z" fill="currentColor"/>
    </svg>
  )
}

function App() {
  const [gameMode, setGameMode] = useState<'selection' | 'random' | null>(null)
  const [infoVisible, setInfoVisible] = useState(true)
  const [selectedSong, setSelectedSong] = useState<Song | null>(null)
  const [metadata, setMetadata] = useState<Metadata | null>(null)
  const [previewAvailable, setPreviewAvailable] = useState(false)
  const [playCount, setPlayCount] = useState(0)
  const [songsList, setSongsList] = useState<Song[]>([])
  // Web Audio engine: one shared AudioContext, one source+gain per stem.
  const stemBuffersRef = useRef<Array<AudioBuffer | null>>([])
  const stemSourcesRef = useRef<Array<AudioBufferSourceNode | null>>([])
  const stemGainsRef = useRef<Array<GainNode | null>>([])
  const stemStartCtxSecRef = useRef<number[]>([])
  const stemStartOffsetSecRef = useRef<number[]>([])
  const stemPlaybackRateRef = useRef<number[]>([])
  const stemSrcTailRef = useRef<string[]>([])
  const waveformContainersRef = useRef<Record<number, HTMLDivElement | null>>({})
  const waveformInstancesRef = useRef<WaveSurfer[]>([])
  const [stemEnabled, setStemEnabled] = useState<Record<number, boolean>>({})
  const [isPlaying, setIsPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [progress, setProgress] = useState(0)
  const rafRef = useRef<number | null>(null)
  const updateProgressLoopRef = useRef<() => void>(() => {})
  const clockContextRef = useRef<AudioContext | null>(null)
  const clockAnchorTrackSecRef = useRef(0)
  const clockAnchorAudioSecRef = useRef(0)
  const clockAnchorPerfMsRef = useRef(0)
  const clockRunningRef = useRef(false)
  const diagTickRef = useRef(0)
  const [allMetadata, setAllMetadata] = useState<Record<string, Metadata | null>>({})
  const [allPreviewAvailable, setAllPreviewAvailable] = useState<Record<string, boolean>>({})
  const [sortBy, setSortBy] = useState<'artist' | 'title' | 'stems' | 'plays'>('artist')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [librarySelected, setLibrarySelected] = useState(false)
  const [yearMinFilter, setYearMinFilter] = useState(YEAR_MIN)
  const [yearMaxFilter, setYearMaxFilter] = useState(YEAR_MAX)
  const filePickerRef = useRef<HTMLInputElement | null>(null)
  const [localStemFiles, setLocalStemFiles] = useState<Record<string, File>>({})
  const [localStemUrls, setLocalStemUrls] = useState<Record<string, string>>({})
  const [musicRootHandle, setMusicRootHandle] = useState<any | null>(null)
  const [playedSongs, setPlayedSongs] = useState<PlayedSongsRecord>({})
  const [isLoading, setIsLoading] = useState(false)
  const [loadProgress, setLoadProgress] = useState({ done: 0, total: 0 })
  const [fieldVisible, setFieldVisible] = useState<FieldVisibility>({
    artist: false,
    title: false,
    album: false,
    year: false,
    features: false,
  })
  const [songTab, setSongTab] = useState<SongTab>('stems')
  const [allLyricsOrig, setAllLyricsOrig] = useState<LyricsMap>({})
  const [allLyricsTrans, setAllLyricsTrans] = useState<LyricsMap>({})
  const [vocalsEnabled, setVocalsEnabled] = useState(false)
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [diagnosticLogs, setDiagnosticLogs] = useState<DiagnosticEntry[]>([])
  const [waveDiag, setWaveDiag] = useState<Record<number, WaveDiag>>({})
  const [audioDiag, setAudioDiag] = useState<Record<number, AudioDiag>>({})
  const [audioLoadState, setAudioLoadState] = useState({ loading: false, done: 0, total: 0, failed: 0 })
  // always dark mode
  const [darkMode] = useState(true)

  // Encrypted OneDrive download link (safe to publish, useless without the password)
  const [downloadLinkFile, setDownloadLinkFile] = useState<EncryptedLinkFile | null>(null)
  const [downloadPasswordInput, setDownloadPasswordInput] = useState('')
  const [downloadUnlockedUrl, setDownloadUnlockedUrl] = useState<string | null>(null)
  const [downloadUnlockError, setDownloadUnlockError] = useState<string | null>(null)
  const [downloadUnlocking, setDownloadUnlocking] = useState(false)

  // dynamic year bounds derived from loaded songs
  const [dataYearMin, setDataYearMin] = useState(YEAR_MIN)
  const [dataYearMax, setDataYearMax] = useState(YEAR_MAX)

  function pushDiagnostic(level: DiagnosticLevel, message: string, data?: unknown) {
    const entry: DiagnosticEntry = {
      ts: Date.now(),
      level,
      message,
      data,
    }
    setDiagnosticLogs((prev) => {
      const next = [...prev, entry]
      if (next.length > MAX_DIAGNOSTIC_LOGS) return next.slice(next.length - MAX_DIAGNOSTIC_LOGS)
      return next
    })

    if (level === 'error') console.error(`[diag] ${message}`, data)
    else if (level === 'warn') console.warn(`[diag] ${message}`, data)
    else console.info(`[diag] ${message}`, data)
  }

  function captureAudioDiagnostics() {
    const ctx = clockContextRef.current
    const nowAudioSec = ctx ? ctx.currentTime : 0
    const next: Record<number, AudioDiag> = {}
    stemBuffersRef.current.forEach((buffer, idx) => {
      const source = stemSourcesRef.current[idx]
      const startCtxSec = stemStartCtxSecRef.current[idx] ?? 0
      const startOffsetSec = stemStartOffsetSecRef.current[idx] ?? 0
      const playbackRate = stemPlaybackRateRef.current[idx] ?? 1
      const estimatedTime = source
        ? startOffsetSec + Math.max(0, nowAudioSec - startCtxSec) * playbackRate
        : startOffsetSec
      const src = stemSrcTailRef.current[idx] || ''
      next[idx] = {
        readyState: buffer ? 4 : 0,
        networkState: buffer ? 1 : 2,
        currentTime: Number.isFinite(estimatedTime) ? estimatedTime : 0,
        duration: buffer ? buffer.duration : 0,
        playbackRate,
        paused: !source || !clockRunningRef.current,
        ended: false,
        srcTail: src.length > 80 ? src.slice(-80) : src,
      }
    })
    setAudioDiag(next)
  }

  async function copyDiagnosticsToClipboard() {
    const payload = {
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      selectedSongId: selectedSong?.id ?? null,
      selectedSongTitle: metadata?.title ?? selectedSong?.title ?? null,
      mode: gameMode,
      tab: songTab,
      playback: {
        masterClock: 'webaudio-independent',
      },
      waveDiag,
      audioDiag,
      audioLoadState,
      logs: diagnosticLogs,
    }

    const serialized = JSON.stringify(payload, null, 2)

    try {
      await writeTextWithFallback(serialized)
      pushDiagnostic('info', 'Diagnose in Zwischenablage kopiert')
    } catch (err) {
      pushDiagnostic('warn', 'Konnte Diagnose nicht in Zwischenablage kopieren', String(err))
    }
  }

  function getOrCreateClockContext() {
    if (clockContextRef.current) return clockContextRef.current
    try {
      const ctx = new AudioContext()
      clockContextRef.current = ctx
      return ctx
    } catch {
      return null
    }
  }

  async function ensureClockRunning() {
    const ctx = getOrCreateClockContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      try { await ctx.resume() } catch {}
    }
  }

  function stopStemSources() {
    stemSourcesRef.current.forEach((source) => {
      if (!source) return
      try { source.onended = null } catch {}
      try { source.stop() } catch {}
      try { source.disconnect() } catch {}
    })
    stemSourcesRef.current = stemSourcesRef.current.map(() => null)
  }

  function rebuildStemSources(startTrackSec: number) {
    const ctx = clockContextRef.current
    if (!ctx) return false

    stopStemSources()

    const now = ctx.currentTime
    const created: Array<AudioBufferSourceNode | null> = []
    const startsCtx: number[] = []
    const startsOffset: number[] = []

    stemBuffersRef.current.forEach((buffer, idx) => {
      if (!buffer) {
        created[idx] = null
        startsCtx[idx] = now
        startsOffset[idx] = startTrackSec
        return
      }

      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = stemPlaybackRateRef.current[idx] ?? 1
      const gain = stemGainsRef.current[idx]
      if (gain) source.connect(gain)
      else source.connect(ctx.destination)

      const safeOffset = clamp(startTrackSec, 0, Math.max(0, buffer.duration - 0.001))
      try { source.start(now, safeOffset) } catch {}

      created[idx] = source
      startsCtx[idx] = now
      startsOffset[idx] = safeOffset
    })

    stemSourcesRef.current = created
    stemStartCtxSecRef.current = startsCtx
    stemStartOffsetSecRef.current = startsOffset
    return true
  }

  function setStemGainsFromEnabled(enabledMap: Record<number, boolean>) {
    stemGainsRef.current.forEach((gain, idx) => {
      if (!gain) return
      const enabled = !!enabledMap[idx]
      try { gain.gain.value = enabled ? 1 : 0 } catch {}
    })
  }

  async function loadStemBuffer(src: string, ctx: AudioContext) {
    const response = await fetch(src)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const arr = await response.arrayBuffer()
    return await ctx.decodeAudioData(arr)
  }

  function setIndependentClockAnchor(trackSec: number) {
    clockAnchorTrackSecRef.current = trackSec
    clockAnchorPerfMsRef.current = performance.now()
    const ctx = clockContextRef.current
    clockAnchorAudioSecRef.current = ctx ? ctx.currentTime : 0
  }

  function readIndependentClockSec() {
    const baseTrack = clockAnchorTrackSecRef.current
    if (!clockRunningRef.current) return baseTrack

    const ctx = clockContextRef.current
    if (ctx) {
      return baseTrack + (ctx.currentTime - clockAnchorAudioSecRef.current)
    }

    return baseTrack + (performance.now() - clockAnchorPerfMsRef.current) / 1000
  }

  const yearSpan = dataYearMax - dataYearMin || 1
  const yearStartPct = ((yearMinFilter - dataYearMin) / yearSpan) * 100
  const yearEndPct = ((yearMaxFilter - dataYearMin) / yearSpan) * 100

  function toggleFieldVisible(field: keyof FieldVisibility) {
    setFieldVisible((prev) => ({ ...prev, [field]: !prev[field] }))
  }

  function isVocalStem(name: string) {
    return /vocal|voc|gesang|voice/i.test(name)
  }

  function applyKaraokeStems(song: Song, vocalsOn: boolean) {
    const map: Record<number, boolean> = {}
    song.stems.forEach((s, i) => {
      map[i] = isVocalStem(s.name) ? vocalsOn : true
    })
    setStemEnabled(map)
  }

  function switchTab(tab: SongTab) {
    if (!selectedSong) return
    const previousTab = songTab
    setSongTab(tab)

    if (tab === 'stems') {
      // keep current stem mix when returning from lyrics tabs
      return
    }

    const cameFromStems = previousTab === 'stems'
    if (cameFromStems) {
      setVocalsEnabled(false)
      applyKaraokeStems(selectedSong, false)
    }
  }
  
  useSongEffects(selectedSong, allMetadata, setMetadata, setPreviewAvailable)

  // Screens share one scroll container; jump back to the top on every screen change.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [librarySelected, gameMode, selectedSong])

  useEffect(() => {
    pushDiagnostic('info', 'App gestartet', { userAgent: navigator.userAgent })

    const onGlobalError = (event: ErrorEvent) => {
      pushDiagnostic('error', 'window.error', {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      })
    }

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      pushDiagnostic('error', 'unhandledrejection', {
        reason: String(event.reason),
      })
    }

    window.addEventListener('error', onGlobalError)
    window.addEventListener('unhandledrejection', onUnhandledRejection)
    return () => {
      window.removeEventListener('error', onGlobalError)
      window.removeEventListener('unhandledrejection', onUnhandledRejection)
    }
  }, [])

  useEffect(() => {
    return () => {
      Object.values(localStemUrls).forEach((u) => {
        try { URL.revokeObjectURL(u) } catch {}
      })
    }
  }, [localStemUrls])

  useEffect(() => {
    let cancelled = false

    fetch(`${import.meta.env.BASE_URL}download-link.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setDownloadLinkFile(data)
      })
      .catch(() => { /* feature simply stays hidden */ })

    return () => { cancelled = true }
  }, [])

  // Internal-only: append ?devmusic=1 to the dev server URL to auto-load a Music/ sample, no UI button.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    if (new URLSearchParams(window.location.search).get('devmusic') !== '1') return
    void loadDevMusicFolder()
  }, [])

  async function handleUnlockDownloadLink() {
    if (!downloadLinkFile || !downloadPasswordInput) return
    setDownloadUnlocking(true)
    setDownloadUnlockError(null)
    try {
      const url = await decryptDownloadLink(downloadLinkFile, downloadPasswordInput)
      setDownloadUnlockedUrl(url)
    } catch {
      setDownloadUnlockError('Falsches Passwort.')
    } finally {
      setDownloadUnlocking(false)
    }
  }

  function stemKey(songId: string, stemFile: string) {
    return `${songId}::${stemFile}`
  }

  function getStemSrc(song: Song, stemFile: string) {
    return localStemUrls[stemKey(song.id, stemFile)] || `/Music/${song.folder}/${stemFile}`
  }

  function songIdentityFor(song: Song): SongIdentity {
    const meta = allMetadata[song.id]
    const artist = (meta?.artist || 'Unbekannt').trim() || 'Unbekannt'
    const title = (meta?.title || song.title).trim() || song.title
    return { artist, title }
  }

  function getPlayCountForSong(song: Song) {
    const identity = songIdentityFor(song)
    const key = makeSongIdentityKey(identity)
    return playedSongs[key]?.plays ?? 0
  }

  async function persistPlayedSongs(next: PlayedSongsRecord, rootHandle: any | null) {
    localStorage.setItem(PLAYED_SONGS_STORAGE_KEY, JSON.stringify(next))
    if (rootHandle) {
      try {
        await writePlayedSongsFile(rootHandle, next)
      } catch {
        // ignore file write errors; localStorage still persists
      }
    }
  }

  function resetLocalStemUrls() {
    setLocalStemUrls((prev) => {
      Object.values(prev).forEach((u) => {
        try { URL.revokeObjectURL(u) } catch {}
      })
      return {}
    })
  }

  function prepareLocalUrlsForSong(song: Song) {
    setLocalStemUrls((prev) => {
      const keepKeys = new Set(song.stems.map((stem) => stemKey(song.id, stem.file)))
      const next: Record<string, string> = {}

      for (const [key, url] of Object.entries(prev)) {
        if (keepKeys.has(key)) next[key] = url
        else {
          try { URL.revokeObjectURL(url) } catch {}
        }
      }

      for (const stem of song.stems) {
        const key = stemKey(song.id, stem.file)
        if (next[key]) continue
        const file = localStemFiles[key]
        if (file) next[key] = URL.createObjectURL(file)
      }

      return next
    })
  }

  useEffect(() => {
    waveformInstancesRef.current.forEach((instance) => instance.destroy())
    waveformInstancesRef.current = []
    setWaveDiag({})
    if (!selectedSong || songTab !== 'stems') return

    const preferredStemIndex = getPreferredInitialStemIndex(selectedSong)

    selectedSong.stems.forEach((stem, idx) => {
      const container = waveformContainersRef.current[idx]
      if (!container) return

      const accent = SONG_ACCENT
      const darkAccent = SONG_ACCENT_DIM
      const white = 'rgba(255,255,255,1)'
      const gray = 'rgba(255,255,255,0.24)'
      // determine initial enabled state (fallback to first stem)
      const hasExplicitState = typeof stemEnabled[idx] === 'boolean'
      const initiallyEnabled = hasExplicitState ? !!stemEnabled[idx] : idx === preferredStemIndex
      const progressColor = initiallyEnabled ? accent : darkAccent
      const waveColor = initiallyEnabled ? white : gray

      const waveSurfer = WaveSurfer.create({
        container,
        waveColor,
        progressColor,
        cursorColor: 'transparent',
        barWidth: 2,
        barGap: 2,
        height: 48,
        normalize: false,
        hideScrollbar: true,
      })

      const width = container.clientWidth
      if (width <= 0) {
        pushDiagnostic('warn', 'Waveform-Container hat Breite 0', {
          stemIndex: idx,
          stemFile: stem.file,
        })
      }

      setWaveDiag((prev) => ({
        ...prev,
        [idx]: {
          ready: false,
          decoded: false,
          lastEvent: 'created',
          containerWidth: width,
        },
      }))

      ;(waveSurfer as any).on?.('decode', () => {
        setWaveDiag((prev) => ({
          ...prev,
          [idx]: {
            ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
            decoded: true,
            lastEvent: 'decode',
          },
        }))
      })

      ;(waveSurfer as any).on?.('ready', () => {
        setWaveDiag((prev) => ({
          ...prev,
          [idx]: {
            ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
            ready: true,
            lastEvent: 'ready',
          },
        }))
      })

      ;(waveSurfer as any).on?.('error', (err: unknown) => {
        const msg = String(err)
        pushDiagnostic('error', 'WaveSurfer Fehler', {
          stemIndex: idx,
          stemFile: stem.file,
          error: msg,
        })
        setWaveDiag((prev) => ({
          ...prev,
          [idx]: {
            ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
            lastEvent: 'error',
            lastError: msg,
          },
        }))
      })

      const waveSrc = getStemSrc(selectedSong, stem.file)
      const loadResult = (waveSurfer as any).load?.(waveSrc)
      if (loadResult && typeof loadResult.then === 'function') {
        loadResult
          .then(() => {
            setWaveDiag((prev) => ({
              ...prev,
              [idx]: {
                ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
                // Firefox Android sometimes resolves load without emitting decode/ready.
                ready: true,
                lastEvent: 'load-resolved',
              },
            }))
          })
          .catch((err: unknown) => {
            const msg = String(err)
            pushDiagnostic('error', 'WaveSurfer load() fehlgeschlagen', {
              stemIndex: idx,
              stemFile: stem.file,
              src: waveSrc,
              error: msg,
            })
            setWaveDiag((prev) => ({
              ...prev,
              [idx]: {
                ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
                lastEvent: 'load-error',
                lastError: msg,
              },
            }))
          })
      }

      // click on waveform toggles stem
      container.style.cursor = 'pointer'
      container.onclick = () => toggleStem(idx)

      // keep a reference
      waveformInstancesRef.current[idx] = waveSurfer
    })

    return () => {
      waveformInstancesRef.current.forEach((instance) => instance.destroy())
      waveformInstancesRef.current = []
    }
  }, [selectedSong, localStemUrls, songTab])

  const yearFilteredSongs = useMemo(() => {
    const isFullRange = yearMinFilter === YEAR_MIN && yearMaxFilter === YEAR_MAX
    return songsList.filter((song) => {
      const year = getSongYear(allMetadata[song.id])
      if (year == null) return isFullRange
      return year >= yearMinFilter && year <= yearMaxFilter
    })
  }, [songsList, allMetadata, yearMinFilter, yearMaxFilter])

  // sort songs according to selected column
  const displayedSongs = useMemo(() => {
    const copy = [...yearFilteredSongs]
    copy.sort((a, b) => {
      const metaA = allMetadata[a.id]
      const metaB = allMetadata[b.id]

      const playsA = getPlayCountForSong(a)
      const playsB = getPlayCountForSong(b)

      let cmp = 0
      if (sortBy === 'artist') {
        const va = (metaA?.artist || '').toLowerCase()
        const vb = (metaB?.artist || '').toLowerCase()
        cmp = va.localeCompare(vb)
      } else if (sortBy === 'title') {
        const va = (metaA?.title || a.title).toLowerCase()
        const vb = (metaB?.title || b.title).toLowerCase()
        cmp = va.localeCompare(vb)
      } else if (sortBy === 'stems') {
        cmp = a.stems.length - b.stems.length
      } else if (sortBy === 'plays') {
        cmp = playsA - playsB
      }

      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [allMetadata, playedSongs, sortBy, sortDir, yearFilteredSongs])

  function toggleSort(column: 'artist' | 'title' | 'stems' | 'plays') {
    if (sortBy === column) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortBy(column)
      setSortDir('asc')
    }
  }

  // Song pages always use the gold brand accent (uniform across all songs)
  function accentFor(_id: string) {
    return SONG_ACCENT
  }

  function accentHue(_id: string) {
    return SONG_ACCENT_HUE
  }

  // update waveform colors for a given stem index
  function updateWaveformColors(idx: number, enabled: boolean) {
    const ws = waveformInstancesRef.current[idx]
    if (!ws) return
    const accent = SONG_ACCENT
    const darkAccent = SONG_ACCENT_DIM
    const white = 'rgba(255,255,255,1)'
    const gray = 'rgba(255,255,255,0.24)'

    // Mapping requested:
    // active: played -> accent, unplayed -> white
    // inactive: played -> darkAccent, unplayed -> gray
    const progressColor = enabled ? accent : darkAccent
    const waveColor = enabled ? white : gray

    try {
      if (typeof (ws as any).setOptions === 'function') {
        ;(ws as any).setOptions({ waveColor, progressColor })
      } else {
        ;(ws as any).setWaveColor?.(waveColor)
        ;(ws as any).setProgressColor?.(progressColor)
      }
    } catch {
      // ignore
    }
  }

  async function importPickedFiles(entries: PickedFile[], rootHandle?: any | null) {
    const audioEntries = entries.filter((e) => isAudioFilename(e.file.name))
    const lyricsEntries = entries.filter((e) => /\.txt$/i.test(e.file.name))
    const catalogIndex = await readSongCatalogIndex(entries)
    setIsLoading(true)
    setLoadProgress({ done: 0, total: 0 })

    const grouped = new Map<string, {
      songFilePrefix: string
      folder: string
      files: Array<{ entry: PickedFile; stemName: string }>
    }>()

    for (const entry of entries) {
      if (!isAudioFilename(entry.file.name)) continue

      const normalized = entry.relativePath.replace(/\\/g, '/')
      const parts = normalized.split('/').filter(Boolean)
      if (parts.length < 2) continue
      const folder = parts[parts.length - 2]
      const songFilePrefix = getSongPrefixFromFilename(entry.file.name)
      const groupKey = normalizeForKey(songFilePrefix)

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          songFilePrefix,
          folder,
          files: [],
        })
      }

      const group = grouped.get(groupKey)!
      group.files.push({ entry, stemName: extractStemName(entry.file.name) })
    }

    const songs: Song[] = []
    const metadataMap: Record<string, Metadata | null> = {}
    const nextFiles: Record<string, File> = {}

    const sortedSongs = Array.from(grouped.entries()).sort(([aKey, a], [bKey, b]) => {
      const aMeta = catalogIndex[aKey]
      const bMeta = catalogIndex[bKey]
      const aArtist = (aMeta?.artist || '').toLowerCase()
      const bArtist = (bMeta?.artist || '').toLowerCase()
      const artistCmp = aArtist.localeCompare(bArtist)
      if (artistCmp !== 0) return artistCmp

      const aTitle = (aMeta?.title || a.songFilePrefix).toLowerCase()
      const bTitle = (bMeta?.title || b.songFilePrefix).toLowerCase()
      return aTitle.localeCompare(bTitle)
    })

    setLoadProgress({ done: 0, total: sortedSongs.length })

    for (const [groupKey, group] of sortedSongs) {
      group.files.sort((a, b) => compareStemNames(a.stemName, b.stemName))

      const catalogEntry = catalogIndex[groupKey]
      const catalogStemNames = new Map<string, string>()
      if (catalogEntry) {
        for (const stem of catalogEntry.stems) {
          catalogStemNames.set(stem.file.toLowerCase(), stem.name)
        }
      }

      let resolvedArtist = catalogEntry?.artist || 'Unbekannt'
      let resolvedTitle = catalogEntry?.title || group.songFilePrefix
      let resolvedAlbumName = catalogEntry?.albumName
      let resolvedReleaseDate = catalogEntry?.releaseDate
      let resolvedDuration = catalogEntry?.duration || '-'

      if (!catalogEntry) {
        const firstAudioFile = group.files[0]?.entry.file
        if (firstAudioFile) {
          const parsed = await parseAudioMetadata(firstAudioFile)
          resolvedArtist = parsed.artist
          resolvedTitle = parsed.title
          resolvedAlbumName = parsed.albumName
          resolvedReleaseDate = parsed.releaseDate
          resolvedDuration = parsed.durationSec ? toDurationString(parsed.durationSec) : '-'
        }
      }

      const stems = group.files.map(({ entry, stemName }) => {
        const catalogStemName = catalogStemNames.get(entry.file.name.toLowerCase())
        const id = slug(group.songFilePrefix)
        nextFiles[stemKey(id, entry.file.name)] = entry.file
        return {
          name: catalogStemName || stemName,
          file: entry.file.name,
        }
      })

      const id = slug(group.songFilePrefix)
      songs.push({ id, title: resolvedTitle, folder: group.folder, stems })

      metadataMap[id] = {
        artist: resolvedArtist,
        title: resolvedTitle,
        trackCount: stems.length,
        duration: resolvedDuration,
        releaseDate: resolvedReleaseDate,
        albumName: resolvedAlbumName,
      }

      setLoadProgress((prev) => ({ ...prev, done: prev.done + 1 }))
    }

    resetLocalStemUrls()
    setLocalStemFiles(nextFiles)
    setSongsList(songs)
    setAllMetadata(metadataMap)
    setAllPreviewAvailable({})
    setSelectedSong(null)
    setMetadata(null)
    setPlayCount(0)
    setGameMode(null)
    setSongTab('stems')
    setLibrarySelected(songs.length > 0)

    // index lyrics by song id
    const lyricsOrigMap: LyricsMap = {}
    const lyricsTransMap: LyricsMap = {}
    for (const entry of lyricsEntries) {
      const name = entry.file.name
      const isOrig = /_Lyrics_Original\.txt$/i.test(name)
      const isTrans = /_Lyrics_DE\.txt$/i.test(name) || /_Lyrics_EN\.txt$/i.test(name)
      if (!isOrig && !isTrans) continue
      const prefix = name.replace(/_Lyrics_(Original|DE|EN)\.txt$/i, '').trim()
      const id = slug(prefix)
      try {
        const text = await entry.file.text()
        const normalized = text.replace(/\r\n/g, '\n').trim()
        if (isOrig) lyricsOrigMap[id] = normalized
        else lyricsTransMap[id] = normalized
      } catch { /* ignore */ }
    }
    setAllLyricsOrig(lyricsOrigMap)
    setAllLyricsTrans(lyricsTransMap)

    // compute dynamic year bounds from loaded metadata
    let dynMin = YEAR_MAX
    let dynMax = YEAR_MIN
    for (const meta of Object.values(metadataMap)) {
      const y = getSongYear(meta)
      if (y == null) continue
      if (y < dynMin) dynMin = y
      if (y > dynMax) dynMax = y
    }
    if (dynMin <= dynMax) {
      setDataYearMin(dynMin)
      setDataYearMax(dynMax)
      setYearMinFilter(dynMin)
      setYearMaxFilter(dynMax)
    } else {
      setDataYearMin(YEAR_MIN)
      setDataYearMax(YEAR_MAX)
      setYearMinFilter(YEAR_MIN)
      setYearMaxFilter(YEAR_MAX)
    }

    const loadedPlayedSongs = await loadPlayedSongs(rootHandle ?? null)
    setPlayedSongs(loadedPlayedSongs)
    setIsLoading(false)
    setLoadProgress({ done: 0, total: 0 })
  }

  async function onFilesPicked(evt: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(evt.target.files || [])
    const entries: PickedFile[] = files.map((f) => ({
      file: f,
      relativePath: (f as any).webkitRelativePath || f.name,
    }))
    setMusicRootHandle(null)
    await importPickedFiles(entries, null)
    evt.target.value = ''
  }

  // Dev-only: loads a handful of songs from Music/ via the local dev server (fast, for screenshots/testing).
  async function loadDevMusicFolder() {
    setIsLoading(true)
    try {
      const listRes = await fetch('/__dev-music/list.json?songs=8')
      const relativePaths: string[] = await listRes.json()

      const entries: PickedFile[] = []
      for (const relativePath of relativePaths) {
        const fileRes = await fetch(`/__dev-music/file?path=${encodeURIComponent(relativePath)}`)
        const blob = await fileRes.blob()
        const name = relativePath.split('/').pop() || relativePath
        entries.push({ file: new File([blob], name), relativePath: `Music/${relativePath}` })
      }

      setMusicRootHandle(null)
      await importPickedFiles(entries, null)
    } finally {
      setIsLoading(false)
    }
  }

  function handleSelectSong(song: Song) {
    prepareLocalUrlsForSong(song)
    setSongTab('stems')
    setVocalsEnabled(false)
    setPlayCount(getPlayCountForSong(song))

    const existing = allMetadata[song.id]
    setMetadata(existing ?? {
      artist: 'Unbekannt',
      title: song.title,
      trackCount: song.stems.length,
      duration: '-',
    })
    setPreviewAvailable(false)

    // now show selection with correct metadata/preview/playcount
    setSelectedSong(song)
  }

  async function incrementPlayCount(songId: string) {
    const song = songsList.find((s) => s.id === songId)
    if (!song) return

    const identity = songIdentityFor(song)
    const key = makeSongIdentityKey(identity)
    const cur = playedSongs[key]?.plays ?? 0
    const nextPlays = cur + 1
    const next = {
      ...playedSongs,
      [key]: { artist: identity.artist, title: identity.title, plays: nextPlays },
    }

    setPlayedSongs(next)
    if (selectedSong?.id === songId) setPlayCount(nextPlays)
    await persistPlayedSongs(next, musicRootHandle)
  }

  async function resetPlayCount(songId: string) {
    const song = songsList.find((s) => s.id === songId)
    if (!song) return

    const identity = songIdentityFor(song)
    const key = makeSongIdentityKey(identity)
    if (!playedSongs[key]) return

    const next = { ...playedSongs }
    delete next[key]
    setPlayedSongs(next)
    if (selectedSong?.id === songId) setPlayCount(0)
    await persistPlayedSongs(next, musicRootHandle)
  }

  function selectRandomSong() {
    if (yearFilteredSongs.length === 0) return

    let minPlays = Number.POSITIVE_INFINITY
    for (const song of yearFilteredSongs) {
      const plays = getPlayCountForSong(song)
      if (plays < minPlays) minPlays = plays
    }

    const candidates = yearFilteredSongs.filter((song) => getPlayCountForSong(song) === minPlays)
    const pool = candidates.length > 0 ? candidates : yearFilteredSongs
    const randomIdx = Math.floor(Math.random() * pool.length)
    const randomSong = pool[randomIdx]
    flushSync(() => {
      setFieldVisible({ artist: false, title: false, album: false, year: false, features: false })
      setSongTab('stems')
      setVocalsEnabled(false)
      setMetadata(null)
    })
    setInfoVisible(false)
    handleSelectSong(randomSong)
  }

  function startRandomMode() {
    setGameMode('random')
    setInfoVisible(false)
    selectRandomSong()
  }

  function startSelectionMode() {
    setGameMode('selection')
    setInfoVisible(true)
    setSelectedSong(null)
  }

  // Decode buffers for the selected song only (active-song-in-RAM strategy).
  useEffect(() => {
    let cancelled = false

    stopStemSources()
    stemBuffersRef.current = []
    stemGainsRef.current.forEach((g) => {
      try { g?.disconnect() } catch {}
    })
    stemGainsRef.current = []
    stemStartCtxSecRef.current = []
    stemStartOffsetSecRef.current = []
    stemPlaybackRateRef.current = []
    stemSrcTailRef.current = []
    setIsPlaying(false)
    clockRunningRef.current = false
    setIndependentClockAnchor(0)
    setDuration(0)
    setProgress(0)
    diagTickRef.current = 0
    setStemEnabled({})
    setAudioLoadState({ loading: false, done: 0, total: 0, failed: 0 })

    if (!selectedSong) return

    const preferredStemIndex = getPreferredInitialStemIndex(selectedSong)

    const run = async () => {
      await ensureClockRunning()
      const ctx = clockContextRef.current
      if (!ctx) {
        pushDiagnostic('error', 'AudioContext konnte nicht initialisiert werden')
        return
      }

      const total = selectedSong.stems.length
      setAudioLoadState({ loading: true, done: 0, total, failed: 0 })

      const gains: Array<GainNode | null> = []
      const buffers: Array<AudioBuffer | null> = []
      const rates: number[] = []
      const srcTails: string[] = []
      let done = 0
      let failed = 0
      let maxDuration = 0

      for (let idx = 0; idx < selectedSong.stems.length; idx += 1) {
        const stem = selectedSong.stems[idx]
        const src = getStemSrc(selectedSong, stem.file)
        srcTails[idx] = src
        rates[idx] = 1

        const gain = ctx.createGain()
        gain.gain.value = idx === preferredStemIndex ? 1 : 0
        gain.connect(ctx.destination)
        gains[idx] = gain

        try {
          const buffer = await loadStemBuffer(src, ctx)
          if (cancelled) return
          buffers[idx] = buffer
          if (buffer.duration > maxDuration) maxDuration = buffer.duration
          setWaveDiag((prev) => ({
            ...prev,
            [idx]: {
              ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
              ready: true,
              decoded: true,
              lastEvent: 'decoded-buffer',
            },
          }))
        } catch (err) {
          failed += 1
          buffers[idx] = null
          pushDiagnostic('error', 'Stem konnte nicht dekodiert werden', {
            stemIndex: idx,
            stemFile: stem.file,
            reason: String(err),
          })
          setWaveDiag((prev) => ({
            ...prev,
            [idx]: {
              ...(prev[idx] || { ready: false, decoded: false, lastEvent: 'created' }),
              ready: false,
              decoded: false,
              lastEvent: 'decode-error',
              lastError: String(err),
            },
          }))
        }

        done += 1
        setAudioLoadState({ loading: true, done, total, failed })
      }

      if (cancelled) return

      stemGainsRef.current = gains
      stemBuffersRef.current = buffers
      stemSourcesRef.current = buffers.map(() => null)
      stemStartCtxSecRef.current = buffers.map(() => 0)
      stemStartOffsetSecRef.current = buffers.map(() => 0)
      stemPlaybackRateRef.current = rates
      stemSrcTailRef.current = srcTails

      setDuration(maxDuration)
      setAudioLoadState({ loading: false, done, total, failed })
      captureAudioDiagnostics()
      pushDiagnostic('info', 'Stems dekodiert', { total, failed, duration: maxDuration })
    }

    void run()

    // default enable first stem
    setStemEnabled(() => {
      const map: Record<number, boolean> = {}
      selectedSong.stems.forEach((_, i) => (map[i] = i === preferredStemIndex))
      return map
    })

    return () => {
      cancelled = true
      stopStemSources()
      stemBuffersRef.current = []
      stemGainsRef.current.forEach((g) => {
        try { g?.disconnect() } catch {}
      })
      stemGainsRef.current = []
      stemStartCtxSecRef.current = []
      stemStartOffsetSecRef.current = []
      stemPlaybackRateRef.current = []
      stemSrcTailRef.current = []
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [selectedSong, localStemUrls])

  // update gain state when stemEnabled changes
  useEffect(() => {
    setStemGainsFromEnabled(stemEnabled)
  }, [stemEnabled])

  useEffect(() => {
    if (!isPlaying) return
    setStemGainsFromEnabled(stemEnabled)
  }, [stemEnabled, isPlaying])

  function syncSetCurrentTime(time: number) {
    // if seeking to (or past) the end, reset to 0 and stop playback
    if (duration && time >= duration - 0.05) {
      stopStemSources()
      setProgress(0)
      setIsPlaying(false)
      clockRunningRef.current = false
      setIndependentClockAnchor(0)
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      return
    }

    if (isPlaying) rebuildStemSources(time)
    else {
      stemStartOffsetSecRef.current = stemStartOffsetSecRef.current.map((_, idx) => {
        const buffer = stemBuffersRef.current[idx]
        if (!buffer) return time
        return clamp(time, 0, Math.max(0, buffer.duration - 0.001))
      })
    }

    setIndependentClockAnchor(time)
    setProgress(time)
  }

  updateProgressLoopRef.current = function updateProgressLoop() {
    if (isPlaying) {
      const t = readIndependentClockSec()
      setProgress(t)

      if (duration && duration > 0 && t >= duration - 0.04) {
        stopStemSources()
        stemStartOffsetSecRef.current = stemStartOffsetSecRef.current.map(() => 0)
        stemPlaybackRateRef.current = stemPlaybackRateRef.current.map(() => 1)
        setIsPlaying(false)
        clockRunningRef.current = false
        setIndependentClockAnchor(0)
        setProgress(0)
        if (rafRef.current) cancelAnimationFrame(rafRef.current)
        return
      }

      if (duration && duration > 0) {
        const pos = t / duration
        waveformInstancesRef.current.forEach((ws) => {
          try { (ws as any).seekTo(pos) } catch {}
        })
      }

      diagTickRef.current += 1
      if (diagTickRef.current % 20 === 0) captureAudioDiagnostics()
    }
    rafRef.current = requestAnimationFrame(updateProgressLoopRef.current)
  }

  async function playAll() {
    if (!selectedSong) return
    if (!stemBuffersRef.current.length) {
      pushDiagnostic('warn', 'Playback abgebrochen: Stems noch nicht dekodiert')
      return
    }

    const effectiveStemEnabled = getEffectiveStemEnabledMap(selectedSong, stemEnabled, songTab, vocalsEnabled)
    setStemEnabled(effectiveStemEnabled)

    const activeIndices = stemBuffersRef.current
      .map((_, idx) => idx)
      .filter((idx) => !!effectiveStemEnabled[idx])

    if (activeIndices.length === 0) {
      pushDiagnostic('warn', 'Playback abgebrochen: kein aktiver Stem')
      return
    }

    await ensureClockRunning()

    stemPlaybackRateRef.current = stemPlaybackRateRef.current.map(() => 1)
    rebuildStemSources(progress)
    setStemGainsFromEnabled(effectiveStemEnabled)

    // sync waveform visuals to current progress
    if (duration && duration > 0) {
      const pos = progress / duration
      waveformInstancesRef.current.forEach((ws) => {
        try { (ws as any).seekTo(pos) } catch {}
      })
    }
    try {
      setIndependentClockAnchor(progress)
      setIsPlaying(true)
      clockRunningRef.current = true
      pushDiagnostic('info', 'Playback gestartet', {
        songId: selectedSong.id,
        stems: selectedSong.stems.length,
        masterClock: 'webaudio-independent',
      })
      rafRef.current = requestAnimationFrame(updateProgressLoopRef.current)
    } catch (e) {
      console.warn('Playback failed', e)
      clockRunningRef.current = false
      pushDiagnostic('error', 'Playback fehlgeschlagen', String(e))
    }
  }

  function pauseAll() {
    const now = readIndependentClockSec()
    setIndependentClockAnchor(now)
    setProgress(now)
    clockRunningRef.current = false
    stopStemSources()
    stemPlaybackRateRef.current = stemPlaybackRateRef.current.map(() => 1)
    setIsPlaying(false)
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
  }

  function togglePlay() {
    if (isPlaying) pauseAll()
    else playAll()
  }

  function toggleStem(idx: number) {
    setStemEnabled((prev) => {
      const next = { ...prev, [idx]: !prev[idx] }
      const nowEnabled = !!next[idx]

      if (isPlaying) {
        const hasAnyEnabled = Object.values(next).some(Boolean)
        if (!hasAnyEnabled) {
          pauseAll()
          pushDiagnostic('warn', 'Alle Stems deaktiviert, Playback pausiert')
        }
      }

      setStemGainsFromEnabled(next)

      // update waveform visuals immediately
      updateWaveformColors(idx, nowEnabled)
      return next
    })
  }

  // reflect stemEnabled in waveform colors
  useEffect(() => {
    waveformInstancesRef.current.forEach((ws, idx) => {
      updateWaveformColors(idx, !!stemEnabled[idx])
    })
  }, [stemEnabled])

  const selectedAccent = SONG_ACCENT
  const progressPct = duration && duration > 0 ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 0
  const visibilityTransition = gameMode === 'random' ? 'none' : 'opacity 200ms, filter 200ms'

  return (
    <div className="app">
      {/* File input always mounted so ref is valid from any screen */}
      <input
        ref={filePickerRef}
        type="file"
        multiple
        onChange={onFilesPicked}
        style={{ display: 'none' }}
        {...({ webkitdirectory: '', directory: '' } as any)}
      />

      {!librarySelected && (
        <div style={{ textAlign: 'center' }}>
          <img src={logoUrl} alt="" className="app-logo" />
          <h1>Spur für Spur</h1>
          {isLoading ? (
            <div className="loading-panel">
              <div className="loading-bar-track">
                <div
                  className="loading-bar-fill"
                  style={{ width: loadProgress.total > 0 ? `${Math.round((loadProgress.done / loadProgress.total) * 100)}%` : '0%' }}
                />
              </div>
              <p className="loading-label">
                {loadProgress.total > 0
                  ? `Lade … ${loadProgress.done} / ${loadProgress.total} Dateien`
                  : 'Lade …'}
              </p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: '1.05rem', marginTop: '8px', marginBottom: '16px', color: '#e6eef8' }}>
                Wähle den Hauptordner deiner Musik über die Dateiauswahl. Es werden keine Dateien ins Internet hochgeladen.
              </p>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button className="button accent" onClick={() => filePickerRef.current?.click()}>Ordner/Dateien auswählen</button>
              </div>

              {downloadLinkFile && (
                <div className="download-link-panel">
                  {downloadUnlockedUrl ? (
                    <a
                      href={downloadUnlockedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="button accent"
                    >
                      Musik-Ordner öffnen
                    </a>
                  ) : (
                    <>
                      <p className="download-link-hint">Musik-Download (passwortgeschützt)</p>
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="password"
                          value={downloadPasswordInput}
                          onChange={(e) => setDownloadPasswordInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleUnlockDownloadLink() }}
                          placeholder="Passwort"
                          className="download-link-input"
                        />
                        <button
                          className="button"
                          onClick={handleUnlockDownloadLink}
                          disabled={downloadUnlocking || !downloadPasswordInput}
                        >
                          {downloadUnlocking ? 'Prüfe…' : 'Entsperren'}
                        </button>
                      </div>
                      {downloadUnlockError && <p className="download-link-error">{downloadUnlockError}</p>}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Mode Selection Screen */}
      {librarySelected && gameMode === null && (
        <div style={{ textAlign: 'center' }}>
          <h1>Spur für Spur</h1>
          <p style={{ fontSize: '1.2rem', marginTop: '8px', marginBottom: '24px', color: '#e6eef8' }}>Auf Spuren der Musik</p>

          <div className="year-filter-panel">
            <div className="year-filter-header">
              <span>Jahresfilter</span>
              <strong>{yearMinFilter} – {yearMaxFilter}</strong>
            </div>
            <div className="dual-range">
              <div className="year-track" />
              <div className="year-range" style={{ left: `${yearStartPct}%`, right: `${100 - yearEndPct}%` }} />
              <input
                type="range"
                min={dataYearMin}
                max={dataYearMax}
                value={yearMinFilter}
                onChange={(e) => {
                  const next = Math.min(Number(e.target.value), yearMaxFilter)
                  setYearMinFilter(next)
                }}
                className="range range-min"
                aria-label="Untere Jahresgrenze"
              />
              <input
                type="range"
                min={dataYearMin}
                max={dataYearMax}
                value={yearMaxFilter}
                onChange={(e) => {
                  const next = Math.max(Number(e.target.value), yearMinFilter)
                  setYearMaxFilter(next)
                }}
                className="range range-max"
                aria-label="Obere Jahresgrenze"
              />
            </div>
            <p className="year-filter-info">Songs im Bereich: <strong>{yearFilteredSongs.length}</strong></p>
          </div>

          <div style={{ display: 'flex', gap: '20px', marginTop: '16px', justifyContent: 'center' }}>
            <button
              className="mode-button mode-button-list"
              onClick={startSelectionMode}
              title="Selection Mode"
            >
              <ListIcon />
            </button>
            <button
              className="mode-button mode-button-random"
              onClick={startRandomMode}
              title="Random Mode"
              disabled={yearFilteredSongs.length === 0}
            >
              <RandomIcon />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '20px' }}>
            <button className="button" style={{ opacity: 0.6, fontSize: '0.85rem' }} onClick={() => filePickerRef.current?.click()}>Ordner wechseln</button>
          </div>
        </div>
      )}

      {/* Selection Mode */}
      {librarySelected && gameMode === 'selection' && !selectedSong && (
        <div className="song-list table-style">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h1>Spur für Spur</h1>
            <button className="back-button" onClick={() => setGameMode(null)}>
              ← Zurück
            </button>
          </div>
          <p>Wähle einen Song aus, um zu starten. Aktiver Bereich: <strong>{yearMinFilter} - {yearMaxFilter}</strong></p>
          <div className="table-headers">
            <div onClick={() => toggleSort('artist')} title="Interpret">
              <ArtistIcon />
              {sortBy === 'artist' && <span className="sort-indicator">{sortDir === 'asc' ? '▲' : '▼'}</span>}
            </div>
            <div onClick={() => toggleSort('title')} title="Titel">
              <SongIcon />
              {sortBy === 'title' && <span className="sort-indicator">{sortDir === 'asc' ? '▲' : '▼'}</span>}
            </div>
            <div onClick={() => toggleSort('stems')} title="Stems">
              <StemsIcon />
              {sortBy === 'stems' && <span className="sort-indicator">{sortDir === 'asc' ? '▲' : '▼'}</span>}
            </div>
            <div onClick={() => toggleSort('plays')} title="Wiedergaben">
              <CorrectIcon />
              {sortBy === 'plays' && <span className="sort-indicator">{sortDir === 'asc' ? '▲' : '▼'}</span>}
            </div>
          </div>
          <div className="song-rows">
            {displayedSongs.length === 0 && (
              <div style={{ opacity: 0.85, padding: '10px' }}>
                Keine Songs im gewählten Jahresbereich.
              </div>
            )}
            {displayedSongs.map((song) => {
              const meta = allMetadata[song.id]
              const plays = getPlayCountForSong(song)
              const accent = accentFor(song.id)
              return (
                <div
                  key={song.id}
                  className="song-row"
                  onClick={() => handleSelectSong(song)}
                  style={{ ['--accent' as any]: accent }}
                >
                  <div className="cell artist">{getPrimaryArtist(meta?.artist) || 'Unbekannt'}</div>
                  <div className="cell title">{meta?.title ?? song.title}</div>
                  <div className="cell stems">{song.stems.length}</div>
                  <div className="cell plays">{plays}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Song Details (both modes) */}
      {librarySelected && selectedSong && (
        <div className="song-details" style={{ ['--accent' as any]: accentFor(selectedSong.id) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <button className="back-button" onClick={() => { gameMode === 'random' ? setGameMode(null) : setGameMode('selection'); setSelectedSong(null) }}>
              ← {gameMode === 'random' ? 'Zurück' : 'Zurück zur Songauswahl'}
            </button>
          </div>

          <div className="song-header">
            <div className="meta-field">
              <button className="eye-btn" onClick={() => toggleFieldVisible('artist')} title={fieldVisible.artist ? 'Verbergen' : 'Anzeigen'}><EyeIcon open={fieldVisible.artist} /></button>
              <div className="artist-header" style={{ opacity: fieldVisible.artist ? 1 : 0, filter: fieldVisible.artist ? 'none' : 'blur(6px)', transition: visibilityTransition, userSelect: fieldVisible.artist ? 'auto' : 'none' }}>
                {getPrimaryArtist(metadata?.artist) || 'Unbekannt'}
              </div>
            </div>
            <div className="meta-field">
              <button className="eye-btn" onClick={() => toggleFieldVisible('title')} title={fieldVisible.title ? 'Verbergen' : 'Anzeigen'}><EyeIcon open={fieldVisible.title} /></button>
              <div className="title-header" style={{ opacity: fieldVisible.title ? 1 : 0, filter: fieldVisible.title ? 'none' : 'blur(6px)', transition: visibilityTransition, userSelect: fieldVisible.title ? 'auto' : 'none' }}>
                {metadata?.title ?? selectedSong.title}
              </div>
            </div>
          </div>

          <div className="song-meta">
            {metadata ? (
              <>
                <div className="meta-field">
                  <button className="eye-btn" onClick={() => toggleFieldVisible('album')} title="Sichtbarkeit"><EyeIcon open={fieldVisible.album} /></button>
                  <span>Album: <strong style={{ opacity: fieldVisible.album ? 1 : 0, filter: fieldVisible.album ? 'none' : 'blur(5px)', transition: visibilityTransition }}>{metadata.albumName || '-'}</strong></span>
                </div>
                <div className="meta-field">
                  <button className="eye-btn" onClick={() => toggleFieldVisible('year')} title="Sichtbarkeit"><EyeIcon open={fieldVisible.year} /></button>
                  <span>Jahr: <strong style={{ opacity: fieldVisible.year ? 1 : 0, filter: fieldVisible.year ? 'none' : 'blur(5px)', transition: visibilityTransition }}>{metadata.releaseDate || '-'}</strong></span>
                </div>
                {getArtistFeatures(metadata.artist) && (
                  <div className="meta-field">
                    <button className="eye-btn" onClick={() => toggleFieldVisible('features')} title="Sichtbarkeit"><EyeIcon open={fieldVisible.features} /></button>
                    <span>Features: <strong style={{ opacity: fieldVisible.features ? 1 : 0, filter: fieldVisible.features ? 'none' : 'blur(5px)', transition: visibilityTransition }}>{getArtistFeatures(metadata.artist)}</strong></span>
                  </div>
                )}
              </>
            ) : (
              <p>Lade Metadaten…</p>
            )}

            <div className="play-panel">
              <div className="play-controls">
                <button
                  className="button primary play-button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  disabled={audioLoadState.loading}
                >
                  {isPlaying ? <PauseIcon /> : <PlayIcon />}
                </button>
                <input
                  className="progress"
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={progress}
                  step={0.01}
                  onChange={(e) => syncSetCurrentTime(Number(e.target.value))}
                  style={{ flex: 1, ['--progress-pct' as any]: `${progressPct}%`, ['--accent' as any]: selectedAccent }}
                />
                <div style={{ minWidth: '92px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {formatTime(progress)} / {formatTime(duration)}
                </div>
              </div>

              {audioLoadState.loading && (
                <div className="song-loading-panel" role="status" aria-live="polite">
                  <div className="song-loading-track">
                    <div
                      className="song-loading-fill"
                      style={{ width: audioLoadState.total > 0 ? `${Math.round((audioLoadState.done / audioLoadState.total) * 100)}%` : '0%' }}
                    />
                  </div>
                  <p className="song-loading-label">Lade Spuren… {audioLoadState.done} / {audioLoadState.total}</p>
                </div>
              )}

              <div className="score-row">
                <button className="button accent" onClick={() => incrementPlayCount(selectedSong.id)}>
                  Erraten
                </button>
                <div className="score-count">{playCount}x</div>
                <button className="button" onClick={() => resetPlayCount(selectedSong.id)}>
                  Reset
                </button>
              </div>

              {gameMode === 'random' && (
                <button className="button accent" onClick={() => selectRandomSong()} style={{ marginTop: '8px', width: '100%' }}>
                  Nächster Song
                </button>
              )}
            </div>
          </div>

          {/* Tab bar */}
          <div className="song-tabs">
            <button
              className={`tab-btn ${songTab === 'stems' ? 'tab-active' : ''}`}
              onClick={() => switchTab('stems')}
            >Spuren</button>
            <button
              className={`tab-btn ${songTab === 'karaoke-orig' ? 'tab-active' : ''}`}
              onClick={() => switchTab('karaoke-orig')}
            >Lyrics</button>
            <button
              className={`tab-btn ${songTab === 'karaoke-trans' ? 'tab-active' : ''}`}
              onClick={() => switchTab('karaoke-trans')}
            >Lyrics Übersetzt</button>
          </div>

          {/* Stems tab */}
          {songTab === 'stems' && (
            <div className="stem-list">
              <ul>
              {selectedSong.stems.map((stem, idx) => (
                  <li key={stem.file}>
                    <div className={`stem-row ${stemEnabled[idx] ? 'stem-on' : ''}`}>
                        <div className="stem-label" role="button" tabIndex={0} onClick={() => toggleStem(idx)} onKeyDown={(e) => { if ((e as any).key === 'Enter') toggleStem(idx) }} aria-pressed={!!stemEnabled[idx]}>
                          <span>{stem.name}</span>
                        </div>
                      <div
                        className="waveform"
                        ref={(el) => {
                          waveformContainersRef.current[idx] = el
                        }}
                      />
                    </div>
                  </li>
                ))}
            </ul>
            </div>
          )}

          {/* Karaoke tabs */}
          {(songTab === 'karaoke-orig' || songTab === 'karaoke-trans') && (() => {
            const lyricsText = songTab === 'karaoke-orig'
              ? allLyricsOrig[selectedSong.id]
              : allLyricsTrans[selectedSong.id]
            const parsedLines = lyricsText ? parseTimedLyrics(lyricsText) : []
            const currentLineIndex = findCurrentLyricLineIndex(parsedLines, progress)
            return (
              <div className="karaoke-panel">
                <button
                  className={`button ${vocalsEnabled ? 'accent' : ''} vocals-toggle`}
                  onClick={() => {
                    const next = !vocalsEnabled
                    setVocalsEnabled(next)
                    applyKaraokeStems(selectedSong, next)
                  }}
                >
                  {vocalsEnabled ? '🎵 Vocals an' : '🎵 Vocals aus'}
                </button>
                <div className="lyrics-text">
                  {lyricsText
                    ? parsedLines.map((line, i) => {
                        if (!line.text.trim()) return <br key={i} />
                        const isPlayedOrCurrent = currentLineIndex >= 0 && i <= currentLineIndex
                        return (
                          <p
                            key={i}
                            className={`lyrics-line ${isPlayedOrCurrent ? 'lyrics-line-active' : 'lyrics-line-pending'}`}
                          >
                            {line.text}
                          </p>
                        )
                      })
                    : <p style={{ opacity: 0.5 }}>Keine Lyrics verfügbar.</p>
                  }
                </div>
              </div>
            )
          })()}

          <p className="sync-subinfo">
            Audio laden: <strong>{audioLoadState.loading ? `${audioLoadState.done}/${audioLoadState.total}` : 'fertig'}</strong>
            {audioLoadState.failed > 0 ? ` | Fehler: ${audioLoadState.failed}` : ''}
          </p>

          <div className="diag-actions">
            <button className="button" onClick={() => setShowDiagnostics((v) => !v)}>
              {showDiagnostics ? 'Diagnose ausblenden' : 'Diagnose anzeigen'}
            </button>
            <button className="button" onClick={copyDiagnosticsToClipboard}>
              Diagnose kopieren
            </button>
          </div>

          {showDiagnostics && (
            <div className="diag-panel">
              <div className="diag-grid">
                <div>UA</div><div>{navigator.userAgent}</div>
                <div>Song</div><div>{metadata?.title ?? selectedSong.title}</div>
                <div>Mode/Tab</div><div>{String(gameMode)} / {songTab}</div>
                <div>Audio laden</div><div>{audioLoadState.loading ? `${audioLoadState.done}/${audioLoadState.total}` : 'fertig'}</div>
                <div>Decode-Fehler</div><div>{audioLoadState.failed}</div>
              </div>

              <div className="diag-block">
                <strong>Waveform</strong>
                <pre>{JSON.stringify(waveDiag, null, 2)}</pre>
              </div>

              <div className="diag-block">
                <strong>Audio</strong>
                <pre>{JSON.stringify(audioDiag, null, 2)}</pre>
              </div>

              <div className="diag-block">
                <strong>Logs (letzte {Math.min(diagnosticLogs.length, 60)})</strong>
                <pre>{JSON.stringify(diagnosticLogs.slice(-60), null, 2)}</pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default App

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )
}

function useSongEffects(
  selectedSong: Song | null,
  allMetadata: Record<string, Metadata | null>,
  setMetadata: (m: Metadata | null) => void,
  setPreviewAvailable: (b: boolean) => void
) {
  useEffect(() => {
    if (!selectedSong) return

    // if metadata prefetched, set it immediately
    if (allMetadata[selectedSong.id]) setMetadata(allMetadata[selectedSong.id])
    setPreviewAvailable(false)

    return () => {}
  }, [selectedSong, allMetadata])
}

async function collectDirectoryFiles(dirHandle: any, currentPath: string, out: PickedFile[]) {
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      const file = await entry.getFile()
      out.push({ file, relativePath: `${currentPath}/${file.name}` })
    } else if (entry.kind === 'directory') {
      await collectDirectoryFiles(entry, `${currentPath}/${entry.name}`, out)
    }
  }
}

function isAudioFilename(name: string) {
  return /\.(wav|mp3|flac|ogg|m4a)$/i.test(name)
}

function prettyStemName(filename: string) {
  const base = filename.replace(/\.[^.]+$/, '').replace(/^\d+[_\s-]?/, '')
  return base.replace(/[_-]+/g, ' ').trim()
}

async function parseAudioMetadata(file: File): Promise<{
  artist: string
  title: string
  albumName?: string
  releaseDate?: string
  stemName: string
  durationSec: number | null
}> {
  const fallbackStem = extractStemName(file.name)

  try {
    const tags = await readJsMediaTags(file)

    const titleByMain = sanitizeTagValue(tags.title)
    const titleByFrame = sanitizeTagValue(tags.TIT2?.data)
    const titleByTxxx = extractFromTxxx(tags, ['track name'])
    const title = titleByMain || titleByFrame || titleByTxxx || 'Ohne Titel'

    const artistByMain = sanitizeTagValue(tags.artist)
    const artistByFrame = sanitizeTagValue(tags.TPE1?.data)
    const artistByTxxx = extractFromTxxx(tags, ['artist name(s)', 'artist name'])
    const artist = artistByMain || artistByFrame || artistByTxxx || 'Unbekannt'

    const albumByMain = sanitizeTagValue(tags.album)
    const albumByFrame = sanitizeTagValue(tags.TALB?.data)
    const albumByTxxx = extractFromTxxx(tags, ['album name'])
    const albumName = albumByMain || albumByFrame || albumByTxxx

    const yearByMain = sanitizeTagValue(tags.year)
    const yearByFrame = sanitizeTagValue(tags.TDRC?.data)
    const yearByTxxx = extractFromTxxx(tags, ['release date'])
    const releaseDate = parseReleaseDate(undefined, yearByMain || yearByFrame || yearByTxxx)

    const stemByTxxx = extractFromTxxx(tags, ['stem'])
    const stemNameFromTag = stemByTxxx || undefined

    const durationMsByTxxx = extractFromTxxx(tags, ['duration (ms)', 'duration_ms'])
    const parsedDurationMs = durationMsByTxxx ? Number(durationMsByTxxx) : NaN
    const durationSec = Number.isFinite(parsedDurationMs) ? Math.round(parsedDurationMs / 1000) : null

    return {
      artist,
      title,
      albumName,
      releaseDate,
      stemName: stemNameFromTag || fallbackStem,
      durationSec,
    }
  } catch {
    return {
      artist: 'Unbekannt',
      title: 'Ohne Titel',
      stemName: fallbackStem,
      durationSec: null,
    }
  }
}

function getPrimaryArtist(artist: string | undefined) {
  if (!artist) return ''
  const first = artist.split(';')[0]?.trim()
  return first || ''
}

function getArtistFeatures(artist: string | undefined) {
  if (!artist) return ''
  const parts = artist.split(';').map((p) => p.trim()).filter(Boolean)
  if (parts.length <= 1) return ''
  return parts.slice(1).join('; ')
}

function getSongPrefixFromFilename(filename: string) {
  const base = filename.replace(/\.[^.]+$/, '')
  const idx = base.toLowerCase().indexOf('_stem_')
  if (idx === -1) return base.trim()
  return base.slice(0, idx).trim()
}

function slug(str: string) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function extractStemName(filename: string) {
  const stemPart = filename.replace(/\.[^.]+$/, '').match(/_STEM_(.+)$/i)?.[1]
  if (stemPart) return stemPart.replace(/[_-]+/g, ' ').trim()
  return prettyStemName(filename)
}

// Fixed display order; anything not in this list is sorted alphabetically underneath.
const STEM_ORDER = ['drums', 'bass', 'guitar', 'piano', 'other', 'vocals']

function stemSortRank(name: string): number {
  const normalized = name.trim().toLowerCase()
  const idx = STEM_ORDER.indexOf(normalized)
  return idx === -1 ? STEM_ORDER.length : idx
}

function compareStemNames(a: string, b: string): number {
  const rankDiff = stemSortRank(a) - stemSortRank(b)
  if (rankDiff !== 0) return rankDiff
  return a.localeCompare(b)
}

async function readSongCatalogIndex(entries: PickedFile[]): Promise<Record<string, SongCatalogEntry>> {
  const catalogEntry = entries.find((entry) => SONG_CATALOG_FILE_RE.test(entry.file.name))
  if (!catalogEntry) return {}

  try {
    const raw = await catalogEntry.file.text()
    const parsed = JSON.parse(raw)
    return parseSongCatalogIndex(parsed)
  } catch {
    return {}
  }
}

function parseSongCatalogIndex(input: unknown): Record<string, SongCatalogEntry> {
  const rows = Array.isArray(input)
    ? input
    : (Array.isArray((input as any)?.songs) ? (input as any).songs : [])

  const index: Record<string, SongCatalogEntry> = {}
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue

    const sourcePrefix = sanitizeTagValue((row as any).sourcePrefix)
      || sanitizeTagValue((row as any).songFilePrefix)
      || sanitizeTagValue((row as any).title)

    if (!sourcePrefix) continue

    const stemsRaw = Array.isArray((row as any).stems) ? (row as any).stems : []
    const stems: SongCatalogStem[] = stemsRaw
      .map((stem: any) => {
        const file = sanitizeTagValue(stem?.file)
        const name = sanitizeTagValue(stem?.name)
        if (!file) return null
        return { file, name: name || extractStemName(file) }
      })
      .filter((stem: SongCatalogStem | null): stem is SongCatalogStem => !!stem)

    const entry: SongCatalogEntry = {
      sourcePrefix,
      title: sanitizeTagValue((row as any).title) || sourcePrefix,
      artist: sanitizeTagValue((row as any).artist) || 'Unbekannt',
      albumName: sanitizeTagValue((row as any).albumName),
      releaseDate: sanitizeTagValue((row as any).releaseDate),
      duration: sanitizeTagValue((row as any).duration),
      stems,
    }

    index[normalizeForKey(sourcePrefix)] = entry
  }

  return index
}

async function readJsMediaTags(file: File): Promise<any> {
  return new Promise((resolve, reject) => {
    new jsmediatags.Reader(file).read({
      onSuccess: (result: any) => resolve(result.tags || {}),
      onError: (error: any) => reject(error),
    })
  })
}

function extractFromTxxx(tags: any, descriptions: string[]) {
  const list = tags?.TXXX
  if (!Array.isArray(list)) return undefined
  const wanted = new Set(descriptions.map((d) => d.toLowerCase()))

  for (const item of list) {
    const key = String(item?.data?.user_description || '').toLowerCase()
    if (!wanted.has(key)) continue
    const value = sanitizeTagValue(item?.data?.data)
    if (value) return value
  }

  return undefined
}

function sanitizeTagValue(value: unknown) {
  if (typeof value !== 'string') return undefined
  const cleaned = value.trim()
  return cleaned.length > 0 ? cleaned : undefined
}

function parseReleaseDate(year: unknown, date: unknown) {
  if (typeof year === 'number' && Number.isFinite(year) && year > 0) return String(Math.trunc(year))
  if (typeof date === 'string') {
    const cleaned = date.trim()
    if (cleaned) {
      const match = cleaned.match(/\b(19|20)\d{2}\b/)
      return match ? match[0] : cleaned
    }
  }
  return undefined
}

function normalizeForKey(value: string) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function makeSongIdentityKey(identity: SongIdentity) {
  return `${normalizeForKey(identity.artist)}||${normalizeForKey(identity.title)}`
}

function toDurationString(durationSec: number) {
  const safe = Math.max(0, Math.round(durationSec))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

function getSongYear(metadata: Metadata | null | undefined) {
  const raw = metadata?.releaseDate
  if (!raw) return null
  const m = raw.match(/\b(19|20)\d{2}\b/)
  if (!m) return null
  const year = Number(m[0])
  return Number.isFinite(year) ? year : null
}

function parsePlayedSongsRecord(input: unknown): PlayedSongsRecord {
  if (!input || typeof input !== 'object') return {}

  // supports both object map and array format
  if (Array.isArray(input)) {
    const next: PlayedSongsRecord = {}
    for (const row of input) {
      if (!row || typeof row !== 'object') continue
      const artist = sanitizeTagValue((row as any).artist)
      const title = sanitizeTagValue((row as any).title)
      const playsRaw = Number((row as any).plays)
      if (!artist || !title || !Number.isFinite(playsRaw) || playsRaw <= 0) continue
      const key = makeSongIdentityKey({ artist, title })
      next[key] = { artist, title, plays: Math.trunc(playsRaw) }
    }
    return next
  }

  const mapInput = input as Record<string, any>
  const next: PlayedSongsRecord = {}
  for (const value of Object.values(mapInput)) {
    if (!value || typeof value !== 'object') continue
    const artist = sanitizeTagValue(value.artist)
    const title = sanitizeTagValue(value.title)
    const playsRaw = Number(value.plays)
    if (!artist || !title || !Number.isFinite(playsRaw) || playsRaw <= 0) continue
    const key = makeSongIdentityKey({ artist, title })
    next[key] = { artist, title, plays: Math.trunc(playsRaw) }
  }
  return next
}

async function readPlayedSongsFile(rootHandle: any): Promise<{ found: boolean; data: PlayedSongsRecord }> {
  try {
    const handle = await rootHandle.getFileHandle(PLAYED_SONGS_FILE)
    const file = await handle.getFile()
    const text = await file.text()
    const parsed = JSON.parse(text)
    return { found: true, data: parsePlayedSongsRecord(parsed) }
  } catch {
    return { found: false, data: {} }
  }
}

async function writePlayedSongsFile(rootHandle: any, data: PlayedSongsRecord): Promise<void> {
  const handle = await rootHandle.getFileHandle(PLAYED_SONGS_FILE, { create: true })
  const writable = await handle.createWritable()
  const rows = Object.values(data)
    .filter((r) => Number.isFinite(r.plays) && r.plays > 0)
    .sort((a, b) => {
      const aCmp = a.artist.localeCompare(b.artist)
      if (aCmp !== 0) return aCmp
      return a.title.localeCompare(b.title)
    })
  await writable.write(JSON.stringify(rows, null, 2))
  await writable.close()
}

function readPlayedSongsFromLocalStorage(): PlayedSongsRecord {
  try {
    const raw = localStorage.getItem(PLAYED_SONGS_STORAGE_KEY)
    if (!raw) return {}
    return parsePlayedSongsRecord(JSON.parse(raw))
  } catch {
    return {}
  }
}

async function loadPlayedSongs(rootHandle: any | null): Promise<PlayedSongsRecord> {
  if (rootHandle) {
    const fromFile = await readPlayedSongsFile(rootHandle)
    if (fromFile.found) {
      localStorage.setItem(PLAYED_SONGS_STORAGE_KEY, JSON.stringify(fromFile.data))
      return fromFile.data
    }
  }
  return readPlayedSongsFromLocalStorage()
}

function formatTime(t: number) {
  if (!t || isNaN(t) || !isFinite(t)) return '0:00'
  const sec = Math.floor(t % 60)
  const min = Math.floor(t / 60)
  return `${min}:${sec.toString().padStart(2, '0')}`
}

function parseTimedLyrics(text: string): ParsedLyricLine[] {
  const lines = text.split('\n')
  return lines.map((rawLine) => {
    const timestampMatches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)]
    const textOnly = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trimEnd()

    if (timestampMatches.length === 0) {
      return { text: textOnly, timestampSec: null }
    }

    const first = timestampMatches[0]
    const min = Number(first[1] ?? '0')
    const sec = Number(first[2] ?? '0')
    const fracRaw = first[3] ?? '0'
    const frac = Number(`0.${fracRaw.padEnd(3, '0')}`)

    return {
      text: textOnly,
      timestampSec: min * 60 + sec + frac,
    }
  })
}

function findCurrentLyricLineIndex(lines: ParsedLyricLine[], currentSec: number): number {
  let currentIndex = -1
  for (let i = 0; i < lines.length; i++) {
    const ts = lines[i].timestampSec
    if (ts == null) continue
    if (currentSec >= ts) currentIndex = i
  }
  return currentIndex
}

function getEffectiveStemEnabledMap(
  song: Song,
  currentMap: Record<number, boolean>,
  tab: SongTab,
  vocalsOn: boolean
): Record<number, boolean> {
  const next: Record<number, boolean> = {}
  const preferredStemIndex = getPreferredInitialStemIndex(song)

  if (tab === 'stems') {
    song.stems.forEach((_, idx) => {
      const fromState = currentMap[idx]
      next[idx] = typeof fromState === 'boolean' ? fromState : idx === preferredStemIndex
    })
  } else {
    song.stems.forEach((stem, idx) => {
      next[idx] = /vocal|voc|gesang|voice/i.test(stem.name) ? vocalsOn : true
    })
  }

  const hasEnabled = Object.values(next).some(Boolean)
  if (!hasEnabled && preferredStemIndex >= 0) next[preferredStemIndex] = true
  return next
}

function getPreferredInitialStemIndex(song: Song): number {
  if (song.stems.length === 0) return -1

  const drumsIndex = song.stems.findIndex((stem) => /\bdrums?\b/i.test(stem.name))
  if (drumsIndex >= 0) return drumsIndex

  let bestIndex = 0
  for (let i = 1; i < song.stems.length; i += 1) {
    if (song.stems[i].name.localeCompare(song.stems[bestIndex].name, undefined, { sensitivity: 'base' }) < 0) {
      bestIndex = i
    }
  }
  return bestIndex
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

// Song pages (list rows, stems, lyrics) always use this fixed gold brand accent.
const SONG_ACCENT = 'hsl(43 90% 47%)'
const SONG_ACCENT_DIM = 'hsl(43 70% 32%)'
const SONG_ACCENT_HUE = 43

async function writeTextWithFallback(text: string) {
  // Preferred path for secure contexts.
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Continue to fallback path below.
    }
  }

  // Fallback for Android/HTTP where Clipboard API may be unavailable.
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  textarea.style.top = '0'
  document.body.appendChild(textarea)

  const previousSelection = document.getSelection()?.rangeCount ? document.getSelection() : null
  textarea.focus()
  textarea.select()
  textarea.setSelectionRange(0, textarea.value.length)

  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)

  if (previousSelection) {
    // Keep behavior stable after copy attempt.
    previousSelection.removeAllRanges()
  }

  if (!ok) {
    throw new Error('Clipboard copy failed (execCommand returned false)')
  }
}
