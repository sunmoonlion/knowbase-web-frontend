import { z } from 'zod'

// 跨应用跳转的约定（后端 app/domain/cross_app.py）。两边的规则逐字相同。
export const crossAppNamePattern = /^[a-z][a-z0-9-]{0,31}$/
export const crossAppRefPattern = /^[A-Za-z0-9._:-]{1,128}$/

const appName = z.string().regex(crossAppNamePattern)

const webAddress = z
  .string()
  .max(1024)
  .refine((value) => isPlainWebAddress(value), 'must be an absolute http(s) URL')

export const crossAppLinksSchema = z
  .object({
    // 这个应用自己的名字：带人去别的应用时，链接里的 from 写它
    app: appName,
    targets: z.record(appName, z.object({ web_base_url: webAddress }).strict()),
  })
  .strict()

export const uploadSourceSchema = z.strictObject({
  app: z.literal('knowbench'),
  expires: z.iso.datetime({ offset: true }),
  return_url: webAddress.optional(),
  prefill: z.strictObject({
    subject: z.string().min(1),
    doc_type: z.string().min(1).optional(),
    period_start: z.iso.date().optional(),
    period_end: z.iso.date().optional(),
    edition: z.string().min(1),
  }),
})

export type CrossAppLinks = z.infer<typeof crossAppLinksSchema>
export type UploadSource = z.infer<typeof uploadSourceSchema>

// null 为普通上传，空串为无法核验的来处。登录回跳和进入页面用同一判定。
export function uploadRef(query: Pick<URLSearchParams, 'getAll' | 'has'>): string | null {
  const sources = query.getAll('from')
  const refs = query.getAll('ref')
  if (!sources.length && !refs.length) return null
  return sources.length === 1 &&
    sources[0] === 'knowbench' &&
    refs.length === 1 &&
    /^[0-9a-f]{64}$/.test(refs[0]) &&
    !query.has('folder')
    ? refs[0]
    : ''
}

export function isPlainWebAddress(value: string): boolean {
  if (/[\s\\]/.test(value)) return false
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    parsed.hostname !== '' &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.hash === ''
  )
}
