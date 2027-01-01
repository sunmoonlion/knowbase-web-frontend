import { comparisonSchema, descriptionReceiptSchema } from '@/contracts/library'
import { requestJson } from '@/lib/common/api-client'
import type { descriptionBody } from '../model/library'
import { BASE, LibraryContractError, parse } from './library'

export type Proposal = {
  version: number
  revision: number
  description: ReturnType<typeof descriptionBody>
}
export type Approval = Proposal & { digest: string; reason: string | null }

const url = (material: string) => `${BASE}/materials/${encodeURIComponent(material)}/description`

export async function compare(material: string, body: Proposal, csrfToken: string) {
  const result = parse(
    comparisonSchema,
    await requestJson(url(material) + '/preview', { method: 'POST', body, csrfToken }),
  )
  if (
    result.material_id !== material ||
    result.version !== body.version ||
    result.revision !== body.revision
  )
    throw new LibraryContractError()
  return { result, body }
}

export async function descriptionDecision(
  material: string,
  operation: string,
  expected?: Approval,
  csrfToken?: string,
) {
  const path = url(material) + '/changes'
  const data =
    csrfToken && expected
      ? await requestJson(path, { method: 'POST', body: { ...expected, operation }, csrfToken })
      : await requestJson(path + '/' + encodeURIComponent(operation))
  const row = parse(descriptionReceiptSchema, data)
  if (
    row.operation !== operation ||
    row.material_id !== material ||
    (expected &&
      (row.version !== expected.version ||
        row.revision !== expected.revision + 1 ||
        row.digest !== expected.digest ||
        row.confirmed !== expected.description.confirm ||
        row.reason !== expected.reason))
  )
    throw new LibraryContractError()
  return row
}
