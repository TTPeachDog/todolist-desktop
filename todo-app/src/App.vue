<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import * as api from './api'
import {
  addTask,
  closeEditor,
  commitDrop,
  doneTodayCount,
  endDrag,
  init,
  openCount,
  openEditor,
  overdueCount,
  patchSettings,
  reorderToIndex,
  state,
  taskGroups,
} from './store'
import Icon from './components/Icon.vue'
import TaskCard from './components/TaskCard.vue'
import TaskDialog from './components/TaskDialog.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import ToastStack from './components/ToastStack.vue'

const draft = ref('')
const searchEl = ref<HTMLInputElement | null>(null)
const canHideEdge = computed(() => api.isTauri)

onMounted(async () => {
  await init()
  if (api.isTauri) void api.setCollapsed(false)
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
})

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    closeEditor()
    state.settingsOpen = false
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
    e.preventDefault()
    openEditor(null)
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    searchEl.value?.focus()
  }
}

function quickAdd(): void {
  const title = draft.value.trim()
  if (!title) return
  addTask({ title })
  draft.value = ''
}

function togglePin(): void {
  patchSettings({ autoHideEdge: !state.settings.autoHideEdge })
}

// ---------- 贴边隐藏 ----------
let hideTimer: number | undefined
let expandGuard = 0
// 只有鼠标真正进过窗口之后，才允许自动收起，避免刚启动/刚展开就缩成一条
let armed = false

function scheduleHide(): void {
  if (!canHideEdge.value || !state.settings.autoHideEdge) return
  if (!armed) return
  if (state.editorOpen || state.settingsOpen) return
  window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    if (state.editorOpen || state.settingsOpen) return
    state.collapsed = true
    expandGuard = Date.now() + 800
    void api.setCollapsed(true)
  }, 800)
}

function expand(): void {
  state.collapsed = false
  void api.setCollapsed(false)
}

function onEnter(): void {
  armed = true
  window.clearTimeout(hideTimer)
  if (Date.now() > expandGuard) {
    // 幂等：即使前端状态与窗口尺寸不同步，也强制恢复一次
    expand()
  }
}

/** 在窗口里点过鼠标，就认为用户确实在用这个窗口，允许之后自动收起 */
function arm(): void {
  armed = true
  window.clearTimeout(hideTimer)
}

// ---------- 拖拽排序 ----------
function onListDrop(e: DragEvent): void {
  e.preventDefault()
  if (state.draggingId && !state.dropTarget) {
    reorderToIndex(state.draggingId, state.tasks.length - 1)
    endDrag()
    return
  }
  commitDrop()
}

function onListDragOver(e: DragEvent): void {
  if (!state.draggingId) return
  e.preventDefault()
}

// ---------- 窗口缩放（无边框窗口自己实现边角拖拽） ----------
const resizeDirs = [
  ['n', 'North', 'top'],
  ['s', 'South', 'bottom'],
  ['w', 'West', 'left'],
  ['e', 'East', 'right'],
  ['nw', 'NorthWest', 'top left'],
  ['ne', 'NorthEast', 'top right'],
  ['sw', 'SouthWest', 'bottom left'],
  ['se', 'SouthEast', 'bottom right'],
] as const

function startResize(e: PointerEvent, dir: string): void {
  e.preventDefault()
  void api.beginResize(dir)
}
</script>

<template>
  <div
    class="app-root"
    :class="{ 'is-collapsed': state.collapsed, 'no-anim': !state.ready }"
    @mouseenter="onEnter"
    @mouseleave="scheduleHide"
    @mousedown="arm"
  >
    <div class="shell">
      <template v-if="!state.collapsed">
        <header class="titlebar" data-tauri-drag-region>
          <div class="titlebar-side" data-tauri-drag-region>
            <span class="brand-mark" data-tauri-drag-region>
              <Icon name="check" :size="11" :stroke="3.2" />
            </span>
          </div>
          <div class="titlebar-title" data-tauri-drag-region>待办清单</div>
          <div class="win-actions">
            <button
              class="iconbtn"
              :class="{ 'is-on': state.settings.autoHideEdge }"
              :title="state.settings.autoHideEdge ? '已开启贴边隐藏（点击关闭）' : '贴边自动隐藏（点击开启）'"
              @click="togglePin"
            >
              <Icon name="pin" :size="14" />
            </button>
            <button class="iconbtn" title="设置" @click="state.settingsOpen = true">
              <Icon name="settings" :size="14" />
            </button>
            <button class="iconbtn" title="最小化到任务栏" @click="api.minimizeWindow()">
              <Icon name="minus" :size="14" />
            </button>
            <button class="iconbtn close" title="收进托盘（提醒继续工作）" @click="api.hideToTray()">
              <Icon name="x" :size="14" />
            </button>
          </div>
        </header>

        <div class="toolbar">
          <div class="search">
            <Icon name="search" :size="14" />
            <input
              ref="searchEl"
              v-model="state.query"
              type="text"
              placeholder="搜索标题或备注"
              spellcheck="false"
            />
            <button v-if="state.query" class="iconbtn xs" title="清空" @click="state.query = ''">
              <Icon name="x" :size="12" />
            </button>
          </div>
          <div class="filters">
            <button
              class="chip"
              :class="{ active: state.filterCategory === 'all' }"
              @click="state.filterCategory = 'all'"
            >
              全部<span class="count">{{ openCount }}</span>
            </button>
            <button
              v-for="c in state.categories"
              :key="c.id"
              class="chip"
              :class="{ active: state.filterCategory === c.id }"
              @click="state.filterCategory = c.id"
            >
              <span class="cat-dot" :style="{ background: c.color }" />{{ c.name }}
            </button>
            <div class="spacer" />
            <button
              class="iconbtn"
              :class="{ 'is-on': state.settings.hideCompleted }"
              :title="state.settings.hideCompleted ? '已隐藏已完成（点击显示）' : '隐藏已完成'"
              @click="patchSettings({ hideCompleted: !state.settings.hideCompleted })"
            >
              <Icon name="eye" :size="14" />
            </button>
          </div>
        </div>

        <Transition name="banner">
          <div v-if="state.banner" class="banner" @click="state.banner = null">
            <span class="banner-icon"><Icon name="bell" :size="13" /></span>
            <div class="banner-body">
              <strong>{{ state.banner.title }}</strong>
              <span>{{ state.banner.body }}</span>
            </div>
            <button class="iconbtn xs" @click.stop="state.banner = null">
              <Icon name="x" :size="12" />
            </button>
          </div>
        </Transition>

        <main
          class="list"
          @dragover="onListDragOver"
          @drop="onListDrop"
        >
          <template v-for="g in taskGroups" :key="g.key">
            <div class="group-head">
              <span class="group-label">{{ g.label }}</span>
              <span class="group-n">{{ g.tasks.length }}</span>
            </div>
            <TaskCard v-for="t in g.tasks" :key="t.id" :task="t" />
          </template>

          <div v-if="!taskGroups.length" class="empty">
            <span class="empty-icon"><Icon name="inbox" :size="26" :stroke="1.4" /></span>
            <p class="empty-title">
              {{ state.query ? '没有匹配的任务' : state.settings.hideCompleted ? '当前没有未完成任务' : '还没有任务' }}
            </p>
            <p class="empty-sub">
              {{ state.query ? '换个关键词试试' : '在下方输入框回车即可创建' }}
            </p>
          </div>
          <div class="list-tail" />
        </main>

        <footer class="footer">
          <div class="composer">
            <input
              v-model="draft"
              type="text"
              placeholder="添加任务，回车创建"
              maxlength="200"
              @keydown.enter.prevent="quickAdd"
            />
            <button class="composer-add" :disabled="!draft.trim()" title="添加" @click="quickAdd">
              <Icon name="plus" :size="16" :stroke="2.4" />
            </button>
          </div>
          <div class="stats">
            <span>{{ openCount }} 待办</span>
            <span v-if="overdueCount" class="warn">{{ overdueCount }} 逾期</span>
            <span v-if="doneTodayCount" class="ok">今日完成 {{ doneTodayCount }}</span>
            <div class="spacer" />
            <button class="linkbtn" @click="openEditor(null)">详细新建</button>
          </div>
        </footer>
      </template>

      <button v-else class="collapsed-bar" title="展开" @click="expand">
        <span /><span /><span />
      </button>
    </div>

    <TaskDialog />
    <SettingsDialog />
    <ToastStack />

    <template v-if="canHideEdge && !state.collapsed">
      <div
        v-for="[key, dir, pos] in resizeDirs"
        :key="key"
        class="resize-handle"
        :class="`rh-${key}`"
        :style="{ cursor: `${dir.toLowerCase()}-resize` }"
        @pointerdown="startResize($event, dir)"
      />
    </template>
  </div>
</template>
