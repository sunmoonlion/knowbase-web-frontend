'use client'
import { useQuery } from '@tanstack/react-query'
import {
  choices,
  personal,
  receipt,
  type Decision,
  type Resolution,
  type Sheet,
} from '@/contracts/personal-objects'
import { graphOptions, suffix } from '@/lib/object-queries'
import { requestJson } from '@/lib/common/api-client'
import { BASE, get, parse } from './library'
import { useGraphRequest } from './object-browser'

const path = BASE + '/objects/personal'
export type Focus = {
  pin?: Pick<Sheet, 'material' | 'version'>
  identity?: string
  at?: string
}
export function useAssociations(actor: string, focus: Focus, pending: boolean, cursor?: string) {
  const { pin, identity, at } = focus
  const params = suffix({
    material: pin?.material,
    version: pin?.version.toString(),
    identity,
    at,
    pending: pending ? 'true' : undefined,
    cursor,
  })
  return useQuery({
    ...graphOptions,
    queryKey: ['object', actor, 'personal', params],
    queryFn: async () => {
      const result = await get(personal, path + params)
      const same = (item: Sheet) => item.material === pin?.material && item.version === pin.version
      if (pin ? !result.sheet || !same(result.sheet) : result.sheet)
        throw Error('Different edition')
      for (const row of result.items) {
        if ((pin && !same(row.sheet)) || (identity && row.target?.identity !== identity))
          throw Error('Different association')
      }
      return result
    },
  })
}
export function useChoices(actor: string, q: string, cursor?: string) {
  return useQuery({
    ...graphOptions,
    queryKey: ['object', actor, 'choices', q, cursor],
    queryFn: () => get(choices, path + '/objects' + suffix({ q, cursor })),
  })
}
export function useDecision(actor: string, csrfToken: string) {
  return useGraphRequest<Decision, Resolution>(actor, 'association', async (operation, request) => {
    if (!request) return get(receipt, path + '/operations/' + operation)
    const reply = parse(
      receipt,
      await requestJson<unknown>(path, {
        method: 'POST',
        csrfToken,
        body: { operation, ...request },
      }),
    )
    if (
      reply.candidate !== (request.candidate ?? operation) ||
      reply.action !== request.action ||
      reply.revision !== request.expected + 1
    )
      throw Error('Unexpected personal decision')
    return reply
  })
}
