// Nimmt einen Satz klein und ohne Ton auf: Kamerabild plus Skelett, rund 2 MB pro Minute.
const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
const LONG = 480, INTERVAL_MS = 1000 / 15, BITRATE = 250_000, PAUSE_MS = 4000

export class SetRecorder {
  private canvas = document.createElement('canvas')
  private rec: MediaRecorder | null = null
  private chunks: Blob[] = []
  private result: Promise<Blob | null> | null = null
  private nextDraw: number | null = null
  private tracked = 0

  /** Für jedes ausgewertete Kamerabild aufrufen. Startet erst, wenn jemand im Bild ist. */
  frame(video: HTMLVideoElement, overlay: HTMLCanvasElement | null, mirror: boolean, tracked: boolean, now: number) {
    if (this.result) return
    if (tracked) this.tracked = now
    if (!this.rec && !tracked) return
    // Am Takt bleiben, auch wenn ein Kamerabild etwas später ankommt.
    // Nach langen Lücken keine Bilder nachholen.
    this.nextDraw ??= now
    if (now + 1 < this.nextDraw) return
    this.nextDraw = Math.max(this.nextDraw, now - INTERVAL_MS / 2) + INTERVAL_MS
    const c = this.canvas
    if (!this.rec) {
      const k = LONG / Math.max(video.videoWidth, video.videoHeight)
      c.width = Math.round((video.videoWidth * k) / 2) * 2
      c.height = Math.round((video.videoHeight * k) / 2) * 2
    }
    const x = c.getContext('2d')!
    // Nach dem Kamerawechsel kann das Format anders sein: einpassen statt verzerren.
    const k = Math.min(c.width / video.videoWidth, c.height / video.videoHeight)
    const w = video.videoWidth * k, h = video.videoHeight * k
    x.setTransform(1, 0, 0, 1, 0, 0)
    x.fillStyle = '#000'
    x.fillRect(0, 0, c.width, c.height)
    if (mirror) x.setTransform(-1, 0, 0, 1, c.width, 0)
    x.drawImage(video, (c.width - w) / 2, (c.height - h) / 2, w, h)
    if (overlay?.width) x.drawImage(overlay, (c.width - w) / 2, (c.height - h) / 2, w, h)
    if (!this.rec) this.start()
    else if (now - this.tracked > PAUSE_MS) { if (this.rec.state === 'recording') this.rec.pause() }
    else if (this.rec.state === 'paused') this.rec.resume()
  }

  private start() {
    const type = typeof MediaRecorder === 'undefined' ? undefined : TYPES.find(t => MediaRecorder.isTypeSupported(t))
    if (!type || !this.canvas.captureStream) { this.result = Promise.resolve(null); return }
    try {
      // Nur frame() begrenzt die Bildrate. Ein zweiter Takt kann fertige Bilder auslassen.
      this.rec = new MediaRecorder(this.canvas.captureStream(), { mimeType: type, videoBitsPerSecond: BITRATE })
      this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data) }
      this.rec.start(1000)
    } catch { this.result = Promise.resolve(null) }
  }

  /** Beendet die Aufnahme. Mehrfach aufrufbar, null = dieses Gerät kann nicht aufnehmen. */
  stop(): Promise<Blob | null> {
    return (this.result ??= new Promise(done => {
      const r = this.rec
      if (!r || r.state === 'inactive') return done(null)
      r.onstop = () => done(this.chunks.length ? new Blob(this.chunks, { type: r.mimeType.split(';')[0] }) : null)
      r.stop()
    }))
  }
}
