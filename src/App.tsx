import { useCallback, useEffect, useMemo, useState } from 'react'
import { Auth, Join } from './Auth.tsx'
import { Board } from './Board.tsx'
import { demo, live, sb, type Data, type Store } from './lib/store.ts'

const isDemo = /^#demo\d*$/.test(location.hash)

export function App() {
  const [user, setUser] = useState<string | null | undefined>(isDemo ? 'demo' : undefined)
  useEffect(() => {
    if (isDemo) return
    const { data } = sb.auth.onAuthStateChange((_, s) => setUser(s?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  if (user === undefined) return <p className="wait">Lade …</p>
  if (user === null) return <Auth />
  return <Member key={user} user={user} />
}

function Member({ user }: { user: string }) {
  const store = useMemo<Store>(() => (isDemo ? demo() : live(user)), [user])
  const [data, setData] = useState<Data | null | undefined>()
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try { setData(await store.load()); setError('') } catch (e) { setError((e as Error).message) }
  }, [store])
  useEffect(() => {
    void reload()
    // Browser bitten, den Login bei wenig Speicherplatz nicht wegzuräumen
    if (!isDemo) void navigator.storage?.persist?.().catch(() => {})
    const wake = () => { if (!document.hidden) void reload() }
    document.addEventListener('visibilitychange', wake)
    const off = store.subscribe(() => void reload())
    // Mitternacht mitbekommen, auch wenn die Seite offen bleibt
    let day = store.today()
    const t = setInterval(() => { if (store.today() !== day) { day = store.today(); void reload() } }, 20000)
    return () => { off(); clearInterval(t); document.removeEventListener('visibilitychange', wake) }
  }, [store, reload])

  if (data === undefined) return <p className="wait">{error ? `Keine Verbindung: ${error}` : 'Lade …'}{error && <button onClick={reload}>Nochmal</button>}</p>
  if (data === null) return <Join onDone={reload} />
  return <Board store={store} data={data} reload={reload} error={error} demo={isDemo} />
}
