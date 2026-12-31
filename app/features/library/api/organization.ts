import { useQuery } from '@tanstack/react-query'
import {
  organizationHistory,
  organizationPreview,
  organizationReceipt,
  type Terms,
  type Decision,
} from '@/contracts/organization'
import { requestJson } from '@/lib/common/api-client'
import { BASE, keys, LibraryContractError, parse } from './library'

const root = BASE + '/organization'
export const organizationKeys = [...keys.all, 'organization'] as const

export function useOrganization(
  enabled: boolean,
  work: string | null,
  after: string | null,
  change: string | null,
) {
  return useQuery({
    queryKey: [...organizationKeys, work, after, change],
    enabled,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const url =
        root +
        (work
          ? '?work=' + encodeURIComponent(work)
          : after
            ? '?after=' + encodeURIComponent(after)
            : '')
      const data = parse(organizationHistory, await requestJson(url))
      if (work && (data.orders.length !== 1 || data.orders[0]?.id !== work))
        throw new LibraryContractError()
      return data
    },
  })
}

export async function previewOrganization(csrfToken: string, terms: Terms) {
  const result = parse(
    organizationPreview,
    await requestJson(root + '/preview', { method: 'POST', body: terms, csrfToken }),
  )
  const { pin, terms: scope } = result
  if (
    terms.first !== scope.first ||
    terms.last !== scope.last ||
    terms.material !== scope.material ||
    ('source' in terms
      ? !('source' in scope) || pin !== null || result.excerpt !== null
      : !('version' in scope) ||
        scope.version !== terms.version ||
        scope.original !== terms.original ||
        !pin ||
        pin.material !== terms.material ||
        pin.version !== terms.version ||
        pin.original !== terms.original ||
        pin.first !== terms.first ||
        pin.last !== terms.last ||
        !result.excerpt)
  )
    throw new LibraryContractError()
  return result
}

export async function organizationDecision(
  operation: string,
  decision?: Decision,
  csrfToken?: string,
) {
  const raw =
    decision && csrfToken !== undefined
      ? await requestJson(root + '/actions', {
          method: 'POST',
          body: { ...decision, operation },
          csrfToken,
        })
      : await requestJson(root + '/receipts/' + encodeURIComponent(operation))
  const result = parse(organizationReceipt, raw)
  if (
    result.operation !== operation ||
    (decision &&
      (decision.action !== result.action ||
        ('work' in decision && decision.work !== result.work) ||
        ('position' in decision && decision.position !== result.position)))
  )
    throw new LibraryContractError()
  return result
}
