import { computed, reactive } from 'vue'
import * as api from './api'
import { defaultData } from './api'
import type { AppData, Category, Settings, Status, Task } from './types'
import { PALETTE } from './types'
import { isDueToday, isOverdue, parseLocal } from './time'

export interface Toast {
  id: string
  text: string
  actionText?: string
  action?: () => void
}

export const state = reactive({
  ready: false,
  dataPath: '',
  fallback: false,
  tasks: [] as Task[],
  categories: [] as Category[],
  settings: defaultData().settings as Settings,
  query: '',
  filterCategory: 'all' as string,
  editorOpen: false,
  editorTaskId: null as string | null,
  settingsOpen: false,
  collapsed: false,
  draggingId: null as string | null,
  dropTarget: null as { id: string; after: boolean } | null,
  toasts: [] as Toast[],
  banner: null as null | { id: string; title: string; body: string },
  nowTick: Date.now(),
})

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function snapshot(): AppData {
  return {
    version: 1,
    tasks: state.tasks.map((t) => ({ ...t })),
    categories: state.categories.map((c) => ({ ...c })),
    settings: { ...state.settings },
  }
}

let saveTimer: number | undefined
let saveChain: Promise<void> = Promise.resolve()

export function persistNow(): Promise<void> {
  const data = snapshot()
  saveChain = saveChain
    .then(() => api.saveApp(data))
    .catch((e) => console.error('保存失败', e))
  return saveChain
}

function scheduleSave(): void {
  if (saveTimer) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined
    void persistNow()
  }, 200)
}

export const visibleTasks = computed<Task[]>(() => {
  const q = state.query.trim().toLowerCase()
  return [...state.tasks]
    .sort((a, b) => a.order - b.order)
    .filter((t) => {
      if (state.settings.hideCompleted && t.status === 'done') return false
      if (state.filterCategory !== 'all' && t.categoryId !== state.filterCategory) return false
      if (q) {
        const hay = `${t.title} ${t.note}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
})

export const overdueCount = computed(
  () => state.tasks.filter((t) => isOverdue(t, new Date(state.nowTick))).length,
)

export const openCount = computed(
  () => state.tasks.filter((t) => t.status !== 'done').length,
)

export interface TaskGroup {
  key: string
  label: string
  tasks: Task[]
}

/** 列表分组：逾期 / 今天 / 以后 / 无日期 / 已完成 */
export const taskGroups = computed<TaskGroup[]>(() => {
  const now = new Date(state.nowTick)
  const buckets: Record<string, Task[]> = {
    overdue: [],
    today: [],
    later: [],
    none: [],
    done: [],
  }
  for (const t of visibleTasks.value) {
    if (t.status === 'done') {
      buckets.done.push(t)
      continue
    }
    const due = parseLocal(t.dueAt)
    if (!due) {
      buckets.none.push(t)
      continue
    }
    if (isOverdue(t, now)) buckets.overdue.push(t)
    else if (isDueToday(t, now)) buckets.today.push(t)
    else buckets.later.push(t)
  }
  return [
    { key: 'overdue', label: '逾期', tasks: buckets.overdue },
    { key: 'today', label: '今天', tasks: buckets.today },
    { key: 'later', label: '以后', tasks: buckets.later },
    { key: 'none', label: '无日期', tasks: buckets.none },
    { key: 'done', label: '已完成', tasks: buckets.done },
  ].filter((g) => g.tasks.length > 0)
})

export const doneTodayCount = computed(() => {
  const today = new Date(state.nowTick)
  const key = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`
  return state.tasks.filter((t) => {
    if (t.status !== 'done') return false
    const d = new Date(t.updatedAt)
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` === key
  }).length
})

export function categoryOf(id: string | null): Category | undefined {
  return state.categories.find((c) => c.id === id)
}

export function taskById(id: string | null): Task | undefined {
  return id ? state.tasks.find((t) => t.id === id) : undefined
}

// ---------- 初始化 ----------

export async function init(): Promise<void> {
  const res = await api.loadApp()
  applyData(res.data)
  state.dataPath = res.dataPath
  state.fallback = res.fallback
  state.ready = true

  await api.onEvent('app-data-changed', async () => {
    const fresh = await api.loadApp()
    applyData(fresh.data)
    state.dataPath = fresh.dataPath
  })
  await api.onEvent('new-task', () => openEditor(null))
  await api.onEvent('expanded', () => {
    // 后端检测到光标进入收起把手，已把窗口复原
    state.collapsed = false
  })
  await api.onEvent<{ title: string; body: string }>('reminder', (p) => {
    showBanner(p.title, p.body)
  })

  window.setInterval(() => {
    state.nowTick = Date.now()
  }, 30_000)

  if (!api.isTauri) startMockReminders()
}

function applyData(data: AppData): void {
  state.tasks = data.tasks
  state.categories = data.categories
  state.settings = data.settings
}

// ---------- 任务 ----------

export function addTask(partial: Partial<Task> & { title: string }): Task {
  const now = new Date().toISOString()
  const maxOrder = state.tasks.reduce((m, t) => Math.max(m, t.order), -1)
  const fallbackCat =
    state.filterCategory !== 'all'
      ? state.filterCategory
      : state.categories[0]?.id ?? null
  const task: Task = {
    id: uid('t'),
    title: partial.title.trim(),
    note: partial.note ?? '',
    status: (partial.status as Status) ?? 'todo',
    categoryId: partial.categoryId !== undefined ? partial.categoryId : fallbackCat,
    dueAt: partial.dueAt ?? null,
    remindBefore: partial.remindBefore ?? state.settings.defaultRemindBefore,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
    remindedAt: null,
  }
  state.tasks.push(task)
  scheduleSave()
  return task
}

export function updateTask(id: string, patch: Partial<Task>, silent = false): void {
  const t = taskById(id)
  if (!t) return
  Object.assign(t, patch)
  if (patch.dueAt !== undefined) t.remindedAt = null
  t.updatedAt = new Date().toISOString()
  if (!silent) scheduleSave()
}

export function cycleStatus(id: string): void {
  const t = taskById(id)
  if (!t) return
  const next: Status = t.status === 'todo' ? 'doing' : t.status === 'doing' ? 'done' : 'todo'
  t.status = next
  t.updatedAt = new Date().toISOString()
  scheduleSave()
}

export function setStatus(id: string, status: Status): void {
  updateTask(id, { status })
}

export function removeTask(id: string): void {
  const idx = state.tasks.findIndex((t) => t.id === id)
  if (idx < 0) return
  const [removed] = state.tasks.splice(idx, 1)
  scheduleSave()
  toast(`已删除「${removed.title || '未命名'}」`, {
    actionText: '撤销',
    action: () => {
      state.tasks.splice(Math.min(idx, state.tasks.length), 0, removed)
      scheduleSave()
    },
  })
}

/** 拖动排序：把 dragId 放到 targetId 之前/之后，然后整体重排 order */
export function moveTask(dragId: string, targetId: string, after: boolean): void {
  if (dragId === targetId) return
  const sorted = [...state.tasks].sort((a, b) => a.order - b.order)
  const fromIdx = sorted.findIndex((t) => t.id === dragId)
  const targetIdx = sorted.findIndex((t) => t.id === targetId)
  if (fromIdx < 0 || targetIdx < 0) return
  const [moved] = sorted.splice(fromIdx, 1)
  let insertAt = sorted.findIndex((t) => t.id === targetId)
  if (after) insertAt += 1
  sorted.splice(insertAt, 0, moved)
  sorted.forEach((t, i) => {
    t.order = i
  })
  state.tasks = sorted
  scheduleSave()
}

export function reorderToIndex(dragId: string, targetIndex: number): void {
  const sorted = [...state.tasks].sort((a, b) => a.order - b.order)
  const fromIdx = sorted.findIndex((t) => t.id === dragId)
  if (fromIdx < 0) return
  const [moved] = sorted.splice(fromIdx, 1)
  sorted.splice(Math.max(0, Math.min(targetIndex, sorted.length)), 0, moved)
  sorted.forEach((t, i) => {
    t.order = i
  })
  state.tasks = sorted
  scheduleSave()
}

// ---------- 分类 ----------

export function addCategory(name: string, color?: string): Category {
  const cat: Category = {
    id: uid('c'),
    name: name.trim() || '新分类',
    color: color || PALETTE[state.categories.length % PALETTE.length],
  }
  state.categories.push(cat)
  scheduleSave()
  return cat
}

export function updateCategory(id: string, patch: Partial<Category>): void {
  const c = state.categories.find((x) => x.id === id)
  if (!c) return
  Object.assign(c, patch)
  scheduleSave()
}

export function removeCategory(id: string): void {
  const idx = state.categories.findIndex((c) => c.id === id)
  if (idx < 0) return
  if (state.categories.length <= 1) return
  const removed = state.categories[idx]
  const fallback = state.categories.find((c) => c.id !== id)?.id ?? null
  const affected = state.tasks.filter((t) => t.categoryId === id).map((t) => t.id)
  state.categories.splice(idx, 1)
  state.tasks.forEach((t) => {
    if (t.categoryId === id) t.categoryId = fallback
  })
  if (state.filterCategory === id) state.filterCategory = 'all'
  scheduleSave()
  toast(
    `已删除分类「${removed.name}」${affected.length ? `，${affected.length} 个任务已移走` : ''}`,
    {
      actionText: '撤销',
      action: () => {
        state.categories.splice(Math.min(idx, state.categories.length), 0, removed)
        state.tasks.forEach((t) => {
          if (affected.includes(t.id) && t.categoryId === fallback) t.categoryId = id
        })
        scheduleSave()
      },
    },
  )
}

// ---------- 设置 ----------

export function patchSettings(patch: Partial<Settings>): void {
  Object.assign(state.settings, patch)
  scheduleSave()
}

// ---------- 弹层 & 提示 ----------

export function openEditor(id: string | null): void {
  state.editorTaskId = id
  state.editorOpen = true
}

export function closeEditor(): void {
  state.editorOpen = false
  state.editorTaskId = null
}

export function toast(
  text: string,
  opts?: { actionText?: string; action?: () => void; duration?: number },
): void {
  const item: Toast = { id: uid('toast'), text, actionText: opts?.actionText, action: opts?.action }
  state.toasts.push(item)
  const duration = opts?.duration ?? (opts?.actionText ? 5000 : 2200)
  window.setTimeout(() => {
    const i = state.toasts.findIndex((t) => t.id === item.id)
    if (i >= 0) state.toasts.splice(i, 1)
  }, duration)
}

export function dismissToast(id: string): void {
  const i = state.toasts.findIndex((t) => t.id === id)
  if (i >= 0) state.toasts.splice(i, 1)
}

export function showBanner(title: string, body: string): void {
  state.banner = { id: uid('banner'), title, body }
  window.setTimeout(() => {
    if (state.banner && state.banner.title === title) state.banner = null
  }, 8000)
}

// ---------- 拖动状态 ----------

export function beginDrag(id: string): void {
  state.draggingId = id
}

export function setDropTarget(id: string, after: boolean): void {
  state.dropTarget = { id, after }
}

export function endDrag(): void {
  state.draggingId = null
  state.dropTarget = null
}

export function commitDrop(): void {
  if (state.draggingId && state.dropTarget) {
    moveTask(state.draggingId, state.dropTarget.id, state.dropTarget.after)
  }
  endDrag()
}

// ---------- 浏览器预览时的提醒模拟 ----------

function startMockReminders(): void {
  window.setInterval(() => {
    const now = new Date()
    for (const t of state.tasks) {
      if (t.status === 'done' || !t.dueAt) continue
      const due = new Date(t.dueAt)
      const fireAt = new Date(due.getTime() - (t.remindBefore || 0) * 60000)
      if (now >= fireAt && t.remindedAt !== t.dueAt) {
        t.remindedAt = t.dueAt
        showBanner('任务提醒', t.title)
        scheduleSave()
      }
    }
  }, 15_000)
}
