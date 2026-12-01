import { useEffect, useState } from 'preact/hooks'
import * as S from '../../data/store'
import { buildProgramReview } from '../../data/programReview'
import { fmtSize, getBlob } from '../../data/media'
import { programById } from '../../data/programs'
import { Sheet, toast } from '../sheets'

async function copy(text: string, msg: string) {
  try { await navigator.clipboard.writeText(text); toast(msg) } catch { toast('Не удалось скопировать: выдели текст и скопируй вручную') }
}

/** Разбор программы: текст с запросом для нейросети и файлы, которые можно отправить вместе с ним. */
export function ProgramReview(props: { runId: string }) {
  const run = S.getState().programRuns.find((r) => r.id === props.runId)
  const data = run ? buildProgramReview(run) : null
  const [sharing, setSharing] = useState(false)
  if (!run || !data) return <Sheet title="Разбор"><p class="empty">Нет данных.</p></Sheet>
  const p = programById(run.programId)!
  const full = `${data.prompt}\n\n${data.body}`
  const total = data.files.reduce((a, f) => a + f.ref.size, 0)

  // Файлы загружаются заранее: iOS разрешает «Поделиться» только сразу после нажатия, без долгого ожидания.
  const [files, setFiles] = useState<File[] | null>(null)
  useEffect(() => {
    let alive = true
    Promise.all(data.files.map(async (f) => {
      const blob = await getBlob(f.ref.id).catch(() => undefined)
      return blob ? new File([blob], f.name, { type: f.ref.mime || blob.type }) : null
    })).then((list) => { if (alive) setFiles(list.filter((x): x is File => !!x)) })
    return () => { alive = false }
  }, [props.runId])

  const shareFiles = (withText: boolean) => {
    if (!files?.length) { toast(files ? 'Файлы не найдены' : 'Файлы ещё загружаются, нажми через секунду'); return }
    if (!navigator.canShare?.({ files })) { toast('Этот браузер не умеет отправлять файлы. Открой приложение в Safari на iPhone.'); return }
    if (withText) navigator.clipboard?.writeText(full).catch(() => {})
    setSharing(true)
    navigator.share(withText ? { files, text: full, title: `Разбор: ${p.title}` } : { files, title: `Материалы: ${p.title}` })
      .then(() => { if (withText) toast('Если текст не появился в чате — вставь его: он уже скопирован') })
      .catch((e) => { if ((e as Error)?.name !== 'AbortError') toast('Не удалось отправить файлы') })
      .finally(() => setSharing(false))
  }

  return (
    <Sheet title="Разбор для нейросети">
      <div class="review-steps card">
        <b>Как отправить</b>
        {data.files.length ? (
          <ol class="small">
            <li>Нажми «Скопировать разбор» — текст с запросом попадёт в буфер.</li>
            <li>Нажми «Отправить файлы» и выбери приложение нейросети (ChatGPT, Claude и др.).</li>
            <li>В открывшемся чате вставь скопированный текст и отправь.</li>
          </ol>
        ) : <p class="small">Нажми «Скопировать разбор» и вставь текст в чат с любой нейросетью.</p>}
      </div>
      <div class="sheet-actions">
        <button class="primary" onClick={() => copy(full, 'Разбор скопирован вместе с запросом')}>📋 Скопировать разбор</button>
        {data.files.length > 0 && (
          <div class="two">
            <button class="secondary" disabled={sharing} onClick={() => shareFiles(false)}>📎 Отправить файлы ({data.files.length})</button>
            <button class="secondary" disabled={sharing} onClick={() => shareFiles(true)}>Всё сразу</button>
          </div>
        )}
        {data.files.length > 0 && <p class="muted small">Файлов: {data.files.length}, всего {fmtSize(total)}. Некоторые нейросети не принимают видео или длинные записи — тогда отправь только фото и аудио.</p>}
      </div>
      <details class="review-preview">
        <summary class="link small">Посмотреть текст</summary>
        <pre class="report">{full}</pre>
      </details>
    </Sheet>
  )
}
