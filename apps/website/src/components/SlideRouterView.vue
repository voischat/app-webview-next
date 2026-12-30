<script setup lang="ts">
import { RouterView } from 'vue-router'
import { usePageSlide } from '~/composables/usePageSlide'

withDefaults(
  defineProps<{
    active?: boolean
  }>(),
  { active: true },
)

const slideName = usePageSlide()
</script>

<template>
  <div class="route-stage">
    <Transition :name="slideName">
      <RouterView v-if="active" v-slot="{ Component }">
        <Transition :name="slideName">
          <component :is="Component" />
        </Transition>
      </RouterView>
      <slot v-else name="fallback" />
    </Transition>
  </div>
</template>

<style>
.route-stage {
  position: relative;
}

.route-stage .page-slide-forward-enter-active,
.route-stage .page-slide-back-enter-active,
.route-stage .page-slide-forward-leave-active,
.route-stage .page-slide-back-leave-active {
  transition:
    transform 220ms var(--ease-out),
    opacity 220ms var(--ease-out);
}

.route-stage .page-slide-forward-leave-active,
.route-stage .page-slide-back-leave-active {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

.route-stage .page-slide-forward-enter-active {
  position: relative;
}

.route-stage .page-slide-forward-enter-active,
.route-stage .page-slide-back-leave-active {
  z-index: 1;
}

.route-stage .page-slide-forward-enter-from {
  transform: translateX(100%);
}

.route-stage .page-slide-forward-leave-to {
  transform: translateX(-30%);
  opacity: 0.8;
}

.route-stage .page-slide-back-enter-from {
  transform: translateX(-30%);
  opacity: 0.8;
}

.route-stage .page-slide-back-leave-to {
  transform: translateX(100%);
}

@media (prefers-reduced-motion: reduce) {
  .route-stage .page-slide-forward-enter-active,
  .route-stage .page-slide-back-enter-active,
  .route-stage .page-slide-forward-leave-active,
  .route-stage .page-slide-back-leave-active {
    transition: opacity 180ms var(--ease-out);
  }

  .route-stage .page-slide-forward-enter-from,
  .route-stage .page-slide-forward-leave-to,
  .route-stage .page-slide-back-enter-from,
  .route-stage .page-slide-back-leave-to {
    transform: none;
    opacity: 0;
  }
}
</style>
