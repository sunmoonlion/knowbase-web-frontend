import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

type Pages = {
  page: number
  previous?: () => void
  next?: () => void
  expired: boolean
  isFetching: boolean
}

export function AssetPages({ pages, onChange }: { pages: Pages; onChange?: () => void }) {
  const t = useTranslations('library.shelf')
  const { page, previous, next, expired, isFetching } = pages
  return (
    <>
      {expired && (
        <p role="status" className="py-2 text-sm">
          {t('restarted')}
        </p>
      )}
      {(previous || next) && (
        <div className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <Button
            variant="outline"
            disabled={isFetching || !previous}
            onClick={() => {
              onChange?.()
              previous?.()
            }}
          >
            {t('prevPage')}
          </Button>
          <span>{t('page', { page })}</span>
          <Button
            variant="outline"
            disabled={isFetching || !next}
            onClick={() => {
              onChange?.()
              next?.()
            }}
          >
            {t('nextPage')}
          </Button>
        </div>
      )}
    </>
  )
}
