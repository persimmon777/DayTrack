import type { CategoryKind, Reason } from '../core/kinds'
import type { RepeatRule, WeekParity } from '../core/periods'
import type { AdviceRule } from '../core/advisor'
import type { DayKey } from '../core/time'
import type { ThoughtKind } from '../core/thoughts'
import type { MediaRef } from './media'
import type { HobbyAnswers, HobbyTrial } from '../core/hobbyMatch'

export type ID = string

export interface Category { id: ID; name: string; color: string; symbol: string; kind: CategoryKind; order: number; archived: boolean; keywords: string }

export interface Block {
  id: ID; title: string; start: number; end: number; note: string; categoryId: ID | null
  baselineStart: number | null; baselineEnd: number | null; addedAfterLock: boolean; removedAt: number | null
  missReason: Reason | null; source: 'manual' | 'schedule' | 'template'; focusId: ID | null; isFrog: boolean
  /** Смежная категория: доля времени (0.1–0.9), которая идёт во вторую категорию. */
  mix?: CategoryMix | null
}
export interface CategoryMix { categoryId: ID; share: number }
export interface Task {
  id: ID; title: string; estimate: number; done: boolean; order: number; createdAt: number; addedAfterLock: boolean; categoryId: ID | null; focusId: ID | null
  /** Не сделана и перенесена на этот день (у исходной задачи в прошлом дне). */
  carriedTo?: DayKey
  /** Копия перенесённой задачи: в какой день задача появилась впервые и сколько раз переносилась. */
  carriedFrom?: DayKey
  carryCount?: number
}
export interface Fact {
  id: ID; title: string; start: number; end: number; note: string; reason: Reason | null; categoryId: ID | null; blockId: ID | null; focusId: ID | null; projectId: ID | null
  mix?: CategoryMix | null
  /** Дело из плана сделано целиком, даже если заняло меньше запланированного. */
  complete?: boolean
  /** Нравилось ли: 1–100. Показывается только в аналитике и отчётах. */
  liking?: number | null
}
export interface Change { id: ID; at: number; kind: 'added' | 'removed' | 'edited'; text: string; blockId: ID | null }

export interface Day {
  key: DayKey; lockedAt: number | null; planEditedAt: number | null; scheduleApplied: boolean
  blocks: Block[]; tasks: Task[]; facts: Fact[]; changes: Change[]
}

export interface Reminder { id: ID; title: string; note: string; firstDay: DayKey; minute: number | null; repeat: RepeatRule; notify: boolean; leadDays: number; createdAt: number }
export interface ScheduleRule { id: ID; title: string; categoryId: ID | null; weekday: number; startMinute: number; endMinute: number; parity: WeekParity; validFrom: DayKey | null; validUntil: DayKey | null; enabled: boolean }
export interface TemplateItem { title: string; categoryId: ID | null; startMinute: number; durationMinutes: number }
export interface Template { id: ID; name: string; items: TemplateItem[]; createdAt: number }

export type FocusPeriod = 'week' | 'month'
export type FocusStatus = 'active' | 'done' | 'dropped'
export const focusStatuses: { id: FocusStatus; title: string }[] = [
  { id: 'active', title: 'В работе' }, { id: 'done', title: 'Получилось' }, { id: 'dropped', title: 'Отложено' },
]
export interface Focus { id: ID; title: string; why: string; period: FocusPeriod; periodStart: DayKey; parentId: ID | null; status: FocusStatus; result: string; order: number; createdAt: number; /** Ключевые слова: дело с таким словом в названии привяжется к фокусу само. */ keywords?: string }

export interface EnergyMark { id: ID; at: number; day: DayKey; energy: number; mood: number }
export interface Reflection { day: DayKey; wentWell: string; hindered: string; changeTomorrow: string; rating: number; updatedAt: number }

export interface ProjectStep { id: ID; title: string; minutes: number; done: boolean }
export interface Project {
  id: ID; title: string; why: string; categoryId: ID | null; minimum: number; ifThen: string; steps: ProjectStep[]
  createdAt: number; lastWorkedAt: number | null; archived: boolean; nudgeOn: boolean; nudgeMinute: number; order: number
}

export type ThoughtStatus = 'active' | 'done' | 'released'
/** Мысль: каждое «+» добавляет момент в hits (первая запись — тоже момент). */
export interface Thought {
  id: ID; text: string; kind: ThoughtKind; hits: number[]; createdAt: number
  status: ThoughtStatus; resolvedAt: number | null; snoozedUntil: number | null
  /** Итог разбора: что тревожит, что могу сделать, что не от меня зависит. */
  breakdown: { what: string; can: string; cannot: string } | null
  /** Куда мысль превратилась: задача дня или фокус. */
  outcome: string
}

export type ProgramRunStatus = 'active' | 'paused' | 'done' | 'dropped'
export interface ProgramLogEntry { lessonId: string; day: DayKey; at: number; note: string; /** Сделана мини-версия на тяжёлый день. */ mini?: boolean }
export interface ProgramMeasure { phase: 'start' | 'mid' | 'end' | 'follow'; at: number; answers: number[] }
export interface WeekReview { good: string; hard: string; next: string; at: number }
export interface ProgramRepeat { lessonId: string; day: DayKey; at: number; note: string; skipped?: boolean }
/** Запущенная программа развития. Содержание программ — в data/programs.ts. */
export interface ProgramRun {
  id: ID; programId: string; startedAt: number; startDay: DayKey; status: ProgramRunStatus
  weekdays: number[]; log: ProgramLogEntry[]; finishedAt: number | null
  /** Заметки к занятиям (можно писать и до отметки «сделано»). */
  notes?: Record<string, string>
  /** Фото, видео, аудио к занятиям; сами файлы — в IndexedDB. */
  media?: Record<string, MediaRef[]>
  /** Замеры: начало, середина, конец, через месяц. */
  measures?: ProgramMeasure[]
  /** Недельные разборы по номеру недели программы (с 0). */
  weekReviews?: Record<number, WeekReview>
  /** Повторы ключевых упражнений. */
  repeats?: ProgramRepeat[]
  /** Пройденные закрепления: 14 и 28 дней после конца. */
  boosters?: number[]
}

export type SessionMode = 'rest' | 'focus' | 'game'
export interface Session { mode: SessionMode; startedAt: number; endsAt: number; label: string; projectId: ID | null }

export type Theme = 'system' | 'calm' | 'bright' | 'night'

export interface Settings {
  firstWeekKey: DayKey | null
  wakeMinute: number; bedMinute: number
  target: { study: number; rest: number; sleep: number }
  notify: {
    morningOn: boolean; morning: number; eveningOn: boolean; evening: number
    factOn: boolean; factTimes: number[]; breakOn: boolean; breakInterval: number
    eveBeforeOn: boolean; eveBefore: number
  }
  advisor: { disabled: AdviceRule[]; loadPercent: number; buffer: number; ceiling: number }
  games: { budget: number; earnByStudy: boolean }
  theme: Theme
  prompt: string | null
  adviceCollapsed: boolean
  /** Свёрнутые карточки на вкладке «План» (по id карточки). */
  collapsedCards?: Record<string, boolean>
  /** Оценки «нравится» уже переведены в шкалу 1–100. */
  likingV2?: boolean
  /** Переносить невыполненные задачи без времени на следующий день (по умолчанию да). */
  carryTasks?: boolean
  /** С какого дня переносить: задачи из более старых дней не трогаем (чтобы не вывалить старый архив). */
  carrySince?: DayKey
}

export interface State {
  version: 1
  categories: Category[]
  days: Record<string, Day>
  reminders: Reminder[]
  scheduleRules: ScheduleRule[]
  templates: Template[]
  focuses: Focus[]
  energy: EnergyMark[]
  reflections: Record<string, Reflection>
  projects: Project[]
  thoughts: Thought[]
  programRuns: ProgramRun[]
  /** Вложения к вечернему разбору по дням. */
  reflectionMedia: Record<string, MediaRef[]>
  /** Подбор хобби: анкета, выбранные для проб занятия и оценки попыток. */
  hobby?: HobbyState
  settings: Settings
  session: Session | null
  onboardingDone: boolean
  dismissedAdvice: Record<string, string[]>
  firedNotifications: string[]
  lastBackupAt: number | null
  /** Когда приложение само сделало копию внутри себя (раз в неделю). */
  lastAutoBackupAt: number | null
  /** До какого момента не напоминать сохранить копию в «Файлы». */
  backupSnoozedUntil: number | null
}

export const uid = (): ID =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`.toUpperCase()

export interface HobbyState {
  answers: HobbyAnswers
  /** Какие занятия выбраны для проб (id из каталога или своё). */
  chosen: string[]
  /** Свои варианты, которых нет в каталоге. */
  custom: { id: ID; title: string }[]
  trials: HobbyTrial[]
  /** Анкета заполнена и кандидаты подобраны. */
  matchedAt: number | null
  createdAt: number
}
