'use client'

import { useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { DisplayPreference } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { ApiClientError } from '@/lib/common/api-client'
import { uuidPattern } from '@/lib/library-location'
import { usePreference, useSavePreference } from '../api/library'
import { DISPLAY_APPS, remember } from '../model/library'
import { ErrorNote } from './error-note'

const sources = ['upload', 'collected'] as const
type Choices = Pick<DisplayPreference, (typeof sources)[number]>

function Summary({ choices }: { choices: Choices }) {
  const t = useTranslations('library.settings')
  return (
    <dl>
      {sources.map((k) => (
        <div key={k} className="flex flex-wrap justify-between gap-2 py-1">
          <dt>{t(k)}</dt>
          <dd>{choices[k].join(' · ') || t('none')}</dd>
        </div>
      ))}
    </dl>
  )
}

function Decision({ value }: { value: DisplayPreference }) {
  const t = useTranslations('library.settings')
  return (
    <div role="status" className="rounded-lg border p-3">
      <p>
        {t('saved')} · {t('revision', { n: value.revision })}
      </p>
      <Summary choices={value} />
    </div>
  )
}

function Lookup({ operation, back }: { operation: string; back: () => void }) {
  const t = useTranslations('library.settings')
  const query = usePreference(operation)
  if (query.isSuccess)
    return (
      <>
        <Decision value={query.data} />
        <Button onClick={back}>{t('continue')}</Button>
      </>
    )
  return (
    <>
      <p role="alert">{t(query.isError ? 'notFound' : 'pending')}</p>
      <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
        {t('lookup')}
      </Button>
    </>
  )
}

export function SettingsPanel({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations('library.settings')
  const params = useSearchParams()
  const [operation, record] = useState(() => params.get('preferenceOperation'))
  const [conflict, stale] = useState(false)
  const current = usePreference()
  const save = useSavePreference(csrfToken)
  const busy = useRef(false)
  function track(id: string | null) {
    remember('preferenceOperation', id)
    record(id)
  }
  function reset() {
    save.reset()
    track(null)
    stale(false)
    void current.refetch()
  }
  async function submit(choices: Choices, revision: number) {
    if (busy.current || operation || current.isFetching || current.data?.revision !== revision)
      return
    busy.current = true
    const operation_id = crypto.randomUUID()
    track(operation_id)
    try {
      await save.mutateAsync({ ...choices, revision, operation_id })
    } catch (err) {
      if (err instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(err.status)) {
        track(null)
        stale(true)
      }
    } finally {
      busy.current = false
    }
  }
  if (
    operation !== null &&
    (!uuidPattern.test(operation) || params.getAll('preferenceOperation').length > 1)
  )
    return <p role="alert">{t('invalid')}</p>
  return (
    <section className="space-y-3 text-sm [overflow-wrap:anywhere]">
      <h2 className="font-medium">{t('title')}</h2>
      <p>{t('hint')}</p>
      {operation ? (
        <>
          <p>{t('operation', { id: operation })}</p>
          {save.isSuccess ? (
            <>
              <Decision value={save.data} />
              <Button onClick={reset}>{t('continue')}</Button>
            </>
          ) : save.isPending ? (
            <p role="status">{t('pending')}</p>
          ) : (
            <Lookup operation={operation} back={reset} />
          )}
        </>
      ) : conflict ? (
        <>
          {save.error instanceof ApiClientError && save.error.status === 409 ? (
            <p role="alert">{t('conflict')}</p>
          ) : (
            <ErrorNote error={save.error} />
          )}
          <Button onClick={reset}>{t('refresh')}</Button>
        </>
      ) : current.isSuccess ? (
        <Edit
          key={current.data.revision}
          current={current.data}
          checking={current.isFetching}
          submit={submit}
        />
      ) : null}
      {current.isError && (
        <div>
          <p role="alert">{t('failed')}</p>
          <Button disabled={current.isFetching} onClick={() => void current.refetch()}>
            {t('refresh')}
          </Button>
        </div>
      )}
    </section>
  )
}

function Edit({
  current,
  checking,
  submit,
}: {
  current: DisplayPreference
  checking: boolean
  submit: (value: Choices, revision: number) => Promise<void>
}) {
  const t = useTranslations('library.settings')
  const [preview, review] = useState(false)
  const [choices, change] = useState<Choices>({
    upload: current.upload,
    collected: current.collected,
  })
  const same = sources.every((k) => choices[k].join() === current[k].join())
  return (
    <>
      <div className="rounded-lg border p-3">
        <h3>
          {t('current')} · {t('revision', { n: current.revision })}
        </h3>
        <Summary choices={current} />
      </div>
      {preview ? (
        <div className="space-y-2">
          <h3>{t('preview')}</h3>
          <Summary choices={choices} />
          <Button disabled={checking} onClick={() => void submit(choices, current.revision)}>
            {t('confirm')}
          </Button>
          <Button variant="ghost" onClick={() => review(false)}>
            {t('edit')}
          </Button>
        </div>
      ) : (
        <>
          {sources.map((k) => (
            <fieldset key={k}>
              <legend>{t(k)}</legend>
              <div className="flex flex-wrap gap-3">
                {DISPLAY_APPS.map((app) => (
                  <label key={app} className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={choices[k].includes(app)}
                      onChange={(event) => {
                        change({
                          ...choices,
                          [k]: DISPLAY_APPS.filter((a) =>
                            a === app ? event.target.checked : choices[k].includes(a),
                          ),
                        })
                      }}
                    />
                    {app}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Button
            disabled={checking || (same && current.revision > 0)}
            onClick={() => review(true)}
          >
            {t('preview')}
          </Button>
        </>
      )}
    </>
  )
}
