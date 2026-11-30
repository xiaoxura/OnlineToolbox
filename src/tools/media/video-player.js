// 本地视频播放器：拖入视频文件，在浏览器内直接播放。
// 额外提供分辨率显示与播放速度调节。文件不会上传到任何服务器。

import '../../styles/tools/drop-area.css'
import '../../styles/tools/media.css'
import { createElement, createSection } from '../../utils/dom.js'
import { sniffContainer, CONTAINER_INFO } from './media-sniff.js'
import { createMediaDropArea, createFormatChip, formatMediaSize, readPrefix, revokeUrls } from './media-ui.js'
import icons from '../../icons.js'

const PREFIX_LIMIT = 256 * 1024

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

    const { area } = createMediaDropArea({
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
        const entry = { file, url, name: file.name, size: file.size, sniffed: null }
        playlist.push(entry)
        readPrefix(file, PREFIX_LIMIT)
          .then(bytes => {
            const id = sniffContainer(bytes)
            entry.sniffed = id
              ? { id, ...CONTAINER_INFO[id], native: ['mp4', 'webm', 'mov', 'ogg-vorbis', 'ogg-opus', 'flac', 'wav', 'mp3'].includes(id) }
              : null
          })
          .catch(() => {})
          .finally(() => renderPlaylist())
      }
      status.textContent = `已加入 ${playlist.length} 个文件`
      renderPlaylist()
      if (currentIndex < 0 && playlist.length) playIndex(0)
    }

    function renderPlaylist() {
      playlistElement.textContent = ''
      playlist.forEach((entry, index) => {
        const chip = createFormatChip(entry.sniffed)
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

    function playIndex(index) {
      if (!playlist.length) return
      const entry = playlist[(index + playlist.length) % playlist.length]
      currentIndex = playlist.indexOf(entry)
      video.src = entry.url
      title.textContent = `${currentIndex + 1}/${playlist.length} · ${entry.name}`
      metaLine.textContent = ''
      if (entry.sniffed) {
        metaLine.appendChild(createFormatChip(entry.sniffed))
        if (!entry.sniffed.native) {
          metaLine.appendChild(
            createElement('span', {
              className: 'media-warning',
              textContent: '该格式浏览器原生不支持（MKV/AVI/WMV/FLV 等），若黑屏请先转码为 MP4/WebM'
            })
          )
        }
      }
      video.play().catch(() => {})
      renderPlaylist()
    }

    function playAdjacent(delta) {
      if (!playlist.length) return
      playIndex((currentIndex + delta + playlist.length) % playlist.length)
    }

    video.addEventListener('loadedmetadata', () => {
      const existing = metaLine.querySelector('.media-resolution')
      if (existing) existing.remove()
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
      metaLine.appendChild(
        createElement('span', {
          className: 'media-warning',
          textContent: '无法解码该文件：可能是编码（如 HEVC）或容器（MKV/AVI/RMVB）不受支持，建议先用 ffmpeg 转码为 H.264 + MP4。'
        })
      )
    })

    const playerBody = createElement('div', { className: 'media-player-body' }, [video, title, metaLine, controls])
    const playerSection = createSection('播放器', playerBody)

    container.append(area, status, playerSection, playlistSection)

    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      revokeUrls(objectUrls)
      objectUrls = []
      playlist = []
    }
  }
}
