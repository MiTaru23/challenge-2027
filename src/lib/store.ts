import { createClient } from '@supabase/supabase-js'
import { berlinDate, DAYS, dateToDay, dayToDate, goal, type Kind, type Totals } from './rules.ts'

export type Profile = { id: string; name: string; slot: number; avatar: string | null }
export type Entry = { id: string; user_id: string; day: string; kind: Kind; reps: number; source: 'camera' | 'manual'; created_at: string; video: string | null }
export type Data = { me: string; profiles: Profile[]; daily: Map<string, Map<number, Totals>>; entries: Entry[]; backfillUntil: string; used: number }
export type Store = {
  today(): string
  load(): Promise<Data | null> // null = eingeloggt, aber noch nicht beigetreten
  /** false = Satz gespeichert, aber ohne Video */
  add(day: number, kind: Kind, reps: number, video: Blob | null): Promise<boolean>
  remove(e: Entry): Promise<void>
  /** Adresse zum Abspielen oder Anzeigen einer gespeicherten Datei */
  file(bucket: 'sets' | 'avatars', path: string): Promise<string>
  setAvatar(img: Blob): Promise<void>
  subscribe(cb: () => void): () => void
}
/** Supabase Free: 1 GB Dateien. Ab 95 % wird nur noch ohne Video gespeichert. */
export const QUOTA = 1e9
export const KEEP_DAYS = 7
export const hasVideo = (e: Entry) => !!e.video && Date.now() - Date.parse(e.created_at) < KEEP_DAYS * 864e5

// Der Publishable Key ist öffentlich, geschützt wird über die Regeln in supabase/schema.sql.
export const sb = createClient('https://xvnpybncichryfdtyzgn.supabase.co', 'sb_publishable_GfqZGm1O_NuYfNpgbO0HeQ_OXIiZlm8')
/** Nur dieses Gerät abmelden, ohne scope wären alle Geräte raus. */
export const logout = () => sb.auth.signOut({ scope: 'local' })

type Daily = { user_id: string; day: string; push: number; pull: number }
function check<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}

// Räumt abgelaufene Videos weg, einmal pro Besuch. Fehler sind egal, der Nächste versucht es wieder.
async function cleanUp(ids: string[]) {
  for (const id of ids) {
    const { data } = await sb.storage.from('sets').list(id, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } })
    const old = (data ?? []).filter(f => f.created_at && Date.now() - Date.parse(f.created_at) > KEEP_DAYS * 864e5)
    if (old.length) await sb.storage.from('sets').remove(old.map(f => `${id}/${f.name}`))
  }
}

export function live(me: string): Store {
  let used = 0, cleaned = false
  const avatars = new Map<string, Promise<string>>()
  const path = (ext: string) => `${me}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`
  const signed = async (bucket: string, p: string) => check(await sb.storage.from(bucket).createSignedUrl(p, 3600)).signedUrl
  return {
    today: () => berlinDate(),
    async load() {
      const profiles = check(await sb.from('profiles').select('id,name,slot,avatar').order('slot')) as Profile[]
      if (!profiles.some(p => p.id === me)) return null
      if (!cleaned) { cleaned = true; await cleanUp(profiles.map(p => p.id)).catch(() => {}) }
      const today = berlinDate(), since = dayToDate(dateToDay(today) - KEEP_DAYS + 1)
      const [config, entries, size] = await Promise.all([
        sb.from('config').select('backfill_until').single().then(check),
        sb.from('entries').select('id,user_id,day,kind,reps,source,created_at,video').gte('day', since).order('created_at', { ascending: false }).limit(1000).then(check),
        sb.rpc('storage_used').then(check),
      ])
      used = Number(size)
      const rows: Daily[] = []
      for (let from = 0; ; from += 1000) { // die API liefert höchstens 1000 Zeilen pro Abruf
        const page = check(await sb.from('daily').select('*').order('day').order('user_id').range(from, from + 999)) as Daily[]
        rows.push(...page)
        if (page.length < 1000) break
      }
      const daily: Data['daily'] = new Map(profiles.map(p => [p.id, new Map()]))
      for (const r of rows) daily.get(r.user_id)?.set(dateToDay(r.day), { push: r.push, pull: r.pull })
      return { me, profiles, daily, used, entries: entries as Entry[], backfillUntil: (config as { backfill_until: string }).backfill_until }
    },
    async add(day, kind, reps, blob) {
      let video: string | null = null
      if (blob && used + blob.size < QUOTA * 0.95) {
        const p = path(blob.type.includes('mp4') ? 'mp4' : 'webm')
        const { error } = await sb.storage.from('sets').upload(p, blob, { contentType: blob.type })
        if (!error) video = p
      }
      const { error } = await sb.from('entries').insert({ day: dayToDate(day), kind, reps, source: 'camera', video })
      if (error) {
        if (video) await sb.storage.from('sets').remove([video])
        throw new Error(error.message)
      }
      return !!video
    },
    async remove(e) {
      check(await sb.from('entries').delete().eq('id', e.id))
      if (e.video) await sb.storage.from('sets').remove([e.video])
    },
    file(bucket, p) {
      if (bucket === 'sets') return signed(bucket, p)
      // Profilbilder nur einmal laden, der Pfad ändert sich mit jedem neuen Bild
      if (!avatars.has(p)) avatars.set(p, sb.storage.from('avatars').download(p).then(r => URL.createObjectURL(check(r))).catch(e => { avatars.delete(p); throw e }))
      return avatars.get(p)!
    },
    async setAvatar(img) {
      const old = (check(await sb.from('profiles').select('avatar').eq('id', me).single()) as { avatar: string | null }).avatar
      const p = path('jpg')
      check(await sb.storage.from('avatars').upload(p, img, { contentType: 'image/jpeg' }))
      check(await sb.from('profiles').update({ avatar: p }).eq('id', me))
      if (old) await sb.storage.from('avatars').remove([old])
    },
    subscribe(cb) {
      const ch = sb.channel('challenge').on('postgres_changes', { event: '*', schema: 'public' }, cb).subscribe()
      return () => { sb.removeChannel(ch) }
    },
  }
}

/** Vorführmodus (#demo, oder #demo300 für einen anderen Tag): Tag 47 mit erfundenen Ständen, speichert nichts. */
export function demo(): Store {
  const day = Math.max(1, Math.min(DAYS, Number(location.hash.slice(5)) || 47)), iso = dayToDate(day)
  const profiles: Profile[] = ['Spieler 1', 'Kollege A', 'Kollege B'].map((name, slot) => ({ id: 'abc'[slot], name, slot, avatar: null }))
  const hist = (to: number) => new Map(Array.from({ length: to }, (_, i) => [i + 1, goal(i + 1)]))
  const daily: Data['daily'] = new Map([['a', hist(day - 1)], ['b', hist(day)], ['c', hist(Math.max(0, day - 4))]])
  let id = 0
  const entry = (user_id: string, kind: Kind, reps: number, video: string | null = null): Entry =>
    ({ id: String(++id), user_id, day: iso, kind, reps, source: 'camera', created_at: new Date().toISOString(), video })
  let entries: Entry[] = (['push', 'pull'] as const).filter(k => goal(day)[k]).map(k => entry('b', k, goal(day)[k]))
  const cbs = new Set<() => void>()
  const bump = (k: Kind, n: number) => {
    const d = daily.get('a')!, t = { ...(d.get(day) ?? { push: 0, pull: 0 }) }
    t[k] += n; d.set(day, t); cbs.forEach(f => f())
  }
  const add: Store['add'] = async (_, kind, reps, video) => {
    entries = [entry('a', kind, reps, video && URL.createObjectURL(video)), ...entries]
    bump(kind, reps)
    return !!video
  }
  if (day > 30) void add(day, 'push', 14, null)
  return {
    today: () => iso, add,
    load: async () => ({ me: 'a', profiles: [...profiles], daily: new Map(daily), entries, backfillUntil: '2027-01-07', used: 212e6 }),
    async remove(e) { entries = entries.filter(m => m !== e); bump(e.kind, -e.reps) },
    file: async (_, p) => p,
    async setAvatar(img) { profiles[0] = { ...profiles[0], avatar: URL.createObjectURL(img) } },
    subscribe(cb) { cbs.add(cb); return () => { cbs.delete(cb) } },
  }
}
