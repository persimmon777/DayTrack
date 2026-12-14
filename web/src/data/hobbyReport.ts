// Разбор подбора хобби для нейросети: анкета, данные приложения, кандидаты и оценки проб.
import type { HobbyState } from './model'
import { axes, clusters, hobbyById, needs, riasecItems, riasecTitle } from './hobbies'
import { hobbyFit, rankHobbies, riasecProfile, topRiasec, verdictTitle, type AppSignal } from '../core/hobbyMatch'
import { fmtDayLong } from '../core/time'

export const hobbyTitle = (h: HobbyState, id: string) => hobbyById(id)?.title ?? h.custom.find((c) => c.id === id)?.title ?? id

export function hobbyPrompt(h: HobbyState, app: AppSignal & { categories: { name: string; average: number; minutes: number }[] }): string {
  const a = h.answers
  const lines: string[] = [
    'Ты профессиональный психолог-консультант, который помогает людям найти хобби. Ты опираешься на теорию самодетерминации (автономия, компетентность, связь с людьми), модель интересов Холланда (RIASEC), теорию развития интереса Хиди и Реннингер и идею потока Чиксентмихайи. Ниже — мои ответы на анкету, данные из моего приложения для планирования (как мне нравятся мои обычные занятия по шкале 1–100), подобранные кандидаты и оценки моих проб.',
    'Не делай выводов обо мне заранее, опирайся только на данные. Помни, что первые попытки почти всегда оцениваются ниже: интерес растёт вместе с умением.',
    'Сделай разбор: 1) какие потребности и интересы видны по анкете и данным; 2) какие из попробованных занятий мне действительно подходят и почему (оценивай «стоило ли того» и желание повторить выше мимолётного удовольствия); 3) какие 3 новых занятия стоит попробовать следующими, если ничего не подошло или хочется расширить выбор, — с конкретным первым шагом; 4) как превратить лучшее занятие в устойчивую привычку. Будь конкретным, честным и доброжелательным.',
    '',
    'АНКЕТА',
    `Что хобби должно давать (по важности): ${a.needs.map((n) => needs.find((x) => x.id === n)!.title.toLowerCase()).join(' → ') || 'не указано'}`,
  ]
  const prof = riasecProfile(a.riasec)
  if (prof) lines.push(`Интересы по Холланду (0–1, относительно друг друга): ${(Object.entries(prof) as [keyof typeof riasecTitle, number][]).map(([k, v]) => `${riasecTitle[k]} ${v.toFixed(2)}`).join(', ')}; сильнее всего — ${topRiasec(prof).map((t) => riasecTitle[t]).join(' и ')}`)
  const answered = riasecItems.map((it, i) => ({ it, v: a.riasec[i] })).filter((x) => x.v > 0)
  if (answered.length) lines.push(`Ответы на утверждения (1–5): ${answered.map((x) => `«${x.it.text}» — ${x.v}`).join('; ')}`)
  const style = axes.map((ax) => { const v = a.axes[ax.id]; return v === undefined ? null : `${ax.title.toLowerCase()}: ${v === null ? 'не важно' : ax.options[v].toLowerCase()}` }).filter(Boolean)
  if (style.length) lines.push(`Стиль: ${style.join('; ')}`)
  lines.push(`Время: около ${a.hours} ч в неделю. Бюджет на старт: ${['почти бесплатно', 'немного', 'готов вложиться'][a.budget]}. Где могу заниматься: ${a.places.map((p) => ({ home: 'дома', city: 'в городе (секции, клубы)', nature: 'на природе рядом' })[p]).join(', ') || 'не указано'}`)
  if (a.past.length) lines.push(`Что нравилось раньше: ${a.past.map((c) => clusters.find((x) => x.id === c)!.title.toLowerCase()).join(', ')}`)
  if (a.avoid.length) lines.push(`Точно не подходит: ${a.avoid.map((c) => clusters.find((x) => x.id === c)!.title.toLowerCase()).join(', ')}`)
  if (a.flowText.trim()) lines.push(`Когда время летит незаметно: ${a.flowText.trim()}`)
  if (a.wishText.trim()) lines.push(`Чему хочется научиться, кому немного завидую: ${a.wishText.trim()}`)

  if (app.categories.length) {
    lines.push('', 'КАК МНЕ НРАВЯТСЯ МОИ ОБЫЧНЫЕ ЗАНЯТИЯ (средняя оценка 1–100 за 60 дней, взвешенная по времени)')
    for (const c of app.categories.slice(0, 12)) lines.push(`- ${c.name}: ${c.average} (оценено ${Math.round(c.minutes / 60 * 10) / 10} ч)`)
  }

  const ranked = rankHobbies(a, app, 10)
  lines.push('', 'КАНДИДАТЫ ПО АНКЕТЕ (совпадение 0–100)')
  for (const c of ranked) lines.push(`- ${c.hobby.title}: ${Math.round(c.score * 100)}${c.warnings.length ? ` (минусы: ${c.warnings.join(', ')})` : ''}`)

  if (h.chosen.length) {
    lines.push('', 'ПРОБЫ (оценки: удовольствие и «стоило ли того» 1–100, поток и желание повторить 1–5, силы после: меньше / так же / больше, сложность)')
    for (const id of h.chosen) {
      const trials = h.trials.filter((t) => t.hobbyId === id).sort((x, y) => x.at - y.at)
      const fit = hobbyFit(trials)
      lines.push(`${hobbyTitle(h, id)} — попыток ${trials.length}${fit.score !== null ? `, итог ${fit.score}/100${fit.trend !== null ? `, изменение от первой к последней ${fit.trend > 0 ? '+' : ''}${fit.trend}` : ''}` : ''}; вывод приложения: ${verdictTitle[fit.verdict].toLowerCase()}`)
      trials.forEach((t, i) => lines.push(`  ${i + 1}) ${fmtDayLong(t.day, false)}, ${t.minutes} мин: удовольствие ${t.enjoy}, стоило того ${t.worth}, поток ${t.flow}/5, хочу повторить ${t.again}/5, силы после ${['меньше', 'так же', 'больше'][t.energy + 1]}, сложность ${['слишком легко', 'в самый раз', 'слишком трудно'][t.challenge + 1]}${t.note.trim() ? `; заметка: ${t.note.trim()}` : ''}`))
    }
  }
  return lines.join('\n')
}
