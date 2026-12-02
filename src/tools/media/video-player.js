// 本地视频播放器：拖入视频文件，在浏览器内直接播放。
// 额外提供编码/分辨率信息、播放速度调节与失败诊断。文件不会上传到任何服务器。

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

// 1 MB: large enough to reach a `moov` box placed at the end by encoders
// without faststart, while still being a cheap prefix read.
const PREFIX_LIMIT = 1024 * 1024

const VIDEO_EXTENSIONS = [
  '.mp4',
  '.m4v',
  '.webm',
  '.mkv',
  '.mov',
  '.avi',
  '.wmv',
  '.flv',
  '.ts',
  '.m2ts',
  '.mpg',
  '.mpeg',
  '.3gp',
  '.ogv',
  '.hevc',
  '.h264'
]

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export default {
  render(container) {
    let objectUrls = []
    let playlist = []
    let currentIndex = -1
    // Set when the page's CSP refuses to load blob: media; see the error
    // handler below. Without this flag the failure looks like a codec problem.
    let cspBlocked = false
    let errorTimer = 0

    const status = createElement('p', {
      className: 'media-status',
      role: 'status',
      'aria-live': 'polite',
      textContent: '选择或拖入视频文件，全部在本地读取播放，不会上传。'
    })

    const video = createElement('video', {
      controls: '',
      preload: 'metadata',
      className: 'media-player media-player-video',
      playsinline: '',
      'aria-label': '视频播放'
    })

    const title = createElement('div', { className: 'media-now-playing', textContent: '尚未选择文件' })
    const metaLine = createElement('div', { className: 'media-meta-line' })
    const problemBox = createElement('div', { className: 'media-problem', role: 'alert', hidden: '' })

    const speedSelect = createElement(
      'select',
      {
        className: 'select media-speed',
        'aria-label': '播放速度',
        onChange: () => {
          video.playbackRate = Number(speedSelect.value)
        }
      },
      SPEEDS.map(speed => {
        const option = createElement('option', { value: String(speed), textContent: `${speed}×` })
        if (speed === 1) option.selected = true
        return option
      })
    )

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

    const controls = createElement('div', { className: 'media-controls' }, [
      playButton,
      nextButton,
      createElement('label', { className: 'media-speed-label' }, ['速度', speedSelect])
    ])

    const playlistElement = createElement('ul', { className: 'media-playlist', 'aria-label': '播放列表' })
    const playlistSection = createSection('播放列表', playlistElement)

    const { wrap } = createMediaDropArea({
      icon: icons.video,
      title: '选择视频文件（可多选）',
      text: '也可以把视频文件拖放到此处；文件仅在浏览器内读取，不会上传',
      accept: VIDEO_EXTENSIONS.join(',') + ',video/*',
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
        playlistElement.appendChild(
          createElement('li', { className: `media-playlist-item ${index === currentIndex ? 'is-active' : ''}` }, [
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
        )
      })
      playButton.disabled = playlist.length === 0
      nextButton.disabled = playlist.length === 0
    }

    // Container + real codec summary ("MP4 · H.264/AVC（High@4.0） 1920×1080"),
    // plus an upfront warning when the codec itself is known to be unsupported.
    function renderInfo(entry) {
      metaLine.textContent = ''
      const analysis = entry.analysis
      if (analysis?.container) metaLine.appendChild(createFormatChip(analysis.container))
      const summary = formatTrackSummary(entry.tracks)
      if (summary) {
        metaLine.appendChild(createElement('span', { className: 'media-codec-summary', textContent: summary }))
      } else if (analysis?.container && !analysis.container.native) {
        metaLine.appendChild(
          createElement('span', {
            className: 'media-warning',
            textContent: '该容器能否播放取决于浏览器（MKV/AVI/WMV/FLV 等），若打不开会在下方说明原因'
          })
        )
      }
      if (analysis?.durationSeconds) {
        metaLine.appendChild(
          createElement('span', { className: 'media-duration', textContent: `时长 ${formatDuration(analysis.durationSeconds)}` })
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
      video.src = entry.url
      title.textContent = `${currentIndex + 1}/${playlist.length} · ${entry.name}`
      renderInfo(entry)
      video.play().catch(() => {
        // Autoplay policy or unsupported codec; the error event or the user
        // pressing play will surface the diagnosis.
      })
      renderPlaylist()
    }

    function playAdjacent(delta) {
      if (!playlist.length) return
      playIndex((currentIndex + delta + playlist.length) % playlist.length)
    }

    video.addEventListener('loadedmetadata', () => {
      const existing = metaLine.querySelector('.media-resolution')
      if (existing) existing.remove()
      if (!video.videoWidth || !video.videoHeight) return
      // The box parser already showed resolution/duration when moov was in the
      // read prefix; only fill them in when the header lacked that information.
      if (/\d+×\d+/.test(metaLine.textContent)) return
      metaLine.appendChild(
        createElement('span', {
          className: 'media-resolution',
          textContent: `${video.videoWidth}×${video.videoHeight} · 时长 ${Math.round(video.duration || 0)} 秒`
        })
      )
    })

    video.addEventListener('ended', () => {
      if (!video.loop && playlist.length > 1) playAdjacent(1)
    })

    video.addEventListener('error', () => {
      const entry = playlist[currentIndex]
      if (!entry) return
      // The CSP violation event can be dispatched after the media error event,
      // so give it a beat before deciding the cause.
      clearTimeout(errorTimer)
      errorTimer = setTimeout(() => {
        if (playlist[currentIndex] !== entry) return
        showProblem(
          describePlaybackProblem({
            fileName: entry.name,
            errorCode: video.error?.code ?? null,
            errorMessage: video.error?.message || '',
            container: entry.analysis?.container || null,
            tracks: entry.tracks,
            cspBlocked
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

    const playerBody = createElement('div', { className: 'media-player-body' }, [video, title, metaLine, problemBox, controls])
    const playerSection = createSection('播放器', playerBody)

    container.append(wrap, status, playerSection, playlistSection)

    return () => {
      document.removeEventListener('securitypolicyviolation', onCspViolation)
      clearTimeout(errorTimer)
      video.pause()
      video.removeAttribute('src')
      video.load()
      revokeUrls(objectUrls)
      objectUrls = []
      playlist = []
    }
  }
}
