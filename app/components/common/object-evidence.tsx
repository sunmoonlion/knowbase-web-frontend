import type { Endpoint, Citation, Fact, Field, Period, Published } from '@/contracts/object-view'

export const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 aria-pressed:border-current aria-pressed:bg-sky-500/10'
export const input = 'block min-h-11 w-full min-w-0 rounded-lg border bg-transparent px-2 text-base'
export const fieldNames: Record<Field, [string, string]> = {
  original: ['原件', 'Original'],
  text: ['正文', 'Text'],
  pages: ['按页文字', 'Page'],
  table: ['表格行', 'Table rows'],
}

export function dateAt(value: string, zh: boolean, zone?: string): string {
  return new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  }).format(new Date(value))
}

export function PeriodText({
  value,
  zh,
}: {
  value: Period & { zone: string }
  zh: boolean
}): React.JSX.Element {
  const { zone, precision, ending, since, until } = value
  function time(iso: string): string {
    if (precision === 'instant') return iso
    return new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: precision === 'year' ? undefined : 'short',
      day: precision === 'day' ? 'numeric' : undefined,
    }).format(new Date(iso))
  }
  return (
    <span className="text-sm">
      {time(since)} –{' '}
      {until
        ? time(until) + (zh ? '（不含）' : ' (exclusive)')
        : ending === 'ongoing'
          ? zh
            ? '持续有效'
            : 'Ongoing'
          : zh
            ? '结束时间未知'
            : 'End unknown'}{' '}
      · {zone}
    </span>
  )
}

export function describe(item: Endpoint): string {
  return item.label + ' · ' + item.namespace + ' · ' + item.identifier
}

export function Title({ zh, item }: { zh: boolean; item: Published }): React.JSX.Element {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <strong>{describe(item.subject_name)}</strong>
      <span className="text-sm opacity-80">{item.caption}</span>
      {item.target_name && <span aria-hidden="true">→</span>}
      <strong>
        {item.target_name
          ? describe(item.target_name)
          : (item.value?.value ?? (zh ? '标准事实' : 'Standard fact'))}
      </strong>
    </span>
  )
}

export function FactValue({ zh, value: v }: { zh: boolean; value: Fact }): React.JSX.Element {
  return (
    <div className="space-y-1 text-sm">
      <p>
        <strong>
          {v.code} · {v.amount} {v.currency} {v.unit}
        </strong>
      </p>
      <p>
        {v.period} · {v.duration} · {v.consolidation}
      </p>
      <p>
        {zh ? '标准化规则' : 'Standardization rule'} · {v.rule}
      </p>
    </div>
  )
}

export function Location({ zh, source: s }: { zh: boolean; source: Citation }): React.JSX.Element {
  return (
    <div className="space-y-1 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{s.evidence}</p>
      <p>
        {s.channel} · {zh ? '第 ' + s.version + ' 版' : 'Version ' + s.version} ·{' '}
        {fieldNames[s.field][zh ? 0 : 1]} ·{' '}
        {s.field === 'pages' ? (zh ? '页' : 'Page') : zh ? '段' : 'Part'} {s.part + 1} ·{' '}
        {zh ? '行' : 'Line'} {s.line}
      </p>
      <p>
        {zh ? '录入' : 'Recorded'} · {dateAt(s.recorded, zh)}
      </p>
      <details>
        <summary className="cursor-pointer py-2">
          {zh ? '核对版本标识' : 'Check edition ID'}
        </summary>
        <p>
          {zh ? '资料' : 'Material'} · {s.material}
        </p>
        <p>
          {zh ? '资料版' : 'Edition'} · {s.edition}
        </p>
        {s.field !== 'original' && (
          <p>
            {zh ? '读法版' : 'Reading'} · {s.pin}
          </p>
        )}
      </details>
    </div>
  )
}
