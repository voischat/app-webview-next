<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import TranslationSettingsPage from '~/components/settings/TranslationSettingsPage.vue'
import { usePageSlide } from '~/composables/usePageSlide'

const route = useRoute()
const slideName = usePageSlide()
</script>

<template>
  <div class="route-stage">
    <Transition :name="slideName">
      <RouterView v-if="route.name !== '/settings/friends'" v-slot="{ Component }">
        <Transition :name="slideName">
          <component :is="Component" />
        </Transition>
      </RouterView>
      <TranslationSettingsPage v-else kind="friends" />
    </Transition>
  </div>
</template>
