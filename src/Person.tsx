import { useEffect, useRef, useState } from 'react'
import { PLATE } from './Scene.tsx'
import { dateToDay, LABEL } from './lib/rules.ts'
import { hasVideo, KEEP_DAYS, type Entry, type Store } from './lib/store.ts'

/** Profilbild im Ring der eigenen Scheibe, ohne Bild die Scheibe selbst. */
export function Face({ slot, src }: { slot: number; src?: string }) {
  return <span className="face" style={{ background: PLATE[slot % 3] }}>{src ? <img src={src} alt="" /> : <i />}</span>
}

const clock = (t: string) => new Date(t).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' })

export function Sets({ store, entries, iso, onRemove }: { store: Store; entries: Entry[]; iso: string; onRemove?: (e: Entry) => void }) {
  const [play, setPlay] = useState<{ id: string; url?: string; error?: string } | null>(null)
  const toggle = async (e: Entry) => {
    if (play?.id === e.id) return setPlay(null)
    setPlay({ id: e.id })
    try { const url = await store.file('sets', e.video!); setPlay(p => (p?.id === e.id ? { id: e.id, url } : p)) }
    catch { setPlay(p => (p?.id === e.id ? { id: e.id, error: 'Das Video lädt nicht.' } : p)) }
  }
  return (
    <ul className="sets">{entries.map(e => (
      <li key={e.id}>
        <span><strong>{e.reps}</strong> {LABEL[e.kind]}<small>{e.day !== iso && `Tag ${dateToDay(e.day)}, `}{clock(e.created_at)}{!hasVideo(e) && ', ohne Video'}</small></span>
        {hasVideo(e) && <button onClick={() => toggle(e)} aria-expanded={play?.id === e.id}>{play?.id === e.id ? 'Zu' : 'Ansehen'}</button>}
        {onRemove && <button onClick={() => onRemove(e)} aria-label={`${e.reps} ${LABEL[e.kind]} löschen`}>Löschen</button>}
        {play?.id === e.id && (play.url
          ? <video src={play.url} controls autoPlay muted playsInline onError={() => setPlay({ id: e.id, error: 'Dieser Browser kann das Video nicht abspielen.' })} />
          : <p className="dim">{play.error ?? 'Lade …'}</p>)}
      </li>))}</ul>
  )
}

/** Schneidet quadratisch aus der Mitte und verkleinert, damit ein Bild nur wenige KB braucht. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file), s = Math.min(img.width, img.height), c = document.createElement('canvas')
  c.width = c.height = 256
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256)
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Bild nicht lesbar'))), 'image/jpeg', 0.85))
}

export function Person({ store, name, state, slot, face, me, iso, entries, onClose, onChange }: {
  store: Store; name: string; state: string; slot: number; face?: string; me: boolean; iso: string; entries: Entry[]; onClose: () => void; onChange: () => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null), pick = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal(); ref.current?.focus() }, [])
  const upload = async (f?: File) => {
    if (!f) return
    setBusy(true); setError('')
    try { await store.setAvatar(await shrink(f)); await onChange() } catch { setError('Das Bild ließ sich nicht speichern. Versuch ein anderes Foto.') }
    setBusy(false)
  }
  return (
    <dialog ref={ref} className="person" tabIndex={-1} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose() }} aria-label={name}>
      <div className="sheet">
      <div className="who"><Face slot={slot} src={face} /><div><h2>{name}</h2><p className="dim">{state}</p></div><button onClick={onClose}>Schließen</button></div>
      {me && <><input ref={pick} id="avatar" type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        <button disabled={busy} onClick={() => pick.current?.click()}>{busy ? 'Speichert …' : face ? 'Profilbild ändern' : 'Profilbild hinzufügen'}</button></>}
      {error && <p role="alert" className="error">{error}</p>}
      {entries.length ? <Sets store={store} entries={entries} iso={iso} /> : <p className="dim">Kein Satz in den letzten {KEEP_DAYS} Tagen.</p>}
      </div>
    </dialog>
  )
}
