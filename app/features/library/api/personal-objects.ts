'use client'
import { useQuery } from '@tanstack/react-query'
import {
  choices,
  directory,
  personalProfile,
  predicates,
  type Direction,
  personal,
  receipt,
  type Decision,
  type Citation,
  type Resolution,
  type Sheet,
} from '@/contracts/personal-objects'
import { graphOptions, suffix, type GraphAPI } from '@/lib/object-queries'
import { connections, type Published } from '@/contracts/object-view'
import { requestJson } from '@/lib/common/api-client'
import { BASE, get, parse } from './library'
import { useGraphRequest } from './object-browser'

const path = BASE + '/objects/personal'
export function personalGraph(actor: string): GraphAPI {
  const base = path + '/graph'
  return {
    scope: actor + '/personal/graph',
    list: (url) => get(directory, base + url),
    profile: (url) => get(personalProfile, base + url),
    links: (url) => get(connections, base + url),
  }
}
export type Focus = {
  link?: Published
  pin?: Pick<Sheet, 'material' | 'version'>
  proposal?: Citation & { value: string }
  identity?: string
  at?: string
}
export function useAssociations(actor: string, focus: Focus, pending: boolean, cursor?: string) {
  const { pin, identity, at, proposal, link } = focus
  const params = suffix({
    material: pin?.material,
    version: pin?.version.toString(),
    work: proposal?.work,
    position: proposal?.position.toString(),
    identity,
    candidate: link?.assertion,
    revision: link?.revision.toString(),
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
      if (proposal && !result.items.length) throw Error('Unknown proposal')
      if (link && (result.items.length !== 1 || result.next_cursor))
        throw Error('Unknown personal relation')
      for (const row of result.items) {
        if (
          link &&
          (row.state !== 'linked' ||
            row.candidate !== link.assertion ||
            row.revision !== link.revision ||
            row.connection?.origin.identity !== link.subject ||
            row.target?.identity !== link.target ||
            row.connection?.rule !== link.rule ||
            row.connection?.predicate !== link.predicate)
        )
          throw Error('Changed personal relation')
        const cite = row.clue.citation
        if (
          proposal &&
          (!cite ||
            cite.pair?.left !== proposal.pair?.left ||
            cite.pair?.right !== proposal.pair?.right ||
            cite.work !== proposal.work ||
            cite.position !== proposal.position ||
            cite.read !== proposal.read ||
            cite.reading !== proposal.reading ||
            cite.edition !== proposal.edition ||
            cite.line !== proposal.line ||
            cite.text !== proposal.text ||
            row.clue.value !== proposal.value)
        )
          throw Error('Changed proposal')
        if (
          (pin && !same(row.sheet)) ||
          (identity &&
            row.target?.identity !== identity &&
            row.connection?.origin.identity !== identity)
        )
          throw Error('Different association')
      }
      return result
    },
  })
}
export function usePredicates(actor: string) {
  return useQuery({
    ...graphOptions,
    queryKey: ['object', actor, 'predicates'],
    queryFn: () => get(predicates, path + '/predicates'),
  })
}
export function useChoices(actor: string, q: string, cursor?: string, filter?: Direction) {
  return useQuery({
    ...graphOptions,
    queryKey: ['object', actor, 'choices', q, cursor, filter],
    queryFn: () => get(choices, path + '/objects' + suffix({ q, cursor, ...filter })),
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
