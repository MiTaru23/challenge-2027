import { useEffect, useState } from 'react'
import { Camera } from './Camera.tsx'
import { Face, Person, Sets } from './Person.tsx'
import { Scene } from './Scene.tsx'
import { DAYS, dateToDay, goal, LABEL, niceDate, NONE, reached, status, type Kind } from './lib/rules.ts'
import { KEEP_DAYS, QUOTA, sb, type Data, type Entry, type Store } from './lib/store.ts'

const nf = (n: number) => n.toLocaleString('de-DE')
const KINDS: Kind[] = ['push', 'pull']
// Name, erster Challenge-Tag und Länge jedes Monats
const MONTHS = Array.from({ length: 12 }, (_, m) => [
  new Date(Date.UTC(2027, m, 1)).toLocaleDateString('de-DE', { timeZone: 'UTC', month: 'short' }).slice(0, 3),
  dateToDay(new Date(Date.UTC(2027, m, 1)).toISOString().slice(0, 10)),
  new Date(Date.UTC(2027, m + 1, 0)).getUTCDate(),
] as const)

export function Board({ store, data, reload, error, demo }: { store: Store; data: Data; reload: () => Promise<void>; error: string; demo: boolean }) {
  const [camera, setCamera] = useState<{ kind: Kind; day: number } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [faces, setFaces] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const iso = store.today()
  const today = Math.max(1, Math.min(DAYS, dateToDay(iso)))
  const over = dateToDay(iso) > DAYS
  const backfill = iso <= data.backfillUntil
  const people = data.profiles.map(p => {
    const days = data.daily.get(p.id) ?? new Map()
    return { ...p, days, st: status(days, over ? DAYS + 1 : today, backfill), now: days.get(today) ?? NONE, me: p.id === data.me, face: p.avatar ? faces[p.avatar] : undefined }
  })
  const me = people.find(p => p.me)!
  const g = goal(today)
  const next = KINDS.find(k => me.now[k] < g[k])
  const alive = people.filter(p => !p.st.out)

  useEffect(() => {
    for (const { avatar } of data.profiles) if (avatar && !faces[avatar])
      store.file('avatars', avatar).then(url => setFaces(f => ({ ...f, [avatar]: url })), () => {})
  }, [data.profiles, faces, store])

  const save = async (day: number, kind: Kind, reps: number, video: Blob | null) => {
    const filmed = await store.add(day, kind, reps, video)
    await reload()
    setNote(filmed ? '' : 'Satz gespeichert, aber ohne Video.')
  }
  const remove = async (e: Entry) => {
    try { await store.remove(e); await reload(); setNote('') } catch (x) { setNote(`Nicht gelöscht: ${(x as Error).message}`) }
  }

  if (camera) {
    const { kind, day } = camera
    return <Camera kind={kind} already={(me.days.get(day) ?? NONE)[kind]} target={goal(day)[kind]} onClose={() => setCamera(null)}
      onSave={async (n, video) => { await save(day, kind, n, video); setCamera(null) }} />
  }
  const stateOf = (p: (typeof people)[number]) => p.st.out ? `raus an Tag ${p.st.out}` : p.st.doneToday ? 'heute fertig'
    : p.st.missing.length ? 'trägt noch nach' : `heute ${p.now.push}/${g.push} und ${p.now.pull}/${g.pull}`
  const shown = people.find(p => p.id === open)
  const mine = data.entries.filter(e => e.user_id === data.me && (e.day === iso || backfill))

  return (
    <main className="board">
      {(error || note) && <p role="alert" className="error top">{note || `Gerade keine Verbindung: ${error}`}</p>}
      <header><h1>{over ? 'Geschafft' : `Tag ${today}`}</h1><p>{niceDate(today)}</p></header>
      <Scene today={today} progress={(Math.min(me.now.push, g.push) + Math.min(me.now.pull, g.pull)) / today}
        climbers={people.map(p => ({ slot: p.slot, name: p.me ? 'Du' : p.name, level: p.st.level, out: p.st.out, done: p.st.doneToday, me: p.me, face: p.face }))} />

      <section className="today" aria-label="Heute">
        {KINDS.filter(k => g[k] > 0).map(k => {
          const ok = me.now[k] >= g[k]
          return (
            <div key={k}>
              <h2>{LABEL[k]}</h2>
              <p className="score"><b>{me.now[k]}</b> von {g[k]}</p>
              <div className={`ticks${g[k] > 60 ? ' tight' : ''}`} aria-hidden="true">{Array.from({ length: g[k] }, (_, i) => <i key={i} className={i < me.now[k] ? 'd' : ''} />)}</div>
              {!over && <div className="acts">
                <button className={k === next ? 'go' : ''} onClick={() => setCamera({ kind: k, day: today })}>{ok ? 'Mehr mit Kamera' : 'Mit Kamera zählen'}</button>
              </div>}
            </div>
          )
        })}
      </section>

      {me.st.out && <p className="notice">Du bist raus seit Tag {me.st.out}. Deine Wiederholungen zählen weiter für die Jahressumme.</p>}
      {me.st.missing.length > 0 && <section className="notice"><p>Bis {niceDate(dateToDay(data.backfillUntil))} nachholen:</p>
        <div className="acts">{me.st.missing.flatMap(d => KINDS.map(k => ({ d, k, n: goal(d)[k] - (me.days.get(d) ?? NONE)[k] })).filter(x => x.n > 0))
          .map(({ d, k, n }) => <button key={`${d}${k}`} onClick={() => setCamera({ kind: k, day: d })}>Tag {d}, {n} {LABEL[k]}</button>)}</div></section>}
      {data.used > QUOTA * 0.75 && <p className="notice" role="alert">Der Gratis-Speicher ist zu {Math.round((data.used / QUOTA) * 100)} % voll. Ab 95 % werden Sätze ohne Video gespeichert.</p>}

      <section className="team">
        <h2>{people.length < 3 ? `${people.length} von 3 dabei` : alive.length === 3 ? 'Alle noch drin' : `Noch ${alive.length} von 3 drin`}</h2>
        <ul>{[...people].sort((a, b) => b.st.level - a.st.level || Number(!!a.st.out) - Number(!!b.st.out)).map(p => (
          <li key={p.id} className={p.st.out ? 'out' : ''}><button onClick={() => setOpen(p.id)}>
            <Face slot={p.slot} src={p.face} />
            <strong>{p.me ? `${p.name} (du)` : p.name}</strong>
            <span className="state">{stateOf(p)}</span>
            <span className="sum">{nf(p.st.sum.push)} Liegestütze, {nf(p.st.sum.pull)} Klimmzüge</span>
          </button></li>))}</ul>
      </section>

      <section className="year">
        <h2>Dein Jahr</h2>
        <div className="months" role="img" aria-label={`${me.st.level} Tage am Stück geschafft, noch ${DAYS - today} Tage`}>
          {MONTHS.map(([name, from, len]) => <div key={name}><span>{name}</span>
            {Array.from({ length: len }, (_, i) => {
              const n = from + i, t = me.days.get(n) ?? NONE
              return <i key={n} title={`Tag ${n}: ${t.push} + ${t.pull}`} className={reached(n, t) ? 'd' : n === today ? 't' : n < today ? 'x' : ''} />
            })}</div>)}
        </div>
        {today < DAYS && <p className="dim">Morgen {goal(today + 1).push} Liegestütze und {goal(today + 1).pull} Klimmzüge</p>}
      </section>

      {mine.length > 0 && <section className="log">
        <h2>Deine Sätze</h2>
        <Sets store={store} entries={mine} iso={iso} onRemove={remove} />
      </section>}

      <footer><p>{demo ? 'Vorführung mit erfundenen Ständen, hier wird nichts gespeichert.' : `Videos werden nach ${KEEP_DAYS} Tagen gelöscht. Speicher: ${Math.round(data.used / 1e6)} von ${QUOTA / 1e6} MB.`}</p>
        {!demo && <button onClick={() => sb.auth.signOut()}>Ausloggen</button>}</footer>
      {shown && <Person store={store} name={shown.name} state={stateOf(shown)} slot={shown.slot} face={shown.face} me={shown.me} iso={iso}
        entries={data.entries.filter(e => e.user_id === shown.id)} onClose={() => setOpen(null)} onChange={reload} />}
    </main>
  )
}
