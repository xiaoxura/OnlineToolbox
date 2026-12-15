import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import imageResize, {
  computeResizedDimensions,
  computeScaledDimensions,
  RESIZE_PRESETS
} from '../src/tools/image/image-resize.js'
import imageLossless, {
  stripPngAncillaryChunks,
  stripJpegMetadata,
  optimizeLossless,
  createPngChunk,
  injectSampleMetadataChunks
} from '../src/tools/image/image-lossless-compress.js'
import imageCrop, { constrainCropBox, ASPECT_RATIOS } from '../src/tools/image/image-crop.js'
import imageDiff, { computePixelDiff } from '../src/tools/image/image-diff.js'
import imageStitch, {
  computeStitchLayout,
  computeGridSlices,
  GRID_PRESETS
} from '../src/tools/image/image-stitch.js'

const ALL_TOOLS = [
  ['image-resize', imageResize],
  ['image-lossless-compress', imageLossless],
  ['image-crop', imageCrop],
  ['image-diff', imageDiff],
  ['image-stitch', imageStitch]
]

let root
let cleanups = []
let downloadedNames = []
let origCreateImageBitmap
let origToBlob
let origGetContext

function flush(ms = 15) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function mount(toolModule) {
  const container = document.createElement('div')
  root.appendChild(container)
  const cleanup = toolModule.render(container)
  if (typeof cleanup === 'function') cleanups.push(cleanup)
  return container
}

function buildSyntheticPng({ includeTrns = true, includeIccp = true } = {}) {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const chunks = [
    sig,
    createPngChunk('IHDR', new Uint8Array([0, 0, 0, 2, 0, 0, 0, 2, 8, 3, 0, 0, 0])),
    createPngChunk('PLTE', new Uint8Array([255, 0, 0, 0, 255, 0]))
  ]
  if (includeTrns) chunks.push(createPngChunk('tRNS', new Uint8Array([255, 128])))
  if (includeIccp) chunks.push(createPngChunk('iCCP', new Uint8Array([0x73, 0x52, 0x47, 0x42, 0x00, 0x00, 1, 2, 3, 4])))
  chunks.push(
    createPngChunk('eXIf', new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2])),
    createPngChunk('tEXt', new TextEncoder().encode('Author\0Toolbox')),
    createPngChunk('iTXt', new TextEncoder().encode('Title\0\0\0\0Demo')),
    createPngChunk('zTXt', new Uint8Array([0x43, 0x00, 0x00, 1, 2])),
    createPngChunk('pHYs', new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1])),
    createPngChunk('tIME', new Uint8Array([0x07, 0xea, 1, 2, 3, 4, 5])),
    createPngChunk('sRGB', new Uint8Array([0])),
    createPngChunk('gAMA', new Uint8Array([0, 0, 0xb1, 0x8f])),
    createPngChunk('cHRM', new Uint8Array(32)),
    createPngChunk('xUNK', new Uint8Array([9, 9])),
    createPngChunk('IDAT', new Uint8Array([0x78, 0x01, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])),
    createPngChunk('IEND', new Uint8Array(0))
  )
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

function buildSyntheticJpeg() {
  const soi = [0xff, 0xd8]
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]
  const app1 = [0xff, 0xe1, 0x00, 0x0c, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xaa, 0xbb, 0xcc, 0xdd]
  const iccHeader = [...new TextEncoder().encode('ICC_PROFILE\0'), 1, 1, 0xde, 0xad]
  const app2Len = iccHeader.length + 2
  const app2 = [0xff, 0xe2, (app2Len >> 8) & 0xff, app2Len & 0xff, ...iccHeader]
  const app13 = [0xff, 0xed, 0x00, 0x06, 0x38, 0x42, 0x49, 0x4d]
  const com = [0xff, 0xfe, 0x00, 0x07, 0x48, 0x65, 0x6c, 0x6c, 0x6f]
  const dqt = [0xff, 0xdb, 0x00, 0x05, 0x00, 0x10, 0x11]
  const tem = [0xff, 0x01]
  const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]
  const scanAndEoi = [0x12, 0x34, 0xff, 0x00, 0x56, 0x78, 0xff, 0xd9]
  return Uint8Array.from([...soi, ...app0, ...app1, ...app2, ...app13, ...com, ...dqt, ...tem, ...sos, ...scanAndEoi])
}

function attachFiles(input, files) {
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function installCanvasMocks({ bitmapWidth = 128, bitmapHeight = 128, pixelFill } = {}) {
  let callCount = 0
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async file => {
      const name = String(file?.name || '')
      let w = bitmapWidth
      let h = bitmapHeight
      if (name.includes('landscape')) {
        w = 720
        h = 480
      } else if (name.includes('snapshot')) {
        w = 48
        h = 30
      } else if (name.includes('wide-b')) {
        w = 64
        h = 40
      } else if (name.includes('grid')) {
        w = 300
        h = 300
      } else if (name.includes('card-02')) {
        w = 320
        h = 180
      } else if (name.includes('card-')) {
        w = 360
        h = 180
      } else if (name.includes('rect')) {
        w = 200
        h = 100
      }
      return { width: w, height: h, close: vi.fn() }
    })
  )

  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: vi.fn(function () {
      const canvas = this
      return {
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillStyle: '',
        font: '',
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        drawImage: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        fillText: vi.fn(),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        getImageData: vi.fn((_x, _y, w, h) => {
          const width = w || canvas.width || 1
          const height = h || canvas.height || 1
          const data = new Uint8ClampedArray(width * height * 4)
          callCount++
          if (pixelFill) {
            pixelFill(data, callCount, width, height)
          } else {
            for (let i = 0; i < data.length; i += 4) {
              data[i] = 100
              data[i + 1] = 120
              data[i + 2] = 140
              data[i + 3] = 255
            }
            if (callCount % 2 === 0 && data.length >= 16) {
              data[0] = 250
              data[4] = 10
            }
          }
          return { data, width, height }
        }),
        createImageData: vi.fn((w, h) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h
        })),
        putImageData: vi.fn()
      }
    })
  })

  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    writable: true,
    value: vi.fn((callback, type = 'image/png') => {
      callback(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type }))
    })
  })
}

beforeEach(() => {
  root = document.createElement('main')
  document.body.replaceChildren(root)
  cleanups = []
  downloadedNames = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    if (this.download) downloadedNames.push(this.download)
  })
  origCreateImageBitmap = globalThis.createImageBitmap
  origToBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob')
  origGetContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')
  installCanvasMocks()
})

afterEach(() => {
  cleanups.forEach(fn => fn())
  cleanups = []
  globalThis.createImageBitmap = origCreateImageBitmap
  if (origToBlob) Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', origToBlob)
  else delete HTMLCanvasElement.prototype.toBlob
  if (origGetContext) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', origGetContext)
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

// ==================== Cross-tool contract checks ====================
describe('batch image tools contract', () => {
  it.each(ALL_TOOLS)(
    '%s exports only render() on default export, uses tool-wide, and has emoji-free privacy notice',
    (_name, mod) => {
      expect(Object.keys(mod)).toEqual(['render'])
      expect(typeof mod.render).toBe('function')
      const container = mount(mod)
      expect(container.classList.contains('tool-wide')).toBe(true)
      const notice = container.querySelector('.privacy-notice')
      expect(notice).not.toBeNull()
      expect(notice.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
    }
  )
})

// ==================== Tool 1: image-resize ====================
describe('image-resize pure logic & UI', () => {
  it('computes resized dimensions with aspect lock and unlocked axes', () => {
    expect(
      computeResizedDimensions({
        origWidth: 128,
        origHeight: 128,
        targetWidth: 64,
        targetHeight: 128,
        lockAspect: true,
        changedAxis: 'width'
      })
    ).toEqual({ width: 64, height: 64 })

    expect(
      computeResizedDimensions({
        origWidth: 800,
        origHeight: 400,
        targetWidth: 800,
        targetHeight: 200,
        lockAspect: true,
        changedAxis: 'height'
      })
    ).toEqual({ width: 400, height: 200 })

    expect(
      computeResizedDimensions({
        origWidth: 128,
        origHeight: 128,
        targetWidth: 300,
        targetHeight: 150,
        lockAspect: false
      })
    ).toEqual({ width: 300, height: 150 })

    expect(
      computeResizedDimensions({
        origWidth: -10,
        origHeight: NaN,
        targetWidth: 0,
        targetHeight: -5,
        lockAspect: false
      })
    ).toEqual({ width: 1, height: 1 })
  })

  it('computes scaled dimensions and exposes expected presets', () => {
    expect(computeScaledDimensions(128, 64, 50)).toEqual({ width: 64, height: 32 })
    expect(computeScaledDimensions(128, 64, 200)).toEqual({ width: 256, height: 128 })
    expect(computeScaledDimensions(100, 100, -20)).toEqual({ width: 100, height: 100 })
    const labels = RESIZE_PRESETS.map(p => p.label)
    expect(labels).toEqual(['16×16', '32×32', '48×48', '64×64', '128×128', '256×256', '512×512', '50%', '200%'])
  })

  it('loads sample & custom images, applies presets, toggles interpolation & format, and downloads', async () => {
    const container = mount(imageResize)
    const buttons = [...container.querySelectorAll('button')]
    const sampleBtn = buttons.find(b => b.textContent === '示例图片')
    const applyBtn = buttons.find(b => b.textContent === '应用缩放')
    const downloadBtn = buttons.find(b => b.textContent === '下载图片')

    applyBtn.click()
    expect(container.querySelector('.error-text').textContent).toContain('请先选择图片')

    buttons.find(b => b.textContent === '64×64').click()
    expect(container.querySelector('.error-text').textContent).toContain('请先选择图片')

    // Load sample 128x128 image -> defaults to 64x64
    sampleBtn.click()
    await flush(30)
    const [wInput, hInput] = container.querySelectorAll('input[type="number"]')
    expect(wInput.value).toBe('64')
    expect(hInput.value).toBe('64')
    expect(downloadBtn.disabled).toBe(false)

    // Test width & height input with lockAspect checked
    wInput.value = '32'
    wInput.dispatchEvent(new Event('input'))
    expect(hInput.value).toBe('32')

    hInput.value = '96'
    hInput.dispatchEvent(new Event('input'))
    expect(wInput.value).toBe('96')

    // Unlock aspect ratio -> independent ratio display
    const lockCb = container.querySelector('input[type="checkbox"]')
    lockCb.checked = false
    wInput.value = '64'
    wInput.dispatchEvent(new Event('input'))
    expect(hInput.value).toBe('96')

    // Test scale preset 200% and square preset 32×32
    buttons.find(b => b.textContent === '200%').click()
    expect(wInput.value).toBe('256')
    expect(hInput.value).toBe('256')
    buttons.find(b => b.textContent === '32×32').click()
    expect(wInput.value).toBe('32')

    // Switch interpolation modes
    buttons.find(b => b.textContent === '像素风最近邻').click()
    const canvases = container.querySelectorAll('canvas')
    expect(canvases[1].classList.contains('pixelated')).toBe(true)
    buttons.find(b => b.textContent === '高质量平滑').click()
    expect(canvases[1].classList.contains('pixelated')).toBe(false)

    // Switch format to WebP & JPEG
    const formatSelect = container.querySelector('select')
    const qualitySlider = container.querySelector('input[type="range"]')
    expect(qualitySlider.disabled).toBe(true)
    formatSelect.value = 'image/webp'
    formatSelect.dispatchEvent(new Event('change'))
    expect(qualitySlider.disabled).toBe(false)
    qualitySlider.value = '75'
    qualitySlider.dispatchEvent(new Event('input'))

    // Apply & download
    applyBtn.click()
    await flush(25)
    expect(downloadBtn.disabled).toBe(false)
    downloadBtn.click()
    expect(downloadedNames.at(-1)).toBe('pixel-gem-128-32x32.webp')

    // Load non-128x128 file via file input
    const fileInput = container.querySelector('input[type="file"]')
    const rectFile = new File([new Uint8Array(2048)], 'rect.png', { type: 'image/png' })
    attachFiles(fileInput, [rectFile])
    await flush(25)
    expect(wInput.value).toBe('200')
    expect(hInput.value).toBe('100')

    // Non-image file error handling
    const badFile = new File(['hello'], 'bad.txt', { type: 'text/plain' })
    attachFiles(fileInput, [badFile])
    await flush(20)
    expect(container.querySelector('.error-text').textContent).toContain('图片加载失败')

    // Export failure handling when toBlob returns null
    const okFile = new File([new Uint8Array(128)], 'rect.png', { type: 'image/png' })
    attachFiles(fileInput, [okFile])
    await flush(25)
    HTMLCanvasElement.prototype.toBlob = vi.fn(cb => cb(null))
    applyBtn.click()
    await flush(20)
    expect(container.querySelector('.error-text').textContent).toContain('导出失败')
  })
})

// ==================== Tool 2: image-lossless-compress ====================
describe('image-lossless-compress pure logic & UI', () => {
  it('strips PNG ancillary chunks while preserving critical chunks and optional tRNS/iCCP', () => {
    const png = buildSyntheticPng({ includeTrns: true, includeIccp: true })

    const res = stripPngAncillaryChunks(png)
    expect(res.format).toBe('png')
    expect(res.optimizedSize).toBeLessThan(res.originalSize)
    expect(res.savedBytes).toBe(res.originalSize - res.optimizedSize)
    expect(res.savedPercent).toBeGreaterThan(0)
    const removedTypes = res.removedChunks.map(c => c.type)
    expect(removedTypes).toContain('eXIf')
    expect(removedTypes).toContain('tEXt')
    expect(removedTypes).toContain('iTXt')
    expect(removedTypes).toContain('zTXt')
    expect(removedTypes).toContain('iCCP')
    expect(removedTypes).toContain('pHYs')
    expect(removedTypes).toContain('tIME')
    expect(removedTypes).toContain('sRGB')
    expect(removedTypes).toContain('gAMA')
    expect(removedTypes).toContain('cHRM')
    expect(removedTypes).toContain('xUNK')
    expect(removedTypes).not.toContain('tRNS')
    expect(removedTypes).not.toContain('IHDR')
    expect(removedTypes).not.toContain('PLTE')
    expect(removedTypes).not.toContain('IDAT')
    expect(removedTypes).not.toContain('IEND')

    // Accepts ArrayBuffer and TypedArray view too
    const fromBuf = stripPngAncillaryChunks(png.buffer, { keepTrns: false, removeIccp: false })
    const removedTypes2 = fromBuf.removedChunks.map(c => c.type)
    expect(removedTypes2).toContain('tRNS')
    expect(removedTypes2).not.toContain('iCCP')
  })

  it('throws Chinese errors on invalid or truncated PNG', () => {
    expect(() => stripPngAncillaryChunks(new Uint8Array([1, 2, 3, 4]))).toThrow('不是有效的 PNG')
    expect(() => stripPngAncillaryChunks('invalid')).toThrow('需要二进制字节数据')
    const truncated = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 50, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 0
    ])
    expect(() => stripPngAncillaryChunks(truncated)).toThrow('不完整或已损坏')
    const noIend = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...createPngChunk('IHDR', new Uint8Array(13))
    ])
    expect(() => stripPngAncillaryChunks(noIend)).toThrow('缺少 IEND')
  })

  it('strips JPEG APP1-APP15 and COM while keeping APP0, DQT, SOS scan stream verbatim', () => {
    const jpeg = buildSyntheticJpeg()
    const res = stripJpegMetadata(jpeg)
    expect(res.format).toBe('jpeg')
    expect(res.optimizedSize).toBeLessThan(res.originalSize)
    const types = res.removedSegments.map(s => s.type)
    expect(types).toEqual(['APP1', 'APP2', 'APP13', 'COM'])
    const hex = [...res.bytes].map(b => b.toString(16).padStart(2, '0')).join('')
    expect(hex).toContain('ffe0')
    expect(hex).toContain('ffdb')
    expect(hex).toContain('ffda')
    expect(hex).toContain('1234ff005678ffd9')

    // Keep ICC profile in APP2 when removeIccp = false
    const keepIcc = stripJpegMetadata(jpeg, { removeIccp: false })
    expect(keepIcc.removedSegments.map(s => s.type)).toEqual(['APP1', 'APP13', 'COM'])

    // Standalone EOI without SOS
    const emptyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    expect(stripJpegMetadata(emptyJpeg).bytes).toEqual(emptyJpeg)
  })

  it('throws Chinese errors on invalid or malformed JPEG', () => {
    expect(() => stripJpegMetadata(new Uint8Array([0x00, 0x00]))).toThrow('不是有效的 JPEG')
    expect(() => stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01]))).toThrow('异常')
    expect(() => stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]))).toThrow('不完整')
  })

  it('auto-detects PNG vs JPEG in optimizeLossless and rejects unknown formats', () => {
    expect(optimizeLossless(buildSyntheticPng()).format).toBe('png')
    expect(optimizeLossless(buildSyntheticJpeg()).format).toBe('jpeg')
    expect(() => optimizeLossless(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toThrow('仅支持 PNG 和 JPEG')
  })

  it('renders lossless UI, loads sample PNG with metadata savings, toggles options, and downloads', async () => {
    const container = mount(imageLossless)
    const sampleBtn = [...container.querySelectorAll('button')].find(b => b.textContent === '示例图片')
    const downloadBtn = [...container.querySelectorAll('button')].find(b => b.textContent === '下载无损优化图')
    expect(downloadBtn.disabled).toBe(true)

    sampleBtn.click()
    await flush(30)
    expect(downloadBtn.disabled).toBe(false)
    const rows = container.querySelectorAll('tbody tr')
    expect(rows.length).toBeGreaterThanOrEqual(5)
    expect(container.querySelector('.loading-text').textContent).toContain('无损优化完成')

    // Toggle removeIccp off -> fewer removed chunks
    const checkboxes = container.querySelectorAll('input[type="checkbox"]')
    checkboxes[1].checked = false
    checkboxes[1].dispatchEvent(new Event('change'))
    expect(container.querySelectorAll('tbody tr').length).toBe(rows.length - 1)

    downloadBtn.click()
    expect(downloadedNames.at(-1)).toBe('sample-with-metadata.lossless.png')

    // Upload JPEG file
    const jpegFile = new File([buildSyntheticJpeg()], 'photo.jpg', { type: 'image/jpeg' })
    const fileInput = container.querySelector('input[type="file"]')
    attachFiles(fileInput, [jpegFile])
    await flush(25)
    expect(container.querySelector('.loading-text').textContent).toContain('JPEG')
    downloadBtn.click()
    expect(downloadedNames.at(-1)).toBe('photo.lossless.jpg')

    // Upload clean already-optimized PNG (0 removed chunks)
    const cleanPng = stripPngAncillaryChunks(buildSyntheticPng()).bytes
    const cleanFile = new File([cleanPng], 'clean.png', { type: 'image/png' })
    attachFiles(fileInput, [cleanFile])
    await flush(25)
    expect(container.querySelector('tbody').textContent).toContain('已经非常精简')

    // Upload unsupported GIF format -> displays error
    const gifFile = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])], 'anim.gif', { type: 'image/gif' })
    attachFiles(fileInput, [gifFile])
    await flush(25)
    expect(container.querySelector('.error-text').textContent).toContain('仅支持 PNG 和 JPEG')

    // Inject metadata helper sanity check
    const injected = injectSampleMetadataChunks(cleanPng)
    expect(injected.length).toBeGreaterThan(cleanPng.length)
  })
})

// ==================== Tool 3: image-crop ====================
describe('image-crop pure logic & UI', () => {
  it('constrains crop boxes accurately for free, named, numeric, and custom aspect ratios', () => {
    expect(ASPECT_RATIOS.map(a => a.value)).toEqual(['free', '1:1', '16:9', '4:3', '3:2', '9:16'])

    expect(constrainCropBox({ x: -20, y: 50, width: 900, height: 300 }, 800, 600, 'free')).toEqual({
      x: 0,
      y: 50,
      width: 800,
      height: 300
    })

    expect(constrainCropBox({ x: 750, y: 550, width: 200, height: 200 }, 800, 600, null)).toEqual({
      x: 600,
      y: 400,
      width: 200,
      height: 200
    })

    const sq = constrainCropBox({ x: 10, y: 10, width: 700, height: 700 }, 800, 400, '1:1')
    expect(sq.width).toBe(400)
    expect(sq.height).toBe(400)

    const wide = constrainCropBox({ x: 0, y: 0, width: 320, height: 320 }, 800, 600, '16:9')
    expect(wide.width).toBe(320)
    expect(wide.height).toBe(180)

    const tall = constrainCropBox({ x: 0, y: 0, width: 500, height: 500 }, 800, 320, '9:16')
    expect(tall.height).toBe(320)
    expect(tall.width).toBe(180)

    // Custom string ratio and numeric ratio
    expect(constrainCropBox({ x: 0, y: 0, width: 200, height: 200 }, 400, 400, '2:1')).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 100
    })
    expect(constrainCropBox({ x: 0, y: 0, width: 200, height: 200 }, 400, 400, 0.5)).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 400
    })
  })

  it('supports sample loading, interactive drag move & all corner resize handles, aspect switching, and export', async () => {
    const container = mount(imageCrop)
    const buttons = [...container.querySelectorAll('button')]
    const sampleBtn = buttons.find(b => b.textContent === '示例图片')
    const exportBtn = buttons.find(b => b.textContent === '导出裁剪图片')
    const resetBtn = buttons.find(b => b.textContent === '重置选区')

    expect(exportBtn.disabled).toBe(true)
    sampleBtn.click()
    await flush(30)
    expect(exportBtn.disabled).toBe(false)
    expect(resetBtn.disabled).toBe(false)

    const [inputX, inputY, inputW, inputH] = container.querySelectorAll('input[type="number"]')
    const stageCanvas = container.querySelector('.image-crop-canvas')
    stageCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 720, height: 480, right: 720, bottom: 480 })

    // Drag crop box to move
    const cropBoxEl = container.querySelector('.image-crop-box')
    const startX = Number(inputX.value)
    const startY = Number(inputY.value)
    cropBoxEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, clientY: 115, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(Number(inputX.value)).toBe(startX + 20)
    expect(Number(inputY.value)).toBe(startY + 15)

    // Drag SE, NE, SW handles in free mode
    const handleSE = container.querySelector('[data-handle="se"]')
    const beforeW = Number(inputW.value)
    handleSE.dispatchEvent(new MouseEvent('pointerdown', { clientX: 300, clientY: 300, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 260, clientY: 270, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(Number(inputW.value)).toBe(beforeW - 40)

    const handleNE = container.querySelector('[data-handle="ne"]')
    handleNE.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 210, clientY: 190, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))

    const handleSW = container.querySelector('[data-handle="sw"]')
    handleSW.dispatchEvent(new MouseEvent('pointerdown', { clientX: 200, clientY: 200, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 190, clientY: 210, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))

    // Switch aspect ratio to 1:1 and drag NW handle
    buttons.find(b => b.textContent === '1:1').click()
    expect(inputW.value).toBe(inputH.value)
    const handleNW = container.querySelector('[data-handle="nw"]')
    handleNW.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, clientY: 120, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(inputW.value).toBe(inputH.value)

    // Numeric X/Y/W/H changes
    inputX.value = '20'
    inputX.dispatchEvent(new Event('change'))
    inputY.value = '25'
    inputY.dispatchEvent(new Event('change'))
    inputW.value = '180'
    inputW.dispatchEvent(new Event('change'))
    expect(inputH.value).toBe('180')
    inputH.value = '200'
    inputH.dispatchEvent(new Event('change'))
    expect(inputW.value).toBe('200')

    // Reset, format, quality, export
    resetBtn.click()
    const formatSelect = container.querySelector('select')
    formatSelect.value = 'image/jpeg'
    formatSelect.dispatchEvent(new Event('change'))
    const qualitySlider = container.querySelector('input[type="range"]')
    qualitySlider.value = '85'
    qualitySlider.dispatchEvent(new Event('input'))

    exportBtn.click()
    await flush(25)
    expect(container.querySelector('.loading-text').textContent).toContain('已导出裁剪图片')
    expect(downloadedNames.at(-1)).toMatch(/^sample-landscape-crop-\d+x\d+\.jpg$/)

    // Invalid file via file input shows error
    const fileInput = container.querySelector('input[type="file"]')
    attachFiles(fileInput, [new File(['bad'], 'bad.txt', { type: 'text/plain' })])
    await flush(20)
    expect(container.querySelector('.error-text').textContent).toContain('图片加载失败')
  })
})

// ==================== Tool 4: image-diff ====================
describe('image-diff pure logic & UI', () => {
  it('computes pixel diffs accurately with threshold and highlights differing pixels', () => {
    const a = new Uint8ClampedArray([
      100, 100, 100, 255,
      100, 100, 100, 255,
      100, 100, 100, 255,
      100, 100, 100, 255
    ])
    const b = new Uint8ClampedArray([
      100, 100, 100, 255,
      116, 100, 100, 255,
      150, 100, 100, 255,
      100, 100, 100, 155
    ])

    const res = computePixelDiff(a, b, 2, 2, 16)
    expect(res.totalPixels).toBe(4)
    expect(res.diffPixels).toBe(2)
    expect(res.diffPercent).toBe(50)
    expect(res.diffData).toBeInstanceOf(Uint8ClampedArray)
    expect(res.diffData.length).toBe(16)

    expect(res.diffData[0]).toBe(res.diffData[1])
    expect(res.diffData[1]).toBe(res.diffData[2])
    expect(res.diffData[0]).toBeLessThan(100)

    expect(res.diffData[8]).toBe(255)
    expect(res.diffData[9]).toBeLessThan(80)
    expect(res.diffData[11]).toBe(255)

    const strict = computePixelDiff(a, b, 2, 2, 0)
    expect(strict.diffPixels).toBe(3)
    expect(strict.diffPercent).toBe(75)
  })

  it('loads sample comparison pair, handles custom uploads & mismatched sizes, curtain slider, heatmap, and download', async () => {
    const container = mount(imageDiff)
    const buttons = [...container.querySelectorAll('button')]
    const sampleBtn = buttons.find(b => b.textContent === '示例对比图')
    const heatmapBtn = buttons.find(b => b.textContent === '像素差异热力图')
    const curtainBtn = buttons.find(b => b.textContent === '卷帘滑块对比')
    const downloadBtn = buttons.find(b => b.textContent === '下载差异图')

    // Mode toggle before images loaded keeps placeholder visible
    heatmapBtn.click()
    curtainBtn.click()

    expect(downloadBtn.disabled).toBe(true)
    sampleBtn.click()
    await flush(30)
    expect(downloadBtn.disabled).toBe(false)

    // Curtain slider updates clipPath
    const sliders = container.querySelectorAll('input[type="range"]')
    const thresholdSlider = sliders[0]
    const curtainSlider = sliders[1]
    curtainSlider.value = '30'
    curtainSlider.dispatchEvent(new Event('input'))
    const topLayer = container.querySelector('.image-diff-layer-top')
    expect(topLayer.style.clipPath).toBe('inset(0 70% 0 0)')

    // Switch to heatmap mode
    heatmapBtn.click()
    expect(container.querySelector('.image-diff-heatmap-canvas').classList.contains('hidden')).toBe(false)
    expect(container.querySelector('.image-diff-curtain').classList.contains('hidden')).toBe(true)

    // Adjust sensitivity threshold
    thresholdSlider.value = '40'
    thresholdSlider.dispatchEvent(new Event('input'))
    expect(container.querySelector('.loading-text').textContent).toContain('检测到')

    // Upload image A and mismatched size image B via file inputs
    const [inputA, inputB] = container.querySelectorAll('input[type="file"]')
    attachFiles(inputA, [new File([new Uint8Array(8)], 'snapshot-a.png', { type: 'image/png' })])
    await flush(20)
    attachFiles(inputB, [new File([new Uint8Array(8)], 'wide-b.png', { type: 'image/png' })])
    await flush(20)
    expect(container.textContent).toContain('A 48×30 / B 64×40')

    // Invalid file triggers error
    attachFiles(inputA, [new File(['x'], 'bad.txt', { type: 'text/plain' })])
    await flush(20)
    expect(container.querySelector('.error-text').textContent).toContain('图片 A 加载失败')

    // Download heatmap
    downloadBtn.click()
    await flush(20)
    expect(downloadedNames.at(-1)).toBe('image-diff-heatmap.png')
  })
})

// ==================== Tool 5: image-stitch ====================
describe('image-stitch pure logic & UI', () => {
  it('computes vertical and horizontal stitch layouts with gap and alignment', () => {
    expect(computeStitchLayout([])).toEqual({ width: 0, height: 0, placements: [] })

    const sizes = [
      { width: 200, height: 100 },
      { width: 100, height: 80 },
      { width: 150, height: 120 }
    ]

    const vertCenter = computeStitchLayout(sizes, { direction: 'vertical', gap: 10, align: 'center' })
    expect(vertCenter.width).toBe(200)
    expect(vertCenter.height).toBe(320)
    expect(vertCenter.placements).toEqual([
      { x: 0, y: 0, width: 200, height: 100 },
      { x: 50, y: 110, width: 100, height: 80 },
      { x: 25, y: 200, width: 150, height: 120 }
    ])

    const vertStart = computeStitchLayout(sizes, { direction: 'vertical', gap: 0, align: 'start' })
    expect(vertStart.placements[1].x).toBe(0)

    const vertEnd = computeStitchLayout(sizes, { direction: 'vertical', gap: 0, align: 'end' })
    expect(vertEnd.placements[1].x).toBe(100)

    const horizStart = computeStitchLayout(sizes, { direction: 'horizontal', gap: 12, align: 'start' })
    expect(horizStart.width).toBe(474)
    expect(horizStart.height).toBe(120)
    expect(horizStart.placements).toEqual([
      { x: 0, y: 0, width: 200, height: 100 },
      { x: 212, y: 0, width: 100, height: 80 },
      { x: 324, y: 0, width: 150, height: 120 }
    ])

    const horizCenter = computeStitchLayout(sizes, { direction: 'horizontal', gap: 0, align: 'center' })
    expect(horizCenter.placements[1].y).toBe(20)

    const horizEnd = computeStitchLayout(sizes, { direction: 'horizontal', gap: 0, align: 'end' })
    expect(horizEnd.placements[1].y).toBe(40)
  })

  it('computes exact tiling grid slices with zero lost pixels', () => {
    expect(GRID_PRESETS.map(p => p.value)).toEqual(['3x3', '2x2', '3x1', '1x3'])

    const nine = computeGridSlices(600, 600, 3, 3)
    expect(nine).toHaveLength(9)
    expect(nine[0]).toEqual({ row: 0, col: 0, x: 0, y: 0, width: 200, height: 200 })
    expect(nine[8]).toEqual({ row: 2, col: 2, x: 400, y: 400, width: 200, height: 200 })

    const uneven = computeGridSlices(100, 100, 3, 3)
    const row0Width = uneven.slice(0, 3).reduce((sum, s) => sum + s.width, 0)
    const col0Height = [uneven[0], uneven[3], uneven[6]].reduce((sum, s) => sum + s.height, 0)
    expect(row0Width).toBe(100)
    expect(col0Height).toBe(100)
  })

  it('supports multi-image stitching UI and 9-grid slicing UI end-to-end', async () => {
    const container = mount(imageStitch)
    const getBtn = text => [...container.querySelectorAll('button')].find(b => b.textContent === text)

    // Mode 1: load 3 sample cards
    getBtn('示例多图').click()
    await flush(40)
    expect(container.querySelectorAll('.image-stitch-item')).toHaveLength(3)
    expect(getBtn('下载拼接图').disabled).toBe(false)

    // Switch direction, alignment, gap, bg color, transparent bg
    getBtn('横向拼接').click()
    getBtn('右(底)对齐').click()
    const gapInput = container.querySelector('input[type="number"]')
    gapInput.value = '20'
    gapInput.dispatchEvent(new Event('input'))
    const colorInput = container.querySelector('input[type="color"]')
    colorInput.value = '#112233'
    colorInput.dispatchEvent(new Event('input'))
    const transparentCb = container.querySelector('input[type="checkbox"]')
    transparentCb.checked = true
    transparentCb.dispatchEvent(new Event('change'))

    // Reorder down then up, then remove
    const firstDown = [...container.querySelectorAll('.image-stitch-item button')].find(b => b.textContent === '下移')
    firstDown.click()
    const secondUp = [...container.querySelectorAll('.image-stitch-item button')].filter(b => b.textContent === '上移')[1]
    secondUp.click()
    const removeBtns = [...container.querySelectorAll('.image-stitch-item button')].filter(b => b.textContent === '移除')
    removeBtns[0].click()
    expect(container.querySelectorAll('.image-stitch-item')).toHaveLength(2)

    // Add via file input change
    const [stitchFileInput, gridFileInput] = container.querySelectorAll('input[type="file"]')
    attachFiles(stitchFileInput, [new File([new Uint8Array(8)], 'card-04.png', { type: 'image/png' })])
    await flush(25)
    expect(container.querySelectorAll('.image-stitch-item')).toHaveLength(3)

    // Download stitched image
    getBtn('下载拼接图').click()
    await flush(20)
    expect(downloadedNames.at(-1)).toMatch(/^stitched-\d+x\d+\.png$/)

    // Clear list
    getBtn('清空列表').click()
    expect(container.querySelectorAll('.image-stitch-item')).toHaveLength(0)

    // Mode 2: switch to 九宫格切图
    getBtn('九宫格切图').click()
    getBtn('示例图片').click()
    await flush(30)
    expect(container.querySelectorAll('.image-grid-cell')).toHaveLength(9)
    expect(getBtn('全部下载').disabled).toBe(false)

    // Switch grid presets
    getBtn('2×2 四宫格').click()
    expect(container.querySelectorAll('.image-grid-cell')).toHaveLength(4)
    getBtn('3×1 横三图').click()
    expect(container.querySelectorAll('.image-grid-cell')).toHaveLength(3)

    // Click single slice download and download all
    const sliceDl = container.querySelector('.image-grid-cell button')
    sliceDl.click()
    await flush(15)
    expect(downloadedNames.at(-1)).toBe('sample-grid-600-r1-c1.png')

    const beforeAll = downloadedNames.length
    getBtn('全部下载').click()
    await flush(40)
    expect(downloadedNames.length - beforeAll).toBe(3)

    // Invalid file in grid mode triggers error
    attachFiles(gridFileInput, [new File(['x'], 'bad.txt', { type: 'text/plain' })])
    await flush(20)
    expect(container.textContent).toContain('图片加载失败')
  })
})
