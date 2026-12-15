<script setup lang="ts">
import { ref } from 'vue'
import {
  addCategory,
  patchSettings,
  removeCategory,
  setAutostart,
  state,
  updateCategory,
} from '../store'
import { PALETTE } from '../types'
import * as api from '../api'
import Icon from './Icon.vue'

const newName = ref('')

function add(): void {
  const name = newName.value.trim()
  if (!name) return
  addCategory(name)
  newName.value = ''
}
</script>

<template>
  <div v-if="state.settingsOpen" class="overlay" @click.self="state.settingsOpen = false">
    <div class="dialog" @keydown.esc="state.settingsOpen = false">
      <header class="dialog-head">
        <h3>设置</h3>
        <button class="iconbtn sm" @click="state.settingsOpen = false">
          <Icon name="x" :size="14" />
        </button>
      </header>

      <div class="dialog-body">
        <section class="section">
          <h4 class="section-title"><Icon name="bell" :size="13" /> 提醒</h4>
          <label class="row-line">
            <span>默认提前提醒</span>
            <div class="input-affix short">
              <input
                :value="state.settings.defaultRemindBefore"
                type="number"
                min="0"
                max="10080"
                class="input"
                @input="patchSettings({ defaultRemindBefore: Math.max(0, Number(($event.target as HTMLInputElement).value) || 0) })"
              />
              <span class="affix">分钟</span>
            </div>
          </label>
          <label class="row-line">
            <span>每日汇总提醒</span>
            <input
              type="checkbox"
              class="switch"
              :checked="state.settings.digestEnabled"
              @change="patchSettings({ digestEnabled: ($event.target as HTMLInputElement).checked })"
            />
          </label>
          <label class="row-line" :class="{ dim: !state.settings.digestEnabled }">
            <span>汇总时间</span>
            <input
              type="time"
              class="input short"
              :disabled="!state.settings.digestEnabled"
              :value="state.settings.digestTime"
              @change="patchSettings({ digestTime: ($event.target as HTMLInputElement).value || '09:00' })"
            />
          </label>
        </section>

        <section class="section">
          <h4 class="section-title"><Icon name="folder" :size="13" /> 分类</h4>
          <div v-for="c in state.categories" :key="c.id" class="cat-row">
            <input
              type="color"
              class="color-input"
              :value="c.color"
              @input="updateCategory(c.id, { color: ($event.target as HTMLInputElement).value })"
            />
            <input
              class="input"
              :value="c.name"
              maxlength="20"
              @change="updateCategory(c.id, { name: ($event.target as HTMLInputElement).value.trim() || c.name })"
            />
            <button
              class="iconbtn sm danger"
              title="删除分类"
              :disabled="state.categories.length <= 1"
              @click="removeCategory(c.id)"
            >
              <Icon name="trash" :size="13" />
            </button>
          </div>
          <div class="cat-row add">
            <input
              v-model="newName"
              class="input"
              placeholder="新分类名称"
              maxlength="20"
              @keydown.enter="add"
            />
            <button class="btn ghost sm-btn" @click="add"><Icon name="plus" :size="13" /> 添加</button>
          </div>
          <div class="palette-hint">
            <span
              v-for="c in PALETTE"
              :key="c"
              class="palette-dot"
              :style="{ background: c }"
            />
          </div>
        </section>

        <section class="section">
          <h4 class="section-title"><Icon name="pin" :size="13" /> 窗口</h4>
          <label class="row-line">
            <span>贴右边缘自动隐藏</span>
            <input
              type="checkbox"
              class="switch"
              :checked="state.settings.autoHideEdge"
              @change="patchSettings({ autoHideEdge: ($event.target as HTMLInputElement).checked })"
            />
          </label>
          <p class="hint">鼠标移开窗口 0.8 秒后缩成 6px 竖条，鼠标碰回来自动展开。</p>
        </section>

        <section class="section">
          <h4 class="section-title"><Icon name="power" :size="13" /> 启动</h4>
          <label class="row-line">
            <span>开机自启动</span>
            <input
              type="checkbox"
              class="switch"
              :checked="state.autostart"
              @change="setAutostart(($event.target as HTMLInputElement).checked)"
            />
          </label>
          <p class="hint">登录 Windows 后静默在托盘运行，不弹窗口；托盘菜单里也能开关。</p>
        </section>

        <section class="section">
          <h4 class="section-title"><Icon name="inbox" :size="13" /> 数据</h4>
          <p class="hint mono path-text">{{ state.dataPath }}</p>
          <p v-if="state.fallback" class="hint warn">
            exe 所在目录不可写，数据已自动存到 AppData。
          </p>
          <div class="row-actions">
            <button class="btn ghost sm-btn" @click="api.openDataDir()">
              <Icon name="folder" :size="13" /> 打开所在文件夹
            </button>
            <button class="btn ghost sm-btn danger-text" @click="api.quitApp()">
              <Icon name="x" :size="13" /> 退出程序
            </button>
          </div>
        </section>
      </div>

      <footer class="dialog-foot">
        <div class="spacer" />
        <button class="btn primary" @click="state.settingsOpen = false">完成</button>
      </footer>
    </div>
  </div>
</template>
