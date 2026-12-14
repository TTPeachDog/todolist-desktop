<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  addSubtask,
  addTask,
  childrenOf,
  closeEditor,
  removeSubtask,
  removeTask,
  state,
  taskById,
  toast,
  updateSubtask,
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

interface SubDraft {
  key: string
  id: string | null
  title: string
  dueAt: string
  done: boolean
}

const subDrafts = ref<SubDraft[]>([])
const removedSubIds = ref<string[]>([])
const newSubTitle = ref('')
let draftSeq = 0

function nextKey(): string {
  draftSeq += 1
  return `d${draftSeq}`
}

function addDraft(): void {
  const title = newSubTitle.value.trim()
  if (!title) return
  subDrafts.value.push({
    key: nextKey(),
    id: null,
    title,
    dueAt: form.dueAt || '',
    done: false,
  })
  newSubTitle.value = ''
}

function removeDraft(i: number): void {
  const [removed] = subDrafts.value.splice(i, 1)
  if (removed?.id) removedSubIds.value.push(removed.id)
}

/** 保存父任务后，把弹窗里的子任务草稿同步进数据 */
function syncSubtasks(parentId: string): void {
  for (const id of removedSubIds.value) removeSubtask(id, true)
  removedSubIds.value = []
  for (const d of subDrafts.value) {
    const title = d.title.trim()
    if (!title) continue
    if (d.id) {
      updateSubtask(d.id, {
        title,
        dueAt: d.dueAt || null,
        status: d.done ? 'done' : 'todo',
      })
    } else {
      const created = addSubtask(parentId, title, d.dueAt || null)
      if (created && d.done) updateSubtask(created.id, { status: 'done' })
    }
  }
  subDrafts.value = []
}

watch(
  () => state.editorOpen,
  (open) => {
    if (!open) return
    removedSubIds.value = []
    newSubTitle.value = ''
    const t = taskById(state.editorTaskId)
    if (t) {
      form.title = t.title
      form.note = t.note
      form.dueAt = t.dueAt ?? ''
      form.remindBefore = t.remindBefore
      form.categoryId = t.categoryId
      form.status = t.status
      subDrafts.value = childrenOf(t.id).map((c) => ({
        key: nextKey(),
        id: c.id,
        title: c.title,
        dueAt: c.dueAt ?? '',
        done: c.status === 'done',
      }))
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
      subDrafts.value = []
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
    syncSubtasks(state.editorTaskId)
  } else {
    const created = addTask(payload)
    syncSubtasks(created.id)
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

        <div class="field">
          <span class="field-label">
            子任务
            <span v-if="subDrafts.length" class="sub-count">{{ subDrafts.length }}</span>
          </span>
          <div class="dialog-subs">
            <div v-for="(d, i) in subDrafts" :key="d.key" class="dialog-sub">
              <button
                class="sub-check"
                :class="{ on: d.done }"
                :aria-pressed="d.done"
                title="切换完成"
                @click="d.done = !d.done"
              >
                <Icon v-if="d.done" name="check" :size="9" :stroke="3.4" />
              </button>
              <input v-model="d.title" class="input slim" maxlength="200" placeholder="子任务" />
              <input v-model="d.dueAt" type="datetime-local" class="input slim slim-due" />
              <button class="iconbtn sm danger" title="移除" @click="removeDraft(i)">
                <Icon name="x" :size="12" />
              </button>
            </div>
            <input
              v-model="newSubTitle"
              class="input slim"
              placeholder="添加子任务，回车"
              maxlength="200"
              @keydown.enter.prevent="addDraft"
            />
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
