<script setup lang="ts">
import { useRoute } from 'vue-router'
import SlideRouterView from '~/components/SlideRouterView.vue'
import TranslationSettingsPage from '~/components/settings/TranslationSettingsPage.vue'

const route = useRoute()
</script>

<template>
  <SlideRouterView :active="route.name !== '/settings/friends'">
    <template #fallback>
      <TranslationSettingsPage kind="friends" />
    </template>
  </SlideRouterView>
</template>
