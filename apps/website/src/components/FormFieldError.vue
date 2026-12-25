<script setup lang="ts">
defineProps<{ message?: string }>()
</script>

<template>
  <div class="mt-2 min-h-4">
    <p v-if="message" class="form-error-reveal text-small text-danger" role="alert">
      {{ message }}
    </p>
  </div>
</template>

<style scoped>
.form-error-reveal {
  animation: form-error-reveal 150ms var(--ease-out) both;
}

@keyframes form-error-reveal {
  from {
    opacity: 0;
    transform: translateY(-2px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .form-error-reveal {
    animation-name: form-error-reveal-fade;
  }
}

@keyframes form-error-reveal-fade {
  from {
    opacity: 0;
  }
}
</style>
