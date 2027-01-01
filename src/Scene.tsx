import { DAYS } from './lib/rules.ts'

export type Climber = { slot: number; name: string; level: number; out: number | null; done: boolean; me: boolean }
const W = 64, RISE = 38, INK = '#0b0b0b', RED = '#ff3b1f'

// Speedlines laufen auf den Punkt über der heutigen Stufe zu.
const LINES = Array.from({ length: 84 }, (_, i) => {
  const a = (i / 84) * Math.PI * 2 + ((i * 37) % 11) / 90, w = 0.006 + ((i * 53) % 17) / 900, r = 150 + ((i * 71) % 90)
  const pt = (an: number, d: number) => `${(230 + Math.cos(an) * d).toFixed(1)} ${(130 + Math.sin(an) * d).toFixed(1)}`
  return `M${pt(a, r)}L${pt(a - w, 620)}L${pt(a + w, 620)}Z`
}).join('')

const HAIR = [
  'M-12 -72L-20 -85L-12 -84L-15 -99L-4 -91L2 -105L7 -92L17 -98L13 -85L21 -83L12 -71L9 -82L3 -78L-1 -84L-6 -77Z',
  'M-12 -68C-20 -101 20 -101 12 -68L10 -79L4 -76L0 -81L-5 -76L-10 -79Z',
  'M-11 -78L-9 -90L-6 -106L0 -96L6 -107L9 -90L11 -78L4 -84L-4 -84Z',
]

export function Fighter({ slot, me, pose }: { slot: number; me: boolean; pose: 'stand' | 'win' | 'out' }) {
  const arms = pose === 'win' ? 'M-15 -56L-25 -74L-20 -96M15 -56L25 -74L20 -96' : 'M-15 -56L-24 -42L-12 -33M15 -56L25 -44L21 -28'
  return (
    <g strokeLinecap="round" strokeLinejoin="round" transform={pose === 'out' ? 'translate(34 -17) scale(.65) rotate(-90)' : undefined}>
      <path d="M-6 -34L-12 -18L-9 -3M6 -34L11 -18L10 -3" fill="none" stroke="#fff" strokeWidth="17" />
      <path d="M-6 -34L-12 -18L-9 -4L-15 -3M6 -34L11 -18L10 -4L16 -3" fill="none" stroke={INK} strokeWidth="11" />
      <path d={arms} fill="none" stroke={INK} strokeWidth="13" />
      <path d={arms} fill="none" stroke="#fff" strokeWidth="7" />
      <path d="M-20 -62Q0 -68 20 -62L11 -32L-11 -32Z" fill={me ? RED : '#fff'} stroke={INK} strokeWidth="3.5" />
      <path d="M-11 -37H11" stroke={INK} strokeWidth="5" />
      <path d="M-10 -84L-9 -68L0 -61L9 -68L10 -84Z" fill="#fff" stroke={INK} strokeWidth="3" />
      {pose === 'out'
        ? <path d="M-7 -78l5 5m0 -5l-5 5M2 -78l5 5m0 -5l-5 5" stroke={INK} strokeWidth="1.8" />
        : <path d="M-8 -77L-2 -74M8 -77L2 -74M-3 -66H3" stroke={INK} strokeWidth="2.2" />}
      <path d={HAIR[slot % 3]} fill={INK} stroke={INK} strokeWidth="1.5" />
      {slot % 3 === 1 && <path d="M-13 -83Q0 -88 13 -83" fill="none" stroke="#fff" strokeWidth="4" />}
    </g>
  )
}

export function Scene({ today, climbers }: { today: number; climbers: Climber[] }) {
  const first = today - 3 // heute ist immer die vierte Stufe im Bild
  const sx = (n: number) => (n - first) * W, sy = (n: number) => 380 - (n - first) * RISE
  const steps = Array.from({ length: 9 }, (_, i) => first + i)
  // Wer weiter unten steht als das Bild zeigt, wird an die unterste Stufe gestellt.
  const at = climbers.map(c => ({ ...c, step: Math.max(c.level, first) }))
  const label = climbers.map(c => `${c.name || 'Figur'} ${c.out ? `raus an Tag ${c.out}` : `auf Stufe ${c.level}`}`).join(', ')
  return (
    <svg viewBox="0 0 448 430" preserveAspectRatio="xMinYMax slice" role="img" aria-label={`Treppe, heute Stufe ${today}: ${label}`}>
      <defs>
        <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4.5" cy="4.5" r="2.3" fill={INK} /></pattern>
        <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stopColor="#000" /><stop offset="1" stopColor="#fff" /></linearGradient>
        <mask id="m"><path d="M0 0H448V430H0Z" fill="url(#fade)" /></mask>
      </defs>
      <path d="M0 0H448V430H0Z" fill="#fff" />
      <path d="M0 0H448V430H0Z" fill="url(#dots)" mask="url(#m)" opacity=".3" />
      <path d={LINES} fill={INK} />
      {steps.map(n => {
        const x = sx(n), y = sy(n)
        if (n > DAYS) return null
        if (n < 0) return <path key={n} d={`M${x} ${sy(0)}h${W + 1}V440h-${W + 1}Z`} fill={INK} />
        const future = n > today
        return (
          <g key={n}>
            <path d={`M${x} ${y}h${W + 1}V440h-${W + 1}Z`} fill={future ? '#fff' : INK} />
            {future && <path d={`M${x} ${y}h${W + 1}V440h-${W + 1}Z`} fill="url(#dots)" opacity=".55" />}
            <path d={`M${x} ${y + RISE}V${y}H${x + W}`} fill="none" stroke={INK} strokeWidth="5" />
            {n === today && <path d={`M${x} ${y}h${W}v11h-${W}Z`} fill={RED} stroke={INK} strokeWidth="3" />}
            {!future && <text x={x + W / 2} y={y + 33} textAnchor="middle" fill="#fff" fontSize="17" fontWeight="900">{n || 'Start'}</text>}
          </g>
        )
      })}
      {at.map((c, i) => {
        const same = at.filter(o => o.step === c.step), k = same.indexOf(c)
        // Mehrere auf einer Stufe rücken nach links zusammen, die eigene Figur steht vorne.
        const spread = same.length > 1 ? (k - (same.length - 1) / 2) * 27 : 0
        const y = sy(Math.max(c.step, 0))
        return { c, i, x: sx(c.step) + W / 2 + spread, y, k }
      }).sort((a, b) => Number(a.c.me) - Number(b.c.me)).map(({ c, i, x, y, k }) => (
        <g key={i} transform={`translate(${x.toFixed(1)} ${y - 2})`}>
          <Fighter slot={c.slot} me={c.me} pose={c.out ? 'out' : c.done ? 'win' : 'stand'} />
          {c.name && <text y={(c.out ? -42 : -113) - k * 19} x={c.step === first ? 8 - W / 2 : 0} textAnchor={c.step === first ? 'start' : 'middle'} fontSize="15" fontWeight="900" stroke="#fff" strokeWidth="6" paintOrder="stroke" strokeLinejoin="round" fill={INK}>{c.name}{c.level < first ? ` (${c.level})` : ''}</text>}
        </g>
      ))}
    </svg>
  )
}
