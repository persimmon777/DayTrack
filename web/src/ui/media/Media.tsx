import { useEffect, useRef, useState } from 'preact/hooks'
import * as S from '../../data/store'
import { getBlob, mediaKinds, fmtSeconds, fmtSize, kindOfMime, MAX_BYTES, type MediaKind, type MediaRef } from '../../data/media'
import { useStore } from '../hooks'
import { Sheet, closeSheet, openSheet, toast } from '../sheets'

/** Ссылка на файл из IndexedDB для <img>/<video>/<audio>. */
export function useMediaUrl(id: string) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true, made: string | null = null
    getBlob(id).then((b) => { if (alive && b) { made = URL.createObjectURL(b); setUrl(made) } }).catch(() => {})
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [id])
  return url
}

const accept: Record<MediaKind, string> = { photo: 'image/*', video: 'video/*', audio: 'audio/*' }

/** Блок вложений: кнопки добавления и превью. */
export function MediaAttach(props: { target: S.MediaTarget; kinds: MediaKind[]; hint?: string }) {
  useStore()
  const list = S.mediaOf(props.target)
  const [busy, setBusy] = useState(false)

  const onFiles = async (files: FileList | null, wanted: MediaKind) => {
    if (!files?.length) return
    setBusy(true)
    try {
      for (const f of Array.from(files)) {
        if (f.size > MAX_BYTES) { toast(`Файл «${f.name}» больше 300 МБ — такой не сохранить. Сними покороче.`); continue }
        await S.attachMedia(props.target, f, kindOfMime(f.type) ?? wanted)
      }
    } catch { toast('Не удалось сохранить файл. Возможно, на телефоне мало места.') }
    setBusy(false)
  }

  const photos = list.filter((m) => m.kind !== 'audio')
  const audios = list.filter((m) => m.kind === 'audio')
  return (
    <div class="group">
      <div class="group-title">Материалы{list.length ? ` · ${list.length}` : ''}</div>
      <div class="group-body media-body">
        {photos.length > 0 && <div class="media-grid">{photos.map((m) => <MediaThumb m={m} target={props.target} />)}</div>}
        {audios.map((m) => <AudioRow m={m} target={props.target} />)}
        <div class="media-buttons">
          {props.kinds.includes('photo') && <button class="secondary small" disabled={busy} onClick={() => openSheet(() => <Camera target={props.target} mode="photo" />)}>📷 Снять фото</button>}
          {props.kinds.includes('video') && <button class="secondary small" disabled={busy} onClick={() => openSheet(() => <Camera target={props.target} mode="video" />)}>🎥 Снять видео</button>}
          {props.kinds.includes('audio') && <button class="secondary small" disabled={busy} onClick={() => openSheet(() => <Recorder target={props.target} />)}>🎙️ Записать голос</button>}
          <label class={`link small ${busy ? 'disabled' : ''}`}>или выбрать файл
            <input type="file" accept={props.kinds.map((k) => accept[k]).join(',')} multiple hidden
              onChange={(e) => { const el = e.target as HTMLInputElement; onFiles(el.files, props.kinds[0]).finally(() => { el.value = '' }) }} />
          </label>
          {busy && <span class="muted small">Сохраняю…</span>}
        </div>
      </div>
      {props.hint && <div class="group-footer">{props.hint}</div>}
    </div>
  )
}

function MediaThumb(props: { m: MediaRef; target: S.MediaTarget }) {
  const url = useMediaUrl(props.m.id)
  return (
    <button class="media-thumb" onClick={() => openSheet(() => <MediaViewer m={props.m} target={props.target} />)}>
      {url && (props.m.kind === 'photo'
        ? <img src={url} alt="" />
        : <video src={`${url}#t=0.1`} muted playsInline preload="metadata" />)}
      {props.m.kind === 'video' && <span class="media-play">▶</span>}
    </button>
  )
}

function AudioRow(props: { m: MediaRef; target: S.MediaTarget }) {
  const url = useMediaUrl(props.m.id)
  return (
    <div class="audio-row">
      {url ? <audio src={url} controls preload="metadata" /> : <span class="muted small">Загрузка…</span>}
      <button class="link small muted" aria-label="Удалить запись" onClick={() => { if (window.confirm('Удалить запись?')) S.detachMedia(props.target, props.m.id) }}>✕</button>
    </div>
  )
}

function MediaViewer(props: { m: MediaRef; target: S.MediaTarget }) {
  const url = useMediaUrl(props.m.id)
  return (
    <Sheet title={mediaKinds[props.m.kind].title}>
      <div class="media-full">
        {url && (props.m.kind === 'photo' ? <img src={url} alt="" /> : <video src={url} controls playsInline />)}
      </div>
      <p class="muted small">{new Date(props.m.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} · {fmtSize(props.m.size)}</p>
      <button class="danger-row card" onClick={() => { if (window.confirm('Удалить файл?')) { S.detachMedia(props.target, props.m.id); closeSheet() } }}>Удалить</button>
    </Sheet>
  )
}

// MARK: Запись голоса

function pickMime(): string | undefined {
  const MR = window.MediaRecorder
  if (!MR) return undefined
  for (const m of ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']) if (MR.isTypeSupported?.(m)) return m
  return undefined
}

function Recorder(props: { target: S.MediaTarget }) {
  const [state, setState] = useState<'idle' | 'recording' | 'done' | 'error'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const started = useRef(0)
  const timer = useRef<number | undefined>(undefined)

  const stopTracks = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null }
  useEffect(() => () => { clearInterval(timer.current ?? undefined); if (rec.current?.state === 'recording') rec.current.stop(); stopTracks(); if (url) URL.revokeObjectURL(url) }, [])

  const start = async () => {
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) { setState('error'); return }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = pickMime()
      const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined)
      const chunks: Blob[] = []
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      r.onstop = () => {
        stopTracks()
        const b = new Blob(chunks, { type: r.mimeType || mime || 'audio/mp4' })
        setBlob(b); setUrl(URL.createObjectURL(b)); setState('done')
      }
      r.start(1000)
      rec.current = r
      started.current = Date.now(); setSeconds(0); setState('recording')
      timer.current = window.setInterval(() => setSeconds((Date.now() - started.current) / 1000), 250)
    } catch { stopTracks(); setState('error') }
  }
  const stop = () => { clearInterval(timer.current ?? undefined); rec.current?.stop() }
  const again = () => { if (url) URL.revokeObjectURL(url); setUrl(null); setBlob(null); start() }
  const save = async () => {
    if (!blob) return
    try { await S.attachMedia(props.target, blob, 'audio', Math.round(seconds)); closeSheet(); toast('Запись сохранена') }
    catch { toast('Не удалось сохранить запись. Возможно, на телефоне мало места.') }
  }

  return (
    <Sheet title="Запись голоса" onSave={state === 'done' ? save : undefined} saveTitle="Сохранить">
      <div class="recorder">
        <div class={`rec-dot ${state === 'recording' ? 'on' : ''}`} />
        <div class="rec-time">{fmtSeconds(seconds)}</div>
        {state === 'idle' && <button class="primary wide" onClick={start}>● Начать запись</button>}
        {state === 'recording' && <button class="primary wide rec-stop" onClick={stop}>■ Остановить</button>}
        {state === 'done' && url && (
          <>
            <audio src={url} controls />
            <div class="row-buttons wrap">
              <button class="primary" onClick={save}>Сохранить</button>
              <button class="secondary" onClick={again}>Перезаписать</button>
            </div>
          </>
        )}
        {state === 'error' && (
          <p class="muted small">Не получилось включить микрофон. Разреши доступ к микрофону для этого сайта в настройках Safari или запиши голос в «Диктофоне» и добавь файл кнопкой «или выбрать аудиофайл».</p>
        )}
        {state === 'idle' && <p class="muted small">Браузер спросит разрешение на микрофон. Запись хранится только на этом телефоне.</p>}
      </div>
    </Sheet>
  )
}

// MARK: Камера: фото и видео прямо в приложении

function Camera(props: { target: S.MediaTarget; mode: 'photo' | 'video' }) {
  const { mode } = props
  const [facing, setFacing] = useState<'user' | 'environment'>(mode === 'video' ? 'user' : 'environment')
  const [state, setState] = useState<'starting' | 'live' | 'recording' | 'review' | 'error'>('starting')
  const [seconds, setSeconds] = useState(0)
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const started = useRef(0)
  const timer = useRef<number | undefined>(undefined)

  const stopTracks = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null }
  const open = async (f = facing) => {
    stopTracks()
    setState('starting')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api')
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: f, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: mode === 'video' })
      if (video.current) { video.current.srcObject = stream.current; await video.current.play().catch(() => {}) }
      setState('live')
    } catch { stopTracks(); setState('error') }
  }
  useEffect(() => { open(); return () => { clearInterval(timer.current ?? undefined); if (rec.current?.state === 'recording') rec.current.stop(); stopTracks() } }, [])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  const flip = () => { const f = facing === 'user' ? 'environment' : 'user'; setFacing(f); open(f) }

  const snap = () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob((b) => { if (b) { stopTracks(); setResult({ blob: b, url: URL.createObjectURL(b) }); setState('review') } }, 'image/jpeg', 0.9)
  }

  const record = () => {
    if (!stream.current || !window.MediaRecorder) { setState('error'); return }
    const MR = window.MediaRecorder
    const mime = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MR.isTypeSupported?.(m))
    const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    r.onstop = () => {
      stopTracks()
      const b = new Blob(chunks, { type: r.mimeType || mime || 'video/mp4' })
      setResult({ blob: b, url: URL.createObjectURL(b) }); setState('review')
    }
    r.start(1000)
    rec.current = r
    started.current = Date.now(); setSeconds(0); setState('recording')
    timer.current = window.setInterval(() => setSeconds((Date.now() - started.current) / 1000), 250)
  }
  const stopRecording = () => { clearInterval(timer.current ?? undefined); rec.current?.stop() }

  const retake = () => { setResult(null); open() }
  const save = async () => {
    if (!result) return
    if (result.blob.size > MAX_BYTES) { toast('Видео больше 300 МБ — сними покороче.'); return }
    try { await S.attachMedia(props.target, result.blob, mode, mode === 'video' ? Math.round(seconds) : undefined); closeSheet(); toast(mode === 'photo' ? 'Фото сохранено' : 'Видео сохранено') }
    catch { toast('Не удалось сохранить. Возможно, на телефоне мало места.') }
  }

  return (
    <Sheet title={mode === 'photo' ? 'Фото' : 'Видео'} onSave={state === 'review' ? save : undefined}>
      <div class="camera">
        {state !== 'review' && state !== 'error' && <video ref={video} class={`camera-view ${facing === 'user' ? 'mirror' : ''}`} autoPlay playsInline muted />}
        {state === 'review' && result && (mode === 'photo' ? <img class="camera-view" src={result.url} alt="" /> : <video class="camera-view" src={result.url} controls playsInline />)}
        {state === 'recording' && <div class="camera-badge">● {fmtSeconds(seconds)}</div>}
        {state === 'error' && (
          <div class="camera-error">
            <p class="muted small">Не получилось включить камеру. Разреши доступ к камере{mode === 'video' ? ' и микрофону' : ''} для этого сайта в настройках Safari — или сними системной камерой:</p>
            <label class="primary">{mode === 'photo' ? '📷 Открыть камеру' : '🎥 Открыть камеру'}
              <input type="file" accept={mode === 'photo' ? 'image/*' : 'video/*'} capture={mode === 'video' ? 'user' : 'environment'} hidden
                onChange={async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; try { await S.attachMedia(props.target, f, mode); closeSheet(); toast('Сохранено') } catch { toast('Не удалось сохранить файл') } }} />
            </label>
          </div>
        )}
      </div>
      {(state === 'live' || state === 'starting') && (
        <div class="camera-controls">
          <span class="spacer-btn" />
          {mode === 'photo'
            ? <button class="shutter" aria-label="Сделать фото" disabled={state !== 'live'} onClick={snap} />
            : <button class="shutter rec" aria-label="Начать запись" disabled={state !== 'live'} onClick={record} />}
          <button class="icon-btn flip" aria-label="Сменить камеру" onClick={flip}>🔄</button>
        </div>
      )}
      {state === 'recording' && <div class="camera-controls"><span class="spacer-btn" /><button class="shutter stop" aria-label="Остановить" onClick={stopRecording} /><span class="spacer-btn" /></div>}
      {state === 'review' && (
        <div class="row-buttons wrap">
          <button class="primary" onClick={save}>Сохранить</button>
          <button class="secondary" onClick={retake}>{mode === 'photo' ? 'Переснять' : 'Перезаписать'}</button>
        </div>
      )}
    </Sheet>
  )
}
