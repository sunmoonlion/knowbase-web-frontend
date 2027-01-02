import { z } from 'zod'
import { id, code, digest, published, citation, count, date } from './object-view'

const action = z.enum(['report', 'accept', 'request', 'supplement', 'resolve'])
const notice = z.enum(['queued', 'waiting', 'received', 'superseded', 'outdated'])
const revision = count.positive()
const head = z.strictObject({ feedback: id, domain: code, action, revision })
export const feedbackReceipt = head.extend({ operation: id, recorded: date })
const entry = head.extend({ assertion: id, reported: revision, updated: date })
export const feedbackPage = z.strictObject({
  items: entry.array(),
  next_cursor: z.string().max(80).nullable(),
})
const step = z.strictObject({
  action,
  revision,
  recorded: date,
  message: z.string().min(1).max(1000),
  observed: revision.nullable(),
  notice: notice.nullable(),
})
export const thread = entry
  .extend({
    support: id,
    at: date.nullable(),
    current: published.nullable(),
    citation: citation.nullable(),
    changed: z.boolean(),
    history: step.array().min(1),
    digest,
  })
  .refine(
    (t) =>
      t.history.length === t.revision &&
      t.history.at(-1)?.action === t.action &&
      t.history.every((h, i) => h.revision === i + 1) &&
      (!t.current || t.current.assertion === t.assertion) &&
      (!t.citation || (t.current && t.citation.id === t.support)) &&
      (t.changed || (t.current?.revision === t.reported && t.citation !== null)),
  )
export type FeedbackReceipt = z.infer<typeof feedbackReceipt>
export type Thread = z.infer<typeof thread>
export type ResponseAction = 'accept' | 'resolve' | 'request'
export type Message = { expected: number; digest: string; message: string; disclose: true }
export type Reply = Message & { feedback: string; action: ResponseAction | 'supplement' }
