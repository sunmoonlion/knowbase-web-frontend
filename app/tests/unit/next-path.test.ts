import { describe, expect, it } from 'vitest'

import { loginPath, nextPath } from '@/lib/auth/next-path'

describe('登录之后回到哪', () => {
  const fallback = '/zh-CN/library'
  it('只按唯一反馈号返回，不夹带正文或其他原事项', () => {
    const key = crypto.randomUUID()
    const location = fallback + '?feedback=' + key
    expect(nextPath('zh-CN', location + '&message=private')).toBe(location)
    for (const other of ['verification', 'feedback', 'material', 'correction'])
      expect(nextPath('zh-CN', location + '&' + other + '=' + key)).toBe(fallback)
    expect(nextPath('zh-CN', fallback + '?feedback=invalid')).toBe(fallback)
  })
  it('本站、本语言下的路径：原样回去，参数还在', () => {
    expect(nextPath('zh-CN', '/zh-CN/consents?view=received&days=30')).toBe(
      '/zh-CN/consents?view=received&days=30',
    )
  })
  it('只保留同一交付项，冲突时不能退到整单', () => {
    const event = crypto.randomUUID()
    const path = '/zh-CN/supply/' + event
    const line = crypto.randomUUID()
    expect(nextPath('zh-CN', path + '?line=' + line + '&body=x')).toBe(path + '?line=' + line)
    for (const invalid of [event, 'bad', line + '&line=' + line]) {
      expect(nextPath('zh-CN', path + '?line=' + invalid)).toBe(fallback)
    }
  })
  it('贡献按原版进入，查回只带一个原号', () => {
    const id = '81db5701-8a6a-4204-afaa-051bcc840e83'
    const path = '/zh-CN/contributions'
    for (const ref of [
      'application=' + id,
      'operation=' + id,
      'after=' + id,
      'material=' + id + '&version=4',
    ]) {
      expect(nextPath('zh-CN', path + '?' + ref + '&source=private')).toBe(path + '?' + ref)
    }
    for (const bad of [
      'material=' + id,
      'version=4',
      'operation=broken',
      'operation=' + id + '&operation=' + id,
      'application=' + id + '&operation=' + id,
    ]) {
      expect(nextPath('zh-CN', path + '?' + bad)).toBe(path)
    }
  })
  it('别的一律回默认页', () => {
    for (const bad of [
      undefined,
      null,
      '',
      'https://evil.example/zh-CN/x',
      '//evil.example/zh-CN/x',
      '/zh-CN//evil.example',
      '/en/requests', // 别的语言
      '/zh-CN\\evil',
      '/zh-CN/a\nb',
      '/zh-CN/login?next=/zh-CN/login',
      `/zh-CN/${'a'.repeat(3000)}`,
    ]) {
      expect(nextPath('zh-CN', bad)).toBe(fallback)
    }
  })
  it('去登录时把要回的地方带上', () => {
    expect(loginPath('zh-CN')).toBe('/zh-CN/login')
    expect(loginPath('zh-CN', '/zh-CN/consents?view=reads')).toBe(
      '/zh-CN/login?next=%2Fzh-CN%2Fconsents%3Fview%3Dreads',
    )
  })
})
