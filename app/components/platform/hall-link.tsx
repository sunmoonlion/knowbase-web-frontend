'use client'

import { createContext, useContext, type RefObject } from 'react'
import { useTranslations } from 'next-intl'

export type RelatedPlace =
  | {
      page: 'library'
      selectors: { material: string; version_no: string; holding_id: string }
    }
  | { page: 'contributions'; selectors: { application: string } }
  | { page: `supply/${string}`; selectors: { line: string } }

export type OpenHall = (place: RelatedPlace) => void
export const HallLauncher = createContext<RefObject<OpenHall | null> | null>(null)

export function AskAbout({ place }: { place: RelatedPlace }): React.JSX.Element | null {
  const launcher = useContext(HallLauncher)
  const t = useTranslations('helpAtSource')
  if (!launcher) return null
  return (
    <button
      type="button"
      data-account-menu=""
      className="text-primary min-h-11 text-start underline underline-offset-2"
      onClick={() => launcher.current?.(place)}
    >
      {t(place.page === 'library' ? 'edition' : place.page === 'contributions' ? 'filing' : 'line')}
    </button>
  )
}
