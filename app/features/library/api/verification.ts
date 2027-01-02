import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import {
  verificationPage,
  verificationDetail,
  type References,
  type Verification,
} from '@/contracts/verification'
import { requestJson } from '@/lib/common/api-client'
import { keys, BASE, LibraryContractError, parse, currentHolding } from './library'

export function useEditionReferences(
  material: string,
  version: number,
  holding: string | null,
  page: number,
  open: boolean,
): UseQueryResult<References> {
  return useQuery({
    ...currentHolding,
    enabled: open,
    queryKey: [...keys.entry(material), 'verifications', version, holding, page],
    queryFn: async (): Promise<References> => {
      const params = new URLSearchParams({ page: String(page) })
      if (holding) params.set('holding_id', holding)
      const url =
        BASE +
        '/materials/' +
        encodeURIComponent(material) +
        '/versions/' +
        version +
        '/verifications?' +
        params
      const row = parse(verificationPage, await requestJson(url))
      if (row.material_id !== material || row.version_no !== version || row.page !== page)
        throw new LibraryContractError()
      return row
    },
  })
}

export function useVerification(reference: string | null): UseQueryResult<Verification> {
  return useQuery({
    ...currentHolding,
    enabled: !!reference,
    queryKey: [...keys.all, 'verification', reference],
    queryFn: async (): Promise<Verification> => {
      if (!reference) throw new LibraryContractError()
      const detail = parse(
        verificationDetail,
        await requestJson(BASE + '/verifications/' + encodeURIComponent(reference)),
      )
      if (detail.reference !== reference) throw new LibraryContractError()
      return detail
    },
  })
}
