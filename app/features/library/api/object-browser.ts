'use client'

import { useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiClientError, requestJson } from '@/lib/common/api-client'
import { type GraphAPI, suffix, feedbackQueries, graphOptions } from '@/lib/object-queries'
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
import {
  feedbackReceipt,
  type FeedbackReceipt,
  type Message,
  type Reply,
} from '@/contracts/object-feedback'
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
export function useExplanation(
  actor: string,
  domain: string,
  item: Pick<Explanation, 'assertion' | 'revision' | 'basis'>,
  at: string,
) {
  return useQuery({
    ...graphOptions,
    queryKey: ['object', actor, domain, item.assertion, item.revision, item.basis, at],
    queryFn: () => explain(domain, item.assertion, at),
  })
}
async function explain(domain: string, assertion: string, at: string): Promise<Explanation> {
  const result = await read(
    explanation,
    root + '/' + domain + '/assertions/' + assertion + suffix({ at }),
  )
  if (result.assertion !== assertion || result.evidence.length !== result.basis)
    throw new Error('Different assertion')
  return result
}
type Target = { domain: string; claim: Explanation; source: Citation; at: string }
type Issue = 'conflict' | 'storage' | 'unknown' | 'closed' | 'latest' | 'missing' | 'invalid'
export type EvidenceReader = {
  receipt?: Excerpt
  pending: string | null
  issue?: Exclude<Issue, 'conflict'>
  busy: boolean
  current?: string
  visit: (target: Target) => Promise<void>
  lookup: (operation: string) => Promise<void>
}

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

function useGraphRequest<I extends object, R extends { operation: string }>(
  actor: string,
  kind: 'read' | 'feedback',
  exchange: (operation: string, target?: I) => Promise<R>,
  tag?: (input: I) => string,
) {
  const client = useQueryClient()
  const key = 'library.graph.' + kind + '.' + actor
  // Initial HTML has no browser storage. Keep a live request in memory
  // even if the browser stops allowing storage access after dispatch.
  const [inFlight, track] = useState<string | null>(null)
  const restored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return sessionStorage.getItem(key)
      } catch {
        return null
      }
    },
    () => null,
  )
  const pending = inFlight ?? restored
  const [receipt, show] = useState<R>()
  const [current, setCurrent] = useState<string>()
  const [issue, report] = useState<Issue>()
  const [busy, working] = useState(false)
  const guard = useRef(false)

  async function run(operation: string, target?: I): Promise<void> {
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
      try {
        if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key)
        track(null)
      } catch {
        report('storage')
      }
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
      let reply: R
      try {
        reply = await exchange(operation, target)
        if (reply.operation !== operation) throw Error('Unexpected operation')
      } catch (error) {
        if (
          error instanceof ApiClientError &&
          error.problem.code !== 'unexpected_response' &&
          [400, 401, 403, 404, 409, 422].includes(error.status)
        ) {
          if (target && error.problem.code !== 'read_already_recorded') clear()
          report(
            !target
              ? 'missing'
              : kind === 'feedback' && error.status === 409
                ? 'conflict'
                : 'closed',
          )
          if (target) await client.invalidateQueries({ queryKey: ['object'] })
        } else report(target || pending ? 'unknown' : 'missing')
        return
      }
      show(reply)
      clear()
      setCurrent(target ? tag?.(target) : undefined)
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
    saved: receipt,
    current,
    outstanding: pending,
    issue,
    busy,
    send: (target: I, operation = crypto.randomUUID()) => run(operation, target),
    lookup: (key: string) => run(key),
  }
}

export function useEvidenceReader(actor: string, csrfToken: string): EvidenceReader {
  const op = useGraphRequest<Target, Excerpt>(
    actor,
    'read',
    async (operation, target) => {
      const reply = target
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
        target
          ? reply.support !== target.source.id ||
            reply.domain !== target.domain ||
            reply.edition !== target.source.edition ||
            reply.version !== target.source.version ||
            reply.assertion !== target.claim.assertion ||
            reply.content === null
          : reply.content !== null
      )
        throw new Error('Evidence receipt changed')
      return reply
    },
    (target) => target.claim.digest,
  )
  return {
    busy: op.busy,
    issue: op.issue === 'conflict' ? 'closed' : op.issue,
    receipt: op.saved,
    current: op.current,
    pending: op.outstanding,
    visit: op.send,
    lookup: op.lookup,
  }
}
type Report = Message & { domain: string; assertion: string; support: string; at: string | null }
type ReportOrReply = Report | Reply

export function useFeedback(actor: string, csrfToken: string) {
  const op = useGraphRequest<ReportOrReply, FeedbackReceipt>(
    actor,
    'feedback',
    async (operation, target) => {
      if (!target) {
        const receipt = await read(feedbackReceipt, root + '/feedback-receipts/' + operation)
        if (receipt.action !== 'report' && receipt.action !== 'supplement')
          throw Error('Unexpected action')
        return receipt
      }
      const { message, expected, digest, disclose } = target
      const body = { operation, message, expected, digest, disclose }
      const initial = 'assertion' in target
      const url = initial
        ? root + '/' + target.domain + '/assertions/' + target.assertion + '/feedback'
        : root + '/feedback/' + target.feedback
      const receipt = parse(
        feedbackReceipt,
        await requestJson<unknown>(url, {
          method: 'POST',
          csrfToken,
          body: initial ? { ...body, at: target.at, support: target.support } : body,
        }),
      )
      if (
        initial
          ? receipt.domain !== target.domain ||
            receipt.revision !== 1 ||
            receipt.action !== 'report'
          : receipt.feedback !== target.feedback ||
            receipt.action !== 'supplement' ||
            receipt.revision !== expected + 1
      )
        throw Error('Different feedback')
      return receipt
    },
  )
  const [draft, edit] = useState<{
    domain: string
    assertion: string
    revision: number
    basis: number
    at: string
    support: string
    operation?: string
  }>()
  if (draft?.operation && op.saved?.operation === draft.operation) edit(undefined)
  return {
    draft,
    edit,
    api: feedbackQueries({ scope: actor, root, read }),
    work: { ...op, send: (value: Reply) => op.send(value) },
    report: (value: Report) => {
      const operation = crypto.randomUUID()
      edit((current) => current && { ...current, operation })
      return op.send(value, operation)
    },
  }
}
export type Feedback = ReturnType<typeof useFeedback>
