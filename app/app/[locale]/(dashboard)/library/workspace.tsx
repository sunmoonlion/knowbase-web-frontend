'use client'

import { useLocale } from 'next-intl'
import { useLibraryWorkspace } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'

export function LibraryWorkspace({ csrfToken }: { csrfToken: string }) {
  const locale = useLocale()
  const { content, ...navigation } = useLibraryWorkspace(csrfToken)
  return (
    <KnowledgeShell csrfToken={csrfToken} locale={locale} {...navigation}>
      {content}
    </KnowledgeShell>
  )
}
