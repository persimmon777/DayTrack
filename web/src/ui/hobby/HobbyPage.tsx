import { useState } from 'preact/hooks'
import * as S from '../../data/store'
import { axes, clusters, hobbyById, needs, riasecItems, type Axis, type Cluster, type Need } from '../../data/hobbies'
import { answersCompleteness, hobbyFit, MIN_TRIALS, rankHobbies, riasecProfile, topRiasec, verdictTitle, type Candidate } from '../../core/hobbyMatch'
import { riasecTitle } from '../../data/hobbies'
import { hobbyPrompt, hobbyTitle } from '../../data/hobbyReport'
import { Card, Group, Segmented } from '../kit'
import { Sheet, closeSheet, openSheet, toast } from '../sheets'
import { BlockEditor } from '../sheets/editors'
import { useStore } from '../hooks'
import { fmtDay, percent, todayKey } from '../../core/time'
import { likingColor } from '../../core/liking'

type Step = 'form' | 'candidates' | 'trials' | 'result'

export function HobbyPage() {
  useStore()
  const h = S.hobbyState()
  const initial: Step = !h.matchedAt ? 'form' : !h.chosen.length ? 'candidates' : 'trials'
  const [step, setStep] = useState<Step>(initial)
  return (
    <>
      <Segmented value={step} onChange={setStep} options={[{ value: 'form', title: 'Анкета' }, { value: 'candidates', title: 'Варианты' }, { value: 'trials', title: 'Пробы' }, { value: 'result', title: 'Итог' }]} />
      {step === 'form' && <Questionnaire onDone={() => setStep('candidates')} />}
      {step === 'candidates' && <Candidates onDone={() => setStep('trials')} />}
      {step === 'trials' && <Trials onDone={() => setStep('result')} />}
      {step === 'result' && <Result onRestart={() => setStep('form')} />}
    </>
  )
}

// MARK: 1. Анкета

function Questionnaire(props: { onDone: () => void }) {
  const h = S.hobbyState()
  const a = h.answers
  const app = S.hobbyAppSignal()
  const toggleNeed = (n: Need) => S.saveHobbyAnswers({ needs: a.needs.includes(n) ? a.needs.filter((x) => x !== n) : a.needs.length >= 3 ? a.needs : [...a.needs, n] })
  const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const complete = answersCompleteness(a)
  return (
    <>
      <Card>
        <b>🧭 Как это работает</b>
        <p class="small">Идеальное хобби нельзя вычислить по тесту — его находят пробами. Поэтому здесь три шага: анкета сужает выбор до 6–8 подходящих вариантов, потом ты пробуешь 3–5 из них минимум по {MIN_TRIALS} раза и оцениваешь каждую попытку, а приложение показывает, что действительно твоё.</p>
        <p class="muted small">Анкета — около 7 минут. Отвечай, как есть, а не как «правильно»: от честности зависит точность.</p>
      </Card>

      <Group title="1. Что хобби должно тебе давать?" footer={`Выбери до трёх, начиная с самого важного${a.needs.length ? ` (выбрано ${a.needs.length} из 3)` : ''}.`}>
        <div class="chips wrap-chips">
          {needs.map((n) => {
            const i = a.needs.indexOf(n.id)
            return <button class={`chip ${i >= 0 ? 'on' : ''}`} onClick={() => toggleNeed(n.id)}>{i >= 0 ? `${i + 1}. ` : ''}{n.title}</button>
          })}
        </div>
      </Group>

      <Group title="2. Насколько тебе нравится…" footer="1 — совсем нет, 5 — очень. Это короткий опросник интересов по Холланду.">
        {riasecItems.map((it, i) => (
          <div class="rate-row">
            <span class="small">{it.text}</span>
            <div class="rate5">{[1, 2, 3, 4, 5].map((v) => <button class={a.riasec[i] === v ? 'on' : ''} onClick={() => { const r = [...a.riasec]; r[i] = v; S.saveHobbyAnswers({ riasec: r }) }}>{v}</button>)}</div>
          </div>
        ))}
      </Group>

      <Group title="3. Твой стиль">
        {axes.map((ax) => (
          <div class="axis-row">
            <span class="small muted">{ax.title}</span>
            <div class="chips wrap-chips tight">
              {ax.options.map((o, v) => <button class={`chip ${a.axes[ax.id] === v ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ axes: { ...a.axes, [ax.id]: v } })}>{o}</button>)}
              <button class={`chip ${a.axes[ax.id] === null ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ axes: { ...a.axes, [ax.id as Axis]: null } })}>Не важно</button>
            </div>
          </div>
        ))}
      </Group>

      <Group title="4. Возможности">
        <div class="axis-row">
          <span class="small muted">Сколько часов в неделю готов выделять</span>
          <div class="chips wrap-chips tight">{[1, 2, 3, 5, 8].map((v) => <button class={`chip ${a.hours === v ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ hours: v })}>{v === 8 ? '8 и больше' : `${v} ч`}</button>)}</div>
        </div>
        <div class="axis-row">
          <span class="small muted">Сколько готов потратить на старт</span>
          <div class="chips wrap-chips tight">{['Почти ничего', 'Немного', 'Готов вложиться'].map((t, v) => <button class={`chip ${a.budget === v ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ budget: v })}>{t}</button>)}</div>
        </div>
        <div class="axis-row">
          <span class="small muted">Где реально можешь заниматься</span>
          <div class="chips wrap-chips tight">
            {([['home', 'Дома'], ['city', 'В городе: секции, клубы'], ['nature', 'Есть природа рядом']] as const).map(([id, t]) => <button class={`chip ${a.places.includes(id) ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ places: toggleIn(a.places, id) })}>{t}</button>)}
          </div>
        </div>
      </Group>

      <Group title="5. Прошлое" footer="Детские и школьные увлечения часто подсказывают, что откликнется сейчас.">
        <div class="axis-row">
          <span class="small muted">Что нравилось раньше</span>
          <div class="chips wrap-chips tight">{clusters.map((c) => <button class={`chip ${a.past.includes(c.id) ? 'on' : ''}`} onClick={() => S.saveHobbyAnswers({ past: toggleIn<Cluster>(a.past, c.id) })}>{c.title}</button>)}</div>
        </div>
        <div class="axis-row">
          <span class="small muted">Что точно не подходит</span>
          <div class="chips wrap-chips tight">{clusters.map((c) => <button class={`chip ${a.avoid.includes(c.id) ? 'on off-chip' : ''}`} onClick={() => S.saveHobbyAnswers({ avoid: toggleIn<Cluster>(a.avoid, c.id) })}>{c.title}</button>)}</div>
        </div>
      </Group>

      <Group title="6. О себе своими словами" footer="Необязательно, но очень помогает — особенно разбору нейросетью.">
        <textarea class="row-input" rows={2} placeholder="Когда время летит незаметно? Чем занимаешься, если никто не мешает?" value={a.flowText} onInput={(e) => S.saveHobbyAnswers({ flowText: (e.target as HTMLTextAreaElement).value })} />
        <textarea class="row-input" rows={2} placeholder="Чему хочется научиться? Кому немного завидуешь и в чём?" value={a.wishText} onInput={(e) => S.saveHobbyAnswers({ wishText: (e.target as HTMLTextAreaElement).value })} />
      </Group>

      {app.categories.length > 0 && (
        <Card>
          <b>📊 Твои оценки из приложения</b>
          <p class="muted small">Как тебе нравятся обычные занятия за 60 дней (ползунок «нравилось»). Это тоже учитывается.</p>
          {app.categories.slice(0, 6).map((c) => <div class="list-row small">{c.name} <b class="push" style={{ color: likingColor(c.average) }}>{c.average}</b></div>)}
        </Card>
      )}

      <button class="primary wide" disabled={complete < 0.75} onClick={() => { S.markHobbyMatched(); props.onDone() }}>Подобрать варианты</button>
      {complete < 0.75 && <p class="muted small center-text">Заполни хотя бы пункты 1–3, чтобы подбор был осмысленным.</p>}
    </>
  )
}

// MARK: 2. Варианты

function Candidates(props: { onDone: () => void }) {
  const h = S.hobbyState()
  const [more, setMore] = useState(false)
  const [custom, setCustom] = useState('')
  const app = S.hobbyAppSignal()
  const list = rankHobbies(h.answers, app, more ? 16 : 8, more ? 3 : 2)
  const prof = riasecProfile(h.answers.riasec)
  return (
    <>
      <Card>
        <b>Что подходит по анкете</b>
        {prof && <p class="small">Сильнее всего у тебя {topRiasec(prof).map((t) => riasecTitle[t]).join(' и ')} тип интересов.</p>}
        <p class="muted small">Варианты специально из разных направлений. Отметь 3–5, которые хочется попробовать, — даже если сомневаешься: проба покажет больше, чем ожидания.</p>
      </Card>
      {list.map((c) => <CandidateCard c={c} chosen={h.chosen.includes(c.hobby.id)} />)}
      <button class="link small" onClick={() => setMore(!more)}>{more ? 'Показать только лучшие' : 'Показать больше вариантов'}</button>
      <Group title="Своё" footer="Если есть занятие, которого нет в списке, — добавь его в пробы.">
        <div class="thought-input">
          <input value={custom} placeholder="Например: стрельба из лука" onInput={(e) => setCustom((e.target as HTMLInputElement).value)} />
          <button class="primary small" disabled={!custom.trim()} onClick={() => { S.addCustomHobby(custom); setCustom(''); toast('Добавлено в пробы') }}>Добавить</button>
        </div>
      </Group>
      <button class="primary wide" disabled={!h.chosen.length} onClick={props.onDone}>Перейти к пробам ({h.chosen.length})</button>
    </>
  )
}

function CandidateCard(props: { c: Candidate; chosen: boolean }) {
  const { hobby, score, reasons, warnings } = props.c
  return (
    <Card class={`hobby-card ${props.chosen ? 'chosen' : ''}`}>
      <div class="card-head">
        <b>{hobby.icon} {hobby.title}</b>
        <span class="hobby-score">{Math.round(score * 100)}%</span>
      </div>
      {reasons.length > 0 && <ul class="hobby-reasons small">{reasons.slice(0, 3).map((r) => <li>{r}</li>)}</ul>}
      {warnings.length > 0 && <p class="small warn-text">⚠︎ {warnings.join('; ')}</p>}
      <p class="small muted">Как попробовать: {hobby.tip}</p>
      <button class={props.chosen ? 'secondary small' : 'primary small'} onClick={() => S.toggleHobbyChoice(hobby.id)}>{props.chosen ? '✓ В пробах' : 'Попробовать'}</button>
    </Card>
  )
}

// MARK: 3. Пробы

function Trials(props: { onDone: () => void }) {
  const h = S.hobbyState()
  if (!h.chosen.length) return <Card><p class="muted">Сначала выбери варианты для проб на шаге 2.</p></Card>
  const ready = h.chosen.filter((id) => h.trials.filter((t) => t.hobbyId === id).length >= MIN_TRIALS).length
  return (
    <>
      <Card>
        <b>Пробы</b>
        <p class="small">Каждое занятие — минимум {MIN_TRIALS} раза за 2–4 недели. Первая попытка почти всегда хуже: ещё не умеешь, неловко. Поэтому поздние попытки весят больше.</p>
        <p class="muted small">После каждой попытки отметь её здесь сразу, пока впечатление свежее. Готово к выводам: {ready} из {h.chosen.length}.</p>
      </Card>
      {h.chosen.map((id) => {
        const trials = h.trials.filter((t) => t.hobbyId === id).sort((a, b) => a.at - b.at)
        const fit = hobbyFit(trials)
        const hb = hobbyById(id)
        const title = hobbyTitle(h, id)
        return (
          <Card>
            <div class="card-head"><b>{hb?.icon ?? '✨'} {title}</b><span class="muted small">{trials.length}/{MIN_TRIALS}</span></div>
            {hb && trials.length === 0 && <p class="small muted">Как попробовать: {hb.tip}</p>}
            {trials.map((t, i) => (
              <div class="trial-row small">
                <span>{i + 1}) {fmtDay(t.day)}</span>
                <span class="muted">нравилось {t.enjoy} · стоило того {t.worth} · хочу ещё {t.again}/5</span>
                <button class="link small muted" aria-label="Удалить попытку" onClick={() => { if (window.confirm('Удалить эту попытку?')) S.deleteHobbyTrial(t.id) }}>✕</button>
              </div>
            ))}
            {trials.length > 0 && <p class="small">{fit.text}</p>}
            <div class="row-buttons">
              <button class="primary small" onClick={() => openSheet(() => <TrialSheet hobbyId={id} />)}>＋ Отметить попытку</button>
              <button class="secondary small" onClick={() => openSheet(() => <BlockEditor dayKey={todayKey()} title={`Проба: ${title}`} />)}>В план</button>
              <button class="link small muted push" onClick={() => S.toggleHobbyChoice(id)}>Убрать</button>
            </div>
          </Card>
        )
      })}
      <button class="primary wide" onClick={props.onDone}>Посмотреть итог</button>
    </>
  )
}

function Slider100(props: { label: string; value: number; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <div class="liking-slider">
      <div class="liking-value"><span class="small">{props.label}</span><b class="push" style={{ color: likingColor(props.value) }}>{props.value}</b></div>
      <input type="range" min={1} max={100} value={props.value} onInput={(e) => props.onChange(Number((e.target as HTMLInputElement).value))} />
      <div class="scale-labels"><span>{props.low}</span><span>{props.high}</span></div>
    </div>
  )
}

function TrialSheet(props: { hobbyId: string }) {
  const h = S.hobbyState()
  const [minutes, setMinutes] = useState(45)
  const [enjoy, setEnjoy] = useState(50)
  const [worth, setWorth] = useState(50)
  const [energy, setEnergy] = useState(0)
  const [flow, setFlow] = useState(3)
  const [again, setAgain] = useState(3)
  const [challenge, setChallenge] = useState(0)
  const [note, setNote] = useState('')
  const save = () => {
    S.addHobbyTrial({ hobbyId: props.hobbyId, day: todayKey(), minutes, enjoy, worth, energy, flow, again, challenge, note: note.trim() })
    closeSheet()
    toast('Попытка записана')
  }
  const five = (v: number, set: (n: number) => void) => <div class="rate5">{[1, 2, 3, 4, 5].map((x) => <button class={v === x ? 'on' : ''} onClick={() => set(x)}>{x}</button>)}</div>
  return (
    <Sheet title="Попытка" onSave={save}>
      <p class="muted small">{hobbyTitle(h, props.hobbyId)} · {fmtDay(todayKey())}</p>
      <Group title="Сколько длилось">
        <div class="chips wrap-chips tight pad-chips">{[15, 30, 45, 60, 90, 120].map((v) => <button class={`chip ${minutes === v ? 'on' : ''}`} onClick={() => setMinutes(v)}>{v < 60 ? `${v} мин` : `${String(v / 60).replace('.', ',')} ч`}</button>)}</div>
      </Group>
      <Group>
        <Slider100 label="Насколько нравилось в процессе" value={enjoy} onChange={setEnjoy} low="совсем нет" high="очень" />
        <Slider100 label="Стоило ли потраченного времени" value={worth} onChange={setWorth} low="жаль времени" high="точно стоило" />
      </Group>
      <Group title="Время пролетело незаметно?" footer="1 — тянулось, 5 — даже не заметил.">{five(flow, setFlow)}</Group>
      <Group title="Хочется повторить?" footer="1 — нет, 5 — жду следующего раза.">{five(again, setAgain)}</Group>
      <Group title="Сил после">
        <Segmented value={energy} onChange={setEnergy} options={[{ value: -1, title: 'Меньше' }, { value: 0, title: 'Так же' }, { value: 1, title: 'Больше' }]} />
      </Group>
      <Group title="Сложность">
        <Segmented value={challenge} onChange={setChallenge} options={[{ value: -1, title: 'Слишком легко' }, { value: 0, title: 'В самый раз' }, { value: 1, title: 'Слишком трудно' }]} />
      </Group>
      <Group title="Заметка" footer="Что понравилось, что мешало, с кем был.">
        <textarea class="row-input" rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
      </Group>
      <button class="primary wide" onClick={save}>Сохранить попытку</button>
    </Sheet>
  )
}

// MARK: 4. Итог

function Result(props: { onRestart: () => void }) {
  const h = S.hobbyState()
  const rows = h.chosen.map((id) => ({ id, fit: hobbyFit(h.trials.filter((t) => t.hobbyId === id)) }))
    .sort((a, b) => (b.fit.score ?? -1) - (a.fit.score ?? -1))
  const yours = rows.filter((r) => r.fit.verdict === 'yours')
  const pending = rows.filter((r) => r.fit.verdict === 'more')
  const copyPrompt = () => navigator.clipboard.writeText(hobbyPrompt(h, S.hobbyAppSignal())).then(() => toast('Разбор скопирован — вставь его в чат с нейросетью')).catch(() => toast('Не удалось скопировать'))
  return (
    <>
      <Card>
        <b>Итог</b>
        {!rows.length ? <p class="muted small">Пока нечего подводить: выбери варианты и сделай пробы.</p>
          : yours.length ? <p class="small">🎉 Похоже на твоё: <b>{yours.map((r) => hobbyTitle(h, r.id)).join(', ')}</b>. Хобби становится «своим» за 1–3 месяца регулярной практики — запланируй его 1–2 раза в неделю.</p>
          : pending.length === rows.length ? <p class="small">Попыток пока мало для выводов. Сделай минимум {MIN_TRIALS} по каждому варианту.</p>
          : <p class="small">Явного «твоего» пока нет — это нормальный результат первого круга. Отпусти то, что не откликнулось, и попробуй новые варианты: анкета сохранится.</p>}
      </Card>
      {rows.map((r) => (
        <Card>
          <div class="card-head"><b>{hobbyById(r.id)?.icon ?? '✨'} {hobbyTitle(h, r.id)}</b><span class={`tag ${r.fit.verdict === 'yours' ? 'done' : r.fit.verdict === 'release' ? 'warn' : ''}`}>{verdictTitle[r.fit.verdict]}</span></div>
          {r.fit.score !== null && <p class="small">Итог: <b style={{ color: likingColor(r.fit.score) }}>{r.fit.score}</b>/100 · попыток {r.fit.trials}{r.fit.trend !== null ? ` · от первой к последней ${r.fit.trend > 0 ? '+' : ''}${r.fit.trend}` : ''}</p>}
          <p class="small muted">{r.fit.text}</p>
        </Card>
      ))}
      <Card>
        <b>Как считается</b>
        <p class="muted small">Каждая попытка: «стоило того» — {percent(0.3)}, удовольствие — {percent(0.25)}, желание повторить — {percent(0.2)}, поток — {percent(0.15)}, силы после — {percent(0.1)}. Поздние попытки весят больше первой. «Твоё» — от 70 из 100 после {MIN_TRIALS} попыток без падения интереса.</p>
      </Card>
      <div class="sheet-actions">
        <button class="secondary" onClick={copyPrompt}>🤖 Скопировать разбор для нейросети</button>
        <button class="link small" onClick={() => { if (window.confirm('Начать новый круг? Анкета сохранится, выбранные варианты и попытки очистятся.')) { S.resetHobby(true); props.onRestart() } }}>Новый круг с той же анкетой</button>
        <button class="link small muted" onClick={() => { if (window.confirm('Пройти всё заново, включая анкету?')) { S.resetHobby(false); props.onRestart() } }}>Начать полностью заново</button>
      </div>
    </>
  )
}

