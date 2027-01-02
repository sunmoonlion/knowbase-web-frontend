import { useState } from 'react'
import { useTranslations, useFormatter } from 'next-intl'
import { OrganizationBill } from './organization-bill'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Proposal, Work } from '@/contracts/organization'
import { Quote, type Decide } from './organization-release'
import { PersonalLinks } from './personal-objects'

function Suggestion({ item }: { item: Proposal }) {
  return (
    <p className="whitespace-pre-wrap">
      {item.left && item.left + ' → '}
      {item.value}
      {item.right && ' → ' + item.right}
    </p>
  )
}
function Candidate({
  csrfToken,
  job,
  position,
  item,
  decide,
}: {
  csrfToken: string
  job: Work
  position: number
  item: Proposal
  decide: Decide
}) {
  const t = useTranslations('library.organization')
  const [editing, setEditing] = useState(false)
  const [draft, change] = useState(item)
  const { revision } = job
  const prior = job.decisions.find((d) => d.position === position)
  const visible = prior ? prior.adopted : item
  const ref = { work: job.id, position, revision: revision ?? 0 }
  return (
    <li className="space-y-2 rounded-md border p-3">
      <h4 className="font-medium">{t('kind.' + item.kind)}</h4>
      <Suggestion item={item} />
      <blockquote className="text-muted-foreground border-l-2 pl-3 text-sm">
        <p>{t('evidence', { line: item.line })}</p>
        {job.evidence[item.line]}
      </blockquote>
      {prior ? (
        <div className="bg-muted rounded-md p-2">
          <p>{t(prior.adopted ? 'adopted' : 'discarded')}</p>
          {prior.adopted &&
            (prior.adopted.value !== item.value ||
              prior.adopted.left !== item.left ||
              prior.adopted.right !== item.right) && <Suggestion item={prior.adopted} />}
        </div>
      ) : (
        job.current &&
        revision !== null &&
        (editing ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              decide({ ...ref, action: 'edit', replacement: draft })
            }}
          >
            {item.kind === 'relation' &&
              (['left', 'right'] as const).map((k) => (
                <label key={k} className="block">
                  {t(k)}
                  <Input
                    value={draft[k] ?? ''}
                    required
                    maxLength={160}
                    onChange={(e) => change({ ...draft, [k]: e.target.value })}
                  />
                </label>
              ))}
            <label className="block">
              {t('value')}
              <textarea
                required
                maxLength={item.kind === 'summary' ? 1000 : 160}
                className="block w-full rounded-md border p-2"
                value={draft.value}
                onChange={(e) => change({ ...draft, value: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">{t('save')}</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  change(item)
                  setEditing(false)
                }}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => decide({ ...ref, action: 'adopt' })}>
              {t('adopt')}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>
              {t('edit')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => decide({ ...ref, action: 'discard' })}
            >
              {t('discard')}
            </Button>
          </div>
        ))
      )}
      {!editing &&
        job.state === 'ready' &&
        job.current &&
        job.pin &&
        job.read_id &&
        visible &&
        (visible.kind === 'entity' || visible.kind === 'relation') && (
          <PersonalLinks
            csrfToken={csrfToken}
            pin={{ material: job.material, version: job.version }}
            proposal={{
              work: job.id,
              position,
              read: job.read_id,
              reading: job.pin.reading,
              edition: job.pin.edition,
              line: item.line,
              text: job.evidence[item.line],
              value: visible.value,
              pair:
                visible.left && visible.right
                  ? { left: visible.left, right: visible.right }
                  : undefined,
            }}
          />
        )}
    </li>
  )
}

export function OrganizationResult({
  csrfToken,
  job,
  decide,
  open,
}: {
  csrfToken: string
  job: Work
  decide: Decide
  open?: (id: string) => void
}): React.JSX.Element {
  const t = useTranslations('library.organization')
  const format = useFormatter()
  const { pin, result, candidates, reason } = job
  return (
    <article className="space-y-2 border-t py-3">
      <h3 className="font-semibold">
        {job.name ?? job.material} · {t('version', { version: job.version })}
      </h3>
      <p className="text-muted-foreground">
        {format.dateTime(new Date(job.created), { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
        {job.setting ? t('bySetting', { version: job.setting }) : t('manual')}
      </p>
      <p>
        {t('state.' + job.state)}
        {job.withdrawn && ' · ' + t('withdrawn')}
      </p>
      {reason && <p>{t.has('reason.' + reason) ? t('reason.' + reason) : t('failed')}</p>}
      {open ? (
        <Button type="button" variant="outline" onClick={() => open(job.id)}>
          {t('detail')}
        </Button>
      ) : (
        <>
          {pin && (
            <p>
              {t('edition', { edition: pin.edition })} ·{' '}
              {t('lines', { first: pin.first, last: pin.last })}
            </p>
          )}
          <div className="text-muted-foreground space-y-1 text-xs break-all">
            <p>{t('request', { id: job.id })}</p>
            {job.task && <p>{t('task', { id: job.task })}</p>}
            {job.read_id && <p>{t('read', { id: job.read_id })}</p>}
            {pin && <p>SHA-256 {pin.original}</p>}
          </div>
          {job.price && <Quote price={job.price} />}
          <p>{t('meter', { held: job.held })}</p>
          {result && (
            <p>
              {result.meter === 'measured' && result.tokens && result.estimated
                ? t('measured', { tokens: result.tokens.total, amount: result.estimated })
                : t(result.meter === 'not_called' ? 'unused' : 'unmetered')}
            </p>
          )}
          {result?.meter === 'measured' && <OrganizationBill result={result} />}
          {!job.withdrawn && job.state === 'ready' && !job.current && <p>{t('outdated')}</p>}
          {candidates && (
            <>
              <p>{t('revision', { revision: job.revision ?? 0 })}</p>
              {!candidates.items.some((item) => item.kind === 'summary') && <p>{t('noSummary')}</p>}
              {candidates.missing.length > 0 && (
                <section>
                  <h4 className="font-medium">{t('missing')}</h4>
                  <ul className="list-disc pl-5">
                    {candidates.missing.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </section>
              )}
              <ol className="space-y-3">
                {candidates.items.map((item, position) => (
                  <Candidate
                    csrfToken={csrfToken}
                    key={position}
                    job={job}
                    item={item}
                    position={position}
                    decide={decide}
                  />
                ))}
              </ol>
            </>
          )}
          {!job.withdrawn && job.state !== 'stopped' && job.state !== 'failed' && (
            <details className="space-y-2">
              <summary className="cursor-pointer">{t('withdraw')}</summary>
              <p>{t('withdrawInfo')}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => decide({ action: 'withdraw', work: job.id })}
              >
                {t('withdraw')}
              </Button>
            </details>
          )}
        </>
      )}
    </article>
  )
}
