<script setup lang="ts">
defineProps<{ message?: string }>()
</script>

<template>
  <div class="mt-2 min-h-4">
    <p v-if="message" class="text-small text-danger" role="alert">{{ message }}</p>
  </div>
</template>
