export function numeric(raw: string | null) {
  const value = raw?.trim()
  if (!value || !/^[-+]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(value)) return null
  const n = Number(value)
  return Number.isFinite(n) && (n !== 0 || !/[1-9]/.test(value)) ? n : null
}

export function ValueBar({ n, max }: { n: number; max: number }) {
  const width = max ? (Math.abs(n) / max) * 50 : 0
  return (
    <div aria-hidden className="bg-muted relative h-5 rounded">
      <span className="absolute left-1/2 h-full border-l border-current" />
      <span
        className="bg-primary absolute h-full"
        style={{ left: (n < 0 ? 50 - width : 50) + '%', width: width + '%' }}
      />
    </div>
  )
}
