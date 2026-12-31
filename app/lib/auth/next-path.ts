import { crossAppNamePattern, crossAppRefPattern } from '@/contracts/cross-app'
import { libraryLocation, uuidPattern } from '../library-location'
import fields from './return-fields.json'

type Query = Record<string, string | string[] | undefined>
export type PageLocation = { params: Promise<{ locale: string }>; searchParams: Promise<Query> }

// Generated field names come from KnowBase core.web_return.RETURN_FIELDS.
// Keep duplicates for pages that reject conflicting scope or subscription revisions.
function locationPath(locale: string, page: keyof typeof fields, entries: URLSearchParams): string {
  const path = `/${locale}/${page}`
  const query = new URLSearchParams()
  for (const [key, value] of entries) {
    if ((fields[page] as string[]).includes(key)) query.append(key, value)
  }
  if (page === 'upload') {
    const source = query.get('from')
    const ref = query.get('ref')
    if (
      (source !== null &&
        (!crossAppNamePattern.test(source) ||
          query.getAll('from').length !== 1 ||
          query.has('folder'))) ||
      ['folder', 'batch'].some(
        (key) =>
          query.has(key) &&
          (!uuidPattern.test(query.get(key) ?? '') || query.getAll(key).length !== 1),
      ) ||
      (ref !== null &&
        (!source || !crossAppRefPattern.test(ref) || query.getAll('ref').length !== 1))
    )
      return path
  }
  if (page === 'resume' && (query.size !== 1 || !uuidPattern.test(query.get('ref') ?? '')))
    return path
  if (
    page === 'settings' &&
    (query.size !== 1 || !uuidPattern.test(query.get('preferenceOperation') ?? ''))
  )
    return path
  if (page === 'library' && !libraryLocation(entries)) return path
  return query.size ? `${path}?${query}` : path
}

export function pagePath(locale: string, page: keyof typeof fields, query: Query): string {
  const params = new URLSearchParams()
  for (const key of fields[page]) {
    const value = query[key]
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item))
    else if (value !== undefined) params.append(key, value)
  }
  // 旧订单地址没有成交依据。仅在筛选前识别来源，不把来源带入登录事务。
  if (page === 'library' && [query.from].flat().includes('knowmart')) params.set('from', 'knowmart')
  return locationPath(locale, page, params)
}

export function nextPath(locale: string, wanted?: string | null): string {
  const fallback = `/${locale}/library`
  if (typeof wanted !== 'string' || wanted.length > 1024 || !wanted.startsWith(`/${locale}/`))
    return fallback
  if (wanted.includes('//') || wanted.includes('\\') || /[\u0000-\u001f\u007f]/.test(wanted))
    return fallback
  const target = wanted.split('#', 1)[0]
  const path = target.split('?', 1)[0]
  const query = target.slice(path.length + 1)
  const name = path.slice(locale.length + 2)
  if (name.startsWith('supply/') && uuidPattern.test(name.slice(7))) return path
  const page = name === 'dashboard' ? 'library' : name
  if (!Object.hasOwn(fields, page) || page === 'supply') return fallback
  return locationPath(locale, page as keyof typeof fields, new URLSearchParams(query))
}

export function loginPath(locale: string, next?: string | null): string {
  const base = `/${locale}/login`
  return next ? `${base}?next=${encodeURIComponent(nextPath(locale, next))}` : base
}
