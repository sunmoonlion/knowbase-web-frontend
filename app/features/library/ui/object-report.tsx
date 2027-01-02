import { useState } from 'react'
import { button, input, Location, PeriodText, Title } from '@/components/common/object-evidence'
import { useExplanation, type Feedback } from '../api/object-browser'
import { GraphFailure } from '@/components/common/object-view'

type ReportProps = {
  zh: boolean
  actor: string
  target: NonNullable<Feedback['draft']>
  feedback: Feedback
  focusResult: () => void
}

export function ReportProblem({
  zh,
  actor,
  target,
  feedback,
  focusResult,
}: ReportProps): React.JSX.Element {
  const { domain, at } = target
  const query = useExplanation(actor, domain, target, at)
  const claim = query.isError ? undefined : query.data
  const [draft, write] = useState('')
  const [basis, point] = useState(target.support)
  const [preview, compare] = useState<string>()
  const [approved, confirm] = useState(false)
  const { busy, outstanding } = feedback.work
  const source = claim?.evidence.find((c) => c.id === basis)
  const current = !!preview && preview === claim?.digest
  const live = current && approved && !!source && !!draft.trim() && !busy && !outstanding
  const reset = () => {
    confirm(false)
    compare(undefined)
  }
  return (
    <form
      className="space-y-3 rounded-xl border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!live || !source || !claim) return
        confirm(false)
        void feedback
          .report({
            domain,
            at: at || null,
            assertion: claim.assertion,
            message: draft.trim(),
            support: source.id,
            digest: claim.digest,
            disclose: true,
            expected: claim.revision,
          })
          .then(focusResult)
      }}
    >
      <p>
        {zh
          ? '只提交所选公共出处和问题说明。不会附上私人证据。请勿在说明中填写私人信息。'
          : 'Only the selected public reference and your message will be sent. Leave out personal information.'}
      </p>
      {query.isError && <GraphFailure zh={zh} reload={() => void query.refetch()} />}
      {claim && (
        <label className="block">
          {zh ? '公共出处' : 'Public reference'}
          <select
            className={input}
            disabled={busy || !!outstanding}
            value={source ? basis : ''}
            onChange={(e) => {
              point(e.target.value)
              reset()
            }}
          >
            {!source && (
              <option value="" disabled>
                {zh ? '请重新选择' : 'Select again'}
              </option>
            )}
            {claim.evidence.map((c) => (
              <option key={c.id} value={c.id}>
                {c.evidence} · {c.material.slice(0, 8)} · v{c.version} · {c.field} · {c.part + 1}/
                {c.line}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block">
        {zh ? '问题说明' : 'Issue description'}
        <textarea
          rows={3}
          maxLength={1000}
          className={input}
          required
          disabled={busy || !!outstanding}
          value={draft}
          onChange={(e) => {
            write(e.target.value)
            reset()
          }}
        />
      </label>
      {preview && !current && (
        <p role="alert">
          {zh
            ? '关系或出处已变动。已保留说明，请重新核对。'
            : 'The relation or source changed. Review again with your draft.'}
        </p>
      )}
      {current && source && claim ? (
        <div className="space-y-2">
          <Title zh={zh} item={claim} />
          <PeriodText zh={zh} value={claim} />
          <p>
            {zh ? '关系修订' : 'Revision'} {claim.revision} · {claim.assertion}
          </p>
          <Location zh={zh} source={source} />
          <p className="whitespace-pre-wrap">{draft.trim()}</p>
          <label className="block py-2">
            <input
              type="checkbox"
              disabled={busy || !!outstanding}
              checked={approved}
              onChange={(e) => confirm(e.target.checked)}
            />{' '}
            {zh
              ? '仅提交以上说明和所选公共出处'
              : 'Share only this message and selected public reference'}
          </label>
          <button className={button} disabled={!live}>
            {zh ? '确认提交反馈' : 'Send feedback'}
          </button>
        </div>
      ) : (
        <button
          className={button}
          type="button"
          disabled={!source || !draft.trim() || busy || !!outstanding}
          onClick={() => {
            confirm(false)
            compare(claim?.digest)
          }}
        >
          {zh ? '核对反馈' : 'Review report'}
        </button>
      )}
      <button
        className={button}
        type="button"
        disabled={busy}
        onClick={() => feedback.edit(undefined)}
      >
        {zh ? '取消' : 'Cancel'}
      </button>
    </form>
  )
}
