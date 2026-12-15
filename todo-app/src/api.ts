import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { AppData, LoadResult } from './types'

export const isTauri =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const MOCK_KEY = 'todolist.mock.v2'

export function defaultData(): AppData {
  const now = new Date().toISOString()
  return {
    version: 1,
    tasks: [],
    categories: [{ id: 'default', name: '默认', color: '#007aff' }],
    settings: {
      defaultRemindBefore: 10,
      digestEnabled: true,
      digestTime: '09:00',
      hideCompleted: false,
      autoHideEdge: true,
      window: null,
      digestLast: null,
    },
  }
}

/** 合并磁盘数据与默认值，避免老版本文件缺字段 */
export function normalize(raw: Partial<AppData> | null): AppData {
  const base = defaultData()
  if (!raw || typeof raw !== 'object') return base
  const data: AppData = {
    version: raw.version ?? 1,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    categories:
      Array.isArray(raw.categories) && raw.categories.length
        ? raw.categories
        : base.categories,
    settings: { ...base.settings, ...(raw.settings || {}) },
  }
  data.tasks = data.tasks.map((t, i) => ({
    id: t.id ?? `t_${Date.now()}_${i}`,
    title: t.title ?? '',
    note: t.note ?? '',
    status: t.status ?? 'todo',
    categoryId: t.categoryId ?? data.categories[0]?.id ?? null,
    dueAt: t.dueAt ?? null,
    remindBefore: typeof t.remindBefore === 'number' ? t.remindBefore : 10,
    order: typeof t.order === 'number' ? t.order : i,
    createdAt: t.createdAt ?? now,
    updatedAt: t.updatedAt ?? now,
    remindedAt: t.remindedAt ?? null,
    parentId: t.parentId ?? null,
  }))
  return data
}

export async function loadApp(): Promise<LoadResult> {
  if (isTauri) {
    const res = await invoke<LoadResult>('load_app')
    return { ...res, data: normalize(res.data) }
  }
  const raw = localStorage.getItem(MOCK_KEY)
  return {
    data: normalize(raw ? (JSON.parse(raw) as AppData) : null),
    dataPath: '浏览器预览模式 · localStorage',
    fallback: false,
  }
}

export async function saveApp(data: AppData): Promise<void> {
  if (isTauri) {
    await invoke('save_app', { data })
    return
  }
  localStorage.setItem(MOCK_KEY, JSON.stringify(data))
}

export async function setCollapsed(hidden: boolean): Promise<void> {
  if (!isTauri) return
  try {
    await invoke('set_collapsed', { hidden })
  } catch (e) {
    console.error('set_collapsed failed', e)
  }
}

export async function beginResize(dir: string): Promise<void> {
  if (!isTauri) return
  try {
    await getCurrentWindow().startResizeDragging(dir as never)
  } catch (e) {
    console.error('begin_resize failed', e)
  }
}

export async function openDataDir(): Promise<void> {
  if (!isTauri) return
  try {
    await invoke('open_data_dir')
  } catch (e) {
    console.error(e)
  }
}

export async function hideToTray(): Promise<void> {
  if (!isTauri) return
  await invoke('hide_to_tray')
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauri) return
  await invoke('minimize_window')
}

export async function quitApp(): Promise<void> {
  if (!isTauri) return
  await invoke('quit_app')
}

const AUTOSTART_KEY = 'todolist.mock.autostart'

export async function getAutostart(): Promise<boolean> {
  if (isTauri) {
    try {
      return await invoke<boolean>('get_autostart')
    } catch (e) {
      console.error('get_autostart failed', e)
      return false
    }
  }
  return localStorage.getItem(AUTOSTART_KEY) === '1'
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  if (isTauri) {
    return invoke<boolean>('set_autostart', { enabled })
  }
  localStorage.setItem(AUTOSTART_KEY, enabled ? '1' : '0')
  return enabled
}

export async function onEvent<T>(
  name: string,
  handler: (payload: T) => void,
): Promise<() => void> {
  if (isTauri) return listen<T>(name, (e) => handler(e.payload))
  const fn = (e: Event) => handler((e as CustomEvent).detail as T)
  window.addEventListener(`mock:${name}`, fn)
  return () => window.removeEventListener(`mock:${name}`, fn)
}

/** 仅浏览器预览用：模拟后端提醒事件 */
export function mockEmit<T>(name: string, payload: T): void {
  if (isTauri) return
  window.dispatchEvent(new CustomEvent(`mock:${name}`, { detail: payload }))
}
