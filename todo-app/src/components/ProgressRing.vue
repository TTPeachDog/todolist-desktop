<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ done: number; total: number; size?: number }>(), {
  size: 14,
})

const ratio = computed(() => (props.total > 0 ? Math.min(1, props.done / props.total) : 0))
const complete = computed(() => props.total > 0 && props.done >= props.total)
const radius = 5.5
const circumference = 2 * Math.PI * radius
const dash = computed(() => `${circumference * ratio.value} ${circumference}`)
const label = computed(() => `子任务 ${props.done}/${props.total}`)
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 14 14"
    class="ring"
    :class="{ 'ring-complete': complete }"
    role="img"
    :aria-label="label"
  >
    <circle class="ring-track" cx="7" cy="7" :r="radius" fill="none" stroke-width="2.5" />
    <circle
      class="ring-arc"
      cx="7"
      cy="7"
      :r="radius"
      fill="none"
      stroke-width="2.5"
      :stroke-dasharray="dash"
      stroke-linecap="round"
      transform="rotate(-90 7 7)"
    />
  </svg>
</template>
