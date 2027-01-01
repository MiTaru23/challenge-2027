// Regel: Tag n = n Wiederholungen, abwechselnd kommt ein Liegestütz oder ein Klimmzug dazu.
export const DAYS = 365
export type Kind = 'push' | 'pull'
export type Totals = Record<Kind, number>
export const LABEL: Record<Kind, string> = { push: 'Liegestütze', pull: 'Klimmzüge' }
export const NONE: Totals = { push: 0, pull: 0 }

export const goal = (n: number): Totals => ({ push: Math.ceil(n / 2), pull: Math.floor(n / 2) })
export const reached = (n: number, t: Totals) => t.push >= goal(n).push && t.pull >= goal(n).pull

const START = Date.UTC(2027, 0, 1)
export const dayToDate = (n: number) => new Date(START + (n - 1) * 864e5).toISOString().slice(0, 10)
export const dateToDay = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - START) / 864e5) + 1
/** Heutiges Datum in Berlin, egal wo das Handy gerade ist. */
export const berlinDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(now)
export const niceDate = (n: number) =>
  new Date(START + (n - 1) * 864e5).toLocaleDateString('de-DE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' })

export type Status = {
  /** Stufe, auf der die Figur steht: so viele Tage am Stück geschafft. */
  level: number
  /** Tag, an dem man rausgeflogen ist. */
  out: number | null
  /** Offene vergangene Tage, die noch nachgetragen werden dürfen. */
  missing: number[]
  doneToday: boolean
  sum: Totals
}

export function status(days: Map<number, Totals>, today: number, backfillOpen: boolean): Status {
  const ok = (n: number) => reached(n, days.get(n) ?? NONE)
  const past = Array.from({ length: Math.min(today - 1, DAYS) }, (_, i) => i + 1)
  const failed = past.filter(n => !ok(n))
  const doneToday = today >= 1 && today <= DAYS && ok(today)
  const first = failed[0]
  const sum = { ...NONE }
  for (const t of days.values()) { sum.push += t.push; sum.pull += t.pull }
  return {
    level: first ? first - 1 : Math.max(0, past.length + (doneToday ? 1 : 0)),
    out: first && !backfillOpen ? first : null,
    missing: backfillOpen ? failed : [],
    doneToday,
    sum,
  }
}
