import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setValue, clickText, findButton, errorText, flush } from './helpers/tool-harness.js'
import { applyTwoColumnLayout, enhanceFormAccessibility } from '../src/utils/dom.js'

import subtitleTools, {
  detectSubtitleFormat,
  parseSrt,
  parseVtt,
  parseLrc,
  parseSubtitles,
  shiftSubtitles,
  formatSrt,
  formatVtt,
  formatLrc,
  extractPlainText
} from '../src/tools/media/subtitle-tools.js'

import audioTrimmer, {
  encodeWav,
  sliceAudioChannels,
  computeWaveformPeaks,
  formatDuration
} from '../src/tools/media/audio-trimmer.js'

import bitwiseCalculator, {
  maskForWidth,
  toSigned,
  toUnsigned,
  computeBitwise,
  formatBitsGrouped,
  parseIntegerInput
} from '../src/tools/math/bitwise-calculator.js'

import codeSnapshot, {
  tokenizeCodeLine,
  SNAPSHOT_THEMES,
  measureSnapshotCanvas
} from '../src/tools/generator/code-snapshot.js'

function mount(tool) {
  const container = document.createElement('main')
  document.body.replaceChildren(container)
  const cleanup = tool.render(container)
  return { container, cleanup }
}

function assertSmokeInvariants(container, label) {
  enhanceFormAccessibility(container)
  for (const control of container.querySelectorAll('input, textarea, select')) {
    const hasName = control.labels?.length || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby')
    expect(Boolean(hasName), `${label}: unnamed ${control.tagName}`).toBe(true)
  }
  expect(container.querySelector('select.input'), `${label}: select.input`).toBeNull()
  expect(container.querySelector('button[class="btn"]'), `${label}: bare btn`).toBeNull()
  for (const choice of container.querySelectorAll('input[type="checkbox"], input[type="radio"]')) {
    expect(choice.closest('label'), `${label}: choice outside label`).not.toBeNull()
  }
  for (const table of container.querySelectorAll('table.result-table')) {
    expect(table.parentElement?.classList.contains('table-scroll'), `${label}: table not scrollable`).toBe(true)
  }
  for (const group of container.querySelectorAll('[role="radiogroup"]')) {
    expect(group.querySelectorAll('[role="radio"][aria-checked="true"]'), `${label}: segmented state`).toHaveLength(1)
  }
}

beforeEach(() => {
  document.body.replaceChildren()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------
// 1. 字幕转换与时间轴偏移 (subtitle-tools.js)
// ---------------------------------------------------------------------------

describe('subtitle-tools', () => {
  const sampleSrt = `1
00:00:01,250 --> 00:00:04,500
你好世界
Hello World

2
00:00:05,000 --> 00:00:08,100
第二句字幕
Second line`

  const sampleVtt = `WEBVTT

NOTE comment block

00:01.500 --> 00:04.250 align:start
第一行
Line One

00:00:05.000 --> 00:00:09.000
第二行`

  const sampleLrc = `[ti:Test Song]
[ar:Local Artist]
[00:01.20]第一句歌词
[00:01.20]First lyric line
[00:05.50][00:12.00]副歌部分`

  it('detects SRT, WebVTT and LRC formats reliably', () => {
    expect(detectSubtitleFormat(sampleSrt)).toBe('srt')
    expect(detectSubtitleFormat(sampleVtt)).toBe('vtt')
    expect(detectSubtitleFormat('00:01.000 --> 00:03.000\nHi')).toBe('vtt')
    expect(detectSubtitleFormat(sampleLrc)).toBe('lrc')
    expect(detectSubtitleFormat('')).toBe('srt')
    expect(detectSubtitleFormat('invalid --> text')).toBe('srt')
  })

  it('parses SRT, VTT and LRC via individual and auto-detect parsers', () => {
    const srtCues = parseSrt('\uFEFF' + sampleSrt.replace(/\n/g, '\r\n'))
    expect(srtCues).toHaveLength(2)
    expect(srtCues[0]).toEqual({
      index: 1,
      startMs: 1250,
      endMs: 4500,
      text: '你好世界\nHello World'
    })

    const vttCues = parseVtt(sampleVtt)
    expect(vttCues).toHaveLength(2)
    expect(vttCues[0].startMs).toBe(1500)
    expect(vttCues[0].endMs).toBe(4250)
    expect(vttCues[1].startMs).toBe(5000)

    const lrcCues = parseLrc(sampleLrc)
    expect(lrcCues).toHaveLength(3)
    expect(lrcCues[0]).toEqual({
      index: 1,
      startMs: 1200,
      endMs: 5500,
      text: '第一句歌词\nFirst lyric line'
    })
    expect(lrcCues[1].startMs).toBe(5500)
    expect(lrcCues[1].endMs).toBe(12000)
    expect(lrcCues[2].startMs).toBe(12000)
    expect(lrcCues[2].endMs).toBe(15000)

    expect(parseSubtitles(sampleSrt)).toHaveLength(2)
    expect(parseSubtitles(sampleVtt)).toHaveLength(2)
    expect(parseSubtitles(sampleLrc)).toHaveLength(3)
  })

  it('shifts subtitle timestamps and clamps negative values to >= 0', () => {
    const cues = parseSrt(sampleSrt)
    const forward = shiftSubtitles(cues, 1500)
    expect(forward[0].startMs).toBe(2750)
    expect(forward[0].endMs).toBe(6000)

    const backward = shiftSubtitles(cues, -3000)
    expect(backward[0].startMs).toBe(0)
    expect(backward[0].endMs).toBe(1500)
    expect(backward[1].startMs).toBe(2000)
  })

  it('formats SRT, WebVTT, LRC and extracts bilingual plain text lines', () => {
    const cues = parseSrt(sampleSrt)
    const srtOut = formatSrt(cues)
    expect(srtOut).toContain('00:00:01,250 --> 00:00:04,500')
    expect(srtOut).toContain('你好世界\nHello World')

    const vttOut = formatVtt(cues)
    expect(vttOut.startsWith('WEBVTT\n\n')).toBe(true)
    expect(vttOut).toContain('00:00:01.250 --> 00:00:04.500')
    expect(formatVtt([])).toBe('WEBVTT\n')

    const lrcOut = formatLrc(cues)
    expect(lrcOut).toContain('[00:01.25]你好世界')
    expect(lrcOut).toContain('[00:01.25]Hello World')
    expect(formatLrc([{ index: 1, startMs: 0, endMs: 1000, text: '' }])).toBe('[00:00.00]')

    expect(extractPlainText(cues, { lineIndex: 'all' })).toBe('你好世界\nHello World\n第二句字幕\nSecond line')
    expect(extractPlainText(cues, { lineIndex: 1 })).toBe('你好世界\n第二句字幕')
    expect(extractPlainText(cues, { lineIndex: 2 })).toBe('Hello World\nSecond line')
  })

  it('renders cleanly with applyTwoColumnLayout, handles sample, shifts, formats, file import and download', async () => {
    const { container } = mount(subtitleTools)
    expect(applyTwoColumnLayout(container, { toolId: 'subtitle-tools' })).toBe(true)
    assertSmokeInvariants(container, 'subtitle-tools')

    const inputTA = container.querySelector('textarea:not([readonly])')
    const outputTA = container.querySelector('textarea[readonly]')

    // Download when empty should not throw
    clickText(container, '下载 .vtt')

    // Load bilingual sample
    clickText(container, '示例数据')
    expect(outputTA.value).toContain('WEBVTT')
    expect(outputTA.value).toContain('00:00:01.200 --> 00:00:04.600')

    // Shift +1000ms and -500ms => +500ms net
    clickText(container, '+1000ms')
    clickText(container, '-500ms')
    expect(outputTA.value).toContain('00:00:01.700 --> 00:00:05.100')

    // Switch bilingual filter to line 2 only
    clickText(container, '仅第 2 行')
    expect(outputTA.value).toContain('Welcome to the Local Online Toolbox')
    expect(outputTA.value).not.toContain('欢迎来到本地在线工具箱')

    // Switch output formats: SRT, LRC, Plain Text
    clickText(container, 'SRT')
    expect(outputTA.value).toContain('00:00:01,700 --> 00:00:05,100')
    expect(findButton(container, '下载 .srt')).not.toBeUndefined()

    clickText(container, 'LRC 歌词')
    expect(outputTA.value).toContain('[00:01.70]Welcome to the Local Online Toolbox')
    expect(findButton(container, '下载 .lrc')).not.toBeUndefined()

    clickText(container, '纯文本')
    expect(outputTA.value).not.toContain('-->')
    expect(findButton(container, '下载 .txt')).not.toBeUndefined()
    clickText(container, '下载 .txt')

    // Invalid input shows error
    setValue(inputTA, 'just plain random text without timestamps')
    expect(errorText(container)).toContain('未能识别有效的字幕时间轴')

    // File import (success and failure)
    const fileInput = container.querySelector('input[type="file"]')
    const fakeFile = new File([sampleLrc], 'lyrics.lrc', { type: 'text/plain' })
    fakeFile.text = vi.fn().mockResolvedValue(sampleLrc)
    Object.defineProperty(fileInput, 'files', { value: [fakeFile], configurable: true })
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(inputTA.value).toContain('[00:01.20]')

    const badFile = new File(['bad'], 'broken.srt', { type: 'text/plain' })
    badFile.text = vi.fn().mockRejectedValue(new Error('read error'))
    Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true })
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(errorText(container)).toContain('读取字幕文件失败')

    // Clear resets input and output
    clickText(container, '清空')
    expect(inputTA.value).toBe('')
    expect(outputTA.value).toBe('')
  })
})

// ---------------------------------------------------------------------------
// 2. 本地音频波形裁剪 (audio-trimmer.js)
// ---------------------------------------------------------------------------

describe('audio-trimmer', () => {
  it('formats durations cleanly including edge cases', () => {
    expect(formatDuration(0)).toBe('00:00.00')
    expect(formatDuration(-5)).toBe('00:00.00')
    expect(formatDuration(NaN)).toBe('00:00.00')
    expect(formatDuration(3.5)).toBe('00:03.50')
    expect(formatDuration(65.25)).toBe('01:05.25')
  })

  it('computes normalized [0..1] waveform peaks', () => {
    const samples = new Float32Array([0, 0.25, -0.25, 0, 0.5, -1.0, 0.2, 0])
    const peaks = computeWaveformPeaks(samples, 2)
    expect(peaks).toHaveLength(2)
    expect(peaks[0]).toBeCloseTo(0.25, 5)
    expect(peaks[1]).toBeCloseTo(1.0, 5)

    // Silent buffer returns all zeros
    expect(computeWaveformPeaks(new Float32Array(16), 4)).toEqual([0, 0, 0, 0])
    expect(computeWaveformPeaks(new Float32Array(0), 3)).toEqual([0, 0, 0])
    expect(computeWaveformPeaks(samples, 0)).toEqual([])
  })

  it('slices audio channels accurately and applies linear fade-in and fade-out', () => {
    const sr = 100
    const ch0 = new Float32Array(200).fill(1.0)
    const ch1 = new Float32Array(200).fill(-0.5)

    const trimmed = sliceAudioChannels([ch0, ch1], sr, 0.5, 1.5, { fadeInSec: 0.1, fadeOutSec: 0.1 })
    expect(trimmed).toHaveLength(2)
    expect(trimmed[0].length).toBe(100)
    expect(trimmed[0][0]).toBeCloseTo(0, 5)
    expect(trimmed[0][5]).toBeCloseTo(0.5, 5)
    expect(trimmed[0][50]).toBeCloseTo(1.0, 5)
    expect(trimmed[0][99]).toBeCloseTo(0, 5)
    expect(trimmed[1][50]).toBeCloseTo(-0.5, 5)

    // Invalid inputs
    expect(sliceAudioChannels([], sr, 0, 1)).toEqual([])
    expect(sliceAudioChannels([ch0], 0, 0, 1)).toEqual([])
  })

  it('encodes valid 16-bit PCM RIFF/WAVE bytes with exact header and samples', () => {
    const left = new Float32Array([0, 0.5, -1.0, 1.0])
    const right = new Float32Array([0, -0.5, 1.0, -1.0])
    const wav = encodeWav([left, right], 44100)
    expect(wav).toBeInstanceOf(Uint8Array)
    expect(wav.byteLength).toBe(44 + 4 * 2 * 2)

    const view = new DataView(wav.buffer)
    const ascii = (start, len) => String.fromCharCode(...wav.slice(start, start + len))
    expect(ascii(0, 4)).toBe('RIFF')
    expect(view.getUint32(4, true)).toBe(36 + 16)
    expect(ascii(8, 4)).toBe('WAVE')
    expect(ascii(12, 4)).toBe('fmt ')
    expect(view.getUint16(20, true)).toBe(1) // PCM
    expect(view.getUint16(22, true)).toBe(2) // stereo
    expect(view.getUint32(24, true)).toBe(44100)
    expect(view.getUint16(34, true)).toBe(16) // 16-bit
    expect(ascii(36, 4)).toBe('data')
    expect(view.getUint32(40, true)).toBe(16)

    // First frame (0, 0), third frame (-1.0, 1.0)
    expect(view.getInt16(44, true)).toBe(0)
    expect(view.getInt16(44 + 8, true)).toBe(-32768)
    expect(view.getInt16(44 + 10, true)).toBe(32767)

    // Also supports single Float32Array input
    const monoWav = encodeWav(new Float32Array([0, 0.25]), 16000)
    expect(monoWav.byteLength).toBe(44 + 4)

    expect(() => encodeWav([], 44100)).toThrow()
  })

  it('renders UI, generates sample audio, trims, previews, exports WAV and cleans up URLs', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL')
    const { container, cleanup } = mount(audioTrimmer)
    assertSmokeInvariants(container, 'audio-trimmer')

    expect(container.classList.contains('tool-wide')).toBe(true)
    expect(container.querySelector('.privacy-notice').textContent).toContain('不会上传到任何服务器')

    // Click sample audio button
    clickText(container, '示例音频')
    const startInput = container.querySelector('input[aria-label="起点时间（秒）"]')
    const endInput = container.querySelector('input[aria-label="终点时间（秒）"]')
    const fadeIn = container.querySelector('input[aria-label="淡入时长（秒）"]')
    const fadeOut = container.querySelector('input[aria-label="淡出时长（秒）"]')
    expect(startInput.disabled).toBe(false)
    expect(Number(endInput.value)).toBeCloseTo(3.0, 1)

    // Adjust trim via both number inputs and range sliders
    const startRange = container.querySelector('input[aria-label="起点滑块（秒）"]')
    const endRange = container.querySelector('input[aria-label="终点滑块（秒）"]')
    setValue(startRange, '0.25')
    setValue(endRange, '2.50')
    setValue(startInput, '0.40')
    setValue(endInput, '2.20')
    setValue(fadeIn, '0.2')
    setValue(fadeOut, '0.2')

    // Waveform pointer drag adjusts start and end edges
    const canvas = container.querySelector('canvas')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 300, top: 0, height: 180 })
    const makePointer = (type, clientX) => {
      const ev = new Event(type, { bubbles: true })
      ev.clientX = clientX
      return ev
    }
    canvas.dispatchEvent(makePointer('pointerdown', 60))
    window.dispatchEvent(makePointer('pointermove', 75))
    window.dispatchEvent(makePointer('pointerup', 75))
    canvas.dispatchEvent(makePointer('pointerdown', 270))
    window.dispatchEvent(makePointer('pointermove', 240))
    window.dispatchEvent(makePointer('pointerup', 240))

    // Preview selection sets <audio> src
    clickText(container, '试听选区')
    const audioEl = container.querySelector('audio')
    expect(audioEl.getAttribute('src')).toBeTruthy()

    // Export lossless WAV
    clickText(container, '导出无损 WAV')

    // Reset selection
    clickText(container, '重置选区')
    expect(Number(startInput.value)).toBe(0)
    expect(Number(endInput.value)).toBeCloseTo(3.0, 1)

    // File upload when AudioContext is unavailable shows friendly error
    const fileInput = container.querySelector('input[type="file"]')
    const fakeAudio = new File([new Uint8Array([1, 2, 3, 4])], 'clip.wav', { type: 'audio/wav' })
    Object.defineProperty(fileInput, 'files', { value: [fakeAudio], configurable: true })
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(errorText(container)).toContain('不支持 Web Audio 解码')

    // File upload when AudioContext decode fails shows error
    const mockClose = vi.fn().mockResolvedValue(undefined)
    const mockDecode = vi
      .fn()
      .mockRejectedValueOnce(new Error('bad codec'))
      .mockResolvedValueOnce({
        sampleRate: 22050,
        duration: 1.0,
        numberOfChannels: 1,
        getChannelData: () => new Float32Array(22050).fill(0.3)
      })
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function AudioContextMock() {
        this.decodeAudioData = mockDecode
        this.close = mockClose
      })
    )
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(errorText(container)).toContain('音频解码失败')

    // Successful file upload decodes and updates duration
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(mockDecode).toHaveBeenCalledTimes(2)
    expect(Number(endInput.value)).toBeCloseTo(1.0, 1)

    // Cleanup revokes URLs and closes AudioContext
    cleanup()
    expect(revokeSpy).toHaveBeenCalled()
    expect(mockClose).toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// 3. 位运算可视化计算器 (bitwise-calculator.js)
// ---------------------------------------------------------------------------

describe('bitwise-calculator', () => {
  it('computes exact masks, signed and unsigned conversions across 8/16/32/64 bits', () => {
    expect(maskForWidth(8)).toBe(0xffn)
    expect(maskForWidth(16)).toBe(0xffffn)
    expect(maskForWidth(32)).toBe(0xffffffffn)
    expect(maskForWidth(64)).toBe(0xffffffffffffffffn)

    expect(toUnsigned(-1n, 8)).toBe(255n)
    expect(toSigned(255n, 8)).toBe(-1n)
    expect(toSigned(128n, 8)).toBe(-128n)
    expect(toSigned(127n, 8)).toBe(127n)
    expect(toSigned(0xffffffffffffffffn, 64)).toBe(-1n)
    expect(toUnsigned(-1n, 64)).toBe(0xffffffffffffffffn)

    expect(() => maskForWidth(0)).toThrow()
  })

  it('computes all 7 bitwise operations accurately with BigInt', () => {
    expect(computeBitwise(0b1100n, 0b1010n, 'AND', 8)).toBe(0b1000n)
    expect(computeBitwise(0b1100n, 0b1010n, 'OR', 8)).toBe(0b1110n)
    expect(computeBitwise(0b1100n, 0b1010n, 'XOR', 8)).toBe(0b0110n)
    expect(computeBitwise(0x0fn, 0n, 'NOT', 8)).toBe(0xf0n)
    expect(computeBitwise(0x01n, 3n, 'SHL', 8)).toBe(0x08n)
    expect(computeBitwise(0x01n, 8n, 'SHL', 8)).toBe(0n)
    // Arithmetic right shift sign-extends MSB
    expect(computeBitwise(0x80n, 1n, 'SHR', 8)).toBe(0xc0n)
    expect(computeBitwise(0x80n, 10n, 'SHR', 8)).toBe(0xffn)
    expect(computeBitwise(0x40n, 10n, 'SHR', 8)).toBe(0n)
    // Logical right shift zero-fills MSB
    expect(computeBitwise(0x80n, 1n, 'USHR', 8)).toBe(0x40n)
    expect(computeBitwise(0x80n, 8n, 'USHR', 8)).toBe(0n)
    // 64-bit precision check
    expect(computeBitwise(0xffffffffffffffffn, 1n, 'USHR', 64)).toBe(0x7fffffffffffffffn)
    expect(computeBitwise(0xffffffffffffffffn, 1n, 'SHR', 64)).toBe(0xffffffffffffffffn)

    expect(() => computeBitwise(1n, 1n, 'INVALID', 8)).toThrow()
  })

  it('formats grouped nibbles and parses decimal, hex, binary and octal strings', () => {
    expect(formatBitsGrouped(0xa5n, 8)).toBe('1010 0101')
    expect(formatBitsGrouped(0x00ffn, 16)).toBe('0000 0000 1111 1111')

    expect(parseIntegerInput('42')).toBe(42n)
    expect(parseIntegerInput('-16')).toBe(-16n)
    expect(parseIntegerInput('0xFF_0A')).toBe(0xff0an)
    expect(parseIntegerInput('0b1010_0101')).toBe(0xa5n)
    expect(parseIntegerInput('0o77')).toBe(63n)
    expect(parseIntegerInput('')).toBe(0n)
    expect(() => parseIntegerInput('0xZZZ')).toThrow()
  })

  it('renders interactive bit grid, toggles bits live, switches widths and operators', () => {
    const { container } = mount(bitwiseCalculator)
    assertSmokeInvariants(container, 'bitwise-calculator')
    expect(container.classList.contains('tool-wide')).toBe(true)

    // Default 32-bit has 32 clickable bit buttons for operand A
    expect(container.querySelectorAll('.bitwise-bit-btn')).toHaveLength(32)

    // Click sample data
    clickText(container, '示例数据')
    const tableValues = [...container.querySelectorAll('.bitwise-base-value')].map(el => el.textContent)
    // 0xA5F01234 ^ 0x00FF00FF = 0xA50F12CB
    expect(tableValues[2]).toBe('0xA50F12CB')

    // Switch to 8-bit width
    clickText(container, '8 位')
    expect(container.querySelectorAll('.bitwise-bit-btn')).toHaveLength(8)

    // Clear and click bit 0 and bit 3 on Operand A -> 0x09 with OR 0x01
    clickText(container, '清空')
    const opSelect = container.querySelector('select')
    setValue(opSelect, 'OR')
    const bit0 = container.querySelector('.bitwise-bit-btn[data-bit="0"]')
    const bit3 = container.querySelector('.bitwise-bit-btn[data-bit="3"]')
    bit0.click()
    bit3.click()
    const inputA = container.querySelector('input[aria-label="操作数 A"]')
    expect(inputA.value).toBe('0x09')
    expect(container.querySelectorAll('.bitwise-base-value')[0].textContent).toBe('9')

    // Quick bit operations: 全置 1, 按位取反, 全置 0
    clickText(container, '全置 1')
    expect(container.querySelectorAll('.bitwise-base-value')[0].textContent).toBe('255')
    expect(container.querySelectorAll('.bitwise-base-value')[1].textContent).toBe('-1')
    clickText(container, '按位取反')
    expect(container.querySelectorAll('.bitwise-base-value')[0].textContent).toBe('0')
    clickText(container, '全置 0')
    expect(container.querySelectorAll('.bitwise-base-value')[0].textContent).toBe('0')

    // Shift operator updates B label and banner
    setValue(opSelect, 'SHL')
    const inputB = container.querySelector('input[aria-label="操作数 B"]')
    setValue(inputA, '1')
    setValue(inputB, '4')
    expect(container.querySelectorAll('.bitwise-base-value')[0].textContent).toBe('16')

    // Copy button works
    container.querySelector('table.result-table button')?.click()

    // Unary NOT disables Operand B
    setValue(opSelect, 'NOT')
    expect(inputB.disabled).toBe(true)
    expect(container.querySelectorAll('.bitwise-base-value')[2].textContent).toBe('0xFE')

    // Invalid input reports error
    setValue(inputA, 'not-a-number')
    expect(errorText(container)).toContain('支持十进制')
  })
})

// ---------------------------------------------------------------------------
// 4. 代码截图美化器 (code-snapshot.js)
// ---------------------------------------------------------------------------

describe('code-snapshot', () => {
  it('exposes 5 curated SNAPSHOT_THEMES with valid dark/light palettes', () => {
    expect(SNAPSHOT_THEMES).toHaveLength(5)
    for (const theme of SNAPSHOT_THEMES) {
      expect(theme.id).toBeTruthy()
      expect(theme.gradient.length).toBeGreaterThanOrEqual(2)
      expect(['dark', 'light']).toContain(theme.mode)
      expect(theme.tokens.keyword).toBeTruthy()
    }
  })

  it('losslessly tokenizes code lines across JS/TS, Python, Go, Rust, SQL, JSON, CSS and HTML', () => {
    const samples = [
      ['javascript', 'const total = computeSum(42, "ok") // 注释'],
      ['python', 'def greet(name: str): # hello\n  return f"hi {name}"'.split('\n')[0]],
      ['go', 'func main() { var count int = 10 }'],
      ['rust', 'pub fn add(a: i32, b: i32) -> i32 { a + b }'],
      ['sql', "SELECT id, name FROM users WHERE active = TRUE -- filter"],
      ['json', '{"key": "value", "count": 123, "ok": true}'],
      ['css', '.card { color: #5e6ad2; padding: 16px; /* box */ }'],
      ['html', '<button class="btn" disabled>Click</button><!-- end -->']
    ]

    for (const [lang, line] of samples) {
      const tokens = tokenizeCodeLine(line, lang)
      expect(tokens.length).toBeGreaterThan(0)
      expect(tokens.map(t => t.text).join('')).toBe(line)
    }

    expect(tokenizeCodeLine('', 'javascript')).toEqual([])

    const jsTokens = tokenizeCodeLine('const x = fn(10) // note', 'js')
    expect(jsTokens.some(t => t.type === 'keyword' && t.text === 'const')).toBe(true)
    expect(jsTokens.some(t => t.type === 'func' && t.text === 'fn')).toBe(true)
    expect(jsTokens.some(t => t.type === 'number' && t.text === '10')).toBe(true)
    expect(jsTokens.some(t => t.type === 'comment')).toBe(true)

    const jsonTokens = tokenizeCodeLine('{"name": "box", "n": 3}', 'json')
    expect(jsonTokens.some(t => t.type === 'property' && t.text === '"name"')).toBe(true)
    expect(jsonTokens.some(t => t.type === 'string' && t.text === '"box"')).toBe(true)
    expect(jsonTokens.some(t => t.type === 'number' && t.text === '3')).toBe(true)
  })

  it('measures canvas dimensions cleanly including CJK lines and optional chrome', () => {
    const withChrome = measureSnapshotCanvas(['const a = 1', '// 中文注释测试宽度'], {
      padding: 48,
      fontSize: 16,
      showLineNumbers: true,
      showWindowControls: true,
      windowTitle: 'demo.ts'
    })
    const withoutChrome = measureSnapshotCanvas(['const a = 1'], {
      padding: 24,
      fontSize: 14,
      showLineNumbers: false,
      showWindowControls: false,
      windowTitle: ''
    })

    expect(withChrome.width).toBeGreaterThan(withoutChrome.width)
    expect(withChrome.height).toBeGreaterThan(withoutChrome.height)
    expect(withChrome.headerHeight).toBeGreaterThan(0)
    expect(withoutChrome.headerHeight).toBe(0)
    expect(withChrome.gutterWidth).toBeGreaterThan(0)
    expect(withoutChrome.gutterWidth).toBe(0)
  })

  it('renders live preview canvas, reacts to all controls and downloads PNG', () => {
    const { container } = mount(codeSnapshot)
    assertSmokeInvariants(container, 'code-snapshot')
    expect(container.classList.contains('tool-wide')).toBe(true)

    const canvas = container.querySelector('canvas')
    expect(canvas).not.toBeNull()
    expect(canvas.width).toBeGreaterThan(0)
    expect(canvas.height).toBeGreaterThan(0)

    // Switch gradient theme preset
    const sunsetBtn = container.querySelector('[data-theme-id="sunset"]')
    sunsetBtn.click()
    expect(sunsetBtn.classList.contains('active')).toBe(true)

    // Switch card mode to light
    clickText(container, '浅色卡片')

    // Change title, language, padding, font size, checkboxes
    setValue(container.querySelector('input[aria-label="窗口标题"]'), 'query.sql')
    setValue(container.querySelector('select[aria-label="代码语言"]'), 'sql')
    setValue(container.querySelector('input[aria-label="画布外边距"]'), '64')
    setValue(container.querySelector('input[aria-label="代码字号"]'), '18')

    const checkboxes = [...container.querySelectorAll('input[type="checkbox"]')]
    expect(checkboxes).toHaveLength(2)
    checkboxes[0].checked = false
    checkboxes[0].dispatchEvent(new Event('change', { bubbles: true }))
    checkboxes[1].checked = false
    checkboxes[1].dispatchEvent(new Event('change', { bubbles: true }))

    // Clear and re-populate with sample
    clickText(container, '清空')
    expect(container.querySelector('textarea').value).toBe('')
    clickText(container, '示例数据')
    expect(container.querySelector('textarea').value).toContain('debounceTask')

    // Export PNG via toBlob (success + null) and toDataURL fallback
    canvas.toBlob = vi.fn(cb => cb(new Blob(['png'], { type: 'image/png' })))
    clickText(container, '下载 PNG')
    expect(canvas.toBlob).toHaveBeenCalled()

    canvas.toBlob = vi.fn(cb => cb(null))
    clickText(container, '下载 PNG')

    canvas.toBlob = undefined
    vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA')
    clickText(container, '下载 PNG')
  })
})
