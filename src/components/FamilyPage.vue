<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import App from '../App.vue'
import SsaPage from './SsaPage.vue'
import { familyFromInfo, type ResolvedPage } from '../families'

// Any URL other than "/": asks the server what it is (a family's public or admin page, or the SSA page).
// Answers are kept, so switching between the modes of a family does not wait for the server again.
const resolved = new Map<string, ResolvedPage>()

const route = useRoute()
const router = useRouter()
const page = ref<ResolvedPage | null>(null)
const error = ref('')

const resolvePage = async (path: string): Promise<void> => {
  const known = resolved.get(path)
  if (known) {
    page.value = known
    return
  }
  try {
    const response = await fetch(`/api/families/resolve?path=${encodeURIComponent(path)}`, { cache: 'no-store' })
    if (response.status === 404) {
      void router.replace('/')
      return
    }
    if (!response.ok) throw new Error(`Lỗi máy chủ (${response.status}).`)
    const next = (await response.json()) as ResolvedPage
    if (route.path !== path) return // the reader has moved on
    resolved.set(path, next)
    page.value = next
    error.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Không thể tải trang.'
  }
}

watch(() => route.path, (path) => void resolvePage(path), { immediate: true })

const familyPage = computed(() => (page.value?.kind === 'family' ? page.value : null))
const family = computed(() => (familyPage.value ? familyFromInfo(familyPage.value.family) : null))
</script>

<template>
  <!-- keyed by family: another dòng họ starts from a fresh page (its own data, settings and admin state) -->
  <App v-if="familyPage && family" :key="family.slug" :family="family" :mode="familyPage.mode" :paths="familyPage.paths" />
  <SsaPage v-else-if="page?.kind === 'ssa'" />
  <p v-else-if="error" class="page-error" role="alert">{{ error }}</p>
</template>

<style scoped>
.page-error {
  margin: 3rem 16px;
  text-align: center;
  color: #8a1c12;
  font-family: 'Noto Serif', Georgia, serif;
}
</style>
