import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountTool } from './helpers/tool-harness.js'
import { avcCBox, audioSampleEntry, buildMp4, hvcCBox, mp3Bytes, videoSampleEntry } from './helpers/media-fixture.js'

const settle = (ms = 80) => new Promise(resolve => setTimeout(resolve, ms))

const hevcMp4 = () =>
  buildMp4({
    videoEntry: videoSampleEntry('hvc1', 1920, 1080, hvcCBox(2, 93)),
    audioEntry: audioSampleEntry('mp4a', 2, 48000)
  })

const h264Mp4 = () =>
  buildMp4({
    videoEntry: videoSampleEntry('avc1', 1280, 720, avcCBox(100, 31)),
    audioEntry: audioSampleEntry('mp4a', 2, 44100)
  })

const pickFile = (container, bytes, name, type = 'video/mp4') => {
  const input = container.querySelector('input[type=file]')
  Object.defineProperty(input, 'files', {
    value: [new File([bytes], name, { type })],
    configurable: true
  })
  input.dispatchEvent(new Event('change'))
  return input
}

const fireMediaError = async (container, code = 4, message = 'DEMUXER_ERROR_NO_SUPPORTED_STREAMS') => {
  const media = container.querySelector('video, audio')
  Object.defineProperty(media, 'error', { value: { code, message }, configurable: true })
  media.dispatchEvent(new Event('error'))
  await settle(120)
}

beforeEach(() => {
  // jsdom does not implement media playback; stub the transport only.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  // Behave like Chrome: H.264/AAC are supported, HEVC is not.
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(mime =>
    /hvc1|dvh1/.test(mime) ? '' : 'probably'
  )
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('video player', () => {
  it('keeps the file input mounted and summarises the picked MP4', async () => {
    const container = await mountTool('video-player')

    // Regression: the hidden input used to be created but never inserted, so
    // Safari/iOS could not open the picker and automation could not find it.
    expect(container.querySelector('input[type=file]')).not.toBeNull()

    pickFile(container, h264Mp4(), 'holiday.mp4')
    await settle()

    const meta = container.querySelector('.media-meta-line').textContent
    expect(meta).toContain('MP4/M4A')
    expect(meta).toContain('H.264/AVC')
    expect(meta).toContain('1280×720')
    expect(meta).toContain('时长 0:03')

    expect(container.querySelectorAll('.media-playlist-item')).toHaveLength(1)
    expect(container.querySelector('.media-now-playing').textContent).toContain('holiday.mp4')
    expect(container.querySelector('video').getAttribute('src')).toMatch(/^blob:/)
    expect(container.querySelector('.media-problem').hidden).toBe(true)
  })

  it('warns before playback and diagnoses an HEVC file without blaming the container', async () => {
    const container = await mountTool('video-player')
    pickFile(container, hevcMp4(), 'iphone.mp4')
    await settle()

    expect(container.querySelector('.media-meta-line').textContent).toContain('H.265/HEVC')
    expect(container.querySelector('.media-meta-line').textContent).toContain('Safari')

    await fireMediaError(container)
    const problem = container.querySelector('.media-problem')
    expect(problem.hidden).toBe(false)
    expect(problem.querySelector('.media-problem-title').textContent).toContain('H.265/HEVC')
    expect(problem.querySelector('.media-problem-detail').textContent).toContain('容器本身是受支持的')
    const command = problem.querySelector('.media-command-text').textContent
    expect(command).toContain('-c:v libx264')
    expect(command).toContain('-c:a copy')
  })

  it('copies the suggested ffmpeg command', async () => {
    const container = await mountTool('video-player')
    pickFile(container, hevcMp4(), 'clip.mp4')
    await settle()
    await fireMediaError(container)

    container.querySelector('.media-command-copy').click()
    await settle(10)
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('ffmpeg -i "clip.mp4"')
    )
  })

  it('reports a CSP block instead of a codec problem', async () => {
    const container = await mountTool('video-player')
    pickFile(container, h264Mp4(), 'ok.mp4')
    await settle()

    const violation = new Event('securitypolicyviolation')
    Object.defineProperty(violation, 'effectiveDirective', { value: 'media-src' })
    Object.defineProperty(violation, 'blockedURI', { value: 'blob:http://localhost/123' })
    document.dispatchEvent(violation)

    await fireMediaError(container)
    const title = container.querySelector('.media-problem-title').textContent
    expect(title).toContain('CSP')
    expect(container.querySelector('.media-command-text')).toBeNull()
  })

  it('switches files with the previous/next buttons and applies playback speed', async () => {
    const container = await mountTool('video-player')
    pickFile(container, h264Mp4(), 'a.mp4')
    await settle()
    pickFile(container, hevcMp4(), 'b.mp4')
    await settle()

    const buttons = [...container.querySelectorAll('.media-controls button')]
    const next = buttons.find(button => button.textContent.includes('下一个'))
    const previous = buttons.find(button => button.textContent.includes('上一个'))
    expect(next.disabled).toBe(false)

    // Adding a file never steals the current selection: a.mp4 keeps playing
    // until the user presses next.
    expect(container.querySelector('.media-now-playing').textContent).toContain('a.mp4')
    next.click()
    await settle()
    expect(container.querySelector('.media-now-playing').textContent).toContain('b.mp4')
    previous.click()
    await settle()
    expect(container.querySelector('.media-now-playing').textContent).toContain('a.mp4')

    const speed = container.querySelector('.media-speed')
    speed.value = '2'
    speed.dispatchEvent(new Event('change'))
    expect(container.querySelector('video').playbackRate).toBe(2)
  })

  it('revokes object URLs when the tool is unmounted', async () => {
    const { default: tool } = await import('../src/tools/media/video-player.js')
    const container = document.createElement('main')
    document.body.replaceChildren(container)
    const dispose = tool.render(container)
    pickFile(container, h264Mp4(), 'x.mp4')
    await settle()

    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    dispose()
    expect(revoke).toHaveBeenCalledWith(expect.stringMatching(/^blob:/))
    revoke.mockRestore()
  })
})

describe('audio player', () => {
  it('lists picked audio files with a container chip', async () => {
    const container = await mountTool('audio-player')
    expect(container.querySelector('input[type=file]')).not.toBeNull()
    pickFile(container, mp3Bytes(), 'song.mp3', 'audio/mpeg')
    await settle()

    expect(container.querySelector('.media-playlist-item .media-chip').textContent).toBe('MP3')
    expect(container.querySelector('audio').getAttribute('src')).toMatch(/^blob:/)
  })

  it('toggles loop mode and visualizer without throwing', async () => {
    const container = await mountTool('audio-player')
    pickFile(container, mp3Bytes(), 'song.mp3', 'audio/mpeg')
    await settle()

    const loop = [...container.querySelectorAll('button')].find(button => button.textContent.includes('循环'))
    loop.click()
    expect(container.querySelector('audio').loop).toBe(true)
    expect(loop.textContent).toContain('单曲循环')

    const visualizer = [...container.querySelectorAll('button')].find(button => button.textContent.includes('可视化'))
    visualizer.click()
    expect(visualizer.textContent).toContain('开')
    visualizer.click()
    expect(visualizer.textContent).toContain('关')
  })

  it('diagnoses a failed audio file with an audio-appropriate command', async () => {
    const container = await mountTool('audio-player')
    pickFile(container, mp3Bytes(), 'strange.bin', 'audio/mpeg')
    await settle()

    await fireMediaError(container)
    const problem = container.querySelector('.media-problem')
    expect(problem.hidden).toBe(false)
    expect(problem.querySelector('.media-problem-title').textContent).toContain('MEDIA_ERR_SRC_NOT_SUPPORTED')
    expect(problem.querySelector('.media-command-text').textContent).toContain('libmp3lame')
  })
})
