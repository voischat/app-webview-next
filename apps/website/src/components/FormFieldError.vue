<script setup lang="ts">
defineProps<{ message?: string }>()
</script>

<template>
  <p v-if="message" class="mt-2 text-small text-danger" role="alert">{{ message }}</p>
</template>
