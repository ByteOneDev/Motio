import { create } from 'zustand'
import { useEditor } from '@/store/editor'
import { notify } from '@/ui/toast'
import { mediaUrl } from '../../../../src/shared/api'
import { freeClipFor, newId, type MediaItem } from './model'
import { useCutio } from './store'

type Phase = 'idle' | 'countdown' | 'recording' | 'saving'

interface VoiceState {
  phase: Phase
  count: number
  /** Niveau du micro (0–1), pour le vumètre. */
  level: number
  startedAt: number
  devices: MediaDeviceInfo[]
  deviceId: string
  /** Lire le montage pendant la prise (pour parler sur les images). */
  playAlong: boolean
  set: (p: Partial<Pick<VoiceState, 'deviceId' | 'playAlong'>>) => void
}

export const useVoice = create<VoiceState>()((set) => ({
  phase: 'idle',
  count: 0,
  level: 0,
  startedAt: 0,
  devices: [],
  deviceId: '',
  playAlong: true,
  set: (p) => set(p),
}))

let session: { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; start: number; raf: number; ctx: AudioContext } | null = null

export async function listMics(): Promise<void> {
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput')
    useVoice.setState({ devices })
  } catch {
    // Pas d'accès aux périphériques.
  }
}

/** Démarre la prise à la tête de lecture (après un compte à rebours de 3 s). */
export async function startVoice(): Promise<void> {
  if (useVoice.getState().phase !== 'idle') return
  const { deviceId, playAlong } = useVoice.getState()
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true } })
  } catch {
    notify('Accès au micro refusé. Autorisez Cutio dans Réglages Système › Confidentialité › Micro.', 'error')
    return
  }
  void listMics()
  for (let n = 3; n > 0; n--) {
    useVoice.setState({ phase: 'countdown', count: n })
    await new Promise((r) => setTimeout(r, 700))
  }
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  ctx.createMediaStreamSource(stream).connect(analyser)
  const data = new Uint8Array(analyser.fftSize)
  const meter = () => {
    analyser.getByteTimeDomainData(data)
    let peak = 0
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128)
    useVoice.setState({ level: peak })
    if (session) session.raf = requestAnimationFrame(meter)
  }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const start = useEditor.getState().time
  session = { recorder, stream, chunks, start, raf: 0, ctx }
  recorder.start(250)
  useVoice.setState({ phase: 'recording', startedAt: performance.now() })
  meter()
  if (playAlong) useEditor.getState().play()
}

export async function stopVoice(): Promise<void> {
  const s = session
  if (!s) return
  session = null
  cancelAnimationFrame(s.raf)
  useEditor.getState().pause()
  useVoice.setState({ phase: 'saving', level: 0 })
  await new Promise<void>((r) => {
    s.recorder.onstop = () => r()
    s.recorder.stop()
  })
  s.stream.getTracks().forEach((t) => t.stop())
  void s.ctx.close()
  try {
    const blob = new Blob(s.chunks, { type: s.recorder.mimeType || 'audio/webm' })
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
    const api = window.cutio
    let path: string | null = null
    let src: string
    if (api) {
      path = await api.saveRecording(await blob.arrayBuffer(), ext)
      src = mediaUrl(path)
    } else src = URL.createObjectURL(blob)
    // La durée d'un WebM enregistré est inconnue des métadonnées : on la mesure en décodant.
    const decoded = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())
    const count = useCutio.getState().edit.media.filter((m) => m.name.startsWith('Voix off')).length + 1
    const item: MediaItem = { id: newId(), kind: 'audio', name: `Voix off ${count}`, src, path, width: 1, height: 1, duration: decoded.duration, generated: null, thumb: null }
    const clip = freeClipFor(item, s.start)
    useCutio.getState().apply('Enregistrer une voix off', (e) => ({ ...e, media: [...e.media, item], voice: [...e.voice, { ...clip, x: 0.5, y: 0.5 }] }))
    useCutio.getState().select({ track: 'voice', ids: [clip.id] })
    notify(path ? 'Voix off ajoutée (fichier dans Vidéos › Cutio)' : 'Voix off ajoutée')
  } catch (e) {
    notify(`La voix off n’a pas pu être enregistrée : ${e instanceof Error ? e.message : String(e)}`, 'error')
  } finally {
    useVoice.setState({ phase: 'idle' })
  }
}
