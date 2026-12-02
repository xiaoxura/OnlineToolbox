// 音频信息识别：读取文件头，识别容器/编码、采样率、声道、位深、时长与基础标签。
// 只读取文件的前若干 KB，纯本地分析，不联网。

import '../../styles/tools/drop-area.css'
import '../../styles/tools/media.css'
import { createElement, createSection, createTableScroll } from '../../utils/dom.js'
import { analyze } from './media-sniff.js'
import { createMediaDropArea, createFormatChip, probeCodecSupport, readPrefix } from './media-ui.js'
import icons from '../../icons.js'

// MP4 的 moov 可能在尾部，多读一些；其余格式几 KB 足够。
const PREFIX_LIMIT = 1024 * 1024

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

export default {
  render(container) {
    const status = createElement('p', {
      className: 'media-status',
      role: 'status',
      'aria-live': 'polite',
      textContent: '选择一个音频文件，仅读取文件头（前 1 MB）进行本地分析。'
    })

    const resultWrap = createElement('div', { className: 'media-info-result' })
    const emptyHint = createElement('p', { className: 'media-empty', textContent: '尚未选择文件' })

    const { wrap } = createMediaDropArea({
      icon: icons['audio-info'],
      title: '选择音频文件',
      text: '也可以把文件拖放到此处；分析在浏览器内完成，不会上传',
      accept: AUDIO_EXTENSIONS.join(',') + ',audio/*',
      multiple: false,
      onFiles: handleFile
    })

    function handleFile(files) {
      const file = files[0]
      if (!file) return
      emptyHint.textContent = '正在分析…'
      resultWrap.textContent = ''
      readPrefix(file, PREFIX_LIMIT)
        .then(bytes => {
          const result = analyze(bytes, {
            fileSize: file.size,
            hintExt: file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : ''
          })
          renderResult(file, result)
        })
        .catch(() => {
          emptyHint.textContent = '读取文件失败，请重试。'
        })
    }

    function renderResult(file, result) {
      emptyHint.hidden = true
      resultWrap.textContent = ''

      const summary = createElement('div', { className: 'media-info-summary' }, [
        createFormatChip(result.container),
        createElement('span', { className: 'media-info-filename', textContent: file.name }),
        createElement('span', { className: 'media-info-size', textContent: `${(file.size / 1024 / 1024).toFixed(2)} MB` })
      ])

      const rows = [...result.details]
      if (result.container) {
        rows.unshift(
          { label: '容器', value: result.container.name },
          { label: '常见扩展名', value: `.${result.container.ext}` },
          { label: 'MIME 类型', value: result.container.mime },
          { label: '浏览器原生解码', value: result.container.native ? '通常支持' : '不支持（需转码或专用解码器）' }
        )
      }
      if (result.codec) rows.unshift({ label: '编码', value: result.codec })
      // Codec-level support: MP4/MOV can carry codecs the browser cannot decode.
      for (const track of result.tracks || []) {
        const support = probeCodecSupport(track.fourcc)
        const kind = track.kind === 'video' ? '视频' : '音频'
        const supportText = support === null ? '未知' : support ? '可以播放' : '不支持（需转码）'
        rows.push({ label: `${kind}轨道（${track.fourcc.trim()}）`, value: `${track.codec} · 浏览器${supportText}` })
      }
      if (result.tags) {
        const tagMap = { title: '标题', artist: '艺术家', album: '专辑', year: '年份', genre: '流派' }
        for (const [key, label] of Object.entries(tagMap)) {
          if (result.tags[key]) rows.push({ label: `标签·${label}`, value: result.tags[key] })
        }
      }
      for (const warning of result.warnings) rows.push({ label: '提示', value: warning })

      const table = createElement('table', { className: 'media-info-table' }, [
        createElement(
          'tbody',
          {},
          rows.map(row =>
            createElement('tr', {}, [
              createElement('th', { scope: 'row', textContent: row.label }),
              createElement('td', { textContent: row.value })
            ])
          )
        )
      ])
      const tableScroll = createTableScroll(table, '音频信息表')
      resultWrap.append(summary, tableScroll)
    }

    const resultSection = createSection('识别结果', createElement('div', { className: 'media-info-body' }, [emptyHint, resultWrap]))

    container.append(wrap, status, resultSection)
  }
}
