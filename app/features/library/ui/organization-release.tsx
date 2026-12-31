import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Decision, Overview, Preview, Terms } from '@/contracts/organization'
import { ApiClientError } from '@/lib/common/api-client'
import { previewOrganization } from '../api/organization'

export type Selected = {
  material: string
  name: string
  version: number
  original: string
  approved: boolean
}
export type Decide = (choice: Decision) => void

export function OrganizationIssue({
  error,
  preview = false,
}: {
  error: unknown
  preview?: boolean
}) {
  const t = useTranslations('library.organization')
  const reason = error instanceof ApiClientError ? 'reason.' + error.problem.code : null
  return (
    <p role="alert">{reason && t.has(reason) ? t(reason) : t(preview ? 'badPreview' : 'failed')}</p>
  )
}

export function Quote({ price: p }: { price: Preview['offer'] }) {
  const t = useTranslations('library.organization')
  return (
    <div className="bg-muted space-y-1 rounded-md p-3">
      <p>
        {p.provider} · {p.model}
      </p>
      <p className="text-xs break-all">{p.destination}</p>
      <p className="text-xs">{t('route', { connection: p.connection, price: p.price_as_of })}</p>
      <p className="font-medium">{t('cost', { estimate: p.estimate, maximum: p.maximum })}</p>
      <p>{t('personal')}</p>
    </div>
  )
}

type Props = { current: Selected | null; csrfToken: string; decide: Decide; revision: number }
function Review({
  current,
  csrfToken,
  decide,
  revision,
  automatic = false,
}: Props & { automatic?: boolean }) {
  const t = useTranslations('library.organization')
  const [material, setMaterial] = useState(current?.material ?? '')
  const [first, setFirst] = useState('1'),
    [last, setLast] = useState('1')
  const [limit, setLimit] = useState('')
  const preview = useMutation({
    mutationFn: (terms: Terms) => previewOrganization(csrfToken, terms),
    retry: false,
    gcTime: 0,
  })
  const data = preview.data
  const range = { first: Number(first), last: Number(last) }
  function request() {
    if (automatic) preview.mutate({ ...range, source: 'upload', material: material || null })
    else if (current?.approved)
      preview.mutate({
        ...range,
        material: current.material,
        version: current.version,
        original: current.original,
      })
  }
  function confirm() {
    if (!data) return
    const { basis, terms } = data
    if ('source' in terms)
      decide({ action: 'enable', scope: terms, revision, basis, ceiling: limit })
    else decide({ action: 'manual', selection: terms, basis, ceiling: data.offer.maximum })
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!data) request()
      }}
    >
      <fieldset className="space-y-2" disabled={preview.isPending} onChange={() => preview.reset()}>
        {automatic && (
          <label className="block">
            {t('scope')}
            <select
              className="block w-full max-w-full rounded-md border p-2"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
            >
              {current && (
                <option value={current.material}>{t('selected', { name: current.name })}</option>
              )}
              <option value="">{t('all')}</option>
            </select>
          </label>
        )}
        <div className="flex gap-3">
          <label>
            {t('first')}
            <Input
              required
              type="number"
              min={1}
              max={100000}
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
          </label>
          <label>
            {t('last')}
            <Input
              required
              type="number"
              min={range.first || 1}
              max={Math.min(range.first + 99, 100000)}
              value={last}
              onChange={(e) => setLast(e.target.value)}
            />
          </label>
        </div>
        <p className="text-muted-foreground text-xs">{t('rangeHint')}</p>
        {!data && (
          <Button type="submit" variant="outline">
            {t(automatic ? 'autoPreview' : 'preview')}
          </Button>
        )}
      </fieldset>
      {preview.isPending && <p role="status">{t('pending')}</p>}
      {preview.isError && <OrganizationIssue error={preview.error} preview />}
      {data && (
        <>
          <p>
            {data.pin && t('release') + ' · '}
            {t('lines', range)}
          </p>
          {data.pin && (
            <>
              <p className="text-xs break-all">
                {t('edition', { edition: data.pin.edition })} · SHA-256 {data.pin.digest}
              </p>
              <pre className="max-h-64 overflow-auto rounded-md border p-3 text-sm whitespace-pre-wrap">
                {data.excerpt}
              </pre>
            </>
          )}
          <Quote price={data.offer} />
          {automatic && (
            <>
              <label className="block">
                {t('limit')}
                <Input
                  inputMode="decimal"
                  value={limit}
                  placeholder={data.offer.maximum}
                  onChange={(e) => setLimit(e.target.value)}
                />
              </label>
              <p>{t('limitHint')}</p>
            </>
          )}
          <Button
            type="button"
            onClick={confirm}
            disabled={
              automatic &&
              (!/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(limit) ||
                Number(limit) < Number(data.offer.maximum))
            }
          >
            {t(automatic ? 'enable' : 'confirm')}
          </Button>
        </>
      )}
    </form>
  )
}

export function Release({ automatic: active, ...props }: Props & Pick<Overview, 'automatic'>) {
  const { current, revision, decide } = props
  const t = useTranslations('library.organization')
  const format = useFormatter()
  return (
    <>
      <section className="space-y-2 border-t pt-3">
        <h3 className="font-medium">{t('manual')}</h3>
        {current ? (
          <>
            <p>
              {current.name} · {t('version', { version: current.version })}
            </p>
            {current.approved ? <Review {...props} /> : <p>{t('waitingText')}</p>}
          </>
        ) : (
          <p>{t('select')}</p>
        )}
      </section>
      <details className="space-y-3 rounded-md border p-3">
        <summary className="cursor-pointer font-medium">
          {t('advanced')} · {t('automatic')}
        </summary>
        {active ? (
          <div className="space-y-2">
            <p>
              {t('since', {
                revision,
                date: format.dateTime(new Date(active.since), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </p>
            <p>
              {active.scope.material ? t('one', { id: active.scope.material }) : t('all')} ·{' '}
              {t('lines', { first: active.scope.first, last: active.scope.last })}
            </p>
            <Quote price={active.price} />
            <p>{t('reserve', { held: active.held, ceiling: active.ceiling })}</p>
          </div>
        ) : (
          <p>{t('off')}</p>
        )}
        <p>{t('future')}</p>
        <p>{t('stopInfo')}</p>
        {active ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => decide({ action: 'disable', revision })}
            >
              {t('disable')}
            </Button>
            <details className="space-y-2">
              <summary className="cursor-pointer">{t('replace')}</summary>
              <Review {...props} automatic />
            </details>
          </>
        ) : (
          <Review {...props} automatic />
        )}
      </details>
    </>
  )
}
