// 播放失败诊断。
//
// <video>/<audio> 只暴露 MEDIA_ERR_* 错误码，无法区分「编码不支持」「文件损坏」
// 和「站点 CSP 拦截了 blob: 地址」——三者都会表现为 MEDIA_ERR_SRC_NOT_SUPPORTED。
// 这里把 sniff 得到的容器/轨道信息与错误码组合起来，给出具体原因和可直接复制的
// ffmpeg 命令。全部是纯函数，方便单元测试，也避免把判断逻辑散落在两个播放器里。

const HEVC_DETAIL = 'H.265/HEVC 需要独立解码器：Chrome、Firefox 默认都不包含，只有 Safari 和带硬件解码的 Windows/macOS 可以播放。'

const MPEG4_VISUAL_DETAIL = 'MPEG-4 Visual（DivX/Xvid 时代）几乎已从所有浏览器中移除。'

const CONTAINER_DETAIL = {
  mkv: 'MKV 只是容器：Chrome 的部分版本能读，Firefox/Safari 不能。既然当前浏览器打不开，把它重新封装成 MP4 最稳妥。',
  avi: 'AVI 是较老的容器，浏览器普遍不再解析，需要重新封装为 MP4。',
  asf: 'ASF/WMV 是 Windows Media 的老容器，浏览器不支持。',
  flv: 'FLV 主要配合 Flash 使用，浏览器不再支持。',
  rm: 'RealMedia 需要 RealPlayer 解码器，浏览器不支持。',
  'mpeg-ts': 'MPEG-TS 主要用于广播/流媒体分片，浏览器只能通过 HLS/DASH 间接播放，直接拖入通常失败。'
}

// 文件名可能带引号或反斜杠，直接拼进命令会破坏引号配对。
function escapeForDoubleQuotes(value) {
  return String(value).replace(/(["\\$`])/g, '\\$1')
}

function baseName(fileName) {
  const dot = String(fileName).lastIndexOf('.')
  return dot > 0 ? String(fileName).slice(0, dot) : String(fileName || 'input')
}

// `video` / `audio` 取 'copy' 或要使用的编码器，例如：
//   buildFfmpegCommand({ fileName: 'a.mkv', video: 'libx264', audio: 'aac' })
//   -> ffmpeg -i "a.mkv" -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "a-h264.mp4"
export function buildFfmpegCommand({ fileName = 'input.mp4', video = 'copy', audio = 'copy', outputExtension = 'mp4' } = {}) {
  const parts = ['ffmpeg', '-i', `"${escapeForDoubleQuotes(fileName)}"`]
  if (video === 'copy') {
    parts.push('-c:v', 'copy')
  } else {
    // yuv420p keeps the output inside what every browser can decode (10-bit
    // and 4:2:2/4:4:4 sources otherwise keep failing after a plain re-encode).
    parts.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p')
  }
  if (audio === 'copy') {
    parts.push('-c:a', 'copy')
  } else if (audio === 'libmp3lame') {
    parts.push('-c:a', 'libmp3lame', '-b:a', '320k')
  } else {
    parts.push('-c:a', 'aac', '-b:a', '192k')
  }
  if (outputExtension === 'mp4') parts.push('-movflags', '+faststart')
  const suffix = video !== 'copy' ? '-h264' : audio === 'libmp3lame' ? '-mp3' : audio === 'copy' ? '-remux' : '-fixed'
  parts.push(`"${escapeForDoubleQuotes(`${baseName(fileName)}${suffix}.${outputExtension}`)}"`)
  return parts.join(' ')
}

// 播放前的预判：轨道编码已被探测为「当前浏览器解不了」时提示，但不阻止播放
// （同一文件在另一台设备/浏览器上可能正常）。返回 null 表示没有已知问题。
export function describeCodecWarning(tracks = []) {
  const video = tracks.find(track => track.kind === 'video' && track.supported === false)
  if (video) {
    if (video.fourcc === 'hvc1' || video.fourcc === 'hev1') {
      return '该文件的视频编码是 H.265/HEVC，当前浏览器通常无法播放（Safari 或带硬件解码的设备可以）。下方仍会尝试播放。'
    }
    if (video.fourcc === 'mp4v') {
      return '该文件的视频编码是 MPEG-4 Visual，现代浏览器基本无法解码，建议转码为 H.264。'
    }
    return `该文件的视频编码（${video.codec}）在当前浏览器中不可用，尝试播放若失败需要转码。`
  }
  const audio = tracks.find(track => track.kind === 'audio' && track.supported === false)
  if (audio) return `该文件的音频编码（${audio.codec}）在当前浏览器中不可用，可能出现无声或无法播放。`
  return null
}

// 主入口：把一次加载失败翻译成「原因 + 建议 + 可复制命令」。
// - cspBlocked: 页面 securitypolicyviolation 是否报告过 media-src 拦截
// - container/tracks: analyze()/parseIsoBmff() 的结果（可能为空：moov 在尾部）
export function describePlaybackProblem({
  fileName = '',
  errorCode = null,
  errorMessage = '',
  container = null,
  tracks = [],
  cspBlocked = false,
  mediaKind = 'video'
} = {}) {
  // Audio tools must not suggest wrapping a failed MP3 into an MP4.
  const audioOnly = mediaKind === 'audio'
  const videoTrack = tracks.find(track => track.kind === 'video')
  const audioTrack = tracks.find(track => track.kind === 'audio')
  const unsupportedVideo = Boolean(videoTrack && videoTrack.supported === false)
  const unsupportedAudio = Boolean(audioTrack && audioTrack.supported === false)
  const encrypted = tracks.some(track => track.encrypted)
  const containerName = container?.name || '该文件'

  // 1. 站点配置问题优先：此时文件完全没问题，任何转码建议都是误导。
  if (cspBlocked) {
    return {
      title: '站点安全策略（CSP）拦截了本地媒体地址',
      detail:
        '浏览器拒绝从 blob: 加载文件，这是本站的部署配置问题（CSP 缺少 media-src blob:），与文件编码无关，转码也不会有帮助。刷新后仍然出现请联系站点维护者。',
      command: null
    }
  }

  if (encrypted) {
    return {
      title: '文件受 DRM 加密',
      detail: '轨道使用 encv/enca 加密样本，播放需要许可证，浏览器无法在本地直接解码。',
      command: null
    }
  }

  // 2. 容器本身不被支持。
  if (container && !container.native) {
    const remuxHint =
      !unsupportedVideo && !unsupportedAudio ? '轨道编码本身可以播放，所以只需重新封装（-c copy）即可，不必重新编码画质。' : ''
    const detail = [CONTAINER_DETAIL[container.id] || '该容器不在浏览器原生支持范围内。', remuxHint].filter(Boolean).join('')
    return {
      title: `${containerName} 容器无法直接播放`,
      detail,
      command: audioOnly
        ? buildFfmpegCommand({ fileName, video: 'copy', audio: 'libmp3lame', outputExtension: 'mp3' })
        : buildFfmpegCommand({
            fileName,
            video: unsupportedVideo ? 'libx264' : 'copy',
            audio: unsupportedAudio ? 'aac' : 'copy',
            outputExtension: 'mp4'
          })
    }
  }

  // 3. 容器没问题，是轨道编码解不了 —— 这正是「.mp4 却提示无法解码」的常见原因。
  if (unsupportedVideo) {
    const detail =
      videoTrack.fourcc === 'hvc1' || videoTrack.fourcc === 'hev1'
        ? HEVC_DETAIL
        : videoTrack.fourcc === 'mp4v'
          ? MPEG4_VISUAL_DETAIL
          : `${videoTrack.codec} 解码器在当前浏览器中不可用。`
    return {
      title: `视频编码 ${videoTrack.codec} 无法解码`,
      detail: `${containerName} 容器本身是受支持的，问题出在视频编码。${detail}`,
      command: buildFfmpegCommand({ fileName, video: 'libx264', audio: unsupportedAudio ? 'aac' : 'copy' })
    }
  }

  if (!videoTrack && unsupportedAudio) {
    return {
      title: `音频编码 ${audioTrack.codec} 无法解码`,
      detail: '浏览器缺少该音频解码器（APE、TTA、WavPack、Musepack 等无损/老格式都需要先转换成 MP3/AAC/FLAC）。',
      command: buildFfmpegCommand({ fileName, video: 'copy', audio: 'libmp3lame', outputExtension: 'mp3' })
    }
  }

  // 4. 兜底：按 MediaError 错误码解释。
  if (errorCode === 2) {
    return {
      title: '读取文件失败（MEDIA_ERR_NETWORK）',
      detail: '浏览器读取本地文件时出错：文件可能已被移动、删除，或读取被中断。',
      command: null
    }
  }

  if (errorCode === 3) {
    return {
      title: '解码失败（MEDIA_ERR_DECODE）',
      detail: '文件头能解析，但解码数据时出错：常见于 10-bit / 4:2:2 / 4:4:4 的 H.264、异常编码参数，或下载不完整的文件。',
      command: buildFfmpegCommand({ fileName, video: 'libx264', audio: 'copy' })
    }
  }

  if (errorCode === 4) {
    const known = [videoTrack, audioTrack].filter(Boolean)
    if (known.length) {
      const summary = known.map(track => `${track.kind === 'video' ? '视频' : '音频'} ${track.codec}`).join('、')
      return {
        title: '浏览器无法加载该媒体源（MEDIA_ERR_SRC_NOT_SUPPORTED）',
        detail: `已识别到${summary}，看起来都是常见编码：更可能是文件损坏、扩展名与实际格式不符，或站点 CSP 未允许 blob: 媒体地址。`,
        command: null
      }
    }
    return {
      title: '浏览器无法加载该媒体源（MEDIA_ERR_SRC_NOT_SUPPORTED）',
      detail: '容器或编码无法识别，也可能是扩展名与实际格式不符（例如把 MKV 改名成 .mp4）。',
      command: audioOnly
        ? buildFfmpegCommand({ fileName, video: 'copy', audio: 'libmp3lame', outputExtension: 'mp3' })
        : buildFfmpegCommand({ fileName, video: 'libx264', audio: 'aac' })
    }
  }

  return {
    title: '播放失败',
    detail: errorMessage ? `浏览器返回：${errorMessage}` : '未知错误，可以尝试重新选择文件，或先转码为 H.264 + MP4。',
    command: null
  }
}
