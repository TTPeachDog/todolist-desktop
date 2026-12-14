<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Task } from '../types'
import { removeSubtask, state, toggleSubtask, updateSubtask } from '../store'
import { dueLabel } from '../time'
import Icon from './Icon.vue'

const props = defineProps<{ sub: Task }>()

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)
const editingDue = ref(false)
const dueDraft = ref('')
const dueEl = ref<HTMLInputElement | null>(null)

const done = computed(() => props.sub.status === 'done')
const due = computed(() => dueLabel(props.sub, new Date(state.nowTick)))
const matched = computed(() => {
  const q = state.matchQuery
  return !!q && props.sub.title.toLowerCase().includes(q)
})

async function startEdit(e: MouseEvent): Promise<void> {
  e.stopPropagation()
  draft.value = props.sub.title
  editing.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

function commitTitle(): void {
  if (!editing.value) return
  editing.value = false
  const v = draft.value.trim()
  if (v && v !== props.sub.title) updateSubtask(props.sub.id, { title: v })
}

function cancelTitle(): void {
  editing.value = false
}

async function startDue(e: MouseEvent): Promise<void> {
  e.stopPropagation()
  dueDraft.value = props.sub.dueAt ?? ''
  editingDue.value = true
  await nextTick()
  dueEl.value?.focus()
}

function commitDue(): void {
  if (!editingDue.value) return
  editingDue.value = false
  const v = dueDraft.value || null
  if (v !== props.sub.dueAt) updateSubtask(props.sub.id, { dueAt: v })
}
</script>

<template>
  <div class="subtask-row" :class="{ done, matched }">
    <button
      class="sub-check"
      :class="{ on: done }"
      :aria-pressed="done"
      :aria-label="done ? '标记为未完成' : '标记为已完成'"
      @click.stop="toggleSubtask(sub.id)"
    >
      <Icon v-if="done" name="check" :size="9" :stroke="3.4" />
    </button>

    <input
      v-if="editing"
      ref="inputEl"
      v-model="draft"
      class="sub-title-input"
      maxlength="200"
      @blur="commitTitle"
      @keydown.enter.prevent="commitTitle"
      @keydown.esc.prevent="cancelTitle"
    />
    <span v-else class="sub-title" @dblclick.stop="startEdit">{{ sub.title }}</span>

    <input
      v-if="editingDue"
      ref="dueEl"
      v-model="dueDraft"
      type="datetime-local"
      class="sub-due-input"
      @blur="commitDue"
      @keydown.enter.prevent="commitDue"
      @keydown.esc.prevent="editingDue = false"
    />
    <button
      v-else
      class="sub-due"
      :class="due.cls"
      :title="sub.dueAt ? '点击修改截止时间' : '设置截止时间'"
      @click.stop="startDue"
    >
      <Icon name="calendar" :size="10" :stroke="2" />
      {{ sub.dueAt ? due.text : '设时间' }}
    </button>

    <button class="sub-del" title="删除子任务" @click.stop="removeSubtask(sub.id)">
      <Icon name="x" :size="11" />
    </button>
  </div>
</template>
