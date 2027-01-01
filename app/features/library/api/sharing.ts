'use client'
import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { z } from 'zod'

import { type ReadingPage, readingPageSchema } from '@/contracts/library'
import {
  type Decision,
  type Detail,
  type Offer,
  type Receipt,
  type Preview,
  type Reading,
  type Terms,
  shareDetail,
  shareOffer,
  sharePreview,
  shareReceipt,
} from '@/contracts/sharing'
import { requestJson } from '@/lib/common/api-client'
import { BASE, keys, parse, LibraryContractError } from './library'

const path = BASE + '/shares'
const query = { retry: false, gcTime: 0, refetchOnWindowFocus: true }
const sharing = [...keys.all, 'sharing']
export function useShareOffer(material: string, version: number): UseQueryResult<Offer> {
  return useQuery({
    ...query,
    queryKey: [...sharing, 'offer', material, version],
    queryFn: async () => {
      const offer = parse(
        shareOffer,
        await requestJson(path + '/sources/' + material + '/' + version),
      )
      if (offer.source.material !== material || offer.source.version !== version)
        throw new LibraryContractError()
      return offer
    },
  })
}

export function useShare(
  authorization: string,
  direction: Detail['direction'],
): UseQueryResult<Detail> {
  return useQuery({
    ...query,
    queryKey: [...sharing, direction, authorization],
    refetchInterval: (q) =>
      q.state.data?.state === 'active' ||
      q.state.data?.notice === 'queued' ||
      q.state.data?.notice === 'waiting'
        ? 30000
        : false,
    queryFn: async () => {
      const current = parse(shareDetail, await requestJson(path + '/' + authorization))
      if (current.authorization !== authorization || current.direction !== direction)
        throw new LibraryContractError()
      return current
    },
  })
}

function sameTerms(a: Terms | null, b: Terms | null): boolean {
  return !a || !b
    ? a === b
    : a.use === b.use &&
        a.onward === b.onward &&
        Date.parse(a.until) === Date.parse(b.until) &&
        a.readings.length === b.readings.length &&
        a.readings.every((k) => b.readings.includes(k))
}
export async function previewShare(
  request: Decision,
  version: number,
  csrfToken: string,
): Promise<Preview> {
  const result = parse(
    sharePreview,
    await requestJson(path + '/preview', { method: 'POST', csrfToken, body: request }),
  )
  if (
    result.version !== version ||
    (request.action === 'share'
      ? result.recipient !== request.recipient || result.previous !== null
      : !result.previous) ||
    !sameTerms(result.terms, request.action === 'withdraw' ? null : request.terms) ||
    result.terms?.readings.some((k) => !result.pins[k])
  )
    throw new LibraryContractError()
  return result
}
export async function saveShare(
  operation: string,
  request: Decision,
  preview: Preview,
  csrfToken: string,
): Promise<Receipt> {
  const saved = parse(
    shareReceipt,
    await requestJson(path, {
      method: 'POST',
      csrfToken,
      body: { operation, request, preview: preview.preview, confirmed: true },
    }),
  )
  if (
    saved.operation !== operation ||
    saved.action !== request.action ||
    !sameTerms(saved.terms, preview.terms) ||
    (request.action !== 'share' &&
      (saved.authorization !== request.authorization || saved.revision !== request.revision + 1))
  )
    throw new LibraryContractError()
  return saved
}
export async function lookupShare(operation: string): Promise<Receipt> {
  const saved = parse(shareReceipt, await requestJson(path + '/receipts/' + operation))
  if (saved.operation !== operation) throw new LibraryContractError()
  return saved
}

export async function readShare(
  d: Detail,
  kind: Reading,
  offset: number,
  sheet: number,
  csrfToken: string,
): Promise<ReadingPage> {
  const p = parse(
    readingPageSchema,
    await requestJson(path + '/' + d.authorization + '/read', {
      method: 'POST',
      csrfToken,
      body: { revision: d.revision, kind, offset, sheet },
    }),
  )
  const pin = d.pins[kind]
  if (
    !pin ||
    p.version_no !== d.version ||
    p.offset !== offset ||
    p.sheet !== sheet ||
    p.members ||
    (kind === 'original' && p.sha256 !== pin.sha256) ||
    (kind === 'table' && p.kind !== 'table') ||
    (kind === 'text' || kind === 'pages'
      ? p.rendition?.kind !== kind ||
        p.rendition.rendition_no !== pin.revision ||
        p.rendition.sha256 !== pin.sha256
      : p.rendition != null)
  )
    throw new LibraryContractError()
  return p
}

export async function downloadShare(d: Detail): Promise<string> {
  const response = await fetch(path + '/' + d.authorization + '/download?revision=' + d.revision, {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok || response.headers.get('content-type') !== 'application/octet-stream')
    throw new LibraryContractError()
  const receipt = parse(z.uuid(), response.headers.get('x-read-id'))
  const bytes = await response.blob()
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(bytes)
  anchor.download = 'knowbase-v' + d.version
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  return receipt
}
