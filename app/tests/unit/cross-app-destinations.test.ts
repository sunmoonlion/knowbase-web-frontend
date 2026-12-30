import { describe, expect, it } from 'vitest'

import { destinations } from '@/lib/cross-app/destinations'
import { crossAppHref } from '@/lib/cross-app/links'

describe('where knowledge takes people', () => {
  it('limits the account menu to registered destinations and forbids return URLs', () => {
    expect(destinations).toEqual({
      'knowservice.center': { target: 'knowservice', segments: ['dashboard'], params: ['section'] },
      'knowbench.reading': { target: 'knowbench', segments: ['dashboard'], params: ['reading'] },
      'knowbench.delivery': { target: 'knowbench', segments: ['workbench'] },
      'knowbase.library': { target: 'knowbase', segments: ['library'] },
    })
    const entry = {
      locale: 'zh-CN',
      links: {
        app: 'knowbase',
        targets: { knowservice: { web_base_url: 'https://service.example' } },
      },
      destination: destinations['knowservice.center'],
    }
    expect(crossAppHref({ ...entry, links: { app: 'knowbase', targets: {} } })).toBeNull()
    expect(() =>
      crossAppHref({ ...entry, values: { return_url: 'https://elsewhere.example' } }),
    ).toThrow()
  })
})
