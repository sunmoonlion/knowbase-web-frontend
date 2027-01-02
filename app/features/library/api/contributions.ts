'use client'

import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { detail, list, receipt, type Receipt, type Command } from '@/contracts/contributions'
import { ApiClientError, requestJson } from '@/lib/common/api-client'
import { BASE, keys, parse, LibraryContractError } from './library'

const path = BASE + '/contributions'
const scope = [...keys.all, 'contributions']
const lookup = { retry: false, gcTime: 0, refetchOnWindowFocus: true }

export function useApplications(
  after: string | null,
  material?: string,
): UseQueryResult<z.infer<typeof list>> {
  const args = new URLSearchParams()
  if (after) args.set('after', after)
  if (material) args.set('material', material)
  return useQuery({
    ...lookup,
    queryKey: [...scope, 'list', after, material],
    queryFn: async () => parse(list, await requestJson(path + (args.size ? '?' + args : ''))),
  })
}
export function useApplication(id: string): UseQueryResult<z.infer<typeof detail>> {
  return useQuery({
    ...lookup,
    queryKey: [...scope, 'application', id],
    queryFn: async () => {
      const result = parse(detail, await requestJson(path + '/' + id))
      if (result.application !== id) throw new LibraryContractError()
      return result
    },
  })
}
const resultState = { save: 'draft', submit: 'pending', withdraw: 'withdrawn', cancel: 'withdrawn' }
const check = (value: unknown, op: string, cmd?: Command): Receipt => {
  const reply = parse(receipt, value)
  if (
    reply.operation !== op ||
    (cmd &&
      (reply.application !== cmd.application ||
        reply.revision !== cmd.revision + 1 ||
        reply.state !== resultState[cmd.action] ||
        (cmd.action === 'save' &&
          (reply.material !== cmd.material || reply.version !== cmd.version))))
  )
    throw new LibraryContractError()
  return reply
}

type Issue = 'changed' | 'invalid' | 'storage' | 'denied'
export type Edit = { busy: boolean; submit: (command: Command) => Promise<void> }
export function useContributionAction(
  actor: string,
  csrfToken: string,
  operation?: string,
): Edit & { issue: Issue | undefined; id: string | undefined; saved: UseQueryResult<Receipt> } {
  const client = useQueryClient()
  const key = path + '/pending/' + actor
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<Issue>()
  const [pending, setPending] = useState<string | null>(() => {
    try {
      return typeof window === 'undefined' ? null : sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const id = pending ?? operation
  function settle(op: string): void {
    try {
      if (sessionStorage.getItem(key) === op) sessionStorage.removeItem(key)
    } catch {
      setIssue('storage')
    }
    setPending(null)
  }
  const saved = useQuery({
    ...lookup,
    queryKey: [...scope, 'receipt', actor, id],
    enabled: !!id && !busy,
    staleTime: Infinity,
    queryFn: async () => {
      const op = z.uuid().parse(id)
      const reply = check(await requestJson(path + '/receipts/' + op), op)
      return reply
    },
  })
  useEffect(() => {
    if (!id || saved.data?.operation !== id) return
    try {
      if (sessionStorage.getItem(key) === id) sessionStorage.removeItem(key)
    } catch {
      setIssue('storage')
    }
  }, [key, id, saved.data])
  async function submit(cmd: Command): Promise<void> {
    if (lock.current || (id && !saved.data) || issue === 'denied' || issue === 'changed') return
    lock.current = true
    const op = crypto.randomUUID()
    setIssue(undefined)
    try {
      const outstanding = sessionStorage.getItem(key)
      if (outstanding) {
        setPending(outstanding)
        lock.current = false
        return
      }
      sessionStorage.setItem(key, op)
      setBusy(true)
    } catch {
      setIssue('storage')
      lock.current = false
      return
    }
    try {
      const value = await requestJson(path, {
        method: 'POST',
        csrfToken,
        body: { operation: op, ...cmd },
      })
      const reply = check(value, op, cmd)
      client.setQueryData([...scope, 'receipt', actor, op], reply)
      setPending(op)
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        error.problem.code !== 'unexpected_response' &&
        [400, 401, 403, 404, 409, 422].includes(error.status)
      ) {
        settle(op)
        setIssue(
          error.status === 409
            ? 'changed'
            : [400, 422].includes(error.status)
              ? 'invalid'
              : 'denied',
        )
        return
      }
      // The original request may have succeeded. A lost reply only enables lookup.
      setPending(op)
    } finally {
      lock.current = false
      setBusy(false)
    }
    void client.invalidateQueries({ queryKey: [...scope, 'application', cmd.application] })
    const location = new URL(window.location.href)
    location.search = new URLSearchParams({ operation: op }).toString()
    window.history.replaceState(null, '', location)
  }
  return { busy, issue, submit, id, saved }
}
