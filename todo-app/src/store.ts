import { computed, reactive, watch } from 'vue'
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
  /** 父任务 id → 已加载的子待办条数（3/6/9…）；存在即表示展开 */
  expanded: {} as Record<string, number>,
  /** 当前搜索词（用于子待办命中高亮），空串表示无 */
  matchQuery: '',
  /** 是否已开启开机自启动（来自系统注册项，由 Rust 侧读写） */
  autostart: false,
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

/** 顶级任务（子待办不参与主列表） */
export const topLevelTasks = computed<Task[]>(() => state.tasks.filter((t) => !t.parentId))

function compareSubtasks(a: Task, b: Task): number {
  // 已完成的沉底；组内按截止时间升序、无日期排最后
  const aDone = a.status === 'done' ? 1 : 0
  const bDone = b.status === 'done' ? 1 : 0
  if (aDone !== bDone) return aDone - bDone
  const at = parseLocal(a.dueAt)?.getTime() ?? Number.POSITIVE_INFINITY
  const bt = parseLocal(b.dueAt)?.getTime() ?? Number.POSITIVE_INFINITY
  if (at !== bt) return at - bt
  return a.order - b.order
}

/** 某个父任务的子待办，已按展示顺序排好 */
export function childrenOf(parentId: string): Task[] {
  return state.tasks.filter((t) => t.parentId === parentId).sort(compareSubtasks)
}

export function subtaskStats(parentId: string): { done: number; total: number } {
  const kids = childrenOf(parentId)
  let done = 0
  for (const k of kids) if (k.status === 'done') done++
  return { done, total: kids.length }
}

export function isExpanded(parentId: string): boolean {
  return (state.expanded[parentId] ?? 0) > 0
}

export function visibleSubtasks(parentId: string): Task[] {
  return childrenOf(parentId).slice(0, state.expanded[parentId] ?? 0)
}

export function remainingSubtasks(parentId: string): number {
  return Math.max(0, childrenOf(parentId).length - (state.expanded[parentId] ?? 0))
}

export function toggleExpand(parentId: string): void {
  if (state.expanded[parentId]) delete state.expanded[parentId]
  else state.expanded[parentId] = 3
}

export function expandParent(parentId: string, want = 3): void {
  const total = childrenOf(parentId).length
  const cur = state.expanded[parentId] ?? 0
  state.expanded[parentId] = Math.max(cur, Math.min(want, Math.max(total, 3)))
}

export function loadMoreSubtasks(parentId: string): void {
  state.expanded[parentId] = (state.expanded[parentId] ?? 3) + 3
}

export const visibleTasks = computed<Task[]>(() => {
  const q = state.query.trim().toLowerCase()
  return [...topLevelTasks.value]
    .sort((a, b) => a.order - b.order)
    .filter((t) => {
      if (state.settings.hideCompleted && t.status === 'done') return false
      if (state.filterCategory !== 'all' && t.categoryId !== state.filterCategory) return false
      if (q) {
        const hay = `${t.title} ${t.note}`.toLowerCase()
        if (hay.includes(q)) return true
        return childrenOf(t.id).some((c) => c.title.toLowerCase().includes(q))
      }
      return true
    })
})

// 搜索命中子待办时，自动展开对应父任务，让命中的那条可见
watch(
  () => state.query,
  (raw) => {
    const q = raw.trim().toLowerCase()
    state.matchQuery = q
    if (!q) return
    for (const parent of topLevelTasks.value) {
      const kids = childrenOf(parent.id)
      const idx = kids.findIndex((k) => k.title.toLowerCase().includes(q))
      if (idx < 0) continue
      const need = Math.ceil((idx + 1) / 3) * 3
      state.expanded[parent.id] = Math.max(state.expanded[parent.id] ?? 0, need)
    }
  },
)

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
  await api.onEvent<boolean>('autostart-changed', (v) => {
    state.autostart = !!v
  })

  try {
    state.autostart = await api.getAutostart()
  } catch (e) {
    console.error('读取开机自启动状态失败', e)
  }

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
    parentId: null,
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
  if (t.parentId) {
    // 子待办只有两态，点圆圈直接切换完成
    toggleSubtask(id)
    return
  }
  const next: Status = t.status === 'todo' ? 'doing' : t.status === 'doing' ? 'done' : 'todo'
  setStatus(id, next)
}

export function setStatus(id: string, status: Status): void {
  const t = taskById(id)
  if (!t) return
  t.status = status
  t.updatedAt = new Date().toISOString()
  // 父任务完成 → 子待办全部完成；取消完成时不反向恢复（单向级联）
  if (!t.parentId && status === 'done') {
    for (const kid of state.tasks) {
      if (kid.parentId === id && kid.status !== 'done') {
        kid.status = 'done'
        kid.updatedAt = t.updatedAt
      }
    }
  }
  scheduleSave()
}

// ---------- 子待办 ----------

/** 新建子待办；截止时间缺省继承父任务，创建后自动展开到能看见它 */
export function addSubtask(parentId: string, title: string, dueAt?: string | null): Task | null {
  const parent = taskById(parentId)
  const trimmed = title.trim()
  if (!parent || !trimmed) return null
  const maxOrder = state.tasks
    .filter((t) => t.parentId === parentId)
    .reduce((m, t) => Math.max(m, t.order), -1)
  const now = new Date().toISOString()
  const sub: Task = {
    id: uid('s'),
    title: trimmed,
    note: '',
    status: 'todo',
    categoryId: parent.categoryId,
    dueAt: dueAt !== undefined ? dueAt : parent.dueAt,
    remindBefore: parent.remindBefore ?? state.settings.defaultRemindBefore,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
    remindedAt: null,
    parentId,
  }
  state.tasks.push(sub)
  const idx = childrenOf(parentId).findIndex((t) => t.id === sub.id)
  const need = Math.ceil((idx + 1) / 3) * 3
  state.expanded[parentId] = Math.max(state.expanded[parentId] ?? 0, need)
  scheduleSave()
  return sub
}

export function updateSubtask(
  id: string,
  patch: Partial<Pick<Task, 'title' | 'dueAt' | 'status'>>,
): void {
  const t = taskById(id)
  if (!t || !t.parentId) return
  Object.assign(t, patch)
  if (patch.dueAt !== undefined) t.remindedAt = null
  t.updatedAt = new Date().toISOString()
  scheduleSave()
}

export function toggleSubtask(id: string): void {
  const t = taskById(id)
  if (!t) return
  updateSubtask(id, { status: t.status === 'done' ? 'todo' : 'done' })
}

export function removeSubtask(id: string, silent = false): void {
  const t = taskById(id)
  if (!t || !t.parentId) return
  const parentId = t.parentId
  const idx = state.tasks.findIndex((x) => x.id === id)
  if (idx < 0) return
  const [removed] = state.tasks.splice(idx, 1)
  if (childrenOf(parentId).length === 0) delete state.expanded[parentId]
  scheduleSave()
  if (silent) return
  toast(`已删除子任务「${removed.title || '未命名'}」`, {
    actionText: '撤销',
    action: () => {
      state.tasks.splice(Math.min(idx, state.tasks.length), 0, removed)
      scheduleSave()
    },
  })
}

export function removeTask(id: string): void {
  const idx = state.tasks.findIndex((t) => t.id === id)
  if (idx < 0) return
  const removed = state.tasks.filter((t) => t.id === id || t.parentId === id)
  const kids = removed.length - 1
  state.tasks = state.tasks.filter((t) => t.id !== id && t.parentId !== id)
  delete state.expanded[id]
  scheduleSave()
  const label = removed[0]?.title || '未命名'
  toast(
    kids > 0 ? `已删除「${label}」及 ${kids} 个子任务` : `已删除「${label}」`,
    {
      actionText: '撤销',
      action: () => {
        state.tasks.push(...removed)
        scheduleSave()
      },
    },
  )
}

/** 拖动排序：把 dragId 放到 targetId 之前/之后，然后重排顶级任务的 order（子待办不参与） */
export function moveTask(dragId: string, targetId: string, after: boolean): void {
  if (dragId === targetId) return
  const sorted = topLevelTasks.value.slice()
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
  scheduleSave()
}

export function reorderToIndex(dragId: string, targetIndex: number): void {
  const sorted = topLevelTasks.value.slice()
  const fromIdx = sorted.findIndex((t) => t.id === dragId)
  if (fromIdx < 0) return
  const [moved] = sorted.splice(fromIdx, 1)
  sorted.splice(Math.max(0, Math.min(targetIndex, sorted.length)), 0, moved)
  sorted.forEach((t, i) => {
    t.order = i
  })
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

/** 开关开机自启动；失败时回滚 UI 状态 */
export async function setAutostart(enabled: boolean): Promise<void> {
  const prev = state.autostart
  state.autostart = enabled
  try {
    const now = await api.setAutostart(enabled)
    state.autostart = now
    toast(now ? '已开启开机自启动（静默到托盘）' : '已关闭开机自启动')
  } catch (e) {
    state.autostart = prev
    console.error('设置开机自启动失败', e)
    toast('设置开机自启动失败')
  }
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
        const parent = t.parentId ? taskById(t.parentId) : undefined
        showBanner('任务提醒', parent ? `${parent.title} · ${t.title}` : t.title)
        scheduleSave()
      }
    }
  }, 15_000)
}
