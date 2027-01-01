import type * as api from '@/contracts/transfers'
import type { Usage, Vocabulary } from '@/contracts/library'
import { EMPTY_DRAFT, descriptionBody, needsAttest, reviewDescription, type Draft } from './library'

export function uploadLimit(usage?: Usage): number {
  return usage?.max_item_bytes ?? 50 * 1024 * 1024
}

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
  previous?: api.UploadBase
  choice?: api.Review['candidates'][number] | null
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
export function needsChoice(row: Row): boolean {
  return !!(row.previous || row.transfer?.base || row.comparison?.candidates.length)
}
export function eligible(row: Row, vocabulary?: Vocabulary): boolean {
  if (row.uncertain || !row.comparison || row.transfer?.state !== 'ready') return false
  if (row.choice) return true
  if (row.choice === undefined && needsChoice(row)) return false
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
