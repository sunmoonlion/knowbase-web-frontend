import type * as api from '@/contracts/transfers'
import type { Vocabulary } from '@/contracts/library'
import { EMPTY_DRAFT, descriptionBody, needsAttest, reviewDescription, type Draft } from './library'

export type Row = api.Pin & {
  path: string
  transfer?: api.Transfer
  reviewed?: boolean
  comparison?: api.Review
  page: number
  draft: Draft
  confirm: boolean
  license: string
  attest: boolean
  process: boolean
  choice?: api.Review['candidates'][number]
  problem?: unknown
  uncertain?: boolean
  selected: boolean
  tooLarge?: boolean
}

export const blank = (pin: api.Pin, path: string): Row => ({
  ...pin,
  path,
  draft: EMPTY_DRAFT,
  license: 'self',
  attest: false,
  process: false,
  confirm: false,
  page: 0,
  selected: false,
})
export function eligible(row: Row, vocabulary?: Vocabulary) {
  if (row.uncertain || !row.comparison || row.transfer?.state !== 'ready') return false
  if (row.choice) return true
  const check = reviewDescription(row.draft, vocabulary)
  return (
    !check.blocked &&
    !(row.confirm && check.missing.length) &&
    (!needsAttest('self', row.license) || row.attest)
  )
}
export function group(row: Row) {
  if (
    row.problem ||
    row.uncertain ||
    row.tooLarge ||
    row.transfer?.state === 'invalid' ||
    row.transfer?.state === 'unconfirmed'
  )
    return 'failed'
  return row.transfer?.state ?? 'transferring'
}

export function body(row: Row, folder: string | null, folder_path: string[]) {
  const choice = row.choice
  const common = { review: row.comparison!.review, page: row.page, folder, folder_path }
  if (choice)
    return {
      ...common,
      action: choice.same_content ? 'reference' : 'append',
      material_id: choice.material_id,
      expected_version: choice.version_no,
      process: !choice.same_content && row.process,
    }
  return {
    ...common,
    action: 'new',
    description: descriptionBody(row.draft, row.confirm),
    license: row.license,
    attest: row.attest,
    process: row.process,
  }
}
