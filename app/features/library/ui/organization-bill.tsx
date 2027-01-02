import { useTranslations } from 'next-intl'
import { CrossAppLink } from '@/components/common/cross-app-link'
import type { Work } from '@/contracts/organization'

type Bill = Pick<NonNullable<Work['result']>, 'currency' | 'billing_reference'>

export function OrganizationBill({ result }: { result: Bill | null }): React.JSX.Element {
  const t = useTranslations('library.organization')
  if (!result?.billing_reference) return <p>{t('billPending')}</p>
  const label = t('bill', { id: result.billing_reference })
  return (
    <p>
      <CrossAppLink
        className="inline-flex min-h-11 items-center underline"
        to="knowservice.usage"
        values={{
          section: 'account',
          currency: result.currency,
          usage_ref: result.billing_reference,
        }}
        fallback={label}
      >
        {label}
      </CrossAppLink>
    </p>
  )
}
