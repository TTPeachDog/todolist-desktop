export type Status = 'todo' | 'doing' | 'done'

export interface Category {
  id: string
  name: string
  color: string
}

export interface Task {
  id: string
  title: string
  note: string
  status: Status
  categoryId: string | null
  /** 本地时间，格式 YYYY-MM-DDTHH:mm，无时区 */
  dueAt: string | null
  /** 提前提醒分钟数，0 表示准点 */
  remindBefore: number
  order: number
  createdAt: string
  updatedAt: string
  remindedAt: string | null
  /** 父任务 id；null 表示顶级任务，非 null 表示这是一条子待办 */
  parentId: string | null
}

export interface WindowRect {
  x: number
  y: number
  w: number
  h: number
}

export interface Settings {
  defaultRemindBefore: number
  digestEnabled: boolean
  digestTime: string
  hideCompleted: boolean
  autoHideEdge: boolean
  window?: WindowRect | null
  digestLast?: string | null
}

export interface AppData {
  version: number
  tasks: Task[]
  categories: Category[]
  settings: Settings
}

export interface LoadResult {
  data: AppData
  dataPath: string
  fallback: boolean
}

export const PALETTE = [
  '#007aff',
  '#34c759',
  '#ff9500',
  '#ff3b30',
  '#af52de',
  '#ff2d55',
  '#5ac8fa',
  '#8e8e93',
]
