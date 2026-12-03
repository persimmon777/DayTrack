import { Card } from '../kit'
import { likingShares, type LikingStats } from '../../core/liking'
import type { LikingLine } from '../../data/analytics'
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

/** Карточка аналитики: сколько времени нравилось. */
export function LikingCard(props: { stats: LikingStats; categories?: LikingLine[]; title?: string; hideEmpty?: boolean }) {
  const s = props.stats
  if (!s.total || (props.hideEmpty && !s.rated)) return null
  const sh = likingShares(s)
  return (
    <Card>
      <b>{props.title ?? 'Нравится ли мне, как проходит время'}</b>
      {sh ? (
        <>
          <div class="big-number">{percent(sh.liked)} <span class="muted">времени нравилось</span></div>
          <Bar s={s} />
          <div class="legend small">
            <span><i style={{ background: colors.liked }} />нравилось {percent(sh.liked)}</span>
            <span><i style={{ background: colors.neutral }} />нейтрально {percent(sh.neutral)}</span>
            <span><i style={{ background: colors.disliked }} />не нравилось {percent(sh.disliked)}</span>
          </div>
          <p class="muted small">Оценено {duration(s.rated)} из {duration(s.total)} отмеченного времени ({percent(s.rated / s.total)}). Чем больше дел оценено, тем точнее картина.</p>
          {props.categories && props.categories.length > 1 && (
            <>
              <b class="mt small">По категориям</b>
              {props.categories.slice(0, 8).map((c) => (
                <div class="liking-cat small">
                  <span><i class="dot" style={{ background: c.color }} />{c.name}</span>
                  <Bar s={c.stats} />
                  <span class="muted">{percent(likingShares(c.stats)!.liked)}</span>
                </div>
              ))}
            </>
          )}
        </>
      ) : <p class="muted small">В записях факта можно отметить, нравилось ли дело (😣…😍). Здесь появится, какая доля твоего времени тебе нравится, а какая нет.</p>}
    </Card>
  )
}
