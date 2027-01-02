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
  list: (suffix: string) => Promise<Page<Hit>>
  profile: (suffix: string) => Promise<Profile & { pending?: number }>
  links: (suffix: string) => Promise<Page<Link>>
}
export function suffix(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value)
  return query.size ? '?' + query.toString() : ''
}
