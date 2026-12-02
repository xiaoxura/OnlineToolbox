import { describe, expect, it } from 'vitest'
import { categories, getToolById } from '../src/tools/registry.js'
import { analyze, sniffContainer, parseIsoBmff, formatDuration, formatBytes } from '../src/tools/media/media-sniff.js'
import {
  avcCBox,
  audioSampleEntry,
  buildMp4,
  box,
  ftypBox,
  hvcCBox,
  mvhdBox,
  trakBox,
  videoSampleEntry
} from './helpers/media-fixture.js'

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

describe('parseIsoBmff', () => {
  it('reads container brands, duration and per-track codecs', () => {
    const bytes = buildMp4({
      videoEntry: videoSampleEntry('avc1', 1920, 1080, avcCBox(100, 40)),
      audioEntry: audioSampleEntry('mp4a', 2, 48000)
    })
    const info = parseIsoBmff(bytes)
    expect(info.moovFound).toBe(true)
    expect(info.brands).toEqual(expect.arrayContaining(['isom', 'mp41']))
    expect(info.durationSeconds).toBe(3)
    expect(info.tracks).toHaveLength(2)
    expect(info.tracks[0]).toMatchObject({
      kind: 'video',
      fourcc: 'avc1',
      codec: 'H.264/AVC',
      width: 1920,
      height: 1080,
      profile: 'High@4.0'
    })
    expect(info.tracks[1]).toMatchObject({
      kind: 'audio',
      fourcc: 'mp4a',
      codec: 'AAC',
      channels: 2,
      sampleRate: 48000
    })
  })

  it('recognises HEVC in an otherwise valid MP4', () => {
    const bytes = buildMp4({ videoEntry: videoSampleEntry('hvc1', 3840, 2160, hvcCBox(2, 93)) })
    const info = parseIsoBmff(bytes)
    expect(info.tracks[0].codec).toBe('H.265/HEVC')
    expect(info.tracks[0].profile).toBe('Main 10@L3.1')
    // One nuance the old prefix scan could not express.
    expect(info.tracks[0].fourcc).toBe('hvc1')
  })

  it('yields no tracks when moov sits outside the read prefix', () => {
    const bytes = new Uint8Array([...ftypBox(), ...box('mdat', new Array(64).fill(0))])
    const info = parseIsoBmff(bytes)
    expect(info.moovFound).toBe(false)
    expect(info.tracks).toEqual([])
  })

  it('flags DRM-encrypted sample entries', () => {
    const bytes = buildMp4({ videoEntry: videoSampleEntry('encv', 0, 0) })
    const info = parseIsoBmff(bytes)
    expect(info.tracks[0].encrypted).toBe(true)
    expect(info.tracks[0].kind).toBe('video')
  })
})

describe('analyze() on the MP4 family', () => {
  it('reports codec, resolution and duration for a plain H.264 MP4', () => {
    const bytes = buildMp4({
      videoEntry: videoSampleEntry('avc1', 1280, 720, avcCBox(100, 31)),
      audioEntry: audioSampleEntry('mp4a', 2, 44100)
    })
    const result = analyze(bytes, { fileSize: bytes.length })
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(result.container.id).toBe('mp4')
    expect(result.container.native).toBe(true)
    expect(byLabel['视频编码']).toContain('H.264/AVC')
    expect(byLabel['分辨率']).toBe('1280×720')
    expect(byLabel['音频编码']).toContain('AAC')
    expect(result.durationSeconds).toBe(3)
    expect(result.warnings).toEqual([])
  })

  it('warns about HEVC instead of blaming the MP4 container', () => {
    const bytes = buildMp4({ videoEntry: videoSampleEntry('hev1', 1920, 1080, hvcCBox(1, 120)) })
    const result = analyze(bytes, { fileSize: bytes.length })
    expect(result.warnings.some(warning => warning.includes('HEVC'))).toBe(true)
    expect(result.warnings.some(warning => warning.includes('MP4 容器'))).toBe(false)
  })

  it('detects QuickTime files that start with moov instead of ftyp', () => {
    const bytes = new Uint8Array([...box('moov', mvhdBox()), ...box('mdat', [0, 0, 0, 0])])
    expect(sniffContainer(bytes)).toBe('mov')
  })
})

const pad = (source, length = 400) => {
  const buffer = new Uint8Array(length)
  buffer.set(source, 0)
  return buffer
}
const u64be = value => [...u32be(Math.floor(value / 2 ** 32)), ...u32be(value % 2 ** 32)]

describe('sniffContainer magic coverage', () => {
  it('rejects empty input and returns null for unrecognised RIFF forms', () => {
    expect(sniffContainer(null)).toBeNull()
    expect(sniffContainer(new Uint8Array([]))).toBeNull()
    const junk = pad(asciiBytes('RIFF____JUNK'))
    expect(sniffContainer(junk)).toBeNull()
  })

  it('detects the audio/legacy containers behind rare magics', () => {
    expect(sniffContainer(pad(asciiBytes('RIFF____AIFF')))).toBe('aiff')
    expect(sniffContainer(pad(asciiBytes('RIFF____AIFC')))).toBe('aiff')
    expect(sniffContainer(pad(asciiBytes('FORM____')))).toBe('aiff')
    expect(sniffContainer(pad(asciiBytes('DSD ')))).toBe('dsf')
    expect(sniffContainer(pad(asciiBytes('FRM8')))).toBe('dff')
    expect(sniffContainer(pad(asciiBytes('.RMF')))).toBe('rm')
    expect(sniffContainer(pad(asciiBytes('#!AMR\n')))).toBe('amr')
    expect(sniffContainer(pad([0x0b, 0x77, 0, 0]))).toBe('ac3')
    expect(sniffContainer(pad([0x7f, 0xff, 0x80, 0x01]))).toBe('dts')
    expect(sniffContainer(pad(asciiBytes('Vgm ')))).toBe('vgm')
    expect(sniffContainer(pad([0x4e, 0x45, 0x53, 0x4d, 0x1a]))).toBe('nsf')
  })

  it('detects MPEG-TS and raw MPEG audio frames', () => {
    const ts = new Uint8Array(400)
    ts[0] = 0x47
    ts[188] = 0x47
    ts[376] = 0x47
    expect(sniffContainer(ts)).toBe('mpeg-ts')

    expect(sniffContainer(pad([0xff, 0xfb, 0x90, 0x00]))).toBe('mp3')
    expect(sniffContainer(pad([0xff, 0xf1, 0x50, 0x80]))).toBe('aac-adts')
  })

  it('detects tracker modules and ASF/WMA', () => {
    const mod = pad(asciiBytes('song title'), 2000)
    mod.set(asciiBytes('M.K.'), 1080)
    expect(sniffContainer(mod)).toBe('mod')

    const asf = pad([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, 0x00, 0xaa, 0x00, 0x62, 0xce, 0x6c])
    expect(sniffContainer(asf)).toBe('asf')

    const s3m = pad(asciiBytes('x'.repeat(28)), 200)
    s3m[28] = 0x1a
    s3m[29] = 0x10
    s3m.set(asciiBytes('SCRM'), 30)
    expect(sniffContainer(s3m)).toBe('s3m')
  })

  it('distinguishes Ogg codecs and Matroska variants', () => {
    const oggPage = codec => {
      const body = new Uint8Array(64)
      body[26] = 1
      body[27] = 0
      body.set(asciiBytes(codec), 28)
      return pad(asciiBytes('OggS'), 200).fill(0, 0, 0) && (() => {
        const page = new Uint8Array(200)
        page.set(asciiBytes('OggS'))
        page.set(body.subarray(26), 26)
        return page
      })()
    }
    expect(sniffContainer(oggPage('Speex   '))).toBe('ogg-speex')
    expect(sniffContainer(oggPage('\u0080theora'))).toBe('ogg')
    expect(sniffContainer(oggPage('unknown!'))).toBe('ogg')

    const webm = pad([0x1a, 0x45, 0xdf, 0xa3])
    webm.set(asciiBytes('webm'), 100)
    expect(sniffContainer(webm)).toBe('webm')
    expect(sniffContainer(pad([0x1a, 0x45, 0xdf, 0xa3]))).toBe('mkv')
  })
})

describe('analyze() header/detail parsers', () => {
  it('reads WAV fmt/data chunks', () => {
    const header = [
      ...asciiBytes('RIFF'),
      ...u32le(64),
      ...asciiBytes('WAVE'),
      ...asciiBytes('fmt '),
      ...u32le(16),
      ...u16le(1),
      ...u16le(2),
      ...u32le(48000),
      ...u32le(48000 * 4),
      ...u16le(4),
      ...u16le(16),
      ...asciiBytes('data'),
      ...u32le(48000 * 4)
    ]
    const wav = pad(header, header.length + 8)
    const result = analyze(wav, { fileSize: wav.length })
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(result.container.id).toBe('wav')
    expect(byLabel['采样率']).toBe('48,000 Hz')
    expect(byLabel['位深']).toBe('16 bit')
    expect(result.durationSeconds).toBe(1)
  })

  it('reads FLAC STREAMINFO and vorbis comments', () => {
    const streaminfo = new Uint8Array(8 + 34)
    streaminfo.set(asciiBytes('fLaC'))
    streaminfo[4] = 0x80
    // 44.1 kHz, 2 channels, 16-bit, 44100 * 2 samples
    const body = streaminfo
    body[8 + 10] = 0x0a
    body[8 + 11] = 0xc4
    body[8 + 12] = 0x42
    body[8 + 13] = 0xf0
    const total = 88200
    body[8 + 14] = (total >>> 24) & 0xff
    body[8 + 15] = (total >>> 16) & 0xff
    body[8 + 16] = (total >>> 8) & 0xff
    body[8 + 17] = total & 0xff

    const flac = new Uint8Array([...body, 0x84, 0, 0, 0])
    const result = analyze(flac, { fileSize: flac.length })
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(result.container.id).toBe('flac')
    expect(byLabel['采样率']).toBe('44,100 Hz')
    expect(byLabel['声道数']).toBe('2')
    expect(byLabel['位深']).toBe('16 bit')
    expect(result.durationSeconds).toBe(2)
  })

  it('reads Ogg Opus and Vorbis identification headers', () => {
    const opusPage = new Uint8Array(200)
    opusPage.set(asciiBytes('OggS'))
    opusPage[26] = 1
    opusPage[27] = 0
    opusPage.set(asciiBytes('OpusHead'), 28)
    opusPage[28 + 9] = 2 // channels
    opusPage.set(u32le(48000), 28 + 12)
    const opus = analyze(opusPage, { fileSize: opusPage.length })
    expect(opus.container.id).toBe('ogg-opus')
    expect(Object.fromEntries(opus.details.map(row => [row.label, row.value]))['声道数']).toBe('2')

    const vorbisPage = new Uint8Array(220)
    vorbisPage.set(asciiBytes('OggS'))
    vorbisPage[26] = 1
    vorbisPage[27] = 0
    vorbisPage.set([0x01], 28)
    vorbisPage.set(asciiBytes('vorbis'), 29)
    vorbisPage[28 + 11] = 2
    vorbisPage.set(u32le(44100), 28 + 12)
    vorbisPage.set(u32le(128000), 28 + 16)
    const vorbis = analyze(vorbisPage, { fileSize: vorbisPage.length })
    expect(vorbis.container.id).toBe('ogg-vorbis')
    expect(Object.fromEntries(vorbis.details.map(row => [row.label, row.value]))['标称比特率']).toBe('128 kbps')
  })

  it('reads MIDI headers', () => {
    const u16be = value => [(value >> 8) & 0xff, value & 0xff]
    const midi = pad([...asciiBytes('MThd'), ...u32be(6), ...u16be(0), ...u16be(1), ...u16be(96)])
    const result = analyze(midi, { fileSize: midi.length })
    const byLabel = Object.fromEntries(result.details.map(row => [row.label, row.value]))
    expect(result.container.id).toBe('midi')
    expect(byLabel['轨道数']).toBe('1')
    expect(byLabel['时基']).toBe('96 ticks/beat')
  })

  it('reads ID3v2.3 frames and APE version headers', () => {
    const title = 'Demo'
    const frame = [...asciiBytes('TIT2'), ...u32be(title.length + 1), 0x03, 0x00, 0x00, ...asciiBytes(title)]
    const size = frame.length
    const id3 = new Uint8Array([
      ...asciiBytes('ID3'),
      3,
      0,
      0,
      (size >> 21) & 0x7f,
      (size >> 14) & 0x7f,
      (size >> 7) & 0x7f,
      size & 0x7f,
      ...frame
    ])
    const result = analyze(pad(id3, id3.length + 8), { fileSize: 200 })
    expect(result.tags?.title).toBe('Demo')

    const apeHeader = pad([...asciiBytes('MAC '), ...u16le(3990)])
    const ape = analyze(apeHeader, { fileSize: apeHeader.length })
    expect(Object.fromEntries(ape.details.map(row => [row.label, row.value]))['APE 版本']).toBe('3.3.990')
  })
})

describe('ISO-BMFF edge cases', () => {
  it('handles version-1 mvhd durations and 64-bit box sizes', () => {
    const mvhdV1 = [
      ...box('mvhd', [1, 0, 0, 0], u64be(0), u64be(0), u32be(90000), u64be(180000))
    ]
    const body = [...ftypBox(), ...box('moov', mvhdV1)]
    const withLarge = new Uint8Array([...body, 0, 0, 0, 1, ...asciiBytes('mdat'), ...u64be(16)])
    const info = parseIsoBmff(withLarge)
    expect(info.durationSeconds).toBe(2)
  })

  it('ignores boxes whose size is zero or too small', () => {
    const zeroSized = new Uint8Array([0, 0, 0, 0, ...asciiBytes('free'), 1, 2, 3])
    expect(parseIsoBmff(zeroSized).tracks).toEqual([])
    expect(parseIsoBmff(new Uint8Array([0, 0, 0, 4, ...asciiBytes('free')])).moovFound).toBe(false)
  })

  it('stops cleanly on a truncated box', () => {
    const bytes = buildMp4({ videoEntry: videoSampleEntry('avc1', 640, 360, avcCBox()) })
    const cut = bytes.slice(0, 60)
    expect(() => parseIsoBmff(cut)).not.toThrow()
    expect(parseIsoBmff(cut).tracks).toEqual([])
  })

  it('reports profiles only when the configuration box is present', () => {
    const info = parseIsoBmff(buildMp4({ videoEntry: videoSampleEntry('dvh1', 3840, 2160) }))
    expect(info.tracks[0].codec).toBe('Dolby Vision (HEVC)')
    expect(info.tracks[0].profile).toBeNull()
  })

  it('maps the remaining sample-entry fourccs', () => {
    const pairs = [
      ['avc3', 'H.264/AVC'],
      ['av01', 'AV1'],
      ['vp09', 'VP9'],
      ['mp4v', 'MPEG-4 Visual'],
      ['ap4h', 'Apple ProRes'],
      ['vvc1', 'H.266/VVC'],
      ['jpeg', 'Motion JPEG']
    ]
    for (const [fourcc, codec] of pairs) {
      const info = parseIsoBmff(buildMp4({ videoEntry: videoSampleEntry(fourcc, 16, 16) }))
      expect(info.tracks[0].codec).toBe(codec)
    }

    const audios = [
      ['ac-3', 'AC-3'],
      ['ec-3', 'E-AC-3'],
      ['Opus', 'Opus'],
      ['fLaC', 'FLAC'],
      ['alac', 'ALAC'],
      ['mp3 ', 'MP3'],
      ['sowt', 'PCM'],
      ['samr', 'AMR-NB']
    ]
    for (const [fourcc, codec] of audios) {
      const info = parseIsoBmff(buildMp4({ audioEntry: audioSampleEntry(fourcc, 1, 8000) }))
      expect(info.tracks[0].codec).toBe(codec)
      expect(info.tracks[0].channels).toBe(1)
      expect(info.tracks[0].sampleRate).toBe(8000)
    }
  })

  it('skips subtitle tracks, unknown entries and fragmented/large MP4s', () => {
    const subtitleTrak = trakBox('text', [
      ...box('tx3g', [0, 0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0], [0, 0, 0, 0])
    ])
    const unknownTrak = trakBox('meta', [...box('abcd', [0, 0, 0, 0, 0, 0, 0, 1])])
    const info = parseIsoBmff(
      new Uint8Array([
        ...ftypBox(),
        ...box('moov', mvhdBox(), ...subtitleTrak, ...unknownTrak, ...box('mvex'), ...box('mdat', [0, 0, 0, 0])),
        ...box('moof', [0, 0, 0, 0])
      ])
    )
    expect(info.tracks).toEqual([])
    expect(info.fragmented).toBe(true)
  })

  it('flags MPEG-4 Visual video and DRM audio tracks', () => {
    const mp4v = analyze(buildMp4({ videoEntry: videoSampleEntry('mp4v', 320, 240) }), {})
    expect(mp4v.warnings.some(warning => warning.includes('MPEG-4 Visual'))).toBe(true)

    const enca = buildMp4({ audioEntry: videoSampleEntry('enca', 0, 0) })
    const info = parseIsoBmff(enca)
    expect(info.tracks[0]).toMatchObject({ encrypted: true, kind: 'audio', codec: 'DRM 加密' })
    const warned = analyze(enca, {})
    expect(warned.warnings.some(warning => warning.includes('DRM'))).toBe(true)
  })

  it('warns when moov is missing from the read prefix', () => {
    const bytes = new Uint8Array([...ftypBox(), ...box('mdat', new Array(2048).fill(0))])
    const result = analyze(bytes, { fileSize: 4 * 1024 * 1024 })
    expect(result.tracks).toEqual([])
    expect(result.warnings.some(warning => warning.includes('moov'))).toBe(true)
  })
})
