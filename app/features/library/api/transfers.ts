// One browser selection can outlive a tab. Only server receipts certify a save.
import { z } from 'zod'
import type { Row } from '../model/upload'
import {
  uuid,
  supplement,
  saved,
  row,
  comparison,
  type Pin,
  type Transfer,
  type UploadBase,
} from '@/contracts/transfers'
import { ApiClientError, requestJson } from '@/lib/common/api-client'
import { BASE, LibraryContractError, parse } from './library'

const root = BASE + '/uploads'
const address = ({ batch, item }: Pin) => root + '/' + uuid.parse(batch) + '/' + uuid.parse(item)

export async function recent() {
  return parse(
    z.array(z.strictObject({ batch: uuid, pending: z.number().int().nonnegative() })),
    await requestJson(root),
  )
}
export async function readBatch(batch: string) {
  const files = parse(z.array(row).min(1), await requestJson(root + '/' + uuid.parse(batch)))
  if (
    files.some((r) => r.batch !== batch) ||
    new Set(files.map((f) => f.item)).size !== files.length
  )
    throw new LibraryContractError()
  return files
}
export async function answer(
  pin: Pin,
  request: string,
  operation: string,
  answer: string,
  csrfToken: string,
) {
  const body = { operation, answer }
  const result = parse(
    supplement,
    await requestJson(address(pin) + '/returns/' + uuid.parse(request), {
      method: 'POST',
      csrfToken,
      body,
    }),
  )
  if (result.operation !== operation || result.answer !== answer) throw new LibraryContractError()
  return result
}
export async function inspect(pin: Pin, page: number) {
  return parse(comparison, await requestJson(address(pin) + '/review?page=' + page))
}
function check(pin: Pin, response: unknown) {
  const file = parse(row, response)
  if (file.batch !== pin.batch || file.item !== pin.item) throw new LibraryContractError()
  return file
}
export async function withdraw(r: Pin, csrfToken: string) {
  const result = check(r, await requestJson(address(r), { method: 'DELETE', csrfToken }))
  if (result.state !== 'removed') throw new LibraryContractError()
  return result
}
export async function save(
  r: Pick<Row, 'batch' | 'item' | 'choice'>,
  body: Record<string, unknown>,
  csrfToken: string,
) {
  const result = parse(
    saved,
    await requestJson(address(r) + '/save', { method: 'POST', csrfToken, body }),
  )
  if (
    result.action !== body.action ||
    result.folder !== body.folder ||
    result.process !== body.process ||
    (result.action === 'new'
      ? result.version_no !== 1
      : result.material_id !== body.material_id ||
        result.version_no !==
          (result.action === 'append' ? r.choice?.next_version : body.expected_version))
  )
    throw new LibraryContractError()
  return result
}

export async function fingerprint(file: File) {
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.readAsArrayBuffer(file)
  })
  const sha = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(sha), (x) => x.toString(16).padStart(2, '0')).join('')
}

async function putPart(path: string, file: Blob, csrfToken: string): Promise<unknown> {
  const response = await fetch(path, {
    method: 'PUT',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    body: file,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/octet-stream',
      'X-CSRF-Token': csrfToken,
    },
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const candidate = (payload ?? {}) as Record<string, unknown>
    throw new ApiClientError(response.status, {
      code: typeof candidate.code === 'string' ? candidate.code : 'request_failed',
      message_key: 'errors.requestFailed',
      retryable: false,
      correlation_id: typeof candidate.correlation_id === 'string' ? candidate.correlation_id : '',
    })
  }
  return payload
}

export function uncertain(error: unknown): boolean {
  return (
    !(error instanceof ApiClientError) ||
    error.status < 400 ||
    error.status >= 500 ||
    error.status === 408
  )
}

export async function transfer(
  pin: Pin & { base?: UploadBase },
  path: string,
  file: File,
  sha256: string,
  csrfToken: string,
  progress: (file: Transfer) => void,
  original?: Transfer,
): Promise<Transfer> {
  const url = address(pin)
  const base = original?.base ?? pin.base ?? null
  const body = { path, sha256, size: file.size, base }
  let result = original ?? check(pin, await requestJson(url, { method: 'POST', csrfToken, body }))
  function accept(): void {
    if (
      result.path !== path ||
      result.size !== file.size ||
      result.sha256 !== sha256 ||
      result.base?.material_id !== base?.material_id ||
      result.base?.version_no !== base?.version_no
    )
      throw new LibraryContractError()
    progress(result)
  }
  accept()
  for (const i of result.missing) {
    const offset = i * result.part_size
    if (offset >= file.size || !result.missing.includes(i)) throw new LibraryContractError()
    const chunk = file.slice(offset, offset + result.part_size)
    result = check(pin, await putPart(url + '/parts/' + i, chunk, csrfToken))
    if (result.missing.includes(i)) throw new LibraryContractError()
    accept()
  }
  if (result.state !== 'ready') throw new LibraryContractError()
  return result
}
