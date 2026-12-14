<script setup lang="ts">
import { dismissToast, state } from '../store'
import Icon from './Icon.vue'
</script>

<template>
  <div class="toasts">
    <TransitionGroup name="toast">
      <div v-for="t in state.toasts" :key="t.id" class="toast">
        <span class="toast-text">{{ t.text }}</span>
        <button
          v-if="t.actionText"
          class="toast-action"
          @click="t.action?.(); dismissToast(t.id)"
        >
          <Icon name="undo" :size="12" /> {{ t.actionText }}
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
