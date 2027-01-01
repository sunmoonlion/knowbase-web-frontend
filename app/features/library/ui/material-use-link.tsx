'use client'

import { useTranslations } from 'next-intl'

import { CrossAppLink } from '@/components/common/cross-app-link'

type Target = {
  app: string | null
  process: string | null
  grant: string | null
  material: string | null
  version: number | null
  call: string | null
}

export function MaterialUseLink({
  app,
  process,
  grant,
  material,
  version,
  call,
}: Target): React.JSX.Element | null {
  const t = useTranslations('library.authorizations')
  if (
    app !== 'knowbench' ||
    !grant ||
    !material ||
    !version ||
    (process !== 'delegation' && process !== 'session')
  )
    return null
  const key = [grant, material, version, ...(call ? [call] : [])].join('.')
  return (
    <CrossAppLink
      to="knowbench.materialUse"
      values={{ material_use: key }}
      className="inline-flex min-h-11 items-center text-sm underline"
      fallback={<span className="text-muted-foreground text-sm">{t('workUnavailable')}</span>}
    >
      {t(process === 'session' ? 'openSession' : 'openTask')}
    </CrossAppLink>
  )
}
