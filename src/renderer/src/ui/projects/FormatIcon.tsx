/** Rectangle aux proportions du format (16:9, 9:16, 1:1…). */
export function FormatIcon({ width, height, size = 28 }: { width: number; height: number; size?: number }) {
  const s = size / Math.max(width, height)
  return (
    <span className="flex items-center justify-center" style={{ width: size, height: size }}>
      <span className="rounded-[3px] border-[1.5px] border-current" style={{ width: Math.max(6, width * s), height: Math.max(6, height * s) }} />
    </span>
  )
}

/** « 16:9 », « 9:16 », « 1:1 »… ou les dimensions si le rapport n'est pas courant. */
export function aspectLabel(width: number, height: number): string {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const d = gcd(width, height) || 1
  const [w, h] = [width / d, height / d]
  return w <= 32 && h <= 32 ? `${w}:${h}` : `${width} × ${height}`
}
