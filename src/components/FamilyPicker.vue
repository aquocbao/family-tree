<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { familyFromInfo, isValidBranding, resolveBranding, type FamilyBranding, type FamilyInfo } from '../families'
import { themeVariables } from '../themes'

// The private homepage (secret path, FamilyPage.vue): one plaque per dòng họ, after the homepage password.
// The server sends the list only with the password; this browser tab remembers it until it is closed.
const PASSWORD_KEY = 'gia-pha-home-password'
const families = ref<FamilyInfo[]>([])
const saved = ref<Record<string, FamilyBranding | undefined>>({})
const password = ref('')
const isUnlocked = ref(false)
const isBusy = ref(false)
const error = ref('')
const passwordRef = ref<HTMLInputElement | null>(null)

const nameOf = (info: FamilyInfo) => resolveBranding(familyFromInfo(info), saved.value[info.slug])

const loadBranding = (slug: string): void => {
  void fetch(`/api/family-db?family=${encodeURIComponent(slug)}`)
    .then((response) => (response.ok ? (response.json() as Promise<{ settings?: { branding?: unknown } }>) : null))
    .then((payload) => {
      const branding = payload?.settings?.branding
      if (isValidBranding(branding)) saved.value = { ...saved.value, [slug]: branding }
    })
    .catch(() => undefined)
}

const remember = (value: string | null): void => {
  try {
    if (value) sessionStorage.setItem(PASSWORD_KEY, value)
    else sessionStorage.removeItem(PASSWORD_KEY)
  } catch {
    // storage blocked: typed again next time
  }
}

const unlock = async (): Promise<void> => {
  if (!password.value) return
  isBusy.value = true
  error.value = ''
  try {
    const response = await fetch('/api/families', { cache: 'no-store', headers: { 'X-Home-Password': password.value } })
    const payload = (await response.json().catch(() => ({}))) as { families?: FamilyInfo[]; error?: string }
    if (!response.ok) throw new Error(payload.error ?? `Lỗi máy chủ (${response.status}).`)
    families.value = Array.isArray(payload.families) ? payload.families : []
    isUnlocked.value = true
    remember(password.value)
    families.value.forEach((family) => loadBranding(family.slug))
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Không thể tải danh sách.'
    password.value = ''
    remember(null)
    await nextTick()
    passwordRef.value?.focus()
  } finally {
    isBusy.value = false
  }
}

onMounted(() => {
  document.title = 'Gia phả các dòng họ'
  try {
    password.value = sessionStorage.getItem(PASSWORD_KEY) ?? ''
  } catch {
    password.value = ''
  }
  if (password.value) void unlock()
  else passwordRef.value?.focus()
})
</script>

<template>
  <main class="picker">
    <header class="picker-head">
      <h1>家譜</h1>
      <p>{{ isUnlocked ? 'Chọn dòng họ để xem gia phả' : 'Nhập mật khẩu để xem danh sách gia phả' }}</p>
    </header>
    <form v-if="!isUnlocked" class="picker-login" @submit.prevent="unlock">
      <input
        ref="passwordRef"
        v-model="password"
        type="password"
        autocomplete="current-password"
        placeholder="Mật khẩu"
        aria-label="Mật khẩu"
        :disabled="isBusy"
      />
      <button type="submit" :disabled="isBusy || !password">{{ isBusy ? 'Đang kiểm tra...' : 'Vào' }}</button>
      <p v-if="error" class="picker-error" role="alert">{{ error }}</p>
    </form>
    <nav v-else class="picker-list" aria-label="Các dòng họ">
      <RouterLink
        v-for="family in families"
        :key="family.slug"
        :to="`/${family.path}`"
        class="picker-card"
        :style="themeVariables(nameOf(family).theme)"
      >
        <span v-if="nameOf(family).hanTitle" class="picker-han">{{ nameOf(family).hanTitle }}</span>
        <span class="picker-title">{{ nameOf(family).title }}</span>
      </RouterLink>
    </nav>
  </main>
</template>

<style scoped>
.picker-login {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  width: min(420px, 100%);
  margin: 0 auto;
}

.picker-login input {
  flex: 1 1 220px;
  min-width: 0;
  padding: 0.6rem 0.8rem;
  border: 1px solid #c9a24a;
  border-radius: 999px;
  background: #fffaf0;
  font: inherit;
}

.picker-login button {
  padding: 0.6rem 1.4rem;
  border: 2px solid #c9a24a;
  border-radius: 999px;
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f));
  color: #f6dfa0;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.picker-login button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.picker-error {
  flex-basis: 100%;
  margin: 0;
  text-align: center;
  color: #b3261e;
}

.picker {
  min-height: 100vh;
  padding: 3rem 16px 4rem;
  background: radial-gradient(ellipse at 50% 0%, #fbf3dc 0%, #f1dfb0 70%, #e6cd92 100%);
  font-family: 'Noto Serif', Georgia, serif;
  color: #3d2a17;
  box-sizing: border-box;
}

.picker-head {
  text-align: center;
  margin-bottom: 2.25rem;
}

.picker-head h1 {
  margin: 0;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(3rem, 9vw, 4.5rem);
  font-weight: 400;
  line-height: 1;
  color: var(--lac-7a1d16, #7a1d16);
}

.picker-head p {
  margin: 0.75rem 0 0;
  font-size: 1.05rem;
  letter-spacing: 0.06em;
  color: #8a5a2b;
}

.picker-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1.25rem;
  width: min(760px, 100%);
  margin: 0 auto;
}

/* red lacquer plaque with a gold frame, like the title on the family page */
.picker-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  padding: 1.75rem 1rem 1.5rem;
  border: 3px solid #c9a24a;
  border-radius: 10px;
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f) 55%, var(--lac-66110b, #66110b));
  box-shadow:
    inset 0 0 0 5px var(--lac-5a120c, #5a120c),
    inset 0 0 0 7px #c9a24a,
    0 8px 18px rgba(60, 20, 8, 0.3);
  color: #f3cf6e;
  text-decoration: none;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.picker-card:hover {
  transform: translateY(-2px);
  box-shadow:
    inset 0 0 0 5px var(--lac-5a120c, #5a120c),
    inset 0 0 0 7px #c9a24a,
    0 12px 24px rgba(60, 20, 8, 0.38);
}

.picker-card:focus-visible {
  outline: 3px solid #f3cf6e;
  outline-offset: 4px;
}

.picker-han {
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(2.2rem, 7vw, 3rem);
  line-height: 1;
  text-shadow: 0 2px 0 #6a3f0c;
}

.picker-title {
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-align: center;
  color: #f6dfa0;
}
</style>
