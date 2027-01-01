import { useState, type FormEvent, type ReactNode } from 'react'
import { Scene } from './Scene.tsx'
import { sb } from './lib/store.ts'

const DE: Record<string, string> = {
  'Invalid login credentials': 'E-Mail oder Passwort stimmt nicht.',
  'User already registered': 'Diese E-Mail ist schon registriert. Log dich ein.',
  'Email not confirmed': 'E-Mail noch nicht bestätigt. In Supabase muss „Confirm email“ aus sein.',
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <div className="panel scene"><Scene today={4} climbers={[
        { slot: 0, name: '', level: 3, out: null, done: false, me: true },
        { slot: 1, name: '', level: 4, out: null, done: true, me: false },
        { slot: 2, name: '', level: 2, out: null, done: false, me: false }]} />
        <h1>Challenge 2027</h1></div>
      <div className="panel form">{children}</div>
    </main>
  )
}

function useSubmit(run: (f: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try { await run(f) } catch (x) { const m = (x as Error).message; setError(DE[m] ?? m) } finally { setBusy(false) }
  }
  return { busy, error, onSubmit }
}

export function Auth() {
  const [fresh, setFresh] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async f => {
    const email = String(f.get('email')), password = String(f.get('password'))
    if (fresh) {
      const { data, error } = await sb.auth.signUp({ email, password })
      if (error) throw error
      if (!data.session) throw new Error('Email not confirmed')
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw error
    }
  })
  return (
    <Frame>
      <form onSubmit={onSubmit}>
        <label>E-Mail<input name="email" type="email" autoComplete="email" required /></label>
        <label>Passwort<input name="password" type="password" minLength={8} autoComplete={fresh ? 'new-password' : 'current-password'} required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="go" disabled={busy}>{fresh ? 'Konto anlegen' : 'Einloggen'}</button>
        <button type="button" onClick={() => setFresh(!fresh)}>{fresh ? 'Ich habe schon ein Konto' : 'Neu hier? Konto anlegen'}</button>
      </form>
    </Frame>
  )
}

export function Join({ onDone }: { onDone: () => void }) {
  const { busy, error, onSubmit } = useSubmit(async f => {
    const { error } = await sb.rpc('join_challenge', { p_name: f.get('name'), p_code: f.get('code') })
    if (error) throw error
    onDone()
  })
  return (
    <Frame>
      <form onSubmit={onSubmit}>
        <label>Dein Name<input name="name" maxLength={16} autoComplete="nickname" required /></label>
        <label>Einladungscode<input name="code" autoComplete="off" autoCapitalize="none" required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="go" disabled={busy}>Mitmachen</button>
        <button type="button" onClick={() => sb.auth.signOut()}>Ausloggen</button>
      </form>
    </Frame>
  )
}
