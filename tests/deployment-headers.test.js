// Deployment headers are part of the app's behavior: the media tools play local
// files through blob: URLs, and `default-src 'self'` without an explicit
// `media-src` makes every <video>/<audio> load fail with
// MEDIA_ERR_SRC_NOT_SUPPORTED — which the UI then misreported as "the codec is
// unsupported". Keep this regression test in the suite so the header cannot be
// trimmed back by accident.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// jsdom turns import.meta.url into an http URL, so resolve from the repo root.
const HEADERS = JSON.parse(readFileSync(resolve(process.cwd(), 'edgeone.json'), 'utf8'))
const GLOBAL_RULES = HEADERS.headers.find(rule => rule.source === '/*')
const CSP = GLOBAL_RULES?.headers.find(header => header.key === 'Content-Security-Policy')?.value || ''

const directive = name => {
  const match = CSP.split(';').map(part => part.trim()).find(part => part.startsWith(`${name} `))
  return match ? match.slice(name.length).trim() : null
}

describe('deployment CSP', () => {
  it('allows blob: and data: media so local files can play', () => {
    expect(CSP).not.toBe('')
    expect(directive('media-src')).toContain("'self'")
    expect(directive('media-src')).toContain('blob:')
    expect(directive('media-src')).toContain('data:')
  })

  it('keeps the rest of the policy strict', () => {
    expect(directive('default-src')).toBe("'self'")
    expect(directive('script-src')).toContain("'self'")
    expect(directive('script-src')).not.toContain('unsafe-eval')
    expect(directive('object-src')).toBe("'none'")
    expect(directive('worker-src')).toContain('blob:')
  })

  it('applies the same policy to every Vite chunk path', () => {
    // A `/assets/*` rule only setting Cache-Control must not shadow the CSP.
    for (const rule of HEADERS.headers) {
      const policy = rule.headers.find(header => header.key === 'Content-Security-Policy')
      if (policy) expect(policy.value).toBe(CSP)
    }
  })
})
