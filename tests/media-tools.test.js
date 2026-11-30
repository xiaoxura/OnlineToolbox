import { describe, expect, it } from 'vitest'
import { categories, getToolById } from '../src/tools/registry.js'
import { analyze, sniffContainer, formatDuration, formatBytes } from '../src/tools/media/media-sniff.js'

const bytes = (...values) => new Uint8Array(values)
const asciiBytes = text => Uint8Array.from(text, char => char.charCodeAt(0))
const u16le = value => [value & 0xff, (value >> 8) & 0xff]
const u32le = value => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff]
const u32be = value => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
// sniffContainer needs at least 12 bytes; short test payloads get zero padding.
const pad12 = source => {
  const buffer = new Uint8Array(Math.max(12, source.length))
  buffer.set(source, 0)
  return buffer
}

describe('media registry entries', () => {
  it('registers the media category and three tools', () => {
    expect(categories.some(category => category.id === 'media')).toBe(true)
    for (const id of ['audio-player', 'video-player', 'audio-info']) {
      const tool = getToolById(id)
      expect(tool?.category).toBe('media')
      expect(tool?.load).toEqual(expect.any(Function))
    }
  })

  it('loads every media implementation with a render function', async () => {
    for (const id of ['audio-player', 'video-player', 'audio-info']) {
      const { default: implementation } = await getToolById(id).load()
      expect(implementation.render).toEqual(expect.any(Function))
    }
  })
})

describe('sniffContainer', () => {
  it('identifies header-tagged containers', () => {
    expect(sniffContainer(pad12(asciiBytes('ID3\x03\x00\x00')))).toBe('mp3')
    expect(sniffContainer(pad12(asciiBytes('fLaC')))).toBe('flac')
    expect(sniffContainer(asciiBytes('RIFF____WAVE'))).toBe('wav')
    expect(sniffContainer(asciiBytes('RIFF____AVI '))).toBe('avi')
    expect(sniffContainer(pad12(asciiBytes('MAC ')))).toBe('ape')
    expect(sniffContainer(pad12(asciiBytes('wvpk')))).toBe('wv')
    expect(sniffContainer(pad12(asciiBytes('TTA1')))).toBe('tta')
    expect(sniffContainer(pad12(asciiBytes('ajkg')))).toBe('shn')
    expect(sniffContainer(pad12(asciiBytes('MPCK')))).toBe('mpc')
    expect(sniffContainer(pad12(asciiBytes('MThd')))).toBe('midi')
    expect(sniffContainer(pad12(asciiBytes('DSD ')))).toBe('dsf')
    expect(sniffContainer(pad12(asciiBytes('FRM8')))).toBe('dff')
    expect(sniffContainer(pad12(asciiBytes('FLV\x01\x02')))).toBe('flv')
    expect(sniffContainer(pad12(asciiBytes('#!AMR')))).toBe('amr')
    expect(sniffContainer(pad12(asciiBytes('Vgm ')))).toBe('vgm')
    expect(sniffContainer(pad12(asciiBytes('NESM\x1a')))).toBe('nsf')
    expect(sniffContainer(pad12(asciiBytes('SNES-SPC700 Sound File Data')))).toBe('spc')
    expect(sniffContainer(pad12(asciiBytes('Extended Module: ')))).toBe('xm')
    expect(sniffContainer(pad12(asciiBytes('IMPM')))).toBe('it')
  })

  it('identifies ISO-BMFF brands', () => {
    const make = brand => {
      const buffer = new Uint8Array(16)
      buffer.set(asciiBytes('____ftyp'), 0)
      buffer.set(asciiBytes(brand), 8)
      return buffer
    }
    expect(sniffContainer(make('M4A '))).toBe('mp4')
    expect(sniffContainer(make('isom'))).toBe('mp4')
    expect(sniffContainer(make('qt  '))).toBe('mov')
  })

  it('identifies Matroska/WebM by doctype string', () => {
    const ebml = [0x1a, 0x45, 0xdf, 0xa3]
    expect(sniffContainer(new Uint8Array([...ebml, ...asciiBytes('....webm')]))).toBe('webm')
    expect(sniffContainer(new Uint8Array([...ebml, ...asciiBytes('....matroska')]))).toBe('mkv')
  })

  it('distinguishes raw MP3 frames from AAC ADTS', () => {
    // MP3 layer III: layer bits (b1 & 0x06) >> 1 != 0
    expect(sniffContainer(bytes(0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00))).toBe('mp3')
    // ADTS: layer bits == 0
    expect(sniffContainer(bytes(0xff, 0xf1, 0x50, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00))).toBe('aac-adts')
  })

  it('detects plain ProTracker MOD by the 31-instrument type id', () => {
    const mod = new Uint8Array(1085)
    mod.set(asciiBytes('M.K.'), 1080)
    expect(sniffContainer(mod)).toBe('mod')
  })

  it('returns null for unknown data', () => {
    expect(sniffContainer(asciiBytes('\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b'))).toBeNull()
    expect(sniffContainer(new Uint8Array(4))).toBeNull()
  })
})

describe('analyze details', () => {
  it('parses a PCM WAV header and estimates duration', () => {
    const channels = 2
    const sampleRate = 44100
    const bits = 16
    const byteRate = sampleRate * channels * (bits / 8)
    const dataBytes = byteRate // exactly one second of audio
    const wav = new Uint8Array([
      ...asciiBytes('RIFF'),
      ...u32le(8 + 24 + 8 + dataBytes),
      ...asciiBytes('WAVE'),
      ...asciiBytes('fmt '),
      ...u32le(16),
      ...u16le(1),
      ...u16le(channels),
      ...u32le(sampleRate),
      ...u32le(byteRate),
      ...u16le(channels * (bits / 8)),
      ...u16le(bits),
      ...asciiBytes('data'),
      ...u32le(dataBytes),
      ...new Uint8Array(64)
    ])
    const result = analyze(wav, { fileSize: wav.length })
    expect(result.container.id).toBe('wav')
    expect(result.container.native).toBe(true)
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(byLabel['编码']).toBe('PCM')
    expect(byLabel['声道数']).toBe('2')
    expect(byLabel['采样率']).toBe('44,100 Hz')
    expect(byLabel['位深']).toBe('16 bit')
    expect(result.durationSeconds).not.toBeNull()
    expect(result.durationSeconds).toBeGreaterThan(0.9)
    expect(result.durationSeconds).toBeLessThan(1.1)
  })

  it('parses FLAC STREAMINFO (rate, channels, bits, duration)', () => {
    const sampleRate = 44100
    const channels = 2
    const bits = 16
    const total = 44100 * 61 // exactly 1:01 of audio
    const body = new Uint8Array(34)
    body[10] = (sampleRate >> 12) & 0xff
    body[11] = (sampleRate >> 4) & 0xff
    body[12] = ((sampleRate & 0x0f) << 4) | ((channels - 1) << 1) | ((bits - 1) >> 4)
    body[13] = (((bits - 1) & 0x0f) << 4) | (Math.floor(total / 2 ** 32) & 0x0f)
    body.set(u32be(total), 14) // STREAMINFO total samples are big-endian
    const flac = new Uint8Array([...asciiBytes('fLaC'), 0x00, 0x00, 0x00, 0x22, ...body])
    const result = analyze(flac, { fileSize: flac.length })
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(byLabel['采样率']).toBe('44,100 Hz')
    expect(byLabel['声道数']).toBe('2')
    expect(byLabel['位深']).toBe('16 bit')
    expect(byLabel['估算时长']).toBe('1:01')
  })

  it('reads ID3v2 UTF-8 text frames', () => {
    const text = new TextEncoder().encode('你好') // 6 UTF-8 bytes
    const frame = new Uint8Array([...asciiBytes('TIT2'), 0, 0, 0, text.length + 1, 0, 0, 3, ...text])
    const id3 = new Uint8Array([...asciiBytes('ID3'), 3, 0, 0, 0, 0, 0, frame.length, ...frame])
    const result = analyze(id3, { fileSize: id3.length })
    expect(result.container.id).toBe('mp3')
    expect(result.tags).toEqual({ title: '你好' })
    expect(result.details.some(row => row.label === 'ID3 版本' && row.value === '2.3.0')).toBe(true)
  })

  it('parses an Ogg Opus identification header', () => {
    const opusHead = new Uint8Array([...asciiBytes('OpusHead'), 1, 2, ...u16le(312), ...u32le(48000), ...u16le(0), 0])
    const ogg = new Uint8Array([
      ...asciiBytes('OggS'),
      0,
      2,
      ...new Uint8Array(8),
      ...u32le(1),
      ...u32le(0),
      ...u32le(0),
      1,
      19, // one segment entry: the 19-byte OpusHead packet
      ...opusHead
    ])
    const result = analyze(ogg, { fileSize: ogg.length })
    expect(result.container.id).toBe('ogg-opus')
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(byLabel['声道数']).toBe('2')
    expect(result.container.native).toBe(true)
  })

  it('flags non-native containers with a warning', () => {
    const result = analyze(asciiBytes('MAC \x98\x0f'), { fileSize: 6 })
    expect(result.container.native).toBe(false)
    expect(result.warnings.some(warning => warning.includes('不支持'))).toBe(true)
  })

  it('warns on extension/container mismatch', () => {
    const result = analyze(asciiBytes('fLaC' + '\x00'.repeat(34)), { fileSize: 40, hintExt: '.mp3' })
    expect(result.warnings.some(warning => warning.includes('更像 FLAC'))).toBe(true)
  })
})

describe('media helpers', () => {
  it('formats sizes and durations', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB')
    expect(formatDuration(59)).toBe('0:59')
    expect(formatDuration(61)).toBe('1:01')
    expect(formatDuration(3671)).toBe('1:01:11')
    expect(formatDuration(-1)).toBeNull()
  })
})
