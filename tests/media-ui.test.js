import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  annotateTracks,
  createFormatChip,
  createMediaDropArea,
  formatMediaSize,
  formatTrackSummary,
  probeCodecSupport,
  readPrefix,
  revokeUrls
} from '../src/tools/media/media-ui.js'

const makeFile = (bytes, name = 'clip.mp4', type = 'video/mp4') =>
  new File([Uint8Array.from(bytes)], name, { type })

describe('formatMediaSize', () => {
  it('scales through B/KB/MB', () => {
    expect(formatMediaSize(12)).toBe('12 B')
    expect(formatMediaSize(1536)).toBe('1.5 KB')
    expect(formatMediaSize(5 * 1024 * 1024)).toBe('5.00 MB')
  })
})

describe('createFormatChip', () => {
  it('marks unknown, playable and risky containers differently', () => {
    const unknown = createFormatChip(null)
    expect(unknown.textContent).toBe('未知格式')
    expect(unknown.className).toContain('media-chip-unknown')

    const ok = createFormatChip({ name: 'MP4/M4A', native: true })
    expect(ok.textContent).toBe('MP4/M4A')
    expect(ok.className).toContain('media-chip-ok')

    const risky = createFormatChip({ name: 'Matroska (MKV)', native: false })
    expect(risky.textContent).toBe('Matroska (MKV)（可能无法播放）')
    expect(risky.className).toContain('media-chip-warn')
  })
})

describe('createMediaDropArea', () => {
  let wrap
  let area
  let fileInput

  beforeEach(() => {
    const onFiles = vi.fn()
    const created = createMediaDropArea({
      icon: '<svg aria-hidden="true"></svg>',
      title: '选择视频文件',
      text: '仅本地读取',
      accept: '.mp4,video/*',
      multiple: true,
      onFiles
    })
    wrap = created.wrap
    area = created.area
    fileInput = created.fileInput
    wrap.dataset.onFiles = '1'
    wrap.onFilesSpy = onFiles
    document.body.append(wrap)
  })

  afterEach(() => {
    wrap.remove()
  })

  it('keeps the file input mounted in the document', () => {
    // Regression: Safari/iOS ignores .click() on detached inputs.
    expect(document.body.contains(fileInput)).toBe(true)
    expect(wrap.contains(fileInput)).toBe(true)
    expect(fileInput.getAttribute('accept')).toBe('.mp4,video/*')
    expect(fileInput.multiple).toBe(true)
  })

  it('opens the picker from the button and reports chosen files', () => {
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {})
    area.click()
    expect(clickSpy).toHaveBeenCalledTimes(1)

    const file = makeFile([1, 2, 3])
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })
    fileInput.dispatchEvent(new Event('change'))
    expect(wrap.onFilesSpy).toHaveBeenCalledWith([file])
    // The input is cleared so re-picking the same file fires change again.
    expect(fileInput.value).toBe('')
  })

  it('accepts drag and drop and highlights the drop zone', () => {
    const file = makeFile([9])
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    area.dispatchEvent(dragover)
    expect(dragover.defaultPrevented).toBe(true)
    expect(area.classList.contains('dragover')).toBe(true)

    area.dispatchEvent(new Event('dragleave'))
    expect(area.classList.contains('dragover')).toBe(false)

    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } })
    area.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
    expect(wrap.onFilesSpy).toHaveBeenCalledWith([file])
  })

  it('ignores empty drops and keeps one file when not multiple', () => {
    const empty = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(empty, 'dataTransfer', { value: { files: [] } })
    area.dispatchEvent(empty)
    expect(wrap.onFilesSpy).not.toHaveBeenCalled()

    const single = createMediaDropArea({
      icon: '',
      title: '单文件',
      text: '',
      accept: '.mp3',
      onFiles: files => single.received = files
    })
    expect(single.fileInput.multiple).toBe(false)
    const files = [makeFile([1]), makeFile([2])]
    const change = new Event('change')
    Object.defineProperty(single.fileInput, 'files', { value: files, configurable: true })
    single.fileInput.dispatchEvent(change)
    expect(single.received).toHaveLength(1)
  })
})

describe('readPrefix / revokeUrls', () => {
  it('reads only the requested prefix', async () => {
    const bytes = await readPrefix(makeFile([1, 2, 3, 4, 5, 6]), 4)
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4])
  })

  it('revokes every object URL it is given', () => {
    const spy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    revokeUrls(['blob:a', 'blob:b'])
    expect(spy.mock.calls.map(call => call[0])).toEqual(['blob:a', 'blob:b'])
    spy.mockRestore()
  })
})

describe('probeCodecSupport', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('maps a sample-entry fourcc to a canPlayType answer', () => {
    const spy = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably')
    expect(probeCodecSupport('avc1')).toBe(true)
    expect(spy).toHaveBeenCalledWith('video/mp4; codecs="avc1.42E01E"')
  })

  it('returns false when the browser knows the codec cannot be played', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('')
    expect(probeCodecSupport('hvc1')).toBe(false)
  })

  it('falls back to MediaSource.isTypeSupported', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('')
    const original = globalThis.MediaSource
    globalThis.MediaSource = { isTypeSupported: mime => mime.includes('av01') }
    try {
      expect(probeCodecSupport('av01')).toBe(true)
    } finally {
      if (original === undefined) delete globalThis.MediaSource
      else globalThis.MediaSource = original
    }
  })

  it('reports null for unknown fourccs and for browsers that throw', () => {
    expect(probeCodecSupport('zzzz')).toBeNull()
    expect(probeCodecSupport(null)).toBeNull()
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(() => {
      throw new Error('boom')
    })
    expect(probeCodecSupport('samr')).toBeNull()
  })
})

describe('annotateTracks / formatTrackSummary', () => {
  it('adds support flags without overwriting known answers', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably')
    const tracks = annotateTracks([
      { kind: 'video', fourcc: 'avc1', codec: 'H.264/AVC' },
      { kind: 'audio', fourcc: 'mp4a', codec: 'AAC', supported: false }
    ])
    expect(tracks[0].supported).toBe(true)
    expect(tracks[1].supported).toBe(false)
  })

  it('summarises video and audio tracks for the meta line', () => {
    expect(
      formatTrackSummary([
        { kind: 'video', codec: 'H.264/AVC', profile: 'High@4.0', width: 1920, height: 1080 },
        { kind: 'audio', codec: 'AAC', channels: 2 }
      ])
    ).toBe('H.264/AVC（High@4.0） 1920×1080 · AAC 2 声道')

    expect(formatTrackSummary([{ kind: 'video', codec: 'VP9' }])).toBe('VP9')
    expect(formatTrackSummary([])).toBe('')
  })
})
