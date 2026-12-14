<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import {
  addTask,
  closeEditor,
  removeTask,
  state,
  taskById,
  toast,
  updateTask,
} from '../store'
import type { Status } from '../types'
import { nowLocalInput } from '../time'
import Icon from './Icon.vue'

const form = reactive({
  title: '',
  note: '',
  dueAt: '',
  remindBefore: 10,
  categoryId: null as string | null,
  status: 'todo' as Status,
})

const editing = computed(() => !!state.editorTaskId)

watch(
  () => state.editorOpen,
  (open) => {
    if (!open) return
    const t = taskById(state.editorTaskId)
    if (t) {
      form.title = t.title
      form.note = t.note
      form.dueAt = t.dueAt ?? ''
      form.remindBefore = t.remindBefore
      form.categoryId = t.categoryId
      form.status = t.status
    } else {
      form.title = ''
      form.note = ''
      form.dueAt = ''
      form.remindBefore = state.settings.defaultRemindBefore
      form.categoryId =
        state.filterCategory !== 'all'
          ? state.filterCategory
          : state.categories[0]?.id ?? null
      form.status = 'todo'
    }
  },
)

function useIn(hours: number): void {
  const d = new Date(Date.now() + hours * 3600_000)
  d.setSeconds(0, 0)
  form.dueAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
    2,
    '0',
  )}`
}

function save(): void {
  const title = form.title.trim()
  if (!title) {
    toast('标题不能为空')
    return
  }
  const payload = {
    title,
    note: form.note.trim(),
    dueAt: form.dueAt || null,
    remindBefore: Math.max(0, Number(form.remindBefore) || 0),
    categoryId: form.categoryId,
    status: form.status,
  }
  if (editing.value && state.editorTaskId) {
    updateTask(state.editorTaskId, payload)
  } else {
    addTask(payload)
  }
  closeEditor()
}

function onDelete(): void {
  if (state.editorTaskId) removeTask(state.editorTaskId)
  closeEditor()
}

const statusOptions: { value: Status; label: string }[] = [
  { value: 'todo', label: '待办' },
  { value: 'doing', label: '进行中' },
  { value: 'done', label: '已完成' },
]
</script>

<template>
  <div v-if="state.editorOpen" class="overlay" @click.self="closeEditor">
    <div class="dialog" @keydown.esc="closeEditor">
      <header class="dialog-head">
        <h3>{{ editing ? '编辑任务' : '新建任务' }}</h3>
        <button class="iconbtn sm" @click="closeEditor"><Icon name="x" :size="14" /></button>
      </header>

      <div class="dialog-body">
        <label class="field">
          <span class="field-label">标题</span>
          <input
            v-model="form.title"
            class="input"
            placeholder="要做什么？"
            maxlength="200"
            @keydown.enter.prevent="save"
          />
        </label>

        <label class="field">
          <span class="field-label">备注</span>
          <textarea
            v-model="form.note"
            class="input textarea"
            rows="3"
            placeholder="补充说明（可留空）"
            maxlength="2000"
          />
        </label>

        <div class="field-row">
          <label class="field">
            <span class="field-label">截止时间</span>
            <input v-model="form.dueAt" type="datetime-local" class="input" :min="''" />
          </label>
          <label class="field field-narrow">
            <span class="field-label">提前提醒</span>
            <div class="input-affix">
              <input
                v-model.number="form.remindBefore"
                type="number"
                min="0"
                max="10080"
                class="input"
              />
              <span class="affix">分钟</span>
            </div>
          </label>
        </div>

        <div class="quick-times">
          <button class="chip-btn" @click="useIn(1)">1 小时后</button>
          <button class="chip-btn" @click="useIn(3)">3 小时后</button>
          <button class="chip-btn" @click="useIn(24)">明天此刻</button>
          <button class="chip-btn" @click="form.dueAt = ''">清除</button>
        </div>

        <div class="field">
          <span class="field-label">分类</span>
          <div class="chip-row">
            <button
              v-for="c in state.categories"
              :key="c.id"
              class="chip"
              :class="{ active: form.categoryId === c.id }"
              @click="form.categoryId = c.id"
            >
              <span class="cat-dot" :style="{ background: c.color }" />
              {{ c.name }}
            </button>
            <button
              class="chip"
              :class="{ active: form.categoryId === null }"
              @click="form.categoryId = null"
            >
              未分类
            </button>
          </div>
        </div>

        <div class="field">
          <span class="field-label">状态</span>
          <div class="seg">
            <button
              v-for="s in statusOptions"
              :key="s.value"
              class="seg-item"
              :class="{ active: form.status === s.value }"
              @click="form.status = s.value"
            >
              {{ s.label }}
            </button>
          </div>
        </div>
      </div>

      <footer class="dialog-foot">
        <button v-if="editing" class="btn ghost danger-text" @click="onDelete">
          <Icon name="trash" :size="13" /> 删除
        </button>
        <div class="spacer" />
        <button class="btn ghost" @click="closeEditor">取消</button>
        <button class="btn primary" @click="save">{{ editing ? '保存' : '创建' }}</button>
      </footer>
    </div>
  </div>
</template>
