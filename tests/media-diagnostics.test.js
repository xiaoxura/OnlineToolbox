import { describe, expect, it } from 'vitest'
import { buildFfmpegCommand, describeCodecWarning, describePlaybackProblem } from '../src/tools/media/media-diagnostics.js'

const MP4 = { id: 'mp4', name: 'MP4/M4A', native: true }
const MKV = { id: 'mkv', name: 'Matroska (MKV)', native: false }

const h264 = { kind: 'video', fourcc: 'avc1', codec: 'H.264/AVC', supported: true }
const hevc = { kind: 'video', fourcc: 'hvc1', codec: 'H.265/HEVC', supported: false }
const aac = { kind: 'audio', fourcc: 'mp4a', codec: 'AAC', supported: true }
const ape = { kind: 'audio', fourcc: 'ape', codec: "Monkey's Audio (APE)", supported: false }

describe('buildFfmpegCommand', () => {
  it('transcodes to H.264 + AAC in a faststart MP4', () => {
    expect(buildFfmpegCommand({ fileName: 'movie.mkv', video: 'libx264', audio: 'aac' })).toBe(
      'ffmpeg -i "movie.mkv" -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "movie-h264.mp4"'
    )
  })

  it('keeps the audio stream when only the video needs re-encoding', () => {
    expect(buildFfmpegCommand({ fileName: 'clip.mp4', video: 'libx264', audio: 'copy' })).toBe(
      'ffmpeg -i "clip.mp4" -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p -c:a copy -movflags +faststart "clip-h264.mp4"'
    )
  })

  it('writes an MP3 when only audio is unsupported', () => {
    expect(buildFfmpegCommand({ fileName: 'lossless.ape', video: 'copy', audio: 'libmp3lame', outputExtension: 'mp3' })).toBe(
      'ffmpeg -i "lossless.ape" -c:v copy -c:a libmp3lame -b:a 320k "lossless-mp3.mp3"'
    )
  })

  it('names a pure remux accordingly', () => {
    expect(buildFfmpegCommand({ fileName: 'clip.mkv', video: 'copy', audio: 'copy' })).toBe(
      'ffmpeg -i "clip.mkv" -c:v copy -c:a copy -movflags +faststart "clip-remux.mp4"'
    )
  })

  it('escapes quotes and backslashes in the file name', () => {
    expect(buildFfmpegCommand({ fileName: 'my "odd" \\ file.mp4', video: 'libx264', audio: 'aac' })).toContain(
      '"my \\"odd\\" \\\\ file.mp4"'
    )
  })
})

describe('describePlaybackProblem', () => {
  it('blames the CSP, not the codec, when blob: media is blocked', () => {
    const problem = describePlaybackProblem({
      fileName: 'ok.mp4',
      errorCode: 4,
      container: MP4,
      tracks: [{ ...h264 }],
      cspBlocked: true
    })
    expect(problem.title).toContain('CSP')
    expect(problem.detail).toContain('media-src')
    expect(problem.detail).toContain('与文件编码无关')
    // Advising a transcode here would be actively wrong.
    expect(problem.command).toBeNull()
  })

  it('offers a lossless remux when only the container is the problem', () => {
    const problem = describePlaybackProblem({ fileName: 'x.mkv', errorCode: 4, container: MKV, tracks: [h264, aac] })
    expect(problem.title).toContain('MKV')
    expect(problem.detail).toContain('重新封装')
    expect(problem.detail).toContain('-c copy')
    expect(problem.command).toContain('-c:v copy')
    expect(problem.command).toContain('-c:a copy')
    expect(problem.command).toContain('"x-remux.mp4"')
  })

  it('re-encodes when the container change is not enough', () => {
    const problem = describePlaybackProblem({
      fileName: 'x.mkv',
      errorCode: 4,
      container: MKV,
      tracks: [hevc, { ...aac, codec: 'AC-3', fourcc: 'ac-3', supported: false }]
    })
    expect(problem.command).toContain('-c:v libx264')
    expect(problem.command).toContain('-c:a aac')
  })

  it('explains an HEVC MP4 as a codec problem, not a container problem', () => {
    const problem = describePlaybackProblem({ fileName: 'iphone.mp4', errorCode: 4, container: MP4, tracks: [hevc, aac] })
    expect(problem.title).toContain('H.265/HEVC')
    expect(problem.detail).toContain('容器本身是受支持的')
    expect(problem.detail).toContain('Chrome')
    // Audio is fine, so it should be copied, not re-encoded.
    expect(problem.command).toContain('-c:a copy')
  })

  it('re-encodes audio too when both streams are unsupported', () => {
    const problem = describePlaybackProblem({
      fileName: 'cam.mp4',
      errorCode: 4,
      container: MP4,
      tracks: [hevc, { ...aac, codec: 'AC-3', fourcc: 'ac-3', supported: false }]
    })
    expect(problem.command).toContain('-c:a aac')
  })

  it('suggests MP3 for lossless-only audio formats', () => {
    const problem = describePlaybackProblem({ fileName: 'album.ape', errorCode: 4, container: null, tracks: [ape] })
    expect(problem.title).toContain('音频编码')
    expect(problem.command).toContain('-c:a libmp3lame')
    expect(problem.command).toContain('.mp3"')
  })

  it('mentions 10-bit/4:2:2 sources on MEDIA_ERR_DECODE', () => {
    const problem = describePlaybackProblem({ fileName: 'a.mp4', errorCode: 3, container: MP4, tracks: [h264, aac] })
    expect(problem.title).toContain('MEDIA_ERR_DECODE')
    expect(problem.detail).toContain('10-bit')
    expect(problem.command).toContain('-pix_fmt yuv420p')
  })

  it('does not offer a transcode when the codecs already look supported', () => {
    const problem = describePlaybackProblem({ fileName: 'a.mp4', errorCode: 4, container: MP4, tracks: [h264, aac] })
    expect(problem.title).toContain('MEDIA_ERR_SRC_NOT_SUPPORTED')
    expect(problem.detail).toContain('CSP')
    expect(problem.command).toBeNull()
  })

  it('offers a transcode when nothing about the file could be identified', () => {
    const problem = describePlaybackProblem({ fileName: 'mystery.bin', errorCode: 4, container: null, tracks: [] })
    expect(problem.command).toContain('libx264')
  })

  it('suggests audio output when an audio tool fails on an unknown file', () => {
    const problem = describePlaybackProblem({ fileName: 'x.dat', errorCode: 4, mediaKind: 'audio' })
    expect(problem.command).toContain('libmp3lame')
    expect(problem.command).toContain('"x-mp3.mp3"')
    const containerFailure = describePlaybackProblem({
      fileName: 'x.ape',
      errorCode: 4,
      container: { id: 'ape', name: "Monkey's Audio (APE)", native: false },
      mediaKind: 'audio'
    })
    expect(containerFailure.command).toContain('libmp3lame')
    expect(containerFailure.command).not.toContain('libx264')
  })

  it('explains network read errors and DRM tracks', () => {
    expect(describePlaybackProblem({ errorCode: 2 }).title).toContain('MEDIA_ERR_NETWORK')
    const drm = describePlaybackProblem({
      fileName: 'drm.mp4',
      errorCode: 4,
      container: MP4,
      tracks: [{ ...h264, encrypted: true, supported: false }]
    })
    expect(drm.title).toContain('DRM')
    expect(drm.command).toBeNull()
  })
})

describe('describeCodecWarning', () => {
  it('warns ahead of playback for HEVC and unsupported audio', () => {
    expect(describeCodecWarning([hevc, aac])).toContain('H.265/HEVC')
    expect(describeCodecWarning([{ ...ape }])).toContain('音频编码')
  })

  it('stays quiet when the codecs are playable or unknown', () => {
    expect(describeCodecWarning([h264, aac])).toBeNull()
    expect(describeCodecWarning([ape])).not.toBeNull()
    expect(describeCodecWarning([{ ...aac, supported: null }])).toBeNull()
    expect(describeCodecWarning([])).toBeNull()
  })
})
