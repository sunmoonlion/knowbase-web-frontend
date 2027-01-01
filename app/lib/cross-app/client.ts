'use client'

import {
  crossAppLinksSchema,
  uploadSourceSchema,
  type CrossAppLinks,
  type UploadSource,
} from '@/contracts/cross-app'
import { requestJson } from '@/lib/common/api-client'

export class CrossAppContractError extends Error {
  constructor(options?: { cause?: unknown }) {
    super('cross_app_contract_invalid')
    this.name = 'CrossAppContractError'
    if (options?.cause !== undefined) this.cause = options.cause
  }
}

export async function fetchCrossAppLinks(): Promise<CrossAppLinks> {
  const parsed = crossAppLinksSchema.safeParse(await requestJson('/api/web/v1/cross-app/links'))
  if (!parsed.success) throw new CrossAppContractError({ cause: parsed.error })
  return parsed.data
}

export async function fetchUploadSource(ref: string): Promise<UploadSource> {
  const parsed = uploadSourceSchema.safeParse(
    await requestJson(`/api/web/v1/cross-app/uploads/${encodeURIComponent(ref)}`),
  )
  if (!parsed.success) throw new CrossAppContractError({ cause: parsed.error })
  return parsed.data
}
