'use client'

import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiClientError, requestJson } from '@/lib/common/api-client'
import { type GraphAPI, suffix } from '@/lib/object-queries'
import {
  area,
  records,
  profile,
  connections,
  explanation,
  id,
  excerpt,
  type Area,
  type Excerpt,
  type Citation,
  type Explanation,
} from '@/contracts/object-view'
import { BASE, get as read, parse } from './library'

const root = BASE + '/objects'
export function areas(): Promise<Area[]> {
  return read(area.array(), root)
}
export function graph(actor: string, domain: string): GraphAPI {
  const path = root + '/' + domain
  return {
    scope: actor + '/' + domain,
    list: (url) => read(records, path + url),
    profile: (url) => read(profile, path + url),
    links: (url) => read(connections, path + url),
  }
}
export async function explain(domain: string, assertion: string, at: string): Promise<Explanation> {
  const result = await read(
    explanation,
    root + '/' + domain + '/assertions/' + assertion + suffix({ at }),
  )
  if (result.assertion !== assertion || result.evidence.length !== result.basis)
    throw new Error('Different assertion')
  return result
}
type Target = { domain: string; claim: Explanation; source: Citation; at: string }
type Issue = 'storage' | 'unknown' | 'closed' | 'latest' | 'missing' | 'invalid'
export type EvidenceReader = {
  receipt?: Excerpt
  pending: string | null
  issue?: Issue
  busy: boolean
  current?: string
  visit: (target: Target) => Promise<void>
  lookup: (operation: string) => Promise<void>
}

export function useEvidenceReader(actor: string, csrfToken: string): EvidenceReader {
  const client = useQueryClient()
  const key = 'library.graph.read.' + actor
  const [pending, track] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [receipt, show] = useState<Excerpt>()
  const [current, setCurrent] = useState<string>()
  const [issue, report] = useState<Issue>()
  const [busy, working] = useState(false)
  const guard = useRef(false)

  async function run(operation: string, target?: Target): Promise<void> {
    if (guard.current || !actor || (pending && (target || operation !== pending))) return
    if (!id.safeParse(operation).success) {
      report('invalid')
      return
    }
    guard.current = true
    working(true)
    report(undefined)
    show(undefined)
    setCurrent(undefined)
    function clear(): void {
      if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
      track(null)
    }
    try {
      if (target) {
        try {
          const existing = sessionStorage.getItem(key)
          if (existing) {
            track(existing)
            report('unknown')
            return
          }
          sessionStorage.setItem(key, operation)
        } catch {
          report('storage')
          return
        }
        track(operation)
      }
      let reply: Excerpt
      try {
        reply = target
          ? parse(
              excerpt,
              await requestJson<unknown>(
                root + '/' + target.domain + '/assertions/' + target.claim.assertion + '/read',
                {
                  method: 'POST',
                  csrfToken,
                  body: {
                    operation,
                    support: target.source.id,
                    digest: target.claim.digest,
                    at: target.at || null,
                  },
                },
              ),
            )
          : await read(excerpt, root + '/reads/' + operation)
        if (
          reply.operation !== operation ||
          (target
            ? reply.support !== target.source.id ||
              reply.domain !== target.domain ||
              reply.edition !== target.source.edition ||
              reply.version !== target.source.version ||
              reply.assertion !== target.claim.assertion ||
              reply.content === null
            : reply.content !== null)
        )
          throw new Error('Evidence receipt changed')
      } catch (error) {
        if (
          error instanceof ApiClientError &&
          error.problem.code !== 'unexpected_response' &&
          [400, 401, 403, 404, 409, 422].includes(error.status)
        ) {
          if (target && error.problem.code !== 'read_already_recorded') clear()
          report(target ? 'closed' : 'missing')
          if (target) await client.invalidateQueries({ queryKey: ['object'] })
        } else report(target || pending ? 'unknown' : 'missing')
        return
      }
      show(reply)
      clear()
      setCurrent(target?.claim.digest)
      try {
        await client.refetchQueries(
          { queryKey: ['object'], type: 'active' },
          { throwOnError: true },
        )
      } catch {
        setCurrent(undefined)
        report('latest')
      }
    } finally {
      guard.current = false
      working(false)
    }
  }
  return {
    receipt,
    current,
    pending,
    issue,
    busy,
    visit: (target) => run(crypto.randomUUID(), target),
    lookup: (key) => run(key),
  }
}
