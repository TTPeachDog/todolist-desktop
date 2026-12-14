import type { Task } from './types'

export function parseLocal(s: string | null | undefined): Date | null {
  if (!s) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

export function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function nowLocalInput(): string {
  return toLocalInput(new Date())
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function isOverdue(t: Task, now = new Date()): boolean {
  if (t.status === 'done') return false
  const d = parseLocal(t.dueAt)
  return !!d && d.getTime() < now.getTime()
}

export function isDueToday(t: Task, now = new Date()): boolean {
  const d = parseLocal(t.dueAt)
  if (!d) return false
  return startOfDay(d) === startOfDay(now)
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export function dueLabel(t: Task, now = new Date()): { text: string; cls: string } {
  const d = parseLocal(t.dueAt)
  if (!d) return { text: '', cls: '' }
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const diffDays = Math.round((startOfDay(d) - startOfDay(now)) / 86400000)
  const overdue = isOverdue(t, now)
  const dateText = (() => {
    if (diffDays === 0) return '今天'
    if (diffDays === 1) return '明天'
    if (diffDays === -1) return '昨天'
    if (diffDays > 1 && diffDays < 7) return `周${WEEK[d.getDay()]}`
    if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  })()

  if (t.status === 'done') return { text: `${dateText} ${hhmm}`, cls: 'muted' }
  if (overdue) return { text: `已逾期 · ${dateText} ${hhmm}`, cls: 'overdue' }
  if (diffDays === 0) return { text: `今天 ${hhmm}`, cls: 'today' }
  return { text: `${dateText} ${hhmm}`, cls: '' }
}

export function humanRemind(m: number): string {
  if (m <= 0) return '准点提醒'
  if (m < 60) return `提前 ${m} 分钟`
  if (m % 60 === 0) return `提前 ${m / 60} 小时`
  return `提前 ${m} 分钟`
}
