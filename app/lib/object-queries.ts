import type { z } from 'zod'
import { thread, feedbackPage } from '@/contracts/object-feedback'
import type { Hit, Profile, Published } from '@/contracts/object-view'

export const graphOptions = {
  retry: false,
  gcTime: 0,
  refetchOnWindowFocus: 'always',
  refetchOnMount: 'always',
  refetchInterval: 30000,
} as const
type Page<T> = { items: T[]; next_cursor: string | null }
export type Link = Published & {
  state?: 'active' | 'inactive' | 'conflict' | 'checking' | 'updating'
  pending?: number
}
export type GraphAPI = {
  scope: string
  list: (suffix: string) => Promise<Page<Hit> & { entities?: string[] }>
  profile: (suffix: string) => Promise<Profile & { pending?: number }>
  links: (suffix: string) => Promise<Page<Link>>
}
export function suffix(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value)
  return query.size ? '?' + query.toString() : ''
}

type Options = {
  domain?: string
  scope: string
  root: string
  read: <T>(schema: z.ZodType<T>, path: string) => Promise<T>
}
export function feedbackQueries({ domain, scope, root, read }: Options) {
  const base = root + (domain ? '/' + domain : '') + '/feedback'
  return {
    scope,
    async list(params: string) {
      const page = await read(feedbackPage, base + params)
      if (domain && page.items.some((t) => t.domain !== domain)) throw Error('Incorrect domain')
      return page
    },
    async details(key: string) {
      const value = await read(thread, base + '/' + key)
      if (value.feedback !== key || (domain && value.domain !== domain))
        throw Error('Different feedback')
      return value
    },
  }
}
export type FeedbackQueries = ReturnType<typeof feedbackQueries>
