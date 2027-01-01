import { DAYS } from './lib/rules.ts'

export type Climber = { slot: number; name: string; level: number; out: number | null; done: boolean; me: boolean; face?: string }
const W = 64, RISE = 38, R = 21, H = 430

/** Farben von Wettkampf-Hantelscheiben, eine pro Person. */
export const PLATE = ['#e8413c', '#3d82f0', '#f2c21a']

export function Scene({ today, climbers, progress }: { today: number; climbers: Climber[]; /** eigener Tagesstand, 0 bis 1 */ progress: number }) {
  const first = today - 3 // heute ist immer die vierte Stufe im Bild
  const sx = (n: number) => (n - first) * W, sy = (n: number) => 344 - (Math.max(n, 0) - first) * RISE
  const steps = Array.from({ length: 11 }, (_, i) => first + i).filter(n => n <= DAYS)
  // Wer weiter unten steht als das Bild zeigt, liegt auf der untersten Stufe.
  const at = climbers.map(c => ({ ...c, step: Math.max(c.level, first) }))
  const label = climbers.map(c => `${c.name || 'Scheibe'} ${c.out ? `raus an Tag ${c.out}` : `auf Stufe ${c.level}`}`).join(', ')
  const top = sy(today), full = (H - top) * Math.min(1, progress)
  return (
    <svg className="stairs" viewBox={`0 0 448 ${H}`} preserveAspectRatio="xMinYMax slice" role="img" aria-label={`Treppe, heute Stufe ${today}: ${label}`}>
      <clipPath id="face"><circle r="16.5" /></clipPath>
      {steps.map(n => {
        const x = sx(n), y = sy(n)
        const day = (fill: string) => <text x={x + W / 2} y={y + 27} textAnchor="middle" fill={fill} fontSize="16" fontWeight={n === today ? 600 : 500}>{n || 'Start'}</text>
        if (n > today) return <g key={n}><path d={`M${x} ${y + RISE}V${y}H${x + W}`} fill="none" stroke="#4a4a4a" strokeWidth="1.5" />{day('#8a8a8a')}</g>
        return (
          <g key={n}>
            <path d={`M${x} ${y}h${W + 0.5}V${H}h-${W + 0.5}Z`} fill={n === today ? '#333' : '#1d1d1d'} />
            {n === today
              ? <rect className="fill" x={x} y={top} width={W} height={H - top} fill="#fff" style={{ transform: `translateY(${H - top - full}px)` }} />
              : n >= 0 && day('#a0a0a0')}
            {n === today && day(full > H - top - 22 ? '#000' : '#fff')}
          </g>
        )
      })}
      {[...at].sort((a, b) => Number(a.me) - Number(b.me)).map(c => {
        const same = at.filter(o => o.step === c.step), k = same.findIndex(o => o.slot === c.slot)
        const x = sx(c.step) + W / 2 + (k - (same.length - 1) / 2) * 14, y = sy(c.step), edge = c.step === first
        const color = PLATE[c.slot % 3]
        return (
          <g key={c.slot} className="plate" style={{ transform: `translate(${x}px, ${y}px)` }}>
            {c.out
              ? <rect x={-R} y={-9} width={R * 2} height={9} rx={2} fill={color} opacity=".55" />
              : <g className="roll" style={{ transform: `translateY(${-R}px) rotate(${c.level * 360}deg)` }}>
                <circle r={R} fill={color} stroke="#000" strokeWidth="2" />
                {c.face
                  ? <image href={c.face} x="-16.5" y="-16.5" width="33" height="33" clipPath="url(#face)" />
                  : <><circle r="13.5" fill="none" stroke="#000" strokeOpacity=".3" strokeWidth="1.5" />
                    <path d="M-4 -17H4M-4 17H4" stroke="#000" strokeWidth="3" strokeLinecap="round" />
                    <circle r="4" fill="#000" /></>}
              </g>}
            {c.name && <text x={edge ? 10 - W / 2 - (k - (same.length - 1) / 2) * 14 : 0} y={(c.out ? -18 : -R * 2 - 10) - k * 18} textAnchor={edge ? 'start' : 'middle'} fontSize="15" fontWeight="600" fill={c.out ? '#a0a0a0' : '#fff'}>{c.name}</text>}
          </g>
        )
      })}
    </svg>
  )
}
