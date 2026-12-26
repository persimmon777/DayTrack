import { Card } from '../kit'
import { Bars } from './charts'
import { daySatisfaction, likingColor, likingShares, MIN_COVERAGE, type LikingStats } from '../../core/liking'
import type { DayPoint, LikingLine } from '../../data/analytics'
import { duration, percent } from '../../core/time'

const colors = { liked: '#6AB04C', neutral: '#B2BEC3', disliked: '#EB4D4B' }

function Bar(props: { s: LikingStats }) {
  const sh = likingShares(props.s)
  if (!sh) return null
  return (
    <div class="liking-bar">
      {sh.liked > 0 && <span style={{ background: colors.liked, width: `${sh.liked * 100}%` }} />}
      {sh.neutral > 0 && <span style={{ background: colors.neutral, width: `${sh.neutral * 100}%` }} />}
      {sh.disliked > 0 && <span style={{ background: colors.disliked, width: `${sh.disliked * 100}%` }} />}
    </div>
  )
}

/**
 * Удовлетворённость: среднее оценок 1–100, взвешенное по времени, плюс доли «нравилось / нейтрально / не нравилось»
 * (61–100 / 41–60 / 1–40). За период — ещё по дням и по категориям.
 */
export function LikingCard(props: { stats: LikingStats; categories?: LikingLine[]; days?: DayPoint[]; title?: string; hideEmpty?: boolean; isDay?: boolean }) {
  const s = props.stats
  if (!s.total || (props.hideEmpty && !s.rated)) return null
  const sh = likingShares(s)
  const score = props.isDay ? daySatisfaction(s) : s.average
  const days = (props.days ?? []).filter((d) => d.satisfaction !== null)
  return (
    <Card>
      <b>{props.title ?? 'Удовлетворённость'}</b>
      {sh ? (
        <>
          {score !== null
            ? <div class="big-number" style={{ color: likingColor(score) }}>{score}<span class="muted"> / 100</span></div>
            : <p class="muted small">Оценено меньше {percent(MIN_COVERAGE)} времени — оценку дня не показываю, чтобы она не была случайной.</p>}
          <Bar s={s} />
          <div class="legend small">
            <span><i style={{ background: colors.liked }} />нравилось {percent(sh.liked)}</span>
            <span><i style={{ background: colors.neutral }} />нейтрально {percent(sh.neutral)}</span>
            <span><i style={{ background: colors.disliked }} />не нравилось {percent(sh.disliked)}</span>
          </div>
          <p class="muted small">Среднее оценок, взвешенное по времени: долгие дела весят больше коротких. Оценено {duration(s.rated)} из {duration(s.total)} ({percent(s.rated / s.total)}).</p>
          {days.length > 1 && (
            <>
              <b class="mt small">По дням</b>
              <Bars max={100} height={130} items={(props.days ?? []).map((d) => ({ label: d.label, value: d.satisfaction ?? 0, color: d.satisfaction === null ? 'transparent' : likingColor(d.satisfaction) }))} />
            </>
          )}
          {props.categories && props.categories.length > 1 && (
            <>
              <b class="mt small">По категориям</b>
              {props.categories.slice(0, 8).map((c) => (
                <div class="liking-cat small">
                  <span><i class="dot" style={{ background: c.color }} />{c.name}</span>
                  <Bar s={c.stats} />
                  <span style={{ color: likingColor(c.stats.average ?? 50) }}><b>{c.stats.average}</b></span>
                </div>
              ))}
            </>
          )}
        </>
      ) : <p class="muted small">В записи факта есть ползунок «Насколько нравилось» (1–100). Когда начнёшь оценивать дела, здесь появится удовлетворённость: по дням, неделям и категориям.</p>}
    </Card>
  )
}
