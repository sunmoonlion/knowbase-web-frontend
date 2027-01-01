import {
  type Decision,
  ownerReceipt,
  removalPreview,
  recycled,
  recyclePage,
} from '@/contracts/recycle'
import { requestJson, ApiClientError } from '@/lib/common/api-client'
import { BASE, LibraryContractError, parse } from './library'

const root = BASE + '/recycle'
const removal = (id: string) => BASE + '/materials/' + encodeURIComponent(id) + '/removal'
const record = (id: string) => root + '/' + encodeURIComponent(id)
export function denial(error: unknown) {
  return error instanceof ApiClientError && [401, 403, 404].includes(error.status)
}

export function removalQuery(id: string) {
  return {
    queryKey: ['removal', id],
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const data = parse(removalPreview, await requestJson(removal(id)))
      if (data.material !== id) throw new LibraryContractError()
      return data
    },
  }
}

export async function binPage(csrfToken: string, filter: Record<string, string>, after?: string) {
  return parse(
    recyclePage,
    await requestJson(root + '/search', { method: 'POST', csrfToken, body: { ...filter, after } }),
  )
}

export async function snapshot(id: string) {
  const data = parse(recycled, await requestJson(record(id)))
  if (data.record !== id || data.history.some((event) => event.record !== id))
    throw new LibraryContractError()
  if (
    data.clearance &&
    (!data.recoverable ||
      data.state !== 'recycled' ||
      data.clearance.versions.length !== data.versions.length ||
      data.clearance.versions.some((v, i) => data.versions[i]?.version !== v.version))
  )
    throw new LibraryContractError()
  if (data.stoppable && data.state !== 'clearing') throw new LibraryContractError()
  return data
}

export async function decide(csrfToken: string, operation: string, cmd?: Decision) {
  if (cmd?.action === 'clear' && !cmd.view.clearance) throw new LibraryContractError()
  const receipt = parse(
    ownerReceipt,
    await (!cmd
      ? requestJson(root + '/receipts/' + encodeURIComponent(operation))
      : cmd.action === 'remove'
        ? requestJson(removal(cmd.view.material), {
            method: 'POST',
            csrfToken,
            body: { operation, preview: cmd.view.preview },
          })
        : requestJson(record(cmd.view.record), {
            method: 'POST',
            csrfToken,
            body: {
              operation,
              revision: cmd.view.revision,
              action: cmd.action,
              ...(cmd.action === 'clear' ? { preview: cmd.view.clearance!.preview } : {}),
            },
          })),
  )
  if (
    receipt.operation !== operation ||
    (cmd && receipt.action !== cmd.action) ||
    (receipt.action === 'remove' &&
      (receipt.revision !== 1 || receipt.record !== operation || receipt.state !== 'recycled')) ||
    (receipt.action === 'restore' && receipt.state !== 'restored') ||
    (receipt.action === 'stop' && receipt.state !== 'stopped') ||
    (receipt.action === 'clear' && !['clearing', 'held'].includes(receipt.state)) ||
    (cmd &&
      cmd.action !== 'remove' &&
      (receipt.record !== cmd.view.record || receipt.revision !== cmd.view.revision + 1))
  )
    throw new LibraryContractError()
  return receipt
}
