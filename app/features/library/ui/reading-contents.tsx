'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'
import type { ReadingPage } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

// 按已交付的原位置列目录。页码可能不连续，不能拿总数生成缺失页。
// 侧栏开合不改查询，正文、划线草稿和当前页保持挂载。
export function ReadingContents({
  page,
  go,
  children,
}: {
  page: ReadingPage
  go: (number: number, local: boolean) => void
  children: ReactNode
}) {
  const t = useTranslations('library.reader')
  const [shown, setShown] = useState(
    () => window.matchMedia?.('(min-width: 1280px)').matches ?? false,
  )

  const body = useRef<HTMLDivElement>(null)
  const locate = (number: number) => {
    const element = body.current?.querySelector<HTMLElement>(`[data-original="${number}"]`)
    go(number, !!element)
    if (!element) return
    if (!window.matchMedia?.('(min-width: 1280px)').matches) setShown(false)
    requestAnimationFrame(() => {
      if (!element.isConnected) return
      element.focus({ preventScroll: true })
      element.scrollIntoView?.({ block: 'center' })
    })
  }
  const kind =
    page.kind === 'pages' ? 'pageNumber' : page.kind === 'table' ? 'rowNumber' : 'lineNumber'
  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        variant="outline"
        aria-expanded={shown}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => setShown(!shown)}
      >
        {t('contents')}
      </Button>
      <div className="min-w-0 gap-4 xl:flex">
        {shown && (
          <nav
            aria-label={t('contents')}
            className="bg-muted/40 mb-2 min-w-0 space-y-2 rounded-lg border p-2 text-sm xl:w-48 xl:shrink-0 xl:self-start"
          >
            <p>{t('window')}</p>
            <ol className="max-h-48 overflow-auto xl:max-h-[50vh]">
              {page.rows.map((row) => (
                <li key={row.number}>
                  <button
                    type="button"
                    className="hover:bg-muted block min-h-10 w-full min-w-0 rounded px-1 text-left"
                    onClick={() => locate(row.number)}
                  >
                    {t(kind, { n: row.number })}
                    {page.kind !== 'table' && row.values[0] && (
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground block truncate text-xs"
                      >
                        {row.values[0].trim().split('\n', 1)[0].slice(0, 60)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
            <form
              className="flex flex-wrap items-end gap-1"
              onSubmit={(event) => {
                event.preventDefault()
                const n = Number(new FormData(event.currentTarget).get('number'))
                if (Number.isSafeInteger(n) && n > 0) locate(n)
              }}
            >
              <label className="min-w-20 flex-1">
                {t('original')}
                <Input
                  type="number"
                  inputMode="numeric"
                  name="number"
                  required
                  min={1}
                  max={2147483647}
                />
              </label>
              <Button type="submit" size="sm">
                {t('locate')}
              </Button>
            </form>
            <p className="text-muted-foreground text-xs">{t('resetAtSource')}</p>
          </nav>
        )}
        <div ref={body} className="min-w-0 flex-1">
          {children}
        </div>
      </div>
    </div>
  )
}
