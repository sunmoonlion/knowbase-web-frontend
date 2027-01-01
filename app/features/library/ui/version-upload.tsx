'use client'
import { useState, useRef, type ReactElement } from 'react'
import { useTranslations } from 'next-intl'
import { Link, useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import type { Entry } from '@/contracts/library'
import { useUsage } from '../api/library'
import { fingerprint, transfer, uncertain } from '../api/transfers'
import { formatBytes, paths } from '../model/library'
import { uploadLimit } from '../model/upload'
import { ErrorNote } from './error-note'

export function VersionUpload({
  entry,
  folder,
  latest,
  csrfToken,
}: {
  entry: Entry
  folder?: string | null
  latest: number
  csrfToken: string
}): ReactElement {
  const t = useTranslations('library.detail')
  const upload = useTranslations('library.upload')
  const router = useRouter()
  const usage = useUsage()
  const [selection, select] = useState<{ file: File; expected: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [batch, setBatch] = useState('')
  const [error, setError] = useState<unknown>()
  const [received, setReceived] = useState(0)
  const working = useRef(false)
  const changed = selection && selection.expected !== latest
  const locked = busy || !!batch
  const limit = uploadLimit(usage.data)
  const tooLarge = selection && selection.file.size > limit
  const review = (id: string): string => paths.upload(folder, id)
  async function compare(): Promise<void> {
    if (!selection || changed || locked || tooLarge || working.current) return
    working.current = true
    setBusy(true)
    setError(undefined)
    let id = ''
    let reserved = false
    try {
      const { file, expected } = selection
      const sha = await fingerprint(file)
      const base = { material_id: entry.material.material_id, version_no: expected }
      const pin = { batch: crypto.randomUUID(), item: crypto.randomUUID(), base }
      id = pin.batch
      await transfer(pin, file.name, file, sha, csrfToken, (part) => {
        reserved = true
        setReceived(part.received)
      })
      setBatch(id)
      router.push(review(id))
    } catch (problem) {
      if (id && (reserved || uncertain(problem))) setBatch(id)
      setError(problem)
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  return (
    <div className="space-y-2 border-t pt-3 text-sm">
      <label className="block space-y-2">
        <span className="font-medium">{t('newVersion')}</span>
        <input
          type="file"
          className="block w-full min-w-0"
          disabled={locked}
          accept={usage.data?.accepted.join(',')}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            setError(undefined)
            setReceived(0)
            select(file ? { file, expected: entry.version.version_no } : null)
          }}
        />
      </label>
      <p className="text-muted-foreground">{t('compareHint')}</p>
      {selection && (
        <p className="break-all">
          {selection.file.name} · v{selection.expected} → v{selection.expected + 1}
        </p>
      )}
      {tooLarge && <p role="alert">{upload('tooLarge', { size: formatBytes(limit) })}</p>}
      {selection && changed && !locked && (
        <div className="space-y-2">
          <p role="alert">{t('reviewBase', { previous: selection.expected, latest })}</p>
          {latest > selection.expected && (
            <Button
              type="button"
              variant="outline"
              onClick={() => select({ ...selection, expected: latest })}
            >
              {t('adoptBase', { latest })}
            </Button>
          )}
        </div>
      )}
      <Button
        type="button"
        size="sm"
        disabled={!selection || !!changed || locked || !!tooLarge || usage.isPending}
        onClick={() => void compare()}
      >
        {t('compareVersion')}
      </Button>
      {busy && selection && (
        <p role="status">
          {formatBytes(received)} / {formatBytes(selection.file.size)}
        </p>
      )}
      <ErrorNote error={error} />
      {batch && (
        <Link className="text-primary block break-all underline" href={review(batch)}>
          {t('checkBatch', { batch })}
        </Link>
      )}
    </div>
  )
}
