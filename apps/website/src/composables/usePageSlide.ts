import { shallowRef, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { pageSlideName } from '~/utils/route-slide'

export function usePageSlide(): Ref<string> {
  const route = useRoute()
  const slideName = shallowRef('page-slide-forward')

  watch(
    () => route.path,
    (to, from) => {
      slideName.value = pageSlideName(to, from)
    },
  )

  return slideName
}
