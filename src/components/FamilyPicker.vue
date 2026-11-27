<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  FAMILIES,
  familyFromInfo,
  isValidBranding,
  resolveBranding,
  toFamilyInfo,
  type FamilyBranding,
  type FamilyInfo,
} from '../families'

// The site root: one plaque per dòng họ. Starts with the built-in families, then the full list from the
// server (incl. those the SSA created), then the names saved in each family's settings.
const families = ref<FamilyInfo[]>(FAMILIES.map(toFamilyInfo))
const saved = ref<Record<string, FamilyBranding | undefined>>({})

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

onMounted(async () => {
  document.title = 'Gia phả các dòng họ'
  try {
    const response = await fetch('/api/families', { cache: 'no-store' })
    if (response.ok) {
      const payload = (await response.json()) as { families?: FamilyInfo[] }
      if (Array.isArray(payload.families) && payload.families.length) families.value = payload.families
    }
  } catch {
    // keep the built-in families
  }
  families.value.forEach((family) => loadBranding(family.slug))
})
</script>

<template>
  <main class="picker">
    <header class="picker-head">
      <h1>家譜</h1>
      <p>Chọn dòng họ để xem gia phả</p>
    </header>
    <nav class="picker-list" aria-label="Các dòng họ">
      <RouterLink v-for="family in families" :key="family.slug" :to="`/${family.slug}`" class="picker-card">
        <span v-if="nameOf(family).hanTitle" class="picker-han">{{ nameOf(family).hanTitle }}</span>
        <span class="picker-title">{{ nameOf(family).title }}</span>
      </RouterLink>
    </nav>
  </main>
</template>

<style scoped>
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
  color: #7a1d16;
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
  gap: 0.6rem;
  padding: 1.75rem 1rem 1.5rem;
  border: 3px solid #c9a24a;
  border-radius: 10px;
  background: linear-gradient(#a3241a, #7e160f 55%, #66110b);
  box-shadow:
    inset 0 0 0 5px #5a120c,
    inset 0 0 0 7px #c9a24a,
    0 8px 18px rgba(60, 20, 8, 0.3);
  color: #f3cf6e;
  text-decoration: none;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.picker-card:hover {
  transform: translateY(-2px);
  box-shadow:
    inset 0 0 0 5px #5a120c,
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
