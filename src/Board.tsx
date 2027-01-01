import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera } from './Camera.tsx'
import { Scene } from './Scene.tsx'
import { DAYS, dateToDay, dayToDate, goal, LABEL, niceDate, NONE, status, type Kind } from './lib/rules.ts'
import { sb, type Data, type Store } from './lib/store.ts'

const nf = (n: number) => n.toLocaleString('de-DE')
const KINDS: Kind[] = ['push', 'pull']

export function Board({ store, data, reload, error, demo }: { store: Store; data: Data; reload: () => Promise<void>; error: string; demo: boolean }) {
  const [camera, setCamera] = useState<Kind | null>(null)
  const [manual, setManual] = useState<Kind | null>(null)
  const [note, setNote] = useState('')
  const iso = store.today()
  const today = Math.max(1, Math.min(DAYS, dateToDay(iso)))
  const over = dateToDay(iso) > DAYS
  const backfill = iso <= data.backfillUntil
  const people = data.profiles.map(p => {
    const days = data.daily.get(p.id) ?? new Map()
    return { ...p, days, st: status(days, over ? DAYS + 1 : today, backfill), now: days.get(today) ?? NONE, me: p.id === data.me }
  })
  const me = people.find(p => p.me)!
  const g = goal(today)
  const alive = people.filter(p => !p.st.out)

  const save = async (day: number, kind: Kind, reps: number, source: 'camera' | 'manual') => {
    await store.add(day, kind, reps, source)
    await reload()
  }
  const remove = async (id: string) => {
    try { await store.remove(id); await reload(); setNote('') } catch (e) { setNote(`Nicht gelöscht: ${(e as Error).message}`) }
  }

  if (camera) return <Camera kind={camera} already={me.now[camera]} target={g[camera]} onClose={() => setCamera(null)}
    onSave={async n => { await save(today, camera, n, 'camera'); setCamera(null) }} />

  return (
    <main className="board">
      {(error || note) && <p role="alert" className="error top">{note || `Gerade keine Verbindung: ${error}`}</p>}
      <section className="panel scene">
        <Scene today={today} climbers={people.map(p => ({ slot: p.slot, name: p.me ? 'Du' : p.name, level: p.st.level, out: p.st.out, done: p.st.doneToday, me: p.me }))} />
        <h1>{over ? 'Geschafft' : `Tag ${today}`}</h1>
        <p className="date">{niceDate(today)}</p>
      </section>

      <section className="duo" aria-label="Heute">
        {KINDS.map(k => {
          const ok = me.now[k] >= g[k]
          return (
            <div key={k} className={`half ${k}${ok ? ' ok' : ''}`}>
              <h2>{LABEL[k]}</h2>
              <p className="num"><b>{me.now[k]}</b><span>von {g[k]}</span></p>
              {!over && <div className="acts">
                <button className={ok ? '' : 'go'} onClick={() => setCamera(k)}>Kamera</button>
                <button onClick={() => setManual(k)}>Eintragen</button>
              </div>}
            </div>
          )
        })}
      </section>

      {me.st.out && <p className="panel banner">Du bist raus seit Tag {me.st.out}. Deine Wiederholungen zählen weiter für die Jahressumme.</p>}
      {me.st.missing.length > 0 && <p className="panel banner">Noch nachtragen bis {niceDate(dateToDay(data.backfillUntil))}: {me.st.missing.map(n => `Tag ${n}`).join(', ')}</p>}

      <section className="panel team">
        <h2>{people.length < 3 ? `${people.length} von 3 dabei` : alive.length === 3 ? 'Alle noch drin' : `Noch ${alive.length} von 3 drin`}</h2>
        <ul>{[...people].sort((a, b) => b.st.level - a.st.level || Number(!!a.st.out) - Number(!!b.st.out)).map(p => (
          <li key={p.id} className={p.st.out ? 'out' : ''}>
            <strong>{p.me ? `${p.name} (du)` : p.name}</strong>
            <span className="state">{p.st.out ? `raus an Tag ${p.st.out}` : p.st.doneToday ? 'heute fertig' : p.st.missing.length ? 'trägt noch nach' : `heute ${p.now.push}/${g.push} und ${p.now.pull}/${g.pull}`}</span>
            <span className="sum">{nf(p.st.sum.push)} Liegestütze, {nf(p.st.sum.pull)} Klimmzüge</span>
          </li>))}</ul>
      </section>

      <section className="panel year">
        <h2>Dein Jahr</h2>
        <div className="grid" role="img" aria-label={`${me.st.level} Tage am Stück geschafft, noch ${DAYS - today} Tage`}>
          {Array.from({ length: DAYS }, (_, i) => {
            const n = i + 1, t = me.days.get(n) ?? NONE, done = t.push >= goal(n).push && t.pull >= goal(n).pull
            return <i key={n} title={`Tag ${n}: ${t.push} + ${t.pull}`} className={done ? 'd' : n === today ? 't' : n < today ? 'x' : ''} />
          })}
        </div>
        {today < DAYS && <p>Morgen: {goal(today + 1).push} Liegestütze und {goal(today + 1).pull} Klimmzüge</p>}
      </section>

      {data.mine.length > 0 && <section className="panel log">
        <h2>Deine Sätze</h2>
        <ul>{data.mine.map(e => (
          <li key={e.id}>
            <span><strong>{e.reps}</strong> {LABEL[e.kind]}{e.day !== iso && `, Tag ${dateToDay(e.day)}`}</span>
            <span className="src">{e.source === 'camera' ? 'Kamera' : 'von Hand'}</span>
            <button onClick={() => remove(e.id)} aria-label={`${e.reps} ${LABEL[e.kind]} löschen`}>Löschen</button>
          </li>))}</ul>
      </section>}

      <footer>{demo ? 'Vorführung mit erfundenen Ständen, hier wird nichts gespeichert.' : <button onClick={() => sb.auth.signOut()}>Ausloggen</button>}</footer>
      {manual && <Manual kind={manual} days={[today, ...me.st.missing]} rest={d => Math.max(0, goal(d)[manual] - (me.days.get(d) ?? NONE)[manual])}
        onClose={() => setManual(null)} onSave={async (d, n) => { await save(d, manual, n, 'manual'); setManual(null) }} />}
    </main>
  )
}

function Manual({ kind, days, rest, onClose, onSave }: { kind: Kind; days: number[]; rest: (d: number) => number; onClose: () => void; onSave: (d: number, n: number) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [day, setDay] = useState(days[0])
  const [n, setN] = useState(String(rest(days[0]) || ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try { await onSave(day, Number(n)) } catch (x) { setError(`Nicht gespeichert: ${(x as Error).message}`); setBusy(false) }
  }
  return (
    <dialog ref={ref} onClose={onClose}>
      <form onSubmit={submit}>
        <h2>{LABEL[kind]} eintragen</h2>
        {days.length > 1 && <label>Tag<select value={day} onChange={e => { const d = Number(e.target.value); setDay(d); setN(String(rest(d) || '')) }}>
          {days.map((d, i) => <option key={d} value={d}>{i ? `Tag ${d} (${dayToDate(d).slice(8)}.${dayToDate(d).slice(5, 7)}.)` : `Heute, Tag ${d}`}</option>)}</select></label>}
        <label>Anzahl<input type="number" inputMode="numeric" min={1} max={1000} step={1} required autoFocus value={n} onChange={e => setN(e.target.value)} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="acts"><button className="go" disabled={busy}>Speichern</button><button type="button" onClick={onClose}>Abbrechen</button></div>
      </form>
    </dialog>
  )
}
