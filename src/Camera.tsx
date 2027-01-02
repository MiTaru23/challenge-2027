import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { useEffect, useRef, useState } from 'react'
import { RepCounter, type Frame, type P } from './lib/reps.ts'
import { JOINTS, SkeletonOverlay } from './lib/overlay.ts'
import { SetRecorder } from './lib/recorder.ts'
import { LABEL, type Kind } from './lib/rules.ts'

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]]

async function loadPose(): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const base = new URL('./mp/', document.baseURI).href
  const files = await FilesetResolver.forVisionTasks(base + 'wasm')
  const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: 1,
  })
  return make('GPU').catch(() => make('CPU'))
}

const camError = (e: unknown) => {
  const n = (e as Error).name
  return n === 'NotAllowedError' ? 'Die Kamera ist blockiert. Erlaube sie in den Browser-Einstellungen für diese Seite.'
    : n === 'NotFoundError' ? 'Keine Kamera gefunden. Öffne die Seite am Handy.'
    : `Die Kamera startet nicht: ${(e as Error).message}`
}

export function Camera({ kind, already, target, onClose, onSave }: { kind: Kind; already: number; target: number; onClose: () => void; onSave: (n: number, video: Blob | null) => Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const audio = useRef<AudioContext | null>(null)
  const [front, setFront] = useState(true)
  const [frame, setFrame] = useState<Frame>({ count: 0, hint: 'Lade Erkennung …', depth: 0, tracked: false })
  const [minus, setMinus] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const counter = useRef<RepCounter>(null!)
  counter.current ??= new RepCounter(kind)
  const recorder = useRef<SetRecorder>(null!)
  recorder.current ??= new SetRecorder()
  useEffect(() => () => { void recorder.current.stop() }, [])

  useEffect(() => {
    let off = false, raf = 0, stream: MediaStream | undefined, pose: PoseLandmarker | undefined, lock: WakeLockSentinel | undefined
    const beep = () => {
      try {
        const a = (audio.current ??= new AudioContext()), o = a.createOscillator(), g = a.createGain()
        o.frequency.value = 880; g.gain.setValueAtTime(0.25, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.15)
        o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.15)
      } catch { /* ohne Ton geht es auch */ }
      navigator.vibrate?.(40)
    }
    const overlay = new SkeletonOverlay()
    const draw = (pts: P[] | undefined, w: number, h: number) => {
      const c = canvas.current, x = c?.getContext('2d')
      if (!c || !x) return
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      x.clearRect(0, 0, w, h)
      if (!pts) return
      const ok = (i: number) => (pts[i].visibility ?? 1) > 0.5, u = Math.max(w, h) / 160
      x.lineCap = 'round'
      for (const [color, width] of [['#000000', u * 1.6], ['#ffffff', u * 0.8]] as const) {
        x.strokeStyle = color; x.lineWidth = width; x.beginPath()
        for (const [a, b] of BONES) if (ok(a) && ok(b)) { x.moveTo(pts[a].x * w, pts[a].y * h); x.lineTo(pts[b].x * w, pts[b].y * h) }
        x.stroke()
      }
      for (const i of JOINTS) if (ok(i)) {
        x.beginPath(); x.arc(pts[i].x * w, pts[i].y * h, u * 1.3, 0, 7)
        x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = u * 0.4; x.strokeStyle = '#000000'; x.stroke()
      }
    }
    ;(async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('Der Browser gibt die Kamera nur über https frei.')
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: front ? 'user' : 'environment', width: { ideal: 960 }, height: { ideal: 720 } } })
        if (off) return s.getTracks().forEach(t => t.stop())
        stream = s
        const v = video.current!
        v.srcObject = s
        await v.play()
      } catch (e) { if (!off) setError(camError(e)); return }
      navigator.wakeLock?.request('screen').then(l => { if (off) void l.release(); else lock = l }, () => {})
      try {
        const p = await loadPose()
        if (off) return p.close()
        pose = p
      } catch (e) { if (!off) setError(`Die Erkennung lädt nicht: ${(e as Error).message}`); return }
      let lastTime = -1, key = ''
      // Verliert MediaPipe oben den Kopf, verfolgt es mitunter die Beine weiter.
      // Nur für die erneute Suche den Bereich unterhalb der Hüfte im Hang ausblenden.
      let hips = 1, looking = false, focus: HTMLCanvasElement | undefined
      const poseInput = (v: HTMLVideoElement) => {
        if (!looking || hips >= 0.9) return v
        focus ??= document.createElement('canvas')
        const w = v.videoWidth, h = v.videoHeight
        if (focus.width !== w || focus.height !== h) { focus.width = w; focus.height = h }
        const ctx = focus.getContext('2d')
        if (!ctx) return v
        ctx.drawImage(v, 0, 0)
        ctx.fillRect(0, Math.max(0.5, hips + 0.05) * h, w, h)
        return focus
      }
      const tick = () => {
        if (off) return
        raf = requestAnimationFrame(tick)
        const v = video.current
        if (!v || v.currentTime === lastTime || !v.videoWidth) return
        lastTime = v.currentTime
        const now = performance.now(), r = pose!.detectForVideo(poseInput(v), now)
        const before = counter.current.count
        const f = counter.current.update(r.landmarks[0], r.worldLandmarks[0], now)
        if (f.count > before) beep()
        const points = r.landmarks[0]
        if (kind === 'pull') {
          if (f.tracked && f.depth === 0) hips = (points[23].y + points[24].y) / 2
          looking = !f.tracked && f.depth === 1
        }
        draw(overlay.update(kind === 'pull' && !f.tracked ? undefined : points, now), v.videoWidth, v.videoHeight)
        recorder.current.frame(v, canvas.current, front, f.tracked, now)
        const k = `${f.count}|${f.hint}|${Math.round(f.depth * 20)}`
        // Bei der Suche bleibt der Balken auf der letzten gemessenen Höhe.
        if (!looking && k !== key) { key = k; setFrame(f) }
      }
      tick()
    })()
    return () => { off = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); pose?.close(); void lock?.release() }
  }, [front, kind])

  const n = Math.max(0, frame.count - minus)
  const left = Math.max(0, target - already - n)
  const finish = async () => {
    if (!n) return onClose()
    setBusy(true)
    try { await onSave(n, await recorder.current.stop()) } catch (e) { setError(`Nicht gespeichert: ${(e as Error).message}`); setBusy(false) }
  }
  return (
    <main className="cam" onPointerDown={() => { audio.current ??= new AudioContext(); void audio.current.resume() }}>
      <div className={`view${front ? ' mirror' : ''}`}>
        <video ref={video} playsInline muted />
        <canvas ref={canvas} />
        <div className="depth" aria-hidden="true"><i style={{ height: `${frame.depth * 100}%` }} /></div>
      </div>
      <div className="count">
        <p className="reps" aria-live="polite"><b>{n}</b> {LABEL[kind]}, {left ? `noch ${left}` : 'Tagesziel geschafft'}</p>
        <p className="hint">{error || frame.hint}</p>
        <div className="acts">
          <button className="go" disabled={busy} onClick={finish}>{busy ? 'Lädt hoch …' : n ? 'Satz speichern' : 'Zurück'}</button>
          <button disabled={!n} onClick={() => setMinus(minus + 1)} aria-label="Eine Wiederholung abziehen">−1</button>
          <button onClick={() => { setError(''); setFront(!front) }}>Kamera drehen</button>
        </div>
        {n > 0 && <button className="quiet" onClick={onClose}>Verwerfen</button>}
      </div>
    </main>
  )
}
