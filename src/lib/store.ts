import { createClient } from '@supabase/supabase-js'
import { berlinDate, DAYS, dateToDay, dayToDate, goal, type Kind, type Totals } from './rules.ts'

export type Source = 'camera' | 'manual'
export type Profile = { id: string; name: string; slot: number }
export type Entry = { id: string; day: string; kind: Kind; reps: number; source: Source; created_at: string }
export type Data = { me: string; profiles: Profile[]; daily: Map<string, Map<number, Totals>>; mine: Entry[]; backfillUntil: string }
export type Store = {
  today(): string
  load(): Promise<Data | null> // null = eingeloggt, aber noch nicht beigetreten
  add(day: number, kind: Kind, reps: number, source: Source): Promise<void>
  remove(id: string): Promise<void>
  subscribe(cb: () => void): () => void
}

// Der Publishable Key ist öffentlich, geschützt wird über die Regeln in supabase/schema.sql.
export const sb = createClient('https://xvnpybncichryfdtyzgn.supabase.co', 'sb_publishable_GfqZGm1O_NuYfNpgbO0HeQ_OXIiZlm8')

type Daily = { user_id: string; day: string; push: number; pull: number }
function check<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}

export const live = (me: string): Store => ({
  today: () => berlinDate(),
  async load() {
    const profiles = check(await sb.from('profiles').select('id,name,slot').order('slot')) as Profile[]
    if (!profiles.some(p => p.id === me)) return null
    const today = berlinDate()
    const [config, mine] = await Promise.all([
      sb.from('config').select('backfill_until').single().then(check),
      sb.from('entries').select('id,day,kind,reps,source,created_at').eq('user_id', me).order('created_at', { ascending: false }).limit(60).then(check),
    ])
    const rows: Daily[] = []
    for (let from = 0; ; from += 1000) { // die API liefert höchstens 1000 Zeilen pro Abruf
      const page = check(await sb.from('daily').select('*').order('day').order('user_id').range(from, from + 999)) as Daily[]
      rows.push(...page)
      if (page.length < 1000) break
    }
    const daily: Data['daily'] = new Map(profiles.map(p => [p.id, new Map()]))
    for (const r of rows) daily.get(r.user_id)?.set(dateToDay(r.day), { push: r.push, pull: r.pull })
    const until = (config as { backfill_until: string }).backfill_until
    return { me, profiles, daily, backfillUntil: until, mine: (mine as Entry[]).filter(e => e.day === today || today <= until) }
  },
  async add(day, kind, reps, source) { check(await sb.from('entries').insert({ day: dayToDate(day), kind, reps, source })) },
  async remove(id) { check(await sb.from('entries').delete().eq('id', id)) },
  subscribe(cb) {
    const ch = sb.channel('challenge').on('postgres_changes', { event: '*', schema: 'public' }, cb).subscribe()
    return () => { sb.removeChannel(ch) }
  },
})

/** Vorführmodus (#demo, oder #demo300 für einen anderen Tag): Tag 47 mit erfundenen Ständen, speichert nichts. */
export function demo(): Store {
  const day = Math.max(1, Math.min(DAYS, Number(location.hash.slice(5)) || 47)), iso = dayToDate(day)
  const profiles = [{ id: 'a', name: 'Milo', slot: 0 }, { id: 'b', name: 'Kollege A', slot: 1 }, { id: 'c', name: 'Kollege B', slot: 2 }]
  const hist = (to: number) => new Map(Array.from({ length: to }, (_, i) => [i + 1, goal(i + 1)]))
  const daily: Data['daily'] = new Map([['a', hist(day - 1)], ['b', hist(day)], ['c', hist(Math.max(0, day - 4))]])
  let mine: Entry[] = []
  let id = 0
  const cbs = new Set<() => void>()
  const bump = (k: Kind, n: number) => {
    const d = daily.get('a')!, t = { ...(d.get(day) ?? { push: 0, pull: 0 }) }
    t[k] += n; d.set(day, t); cbs.forEach(f => f())
  }
  const add = async (_: number, kind: Kind, reps: number, source: Source) => {
    mine = [{ id: String(++id), day: iso, kind, reps, source, created_at: new Date().toISOString() }, ...mine]; bump(kind, reps)
  }
  if (day > 30) void add(day, 'push', 14, 'camera')
  return {
    today: () => iso, add,
    load: async () => ({ me: 'a', profiles, daily: new Map(daily), mine, backfillUntil: '2027-01-07' }),
    async remove(x) { const e = mine.find(m => m.id === x); if (!e) return; mine = mine.filter(m => m !== e); bump(e.kind, -e.reps) },
    subscribe(cb) { cbs.add(cb); return () => { cbs.delete(cb) } },
  }
}
