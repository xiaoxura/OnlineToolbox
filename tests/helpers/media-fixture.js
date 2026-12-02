// Synthetic media fixtures for unit tests.
//
// The MP4 builder writes real ISO-BMFF box trees (ftyp + moov(trak(hdlr,stsd))
// + mdat) so the parser can be exercised the way an encoder would lay a file
// out — including HEVC tracks, DRM sample entries and a moov-less prefix.

const u16be = value => [(value >> 8) & 0xff, value & 0xff]
const u32be = value => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
const ascii = text => Array.from(text, char => char.charCodeAt(0))

const toNumbers = part => (typeof part === 'number' ? part : Array.from(part))

export const box = (type, ...payloads) => {
  const body = payloads.flat(Infinity).flatMap(toNumbers)
  return [...u32be(8 + body.length), ...ascii(type), ...body]
}

export const ftypBox = (brand = 'isom', compatibles = ['isom', 'iso2', 'avc1', 'mp41']) => [
  ...box('ftyp', ascii(brand), u32be(512), ...compatibles.map(ascii))
]

export const mvhdBox = (timescale = 1000, duration = 3000) => [
  ...box('mvhd', [0, 0, 0, 0], u32be(0), u32be(0), u32be(timescale), u32be(duration))
]

export const hdlrBox = handler => [...box('hdlr', [0, 0, 0, 0], [0, 0, 0, 0], ascii(handler), new Array(13).fill(0))]

export const stsdBox = (...entries) => [...box('stsd', [0, 0, 0, 0], u32be(entries.length), ...entries)]

export const videoSampleEntry = (fourcc, width, height, ...children) => [
  ...box(
    fourcc,
    [0, 0, 0, 0, 0, 0, 0, 1], // reserved[6] + data_reference_index
    new Array(16).fill(0),
    u16be(width),
    u16be(height),
    u32be(0x00480000),
    u32be(0x00480000),
    u32be(0),
    u16be(1),
    new Array(32).fill(0), // compressorname
    u16be(0x18),
    u16be(0),
    ...children
  )
]

export const audioSampleEntry = (fourcc, channels, sampleRate) => [
  ...box(
    fourcc,
    [0, 0, 0, 0, 0, 0, 0, 1],
    u16be(0),
    u16be(0),
    u32be(0),
    u16be(channels),
    u16be(16),
    u16be(0),
    u16be(0),
    u32be(sampleRate * 65536)
  )
]

export const avcCBox = (profileIdc = 100, level = 40) => [...box('avcC', [1, profileIdc, 0, level])]
export const hvcCBox = (profileIdc = 2, level = 93) => [
  ...box('hvcC', [1, profileIdc, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, level])
]

export const trakBox = (handler, ...entries) => [
  ...box('trak', box('mdia', hdlrBox(handler), box('minf', box('stbl', stsdBox(...entries)))))
]

// A complete, playable-looking MP4. Pass `videoEntry`/`audioEntry` built with
// the helpers above; omit one to get an audio-only/video-only file.
export const buildMp4 = ({ videoEntry = null, audioEntry = null } = {}) => {
  const tracks = []
  if (videoEntry) tracks.push(...trakBox('vide', videoEntry))
  if (audioEntry) tracks.push(...trakBox('soun', audioEntry))
  return new Uint8Array([...ftypBox(), ...box('moov', mvhdBox(), ...tracks, box('mdat', [0, 0, 0, 0]))])
}

export const mp3Bytes = () => new Uint8Array([...ascii('ID3'), 3, 0, 0, 0, 0, 0, 0, ...new Array(32).fill(0)])
