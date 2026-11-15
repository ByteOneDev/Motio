import { useId } from 'react'

/** La marque : une courbe d'animation qui aboutit à une image clé. */
export function Logo({ size = 18 }: { size?: number }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="100 100 824 824" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8f6bff" />
          <stop offset="0.55" stopColor="#6c4cf5" />
          <stop offset="1" stopColor="#ff4d8d" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill={`url(#${id})`} />
      <path d="M 300 712 C 540 712, 484 320, 712 320" fill="none" stroke="#fff" strokeWidth="80" strokeLinecap="round" />
      <circle cx="300" cy="712" r="64" fill="#fff" />
      <rect x="652" y="260" width="120" height="120" rx="18" fill="#ffd60a" transform="rotate(45 712 320)" />
    </svg>
  )
}
