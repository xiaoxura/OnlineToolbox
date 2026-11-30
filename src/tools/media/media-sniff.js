// Magic-byte sniffing and lightweight header parsing for common audio/video
// formats. Pure functions only: every parser takes a Uint8Array (or ArrayBuffer)
// so the logic can be unit-tested without files or DOM.
//
// Scope: container/codec identification plus the cheap header fields (sample
// rate, channels, bit depth, duration, basic tags). We deliberately do NOT
// implement full decoders here — the tools use this to tell users what a file
// is and whether the browser can play it natively.

const asciiAt = (bytes, offset, length) => {
  let text = ''
  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(bytes[offset + index] || 0)
  }
  return text
}

const indexOfAscii = (bytes, text, from = 0, to = bytes.length) => {
  for (let index = from; index <= to - text.length; index += 1) {
    let matched = true
    for (let offset = 0; offset < text.length; offset += 1) {
      if (bytes[index + offset] !== text.charCodeAt(offset)) {
        matched = false
        break
      }
    }
    if (matched) return index
  }
  return -1
}

const readU16LE = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8)
const readU32LE = (bytes, offset) =>
  (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
const readU32BE = (bytes, offset) =>
  ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
const readU16BE = (bytes, offset) => (bytes[offset] << 8) | bytes[offset + 1]

const formatBytes = bytes => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const formatDuration = seconds => {
  if (!Number.isFinite(seconds) || seconds < 0) return null
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
    : `${minutes}:${String(rest).padStart(2, '0')}`
}

// Containers the <audio>/<video> elements can decode natively (per canPlayType
// probing at runtime). Everything else is surfaced as "browser needs a plugin/
// decoder" in the UI.
const NATIVE_CONTAINERS = new Set(['mp3', 'aac-adts', 'flac', 'wav', 'ogg-opus', 'ogg-vorbis', 'mp4', 'webm', 'mov'])

export const CONTAINER_INFO = {
  mp3: { name: 'MP3', ext: 'mp3', mime: 'audio/mpeg' },
  'aac-adts': { name: 'AAC (ADTS)', ext: 'aac', mime: 'audio/aac' },
  flac: { name: 'FLAC', ext: 'flac', mime: 'audio/flac' },
  wav: { name: 'WAV', ext: 'wav', mime: 'audio/wav' },
  'ogg-opus': { name: 'Ogg Opus', ext: 'opus', mime: 'audio/ogg' },
  'ogg-vorbis': { name: 'Ogg Vorbis', ext: 'ogg', mime: 'audio/ogg' },
  ogg: { name: 'Ogg', ext: 'ogg', mime: 'audio/ogg' },
  'ogg-speex': { name: 'Ogg Speex', ext: 'spx', mime: 'audio/ogg' },
  mp4: { name: 'MP4/M4A', ext: 'm4a', mime: 'audio/mp4' },
  webm: { name: 'WebM', ext: 'webm', mime: 'video/webm' },
  mov: { name: 'QuickTime MOV', ext: 'mov', mime: 'video/quicktime' },
  avi: { name: 'AVI', ext: 'avi', mime: 'video/x-msvideo' },
  mkv: { name: 'Matroska (MKV)', ext: 'mkv', mime: 'video/x-matroska' },
  ape: { name: "Monkey's Audio (APE)", ext: 'ape', mime: 'audio/x-ape' },
  wv: { name: 'WavPack', ext: 'wv', mime: 'audio/x-wavpack' },
  tta: { name: 'True Audio (TTA)', ext: 'tta', mime: 'audio/x-tta' },
  shn: { name: 'Shorten', ext: 'shn', mime: 'audio/x-shorten' },
  mpc: { name: 'Musepack', ext: 'mpc', mime: 'audio/x-musepack' },
  midi: { name: 'MIDI', ext: 'mid', mime: 'audio/midi' },
  aiff: { name: 'AIFF', ext: 'aiff', mime: 'audio/aiff' },
  dsf: { name: 'DSD (DSF)', ext: 'dsf', mime: 'audio/dsd' },
  dff: { name: 'DSD (DSDIFF)', ext: 'dff', mime: 'audio/dsd' },
  asf: { name: 'ASF/WMA/WMV', ext: 'wma', mime: 'video/x-ms-asf' },
  flv: { name: 'FLV', ext: 'flv', mime: 'video/x-flv' },
  rm: { name: 'RealMedia', ext: 'rm', mime: 'application/vnd.rn-realmedia' },
  amr: { name: 'AMR', ext: 'amr', mime: 'audio/amr' },
  ac3: { name: 'AC-3', ext: 'ac3', mime: 'audio/ac3' },
  dts: { name: 'DTS', ext: 'dts', mime: 'audio/dts' },
  'mpeg-ts': { name: 'MPEG-TS', ext: 'ts', mime: 'video/mp2t' },
  vgm: { name: 'VGM', ext: 'vgm', mime: 'audio/x-vgm' },
  nsf: { name: 'NSF', ext: 'nsf', mime: 'audio/x-nsf' },
  spc: { name: 'SPC', ext: 'spc', mime: 'audio/x-spc' },
  mod: { name: 'MOD (Tracker)', ext: 'mod', mime: 'audio/x-mod' },
  xm: { name: 'XM (Tracker)', ext: 'xm', mime: 'audio/x-xm' },
  s3m: { name: 'S3M (Tracker)', ext: 's3m', mime: 'audio/x-s3m' },
  it: { name: 'IT (Tracker)', ext: 'it', mime: 'audio/x-it' }
}

// ---- Container-level sniffing ----------------------------------------------

export function sniffContainer(bytes) {
  // Offsets beyond the buffer read as undefined -> 0, so a short buffer is safe.
  if (!bytes || bytes.length < 4) return null

  const ascii4 = asciiAt(bytes, 0, 4)

  if (ascii4 === 'ID3 ' || (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)) return 'mp3'
  if (ascii4 === 'fLaC') return 'flac'
  if (ascii4 === 'RIFF') {
    const form = asciiAt(bytes, 8, 4)
    if (form === 'WAVE') return 'wav'
    if (form === 'AVI ') return 'avi'
    if (form === 'AIFF' || form === 'AIFC') return 'aiff'
    return null
  }
  if (ascii4 === 'OggS') return sniffOggCodec(bytes)
  if (asciiAt(bytes, 4, 4) === 'ftyp') return sniffIsoBmff(bytes)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return sniffMatroska(bytes)
  if (ascii4 === 'MAC ') return 'ape'
  if (ascii4 === 'wvpk') return 'wv'
  if (ascii4 === 'TTA1') return 'tta'
  if (ascii4 === 'ajkg') return 'shn'
  if (ascii4 === 'MPC ' || ascii4 === 'MPCK') return 'mpc'
  if (ascii4 === 'MThd') return 'midi'
  if (ascii4 === 'FORM') return 'aiff'
  if (ascii4 === 'DSD ') return 'dsf'
  if (ascii4 === 'FRM8') return 'dff'
  if (bytes[0] === 0x46 && bytes[1] === 0x4c && bytes[2] === 0x56) return 'flv' // 'FLV'
  if (bytes[28] === 0x1a && bytes[29] === 0x10 && asciiAt(bytes, 30, 4) === 'SCRM') return 's3m'
  if (ascii4 === '.RMF') return 'rm'
  if (asciiAt(bytes, 0, 5) === '#!AMR') return 'amr'
  if (bytes[0] === 0x0b && bytes[1] === 0x77) return 'ac3'
  if (bytes[0] === 0x7f && bytes[1] === 0xff && bytes[2] === 0x80 && bytes[3] === 0x01) return 'dts'
  if (bytes[0] === 0x47 && bytes[188] === 0x47 && bytes[376] === 0x47) return 'mpeg-ts'
  if (ascii4 === 'Vgm ') return 'vgm'
  if (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x4d && bytes[4] === 0x1a) return 'nsf'
  if (asciiAt(bytes, 0, 27) === 'SNES-SPC700 Sound File Data') return 'spc'
  if (asciiAt(bytes, 0, 17) === 'Extended Module: ') return 'xm'
  if (ascii4 === 'IMPM') return 'it'
  if (isPlainMod(bytes)) return 'mod'
  if (isAsfHeader(bytes)) return 'asf'
  // Raw MPEG audio frame (no ID3 header): layer bits distinguish MP3 vs ADTS.
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    const layer = (bytes[1] & 0x06) >> 1
    if (layer === 0) return 'aac-adts'
    if (bytes[1] & 0x08) return 'mp3' // MPEG-2/2.5 layer III
    return 'mp3'
  }
  return null
}

function sniffOggCodec(bytes) {
  // Codec id string lives at offset 28 of the first page (body starts at 27 + segment count).
  const bodyOffset = 27 + (bytes[26] || 0)
  if (indexOfAscii(bytes, 'OpusHead', bodyOffset, bodyOffset + 32) === bodyOffset) return 'ogg-opus'
  if (indexOfAscii(bytes, '\u0001vorbis', bodyOffset, bodyOffset + 32) === bodyOffset) return 'ogg-vorbis'
  if (indexOfAscii(bytes, 'Speex   ', bodyOffset, bodyOffset + 32) === bodyOffset) return 'ogg-speex'
  if (indexOfAscii(bytes, 'fLaC', bodyOffset, bodyOffset + 32) === bodyOffset) return 'flac'
  if (indexOfAscii(bytes, '\u0080theora', bodyOffset, bodyOffset + 32) >= 0) return 'ogg'
  return 'ogg'
}

function sniffIsoBmff(bytes) {
  const brand = asciiAt(bytes, 8, 4)
  if (brand === 'M4A ' || brand === 'M4B ' || brand === 'M4P ') return 'mp4'
  if (brand === 'qt  ') return 'mov'
  if (brand === 'mp42' || brand === 'mp41' || brand === 'isom' || brand === 'avc1' || brand === 'dash' || brand === 'iso5') {
    // Could be audio-only or video; treated as the MP4 family.
    return 'mp4'
  }
  return 'mp4'
}

function sniffMatroska(bytes) {
  const limit = Math.min(bytes.length, 4096)
  if (indexOfAscii(bytes, 'webm', 0, limit) >= 0) return 'webm'
  return 'mkv'
}

function isAsfHeader(bytes) {
  const guid = [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, 0x00, 0xaa, 0x00, 0x62, 0xce, 0x6c]
  return guid.every((value, index) => bytes[index] === value)
}

// Plain MOD (ProTracker) has no magic at offset 0; the song title is 20 bytes
// followed by an instrument table, so we look at the known 31-sample type id
// at offset 1080.
const MOD_TYPE_IDS = new Set([
  'M.K.',
  'M!K!',
  'M&K!',
  'FLT4',
  'FLT8',
  '6CHN',
  '8CHN',
  'OCTA',
  'CD81',
  'OKTA',
  '16CN',
  '32CN',
  'xxpn',
  'xxpc',
  'xxtn',
  'xxtc',
  'TDZ1',
  'TDZ2',
  'TDZ3',
  '5CHN',
  '7CHN',
  '9CHN',
  '4CHN',
  'N.T.'
])

function isPlainMod(bytes) {
  if (bytes.length < 1084) return false
  return MOD_TYPE_IDS.has(asciiAt(bytes, 1080, 4))
}

// ---- Format-specific detail parsing ----------------------------------------

function parseWav(bytes) {
  const details = []
  let offset = 12
  let dataBytes = null
  let byteRate = null
  while (offset + 8 <= bytes.length) {
    const id = asciiAt(bytes, offset, 4)
    const size = readU32LE(bytes, offset + 4)
    if (id === 'fmt ' && offset + 16 <= bytes.length) {
      const base = offset + 8
      const audioFormat = readU16LE(bytes, base)
      const channels = readU16LE(bytes, base + 2)
      const sampleRate = readU32LE(bytes, base + 4)
      byteRate = readU32LE(bytes, base + 8)
      const bitsPerSample = readU16LE(bytes, base + 14)
      const formatNames = { 1: 'PCM', 3: 'IEEE float', 6: 'A-law', 7: 'μ-law', 0xfffe: 'WAVE_FORMAT_EXTENSIBLE' }
      details.push(
        { label: '编码', value: formatNames[audioFormat] || `格式 0x${audioFormat.toString(16)}` },
        { label: '声道数', value: String(channels) },
        { label: '采样率', value: `${sampleRate.toLocaleString()} Hz` },
        { label: '位深', value: `${bitsPerSample} bit` },
        { label: '比特率', value: `${((byteRate * 8) / 1000).toFixed(0)} kbps` }
      )
    }
    if (id === 'data') dataBytes = size
    offset += 8 + size + (size % 2)
    if (size === 0) break
  }
  return { details, dataBytes, byteRate }
}

function parseFlac(bytes) {
  const details = []
  // STREAMINFO is the first metadata block: 4-byte header + 34-byte body.
  const body = 8
  if (bytes.length < body + 34) return { details }
  const sampleRate = (bytes[body + 10] << 12) | (bytes[body + 11] << 4) | (bytes[body + 12] >> 4)
  const channels = ((bytes[body + 12] >> 1) & 0x07) + 1
  const bitsPerSample = (((bytes[body + 12] & 0x01) << 4) | (bytes[body + 13] >> 4)) + 1
  const totalSamples = (bytes[body + 13] & 0x0f) * 2 ** 32 + readU32BE(bytes, body + 14)
  details.push(
    { label: '声道数', value: String(channels) },
    { label: '采样率', value: `${sampleRate.toLocaleString()} Hz` },
    { label: '位深', value: `${bitsPerSample} bit` }
  )
  if (totalSamples > 0 && sampleRate > 0) {
    details.push({ label: '总采样数', value: totalSamples.toLocaleString() })
  }
  const tags = parseVorbisComments(bytes, 8)
  return { details, tags, totalSamples, sampleRate }
}

function parseOggOpus(bytes) {
  const details = []
  const head = 27 + (bytes[26] || 0)
  if (bytes.length >= head + 19) {
    const channels = bytes[head + 9]
    const inputSampleRate = readU32LE(bytes, head + 12)
    details.push(
      { label: '声道数', value: String(channels) },
      { label: '原始采样率', value: `${inputSampleRate.toLocaleString()} Hz（Opus 内部固定 48 kHz）` }
    )
  }
  // Comment header usually follows in the second page.
  const tags = parseVorbisComments(bytes, Math.min(bytes.length, 4096))
  return { details, tags }
}

function parseOggVorbis(bytes) {
  const details = []
  const head = 27 + (bytes[26] || 0)
  if (bytes.length >= head + 28) {
    const channels = bytes[head + 11]
    const sampleRate = readU32LE(bytes, head + 12)
    const bitrateNominal = readU32LE(bytes, head + 16)
    details.push({ label: '声道数', value: String(channels) }, { label: '采样率', value: `${sampleRate.toLocaleString()} Hz` })
    if (bitrateNominal > 0) details.push({ label: '标称比特率', value: `${(bitrateNominal / 1000).toFixed(0)} kbps` })
  }
  const tags = parseVorbisComments(bytes, Math.min(bytes.length, 4096))
  return { details, tags }
}

function parseMidi(bytes) {
  const details = []
  if (bytes.length < 14) return { details }
  const headerLength = readU32BE(bytes, 4)
  const format = bytes[9] === 0 && bytes[8] === 0 ? 0 : readU16BE(bytes, 8)
  const trackCount = readU16BE(bytes, 10)
  const division = readU16BE(bytes, 12)
  details.push(
    { label: 'MIDI 格式', value: `Format ${format}` },
    { label: '轨道数', value: String(trackCount) },
    { label: '时基', value: division & 0x8000 ? `SMPTE 0x${division.toString(16)}` : `${division} ticks/beat` },
    { label: '提示', value: '浏览器无 MIDI 合成器，需要 WASM 音源才能出声' }
  )
  return { details, headerLength }
}

// ID3v2.2/2.3/2.4 text frames; reads only the first `limit` bytes.
function parseId3v2(bytes, limit) {
  if (asciiAt(bytes, 0, 3) !== 'ID3') return null
  const version = `2.${bytes[3]}.0`
  const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f)
  const tags = {}
  const end = Math.min(limit, 10 + size)
  const frameIdLength = bytes[3] === 2 ? 3 : 4
  let offset = 10
  const decodeText = (data, encoding) => {
    try {
      if (encoding === 0) return new TextDecoder('iso-8859-1').decode(data).replace(/\0+$/, '')
      if (encoding === 1) return new TextDecoder('utf-16').decode(data).replace(/\0+$/, '')
      if (encoding === 2) return new TextDecoder('utf-16be').decode(data).replace(/\0+$/, '')
      return new TextDecoder('utf-8').decode(data).replace(/\0+$/, '')
    } catch {
      return ''
    }
  }
  const frameMap =
    bytes[3] === 2
      ? { TT2: 'title', TP1: 'artist', TAL: 'album', TYE: 'year', TCO: 'genre' }
      : { TIT2: 'title', TPE1: 'artist', TALB: 'album', TDRC: 'year', TCON: 'genre' }
  while (offset + frameIdLength + (bytes[3] === 2 ? 3 : 6) <= end) {
    const id = asciiAt(bytes, offset, frameIdLength)
    if (!/^[A-Z0-9]+$/.test(id)) break
    let frameSize
    if (bytes[3] === 2) frameSize = (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
    else if (bytes[3] === 4) {
      frameSize =
        ((bytes[offset + 4] & 0x7f) << 21) |
        ((bytes[offset + 5] & 0x7f) << 14) |
        ((bytes[offset + 6] & 0x7f) << 7) |
        (bytes[offset + 7] & 0x7f)
    } else {
      frameSize = readU32BE(bytes, offset + 4)
    }
    const headerLength = bytes[3] === 2 ? 6 : 10
    if (frameSize <= 0 || offset + headerLength + frameSize > end) break
    if (frameMap[id] && frameSize > 1) {
      const value = decodeText(bytes.subarray(offset + headerLength + 1, offset + headerLength + frameSize), bytes[offset + headerLength])
      if (value) tags[frameMap[id]] = value
    }
    offset += headerLength + frameSize
  }
  return { version, tags, tagSize: size }
}

function parseVorbisComments(bytes, limit) {
  // Works for FLAC metadata (after 'fLaC') and Ogg comment packets: finds the
  // "vorbis" comment marker and reads the standard little-endian list.
  const markerIndex = indexOfAscii(bytes, 'vorbis', 0, limit)
  if (markerIndex < 0) return null
  const commentStart = markerIndex + 4 // skip '\u0001' or '\u0003' marker byte + 'vorbis'
  const vendorLength = readU32LE(bytes, commentStart)
  let offset = commentStart + 4 + vendorLength
  if (offset + 4 > bytes.length) return null
  const count = readU32LE(bytes, offset)
  offset += 4
  const tags = {}
  const keyMap = { TITLE: 'title', ARTIST: 'artist', ALBUM: 'album', DATE: 'year', GENRE: 'genre' }
  for (let index = 0; index < count && offset + 4 <= bytes.length; index += 1) {
    const length = readU32LE(bytes, offset)
    offset += 4
    if (length > bytes.length - offset || length > 65536) break
    const entry = new TextDecoder('utf-8').decode(bytes.subarray(offset, offset + length))
    offset += length
    const eq = entry.indexOf('=')
    if (eq > 0) {
      const key = entry.slice(0, eq).toUpperCase()
      if (keyMap[key]) tags[keyMap[key]] = entry.slice(eq + 1)
    }
  }
  return Object.keys(tags).length ? tags : null
}

// MP4 family: look for codec fourccs inside the first `limit` bytes.
function parseMp4Codec(bytes, limit) {
  const audioHints = [
    ['esds', 'AAC'],
    ['mp4a', 'AAC'],
    ['alac', 'ALAC'],
    ['ac-3', 'AC-3'],
    ['ec-3', 'E-AC-3'],
    ['Opus', 'Opus'],
    ['fLaC', 'FLAC']
  ]
  const videoHints = [
    ['avc1', 'H.264/AVC'],
    ['hvc1', 'H.265/HEVC'],
    ['hev1', 'H.265/HEVC'],
    ['av01', 'AV1'],
    ['vp09', 'VP9'],
    ['mp4v', 'MPEG-4 Visual']
  ]
  for (const [marker, name] of audioHints) {
    if (indexOfAscii(bytes, marker, 0, limit) >= 0) return { audio: name }
  }
  for (const [marker, name] of videoHints) {
    if (indexOfAscii(bytes, marker, 0, limit) >= 0) return { video: name }
  }
  return null
}

function parseMatroskaCodec(bytes, limit) {
  const hints = [
    ['A_OPUS', 'Opus'],
    ['A_VORBIS', 'Vorbis'],
    ['A_FLAC', 'FLAC'],
    ['A_AAC', 'AAC'],
    ['A_MPEG/L3', 'MP3'],
    ['A_MPEG/L2', 'MP2'],
    ['A_EAC3', 'E-AC-3'],
    ['A_DTS', 'DTS'],
    ['A_TRUEHD', 'TrueHD'],
    ['V_VP9', 'VP9'],
    ['V_VP8', 'VP8'],
    ['V_AV1', 'AV1'],
    ['V_MPEG4/ISO/AVC', 'H.264'],
    ['V_MPEGH/ISO/HEVC', 'H.265']
  ]
  for (const [marker, name] of hints) {
    if (indexOfAscii(bytes, marker, 0, limit) >= 0) return { codec: name }
  }
  return null
}

// ---- Public analysis entry point -------------------------------------------

// `analyze` identifies the container and extracts whatever detail it can from
// the given prefix of the file. `fileSize` lets us compute duration for
// chunk-based formats (WAV) and warn when metadata likely lives at EOF.
export function analyze(bytes, { fileSize = null, hintExt = '' } = {}) {
  const warnings = []
  const containerId = sniffContainer(bytes)
  if (!containerId || bytes.length < 4) {
    return {
      container: null,
      details: [],
      tags: null,
      warnings: ['无法从文件头识别格式（可能是未知容器或纯数据文件）']
    }
  }
  const info = CONTAINER_INFO[containerId]
  const details = []
  let tags = null
  let codec = null
  let durationSeconds = null

  if (containerId === 'wav') {
    const parsed = parseWav(bytes)
    details.push(...parsed.details)
    if (parsed.dataBytes && parsed.byteRate > 0) durationSeconds = parsed.dataBytes / parsed.byteRate
  } else if (containerId === 'flac') {
    const parsed = parseFlac(bytes)
    details.push(...parsed.details)
    tags = parsed.tags
    if (parsed.totalSamples > 0 && parsed.sampleRate > 0) durationSeconds = parsed.totalSamples / parsed.sampleRate
  } else if (containerId === 'ogg-opus') {
    const parsed = parseOggOpus(bytes)
    details.push(...parsed.details)
    tags = parsed.tags
  } else if (containerId === 'ogg-vorbis') {
    const parsed = parseOggVorbis(bytes)
    details.push(...parsed.details)
    tags = parsed.tags
  } else if (containerId === 'midi') {
    const parsed = parseMidi(bytes)
    details.push(...parsed.details)
  } else if (containerId === 'mp3') {
    const id3 = parseId3v2(bytes, Math.min(bytes.length, 1024 * 1024))
    if (id3) {
      tags = Object.keys(id3.tags).length ? id3.tags : null
      details.push({ label: 'ID3 版本', value: id3.version })
    }
    codec = 'MPEG Layer III'
  } else if (containerId === 'mp4') {
    const codecInfo = parseMp4Codec(bytes, Math.min(bytes.length, 512 * 1024))
    if (codecInfo?.audio) {
      codec = codecInfo.audio
      details.push({ label: '音频编码', value: codecInfo.audio })
    }
    if (codecInfo?.video) {
      codec = codecInfo.video
      details.push({ label: '视频编码', value: codecInfo.video })
    }
    if (!codecInfo && (fileSize || bytes.length) > 512 * 1024) {
      warnings.push('MP4 的 moov 元数据未出现在文件前 512 KB，编码与时长信息不可用（文件较大或 moov 在尾部）')
    }
  } else if (containerId === 'webm' || containerId === 'mkv') {
    const codecInfo = parseMatroskaCodec(bytes, Math.min(bytes.length, 512 * 1024))
    if (codecInfo) {
      codec = codecInfo.codec
      details.push({ label: '编码', value: codecInfo.codec })
    }
  } else if (containerId === 'ape') {
    const version = readU16LE(bytes, 4)
    details.push({ label: 'APE 版本', value: `3.${Math.floor(version / 1000)}.${version % 1000}` })
  }

  const native = NATIVE_CONTAINERS.has(containerId)
  if (!native && containerId !== 'mkv' && containerId !== 'avi' && containerId !== 'mov' && containerId !== 'mp4') {
    warnings.push(`${info.name} 浏览器原生不支持解码，播放器只能尝试让浏览器自己处理`)
  }
  if (hintExt && info.ext && hintExt.toLowerCase().replace(/^\./, '') !== info.ext) {
    warnings.push(`扩展名是 .${hintExt.replace(/^\./, '')}，但文件头更像 ${info.name}`)
  }

  const result = {
    container: { id: containerId, ...info, native },
    codec,
    details,
    tags,
    warnings,
    durationSeconds: durationSeconds && Number.isFinite(durationSeconds) ? durationSeconds : null
  }
  if (result.durationSeconds) {
    result.details.push({ label: '估算时长', value: formatDuration(result.durationSeconds) })
  }
  result.details.push({
    label: '文件头（前 12 字节）',
    value: Array.from(bytes.subarray(0, 12))
      .map(b => b.toString(16).padStart(2, '0'))
      .join(' ')
  })
  result.details.push({ label: '读取字节', value: formatBytes(bytes.length) })
  return result
}

export { formatBytes, formatDuration, asciiAt, indexOfAscii }
