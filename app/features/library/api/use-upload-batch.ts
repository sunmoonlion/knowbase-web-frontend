'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiClientError } from '@/lib/common/api-client'
import { uuidPattern } from '@/lib/library-location'
import { errorCode, keys } from './library'
import * as api from './transfers'
import type { Transfer, Receipt } from '@/contracts/transfers'
import { mergeDraft, type Draft } from '../model/library'
import { blank, body, type Row } from '../model/upload'

export function useUploadBatch(
  csrf: string,
  initial: string | null,
  prefill: Partial<Draft>,
  max: number,
) {
  const [rows, setRows] = useState<Row[]>([])
  const [active, focus] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<unknown>()
  const [batch, setBatch] = useState(initial && uuidPattern.test(initial) ? initial : '')
  const [different, setDifferent] = useState(false)
  const query = useQueryClient()
  const recent = useQuery({
    queryKey: [...keys.all, 'uploads'],
    queryFn: api.recent,
    retry: false,
    staleTime: 0,
  })
  const working = useRef(false)
  const patch = useCallback(
    (item: string, values: Partial<Row>) =>
      setRows((all) => all.map((r) => (r.item === item ? { ...r, ...values } : r))),
    [],
  )
  const run = useCallback(async (job: () => Promise<void>) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setFault(undefined)
    setDifferent(false)
    try {
      await job()
    } catch (error) {
      setFault(error)
    } finally {
      working.current = false
      setBusy(false)
    }
  }, [])
  const locate = useCallback((id: string) => {
    setBatch(id)
    const url = new URL(window.location.href)
    url.searchParams.set('batch', id)
    window.history.replaceState(window.history.state, '', url)
  }, [])
  const inspect = useCallback(
    async (row: Row, page = 0) => {
      try {
        const comparison = await api.inspect(row, page)
        patch(row.item, {
          comparison,
          choice: undefined,
          process: false,
          page,
          problem: undefined,
          uncertain: false,
          ...(row.reviewed
            ? {}
            : { reviewed: true, draft: mergeDraft(prefill, comparison.recognition) }),
        })
      } catch (problem) {
        patch(row.item, { problem, comparison: undefined, choice: undefined })
      }
    },
    [patch, prefill],
  )

  const clearDenied = useCallback((error: unknown, id: string) => {
    if (error instanceof ApiClientError && [401, 403, 404].includes(error.status)) {
      setRows((all) => all.filter((row) => row.batch !== id))
    }
  }, [])
  const readBatch = useCallback(
    async (id: string) => {
      try {
        return await api.readBatch(id)
      } catch (error) {
        clearDenied(error, id)
        throw error
      }
    },
    [clearDenied],
  )
  const open = useCallback(
    async (id: string) => {
      await run(async () => {
        const restored = (await readBatch(id)).map((transfer) => ({
          ...blank(transfer, transfer.path),
          transfer,
        }))
        locate(id)
        setRows(restored)
        focus(
          (
            restored.find(
              (r) => r.transfer.state === 'ready' || r.transfer.state === 'transferring',
            ) ?? restored[0]
          ).item,
        )
        for (const row of restored) if (row.transfer.state === 'ready') await inspect(row)
      })
    },
    [run, locate, inspect, readBatch],
  )
  const initialBatch = useRef(batch)
  useEffect(() => {
    if (initialBatch.current) {
      const id = initialBatch.current
      initialBatch.current = ''
      void open(id)
    }
  }, [open])

  async function upload(files: File[], resume?: Row) {
    await run(async () => {
      const id = resume?.batch ?? crypto.randomUUID()
      const pending = files.map((file) =>
        blank({ batch: id, item: crypto.randomUUID() }, file.webkitRelativePath || file.name),
      )
      if (!resume) {
        setRows(pending)
        focus(pending[0].item)
        locate(id)
      }
      for (const [i, file] of files.entries()) {
        let row = resume ?? pending[i]
        try {
          if (file.size > max) {
            patch(row.item, { tooLarge: true })
            continue
          }
          const sha = await api.fingerprint(file)
          let prior: Transfer | undefined
          if (resume) {
            prior = (await readBatch(id)).find((r) => r.item === row.item)
            if (!prior || prior.state !== 'transferring') {
              patch(row.item, { transfer: prior })
              continue
            }
            if (
              prior.size !== file.size ||
              prior.sha256 !== sha ||
              file.name !== prior.path.split('/').pop()
            ) {
              setDifferent(true)
              prior = undefined
              row = pending[i]
              setRows((current) => [...current, row])
              focus(row.item)
            }
          }
          const transfer = await api.transfer(
            row,
            row.path,
            file,
            sha,
            csrf,
            (transfer) => patch(row.item, { transfer, problem: undefined, uncertain: false }),
            prior,
          )
          await inspect({ ...row, transfer })
        } catch (problem) {
          patch(row.item, { problem, uncertain: api.uncertain(problem) })
        }
      }
      void recent.refetch()
    })
  }

  async function check(row: Row) {
    await run(async () => {
      const transfer = (await readBatch(row.batch)).find((t) => t.item === row.item)
      if (!transfer) throw new Error('upload_not_found')
      patch(row.item, { transfer, problem: undefined, uncertain: false, selected: false })
      if (transfer.returns.length) void recent.refetch()
      if (transfer.state === 'ready') await inspect({ ...row, transfer })
    })
  }
  async function answer(
    row: Row,
    request: string,
    operation: string,
    reason: string,
    refused: () => void,
  ) {
    await run(async () => {
      if (!row.transfer) return
      let reply
      try {
        reply = await api.answer(row, request, operation, reason, csrf)
      } catch (error) {
        clearDenied(error, row.batch)
        if (!api.uncertain(error) && errorCode(error) !== 'unexpected_response') refused()
        throw error
      }
      patch(row.item, {
        transfer: {
          ...row.transfer,
          returns: row.transfer.returns.map((r) =>
            r.operation === request ? { ...r, pending: false, reply } : r,
          ),
        },
      })
      void recent.refetch()
    })
  }
  async function remove(row: Row) {
    await run(async () => {
      if (!row.transfer) {
        setRows((all) => all.filter((r) => r.item !== row.item))
        return
      }
      try {
        patch(row.item, {
          transfer: await api.withdraw(row, csrf),
          selected: false,
          problem: undefined,
          comparison: undefined,
        })
      } catch (problem) {
        patch(row.item, { problem, uncertain: api.uncertain(problem) })
      }
    })
  }
  async function submit(
    list: Row[],
    folder: string | null,
    trail: string[],
    done: (receipt: Receipt) => void,
    verify?: () => Promise<boolean>,
  ) {
    await run(async () => {
      if (verify && !(await verify())) return
      for (const row of list) {
        if (!row.transfer || row.transfer.state !== 'ready' || !row.comparison || row.uncertain)
          continue
        try {
          const receipt = await api.save(row, body(row, folder, trail), csrf)
          patch(row.item, {
            transfer: { ...row.transfer, state: 'saved', receipt },
            comparison: undefined,
            selected: false,
            problem: undefined,
          })
          if (rows.length === 1) {
            done(receipt)
          }
        } catch (problem) {
          const changed = [
            'upload_review_changed',
            'version_conflict',
            'upload_saved',
            'upload_closed',
            'folder_changed',
          ].includes(errorCode(problem) ?? '')
          patch(row.item, {
            problem,
            selected: false,
            uncertain: api.uncertain(problem),
            ...(changed
              ? {
                  comparison: undefined,
                  previous: row.choice?.next_version
                    ? { material_id: row.choice.material_id, version_no: row.choice.version_no }
                    : undefined,
                  choice: undefined,
                  confirm: false,
                  attest: false,
                  process: false,
                }
              : {}),
          })
        }
      }
      void query.invalidateQueries({ queryKey: keys.all })
    })
  }
  return {
    rows,
    active: rows.find((r) => r.item === active) ?? rows[0],
    focus,
    busy,
    different,
    fault,
    batch,
    patch,
    open,
    upload,
    check,
    answer,
    remove,
    submit,
    recent,
    page: (row: Row, n: number) => run(() => inspect(row, n)),
  }
}
