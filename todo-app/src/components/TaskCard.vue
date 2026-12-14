<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Task } from '../types'
import {
  beginDrag,
  categoryOf,
  commitDrop,
  cycleStatus,
  endDrag,
  openEditor,
  removeTask,
  setDropTarget,
  state,
  updateTask,
} from '../store'
import { dueLabel, isOverdue } from '../time'
import Icon from './Icon.vue'

const props = defineProps<{ task: Task }>()

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

const cat = computed(() => categoryOf(props.task.categoryId))
const due = computed(() => dueLabel(props.task, new Date(state.nowTick)))
const overdue = computed(() => isOverdue(props.task, new Date(state.nowTick)))
const isTarget = computed(() => state.dropTarget?.id === props.task.id)
const after = computed(() => !!state.dropTarget?.after)
const dragClass = computed(() => ({
  done: props.task.status === 'done',
  doing: props.task.status === 'doing',
  overdue: overdue.value,
  dragging: state.draggingId === props.task.id,
  'drop-before': isTarget.value && !after.value,
  'drop-after': isTarget.value && after.value,
}))

const statusTitle = computed(
  () =>
    ({ todo: '待办 · 点击开始', doing: '进行中 · 点击完成', done: '已完成 · 点击重开' } as const)[
      props.task.status
    ],
)

function onCycle(e: MouseEvent): void {
  e.stopPropagation()
  cycleStatus(props.task.id)
}

async function startEdit(e: MouseEvent): Promise<void> {
  e.stopPropagation()
  draft.value = props.task.title
  editing.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

function commit(): void {
  if (!editing.value) return
  editing.value = false
  const v = draft.value.trim()
  if (v && v !== props.task.title) updateTask(props.task.id, { title: v })
}

function cancel(): void {
  editing.value = false
  draft.value = props.task.title
}

function onDragStart(e: DragEvent): void {
  if (editing.value) {
    e.preventDefault()
    return
  }
  e.dataTransfer?.setData('text/plain', props.task.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  beginDrag(props.task.id)
}

function onDragOver(e: DragEvent): void {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const el = e.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  setDropTarget(props.task.id, e.clientY > rect.top + rect.height / 2)
}

function onDrop(e: DragEvent): void {
  e.preventDefault()
  commitDrop()
}

function onDragEnd(): void {
  endDrag()
}
</script>

<template>
  <article
    class="card"
    :class="dragClass"
    :draggable="!editing"
    @dragstart="onDragStart"
    @dragover="onDragOver"
    @drop="onDrop"
    @dragend="onDragEnd"
    @dblclick.self="openEditor(task.id)"
  >
    <button class="status" :class="task.status" :title="statusTitle" @click="onCycle">
      <Icon v-if="task.status === 'done'" name="check" :size="12" :stroke="3" />
      <span v-else-if="task.status === 'doing'" class="half-dot" />
    </button>

    <div class="card-main" @dblclick="openEditor(task.id)">
      <div class="card-title-row">
        <span
          class="cat-dot"
          :style="{ background: cat?.color || 'var(--dot-fallback)' }"
          :title="cat?.name || '未分类'"
        />
        <input
          v-if="editing"
          ref="inputEl"
          v-model="draft"
          class="title-input"
          @blur="commit"
          @keydown.enter.prevent="commit"
          @keydown.esc.prevent="cancel"
        />
        <span v-else class="card-title" @dblclick.stop="startEdit">{{ task.title }}</span>
      </div>

      <div v-if="task.note || task.dueAt" class="card-meta">
        <span v-if="task.dueAt" class="due" :class="due.cls">
          <Icon name="calendar" :size="11" :stroke="2" />
          {{ due.text }}
        </span>
        <span v-if="task.note" class="note">{{ task.note }}</span>
      </div>
    </div>

    <div class="card-actions">
      <button class="iconbtn sm" title="编辑" @click.stop="openEditor(task.id)">
        <Icon name="pencil" :size="13" />
      </button>
      <button class="iconbtn sm danger" title="删除" @click.stop="removeTask(task.id)">
        <Icon name="trash" :size="13" />
      </button>
    </div>
  </article>
</template>
