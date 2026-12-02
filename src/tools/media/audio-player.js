// 本地音频播放器：拖入多个音频文件，在浏览器内直接播放。
// 原生格式走 <audio>，不支持的格式只给出提示（浏览器自己决定能否解码）。
// 文件不会上传到任何服务器。

import '../../styles/tools/drop-area.css'
import '../../styles/tools/media.css'
import { createElement, createSection } from '../../utils/dom.js'
import { analyze, formatDuration } from './media-sniff.js'
import {
  createMediaDropArea,
  createFormatChip,
  formatMediaSize,
  formatTrackSummary,
  annotateTracks,
  readPrefix,
  revokeUrls
} from './media-ui.js'
import { describeCodecWarning, describePlaybackProblem } from './media-diagnostics.js'
import { copyToClipboard } from '../../utils/clipboard.js'
import icons from '../../icons.js'

const PREFIX_LIMIT = 512 * 1024

const AUDIO_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.m4b',
  '.aac',
  '.flac',
  '.wav',
  '.ogg',
  '.oga',
  '.opus',
  '.webm',
  '.ape',
  '.wv',
  '.tta',
  '.shn',
  '.mpc',
  '.mka',
  '.mid',
  '.midi',
  '.aiff',
  '.aif',
  '.dsf',
  '.dff',
  '.wma',
  '.spx',
  '.amr',
  '.ac3',
  '.dts',
  '.mod',
  '.xm',
  '.s3m',
  '.it',
  '.nsf',
  '.spc',
  '.vgm',
  '.vgz'
]

const dropIcon = icons.audio

export default {
  render(container) {
    let objectUrls = []
    let playlist = [] // { file, url, name, size, analysis, tracks }
    let currentIndex = -1
    // Set when the page CSP refuses blob: media; without it a CSP block looks
    // exactly like an unsupported codec (MEDIA_ERR_SRC_NOT_SUPPORTED).
    let cspBlocked = false
    let errorTimer = 0
    let audioContext = null
    let analyser = null
    let sourceNode = null
    let animationHandle = 0
    let visualizerEnabled = false

    const status = createElement('p', {
      className: 'media-status',
      role: 'status',
      'aria-live': 'polite',
      textContent: '选择或拖入音频文件，全部在本地读取播放，不会上传。'
    })

    const audio = createElement('audio', {
      controls: '',
      preload: 'metadata',
      className: 'media-player',
      'aria-label': '音频播放'
    })

    const title = createElement('div', { className: 'media-now-playing', textContent: '尚未选择文件' })
    const metaLine = createElement('div', { className: 'media-meta-line' })
    const problemBox = createElement('div', { className: 'media-problem', role: 'alert', hidden: '' })

    const playButton = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '⏮ 上一个',
      disabled: '',
      onClick: () => playAdjacent(-1)
    })
    const nextButton = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '下一个 ⏭',
      disabled: '',
      onClick: () => playAdjacent(1)
    })
    const loopToggle = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '🔁 顺序循环：开',
      onClick: () => {
        audio.loop = !audio.loop
        loopToggle.textContent = audio.loop ? '🔁 单曲循环：开' : '🔁 顺序循环：开'
      }
    })
    const visualizerToggle = createElement('button', {
      className: 'btn btn-secondary',
      type: 'button',
      textContent: '📊 可视化：关',
      onClick: () => {
        visualizerEnabled = !visualizerEnabled
        visualizerToggle.textContent = visualizerEnabled ? '📊 可视化：开' : '📊 可视化：关'
        canvas.classList.toggle('hidden', !visualizerEnabled)
        if (visualizerEnabled) {
          ensureVisualizer()
          if (audioContext?.state === 'suspended') audioContext.resume().catch(() => {})
          drawFrame()
        } else if (animationHandle) {
          cancelAnimationFrame(animationHandle)
          animationHandle = 0
        }
      }
    })

    const canvas = createElement('canvas', { className: 'media-visualizer hidden', width: '600', height: '120', 'aria-hidden': 'true' })

    const controls = createElement('div', { className: 'media-controls' }, [playButton, nextButton, loopToggle, visualizerToggle])

    const playlistElement = createElement('ul', { className: 'media-playlist', id: 'audio-playlist', 'aria-label': '播放列表' })
    const playlistSection = createSection('播放列表', playlistElement)

    const { wrap, fileInput } = createMediaDropArea({
      icon: dropIcon,
      title: '选择音频文件（可多选）',
      text: '也可以把音频文件拖放到此处；文件仅在浏览器内读取，不会上传',
      accept: AUDIO_EXTENSIONS.join(',') + ',audio/*',
      multiple: true,
      onFiles: addFiles
    })

    function addFiles(files) {
      for (const file of files) {
        const url = URL.createObjectURL(file)
        objectUrls.push(url)
        const entry = { file, url, name: file.name, size: file.size, analysis: null, tracks: [] }
        playlist.push(entry)
        readPrefix(file, PREFIX_LIMIT)
          .then(bytes => {
            const result = analyze(bytes, { fileSize: file.size, hintExt: extensionOf(file.name) })
            entry.analysis = result
            entry.tracks = annotateTracks(result.tracks || [])
          })
          .catch(() => {})
          .finally(() => {
            renderPlaylist()
            if (entry === playlist[currentIndex]) renderInfo(entry)
          })
      }
      status.textContent = `已加入 ${playlist.length} 个文件`
      renderPlaylist()
      if (currentIndex < 0 && playlist.length) playIndex(0)
    }

    function extensionOf(name) {
      const dot = name.lastIndexOf('.')
      return dot >= 0 ? name.slice(dot) : ''
    }

    function renderPlaylist() {
      playlistElement.textContent = ''
      playlist.forEach((entry, index) => {
        const chip = createFormatChip(entry.analysis?.container)
        chip.classList.add('media-chip-sm')
        const item = createElement('li', { className: `media-playlist-item ${index === currentIndex ? 'is-active' : ''}` }, [
          createElement(
            'button',
            {
              className: 'media-playlist-button',
              type: 'button',
              onClick: () => playIndex(index)
            },
            [
              createElement('span', { className: 'media-playlist-name', textContent: entry.name }),
              createElement('span', { className: 'media-playlist-size', textContent: formatMediaSize(entry.size) }),
              chip
            ]
          )
        ])
        playlistElement.appendChild(item)
      })
      playButton.disabled = playlist.length === 0
      nextButton.disabled = playlist.length === 0
    }

    function renderInfo(entry) {
      metaLine.textContent = ''
      if (!entry.analysis) return
      metaLine.appendChild(createFormatChip(entry.analysis.container))
      const summary = formatTrackSummary(entry.tracks)
      if (summary) metaLine.appendChild(createElement('span', { className: 'media-codec-summary', textContent: summary }))
      if (!entry.analysis.container?.native) {
        metaLine.appendChild(
          createElement('span', {
            className: 'media-warning',
            textContent: '该格式通常无法直接播放（APE/TTA/WavPack 等需先转换为 MP3/FLAC），失败原因见下方'
          })
        )
      }
      if (entry.analysis.durationSeconds) {
        metaLine.appendChild(
          createElement('span', { className: 'media-duration', textContent: `时长 ${formatDuration(entry.analysis.durationSeconds)}` })
        )
      }
      const warning = describeCodecWarning(entry.tracks)
      if (warning) metaLine.appendChild(createElement('span', { className: 'media-warning', textContent: warning }))
    }

    function clearProblem() {
      problemBox.hidden = true
      problemBox.textContent = ''
    }

    function showProblem({ title: problemTitle, detail, command }) {
      problemBox.textContent = ''
      problemBox.hidden = false
      problemBox.append(
        createElement('p', { className: 'media-problem-title', textContent: problemTitle }),
        createElement('p', { className: 'media-problem-detail', textContent: detail })
      )
      if (command) {
        problemBox.appendChild(
          createElement('div', { className: 'media-command' }, [
            createElement('code', { className: 'media-command-text', textContent: command }),
            createElement('button', {
              className: 'btn btn-secondary media-command-copy',
              type: 'button',
              textContent: '复制命令',
              onClick: () => copyToClipboard(command)
            })
          ])
        )
      }
    }

    function playIndex(index) {
      if (!playlist.length) return
      const entry = playlist[(index + playlist.length) % playlist.length]
      currentIndex = playlist.indexOf(entry)
      cspBlocked = false
      clearProblem()
      audio.src = entry.url
      title.textContent = `${currentIndex + 1}/${playlist.length} · ${entry.name}`
      renderInfo(entry)
      audio.play().catch(() => {
        // Autoplay policy or unsupported codec; the element shows the error.
      })
      renderPlaylist()
      fileInput.setAttribute('aria-label', `播放 ${entry.name}`)
    }

    function playAdjacent(delta) {
      if (!playlist.length) return
      playIndex((currentIndex + delta + playlist.length) % playlist.length)
    }

    audio.addEventListener('ended', () => {
      if (audio.loop) return
      if (playlist.length > 1) playAdjacent(1)
    })
    audio.addEventListener('error', () => {
      const entry = playlist[currentIndex]
      if (!entry) return
      // The CSP violation event can land after the media error event.
      clearTimeout(errorTimer)
      errorTimer = setTimeout(() => {
        if (playlist[currentIndex] !== entry) return
        showProblem(
          describePlaybackProblem({
            fileName: entry.name,
            errorCode: audio.error?.code ?? null,
            errorMessage: audio.error?.message || '',
            container: entry.analysis?.container || null,
            tracks: entry.tracks,
            cspBlocked,
            mediaKind: 'audio'
          })
        )
      }, 60)
    })

    function onCspViolation(event) {
      const directive = event.effectiveDirective || event.violatedDirective || ''
      const blocked = event.blockedURI || ''
      if (directive.startsWith('media-src') || (directive === 'default-src' && blocked.startsWith('blob:'))) {
        cspBlocked = true
      }
    }
    document.addEventListener('securitypolicyviolation', onCspViolation)

    function ensureVisualizer() {
      if (audioContext || typeof AudioContext === 'undefined') return
      try {
        audioContext = new AudioContext()
        sourceNode = audioContext.createMediaElementSource(audio)
        analyser = audioContext.createAnalyser()
        analyser.fftSize = 256
        sourceNode.connect(analyser)
        analyser.connect(audioContext.destination)
      } catch {
        // Older browsers or exhausted contexts; visualizer stays hidden.
        visualizerEnabled = false
        canvas.classList.add('hidden')
      }
    }

    function drawFrame() {
      if (!visualizerEnabled || !analyser) return
      const context2d = canvas.getContext('2d')
      const data = new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteFrequencyData(data)
      const width = canvas.width
      const height = canvas.height
      const baseColor = getComputedStyle(canvas).color || '#6b7280'
      context2d.clearRect(0, 0, width, height)
      const bars = 48
      const barWidth = width / bars
      for (let index = 0; index < bars; index += 1) {
        const value = data[Math.floor((index / bars) * data.length)] / 255
        const barHeight = value * (height - 8)
        context2d.fillStyle = value > 0.75 ? '#d64545' : baseColor
        context2d.fillRect(index * barWidth + 2, height - barHeight - 4, barWidth - 4, barHeight)
      }
      animationHandle = requestAnimationFrame(drawFrame)
    }

    audio.addEventListener('play', () => {
      if (audioContext?.state === 'suspended') audioContext.resume().catch(() => {})
      if (visualizerEnabled) drawFrame()
    })
    audio.addEventListener('pause', () => {
      if (animationHandle) {
        cancelAnimationFrame(animationHandle)
        animationHandle = 0
      }
    })

    const playerBody = createElement('div', { className: 'media-player-body' }, [audio, title, metaLine, problemBox, canvas, controls])
    const playerSection = createSection('播放器', playerBody)

    container.append(wrap, status, playerSection, playlistSection)

    return () => {
      document.removeEventListener('securitypolicyviolation', onCspViolation)
      clearTimeout(errorTimer)
      if (animationHandle) cancelAnimationFrame(animationHandle)
      try {
        sourceNode?.disconnect()
        audioContext?.close()
      } catch {
        // Already closed or never created.
      }
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      revokeUrls(objectUrls)
      objectUrls = []
      playlist = []
    }
  }
}
