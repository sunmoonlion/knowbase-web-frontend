import { describe, expect, it } from 'vitest'

import { destinations } from '@/lib/cross-app/destinations'
import { crossAppHref } from '@/lib/cross-app/links'

describe('where knowledge takes people', () => {
  it('limits navigation to registered destinations and forbids return URLs', () => {
    expect(destinations).toEqual({
      'knowservice.usage': {
        target: 'knowservice',
        segments: ['dashboard'],
        params: ['section', 'currency', 'usage_ref'],
      },
      'knowservice.center': { target: 'knowservice', segments: ['dashboard'], params: ['section'] },
      'knowbench.verification': {
        target: 'knowbench',
        segments: ['dashboard'],
        params: ['verification'],
      },
      'knowbench.materialUse': {
        target: 'knowbench',
        segments: ['dashboard'],
        params: ['material_use'],
      },
      'knowbench.reading': { target: 'knowbench', segments: ['dashboard'], params: ['reading'] },
      'knowbench.delivery': { target: 'knowbench', segments: ['workbench'] },
      'knowmart.knowledge': { target: 'knowmart', segments: ['knowledge'] },
      'knowmart.knowbots': { target: 'knowmart', segments: ['knowbots'], params: ['kind'] },
      'knowlab.frozen': { target: 'knowlab', segments: ['studio', ':method'], params: ['frozen'] },
      'knowlab.studio': { target: 'knowlab', segments: ['studio'], params: ['method_kind'] },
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
    for (const destination of [
      destinations['knowservice.usage'],
      destinations['knowmart.knowledge'],
      destinations['knowmart.knowbots'],
      destinations['knowlab.studio'],
      destinations['knowlab.frozen'],
    ]) {
      expect(() =>
        crossAppHref({
          ...entry,
          links: {
            app: 'knowbase',
            targets: { [destination.target]: { web_base_url: 'https://catalog.example' } },
          },
          destination,
          values: { q: 'private' },
        }),
      ).toThrow()
    }
    const method = '10b38a5a-decd-463a-ad29-914b4b81d4aa'
    expect(
      crossAppHref({
        ...entry,
        links: { app: 'knowbase', targets: { knowlab: { web_base_url: 'https://lab.example' } } },
        destination: destinations['knowlab.frozen'],
        values: { method, frozen: '4' },
      }),
    ).toBe('https://lab.example/zh-CN/studio/' + method + '?frozen=4&from=knowbase')
    expect(crossAppHref({ ...entry, links: { app: 'knowbase', targets: {} } })).toBeNull()
    expect(() =>
      crossAppHref({ ...entry, values: { return_url: 'https://elsewhere.example' } }),
    ).toThrow()
  })
})
