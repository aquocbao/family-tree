<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, watch } from 'vue'
import { DEFAULT_LOI_NGO, type LoiNgo } from '../data/loi-ngo'
import { DEFAULT_FAMILY, familyStorageKey } from '../families'
import type { Entrance } from '../themes'
import { isHouseView } from '../view-style'

/**
 * A closed lacquered double door over the family tree. Clicking the lock lifts its shackle, the two
 * doors swing open onto a page with the Lời ngỏ; "Vào xem gia phả" then shows the tree. Remembered for the browser session (not shown again on reload).
 * entrance = 'book': a closed gia phả book instead; clicking it turns the cover onto the same Lời ngỏ page.
 */
const props = withDefaults(
  defineProps<{ enabled?: boolean; loiNgo?: LoiNgo; hanTitle?: string; title?: string; entrance?: Entrance }>(),
  {
    enabled: true,
    entrance: 'door',
    loiNgo: () => DEFAULT_LOI_NGO,
    hanTitle: DEFAULT_FAMILY.hanTitle,
    title: DEFAULT_FAMILY.title,
  },
)

// Lời ngỏ heading: "范氏家谱 · Phạm Thị Gia Phả" (the title in title case)
const kicker = computed(() => {
  const words = props.title.toLocaleLowerCase('vi').split(/\s+/).filter(Boolean)
  const titleCase = words.map((word) => word.charAt(0).toLocaleUpperCase('vi') + word.slice(1)).join(' ')
  return [props.hanTitle, titleCase].filter(Boolean).join(' · ')
})

// ms of the first move and of the opening, per first page
const ENTRANCE_TIMING: Record<Entrance, [number, number]> = {
  // the doors swing in 1.6 s; the visitor walks in through them, so the Lời ngỏ waits for them to enter
  door: [550, 2200],
  book: [300, 1400],
  scroll: [450, 1350],
  seal: [480, 850],
  modern: [150, 750],
}

// Seal: the Hán title read in columns, right to left ("范氏家谱" → 范氏 | 家谱)
const sealChars = computed(() => Array.from(props.hanTitle || '家譜').slice(0, 6))

// Each family's door is opened separately
const STORAGE_KEY = familyStorageKey('gia-pha-gate-open', inject<string | undefined>('familySlug', undefined))
const readOpened = (): boolean => {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

type GateState = 'closed' | 'unlocking' | 'opening' | 'welcome' | 'open'
const state = ref<GateState>(readOpened() ? 'open' : 'closed')
// Admin pages (enabled = false) never show the door
const shown = computed<GateState>(() => (props.enabled ? state.value : 'open'))
// What is on screen: the door, the Lời ngỏ page or the tree (App.vue places the câu đối scrolls accordingly)
type GatePhase = 'door' | 'welcome' | 'open'
const emit = defineEmits<{ phase: [phase: GatePhase] }>()
watch(
  // the layout stays the door's while the doors swing (nothing jumps behind them); the Lời ngỏ page comes once they are open
  (): GatePhase => (shown.value === 'open' ? 'open' : shown.value === 'welcome' ? 'welcome' : 'door'),
  (phase) => emit('phase', phase),
  { immediate: true },
)
// Lets the tree wait until it can be seen (e.g. before scrolling to the default person)
provide(
  'gateOpen',
  computed(() => shown.value === 'open'),
)
const timers: number[] = []

const welcomeRef = ref<HTMLElement | null>(null)

// Doors are open: the Lời ngỏ page (already behind the doors while they swing) stays until the reader goes in
const showWelcome = async (): Promise<void> => {
  state.value = 'welcome'
  await nextTick()
  welcomeRef.value?.focus({ preventScroll: true })
}

const finish = (): void => {
  state.value = 'open'
  try {
    sessionStorage.setItem(STORAGE_KEY, '1')
  } catch {
    // private mode: just open for now
  }
  // the tree measured itself while hidden behind the doors: let it re-measure
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))
}

const openGate = (): void => {
  if (state.value !== 'closed') return
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduceMotion) {
    void showWelcome()
    return
  }
  state.value = 'unlocking'
  // a short first move (the shackle lifts, the cover lifts, the ribbon falls, the seal presses), then the opening
  const [unlock, swing] = ENTRANCE_TIMING[props.entrance] ?? ENTRANCE_TIMING.door
  timers.push(window.setTimeout(() => (state.value = 'opening'), unlock))
  timers.push(window.setTimeout(() => void showWelcome(), unlock + swing))
}

// "✕" on the gia phả: close the doors again and go back to the first page (the lock)
const closeGate = async (): Promise<void> => {
  timers.forEach((id) => clearTimeout(id))
  timers.length = 0
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen()
    } catch {
      // still close the doors
    }
  }
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // private mode: nothing stored
  }
  state.value = 'closed'
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
// Only on the view page (admin pages have no door)
provide(
  'closeGate',
  computed(() => (props.enabled ? closeGate : null)),
)

onBeforeUnmount(() => timers.forEach((id) => clearTimeout(id)))
</script>

<template>
  <div class="gate" :class="[`gate--${shown}`, `gate--${props.entrance}`, { 'gate--house': isHouseView }]">
    <div class="gate-content" :aria-hidden="shown === 'open' ? undefined : 'true'">
      <slot />
    </div>

    <section
      v-if="shown === 'welcome'"
      ref="welcomeRef"
      class="gate-welcome"
      tabindex="-1"
      aria-labelledby="gate-welcome-title"
    >
      <div class="scroll-rod" aria-hidden="true"></div>
      <div class="scroll-paper">
        <p class="welcome-kicker">{{ kicker }}</p>
        <h2 id="gate-welcome-title" class="welcome-title">Lời ngỏ</h2>
        <div class="welcome-divider" aria-hidden="true"><span>❖</span></div>
        <p v-for="(text, index) in props.loiNgo.paragraphs" :key="index" class="welcome-text">{{ text }}</p>
        <p v-if="props.loiNgo.sign" class="welcome-sign">{{ props.loiNgo.sign }}</p>
        <button type="button" class="welcome-enter" @click="finish">Vào xem gia phả →</button>
      </div>
      <div class="scroll-rod" aria-hidden="true"></div>
    </section>

    <Transition name="doors-fade">
    <div v-if="shown !== 'open' && shown !== 'welcome' && props.entrance === 'door'" class="gate-doors">
      <div class="gate-beam" aria-hidden="true"></div>
      <!-- seen through the open doors: the path the visitor walks along -->
      <div class="visitor-path" aria-hidden="true"></div>
      <div class="door door--left" aria-hidden="true">
        <div class="door-panel door-panel--top"><span class="door-glyph"><span class="glyph-han">家</span><span class="glyph-reading">Gia</span></span></div>
        <div class="door-panel door-panel--bottom"></div>
        <span class="door-ring door-ring--left"></span>
      </div>
      <div class="door door--right" aria-hidden="true">
        <div class="door-panel door-panel--top"><span class="door-glyph"><span class="glyph-han">譜</span><span class="glyph-reading">Phả</span></span></div>
        <div class="door-panel door-panel--bottom"></div>
        <span class="door-ring door-ring--right"></span>
      </div>

      <button type="button" class="gate-lock" aria-label="Mở khóa để xem gia phả" @click="openGate">
        <span class="lock-glow" aria-hidden="true"></span>
        <svg class="lock-icon" viewBox="0 0 64 80" aria-hidden="true">
          <defs>
            <linearGradient id="gate-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#fff0b8" />
              <stop offset="0.45" stop-color="#e2b34d" />
              <stop offset="1" stop-color="#9a6a1c" />
            </linearGradient>
          </defs>
          <path class="lock-shackle" d="M18 36V24a14 14 0 0 1 28 0v12" fill="none" stroke="url(#gate-gold)" stroke-width="7" stroke-linecap="round" />
          <rect x="6" y="34" width="52" height="40" rx="8" fill="url(#gate-gold)" stroke="#7a4f12" stroke-width="2" />
          <circle cx="32" cy="50" r="6" fill="#5a1a0e" />
          <path d="M29 53h6l2 12h-10z" fill="#5a1a0e" />
        </svg>
        <span class="lock-text">Nhấn vào khóa để mở gia phả</span>
      </button>

      <!-- a visitor in áo dài and khăn đóng waits before the doors (seen from behind), then walks in -->
      <div class="visitor" aria-hidden="true">
        <svg class="visitor-figure" viewBox="0 0 60 124">
          <defs>
            <linearGradient id="visitor-ao" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style="stop-color: var(--visitor-ao-1, var(--lac-a3241a, #a3241a))" />
              <stop offset="0.55" style="stop-color: var(--visitor-ao-2, var(--lac-7e160f, #7e160f))" />
              <stop offset="1" style="stop-color: var(--visitor-ao-3, var(--lac-3e0b07, #3e0b07))" />
            </linearGradient>
            <linearGradient id="visitor-sleeve" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style="stop-color: var(--visitor-sleeve-1, var(--lac-8f1d14, #8f1d14))" />
              <stop offset="1" style="stop-color: var(--visitor-sleeve-2, var(--lac-5a120c, #5a120c))" />
            </linearGradient>
            <linearGradient id="visitor-pants" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#fffaf0" />
              <stop offset="1" stop-color="#d8c9a8" />
            </linearGradient>
            <radialGradient id="visitor-khan" cx="0.38" cy="0.3" r="0.8">
              <stop offset="0" stop-color="#4a4160" />
              <stop offset="1" stop-color="#14101f" />
            </radialGradient>
            <radialGradient id="visitor-hair" cx="0.4" cy="0.35" r="0.75">
              <stop offset="0" stop-color="#4a3424" />
              <stop offset="1" stop-color="#140c06" />
            </radialGradient>
          </defs>
          <ellipse class="visitor-shadow" cx="30" cy="119" rx="17" ry="4" />
          <g class="visitor-leg visitor-leg--left">
            <rect x="21" y="84" width="8" height="30" rx="3" fill="url(#visitor-pants)" />
            <rect x="20" y="111" width="10" height="6" rx="3" fill="#2a1a10" />
          </g>
          <g class="visitor-leg visitor-leg--right">
            <rect x="31" y="84" width="8" height="30" rx="3" fill="url(#visitor-pants)" />
            <rect x="30" y="111" width="10" height="6" rx="3" fill="#2a1a10" />
          </g>
          <g class="visitor-body">
            <g class="visitor-arm visitor-arm--left">
              <path d="M19 36 Q12 50 13 67 L18.5 67 Q18.5 52 23 41 Z" fill="url(#visitor-sleeve)" />
              <circle cx="15.7" cy="69" r="3" fill="#e2ac80" />
            </g>
            <g class="visitor-arm visitor-arm--right">
              <path d="M41 36 Q48 50 47 67 L41.5 67 Q41.5 52 37 41 Z" fill="url(#visitor-sleeve)" />
              <circle cx="44.3" cy="69" r="3" fill="#c98f63" />
            </g>
            <!-- áo dài: long tunic, back seam and a soft gold collar -->
            <path d="M19 34 Q30 30 41 34 L44 60 L47 97 Q30 101 13 97 L16 60 Z" fill="url(#visitor-ao)" />
            <path d="M30 35 L30 98" stroke="rgba(0, 0, 0, 0.2)" stroke-width="1" />
            <path d="M13 97 Q30 101 47 97" fill="none" stroke="#c9a24a" stroke-width="1.2" opacity="0.8" />
            <rect x="26" y="27" width="8" height="8" rx="2" fill="#c98f63" />
            <path d="M23.5 33.5 Q30 31 36.5 33.5" fill="none" stroke="#e2b34d" stroke-width="1.6" stroke-linecap="round" />
            <!-- head from behind: ears, hair and the khăn đóng -->
            <ellipse cx="19.6" cy="19.5" rx="2.2" ry="3.2" fill="#d9a173" />
            <ellipse cx="40.4" cy="19.5" rx="2.2" ry="3.2" fill="#c98f63" />
            <circle cx="30" cy="19" r="10" fill="url(#visitor-hair)" />
            <ellipse cx="30" cy="12.5" rx="11.5" ry="7" fill="url(#visitor-khan)" />
            <path d="M19.5 12 Q30 6 40.5 12 M19 15 Q30 9.5 41 15" fill="none" stroke="rgba(255, 255, 255, 0.16)" stroke-width="1" />
          </g>
        </svg>
      </div>
    </div>
    <!-- entrance = 'book': a thread-bound gia phả book; the whole book is the button -->
    <div v-else-if="shown !== 'open' && shown !== 'welcome' && props.entrance === 'book'" class="gate-book">
      <button type="button" class="book" aria-label="Mở sách để xem gia phả" @click="openGate">
        <span class="book-body" aria-hidden="true">
          <span class="book-page">
            <span class="book-page-kicker">{{ kicker }}</span>
            <span class="book-page-mark">❖</span>
          </span>
          <span class="book-cover">
            <span class="book-cover-front">
              <span class="book-label">
                <span class="book-label-han">{{ props.hanTitle || '家譜' }}</span>
              </span>
              <span class="book-title">{{ props.title }}</span>
            </span>
            <span class="book-cover-inside"></span>
          </span>
        </span>
        <span class="gate-hint">Nhấn vào sách để mở gia phả</span>
      </button>
    </div>
    <!-- entrance = 'scroll': a rolled scroll tied with a silk ribbon; it unrolls downward -->
    <div v-else-if="shown !== 'open' && shown !== 'welcome' && props.entrance === 'scroll'" class="gate-scroll">
      <button type="button" class="hscroll" aria-label="Mở cuộn thư để xem gia phả" @click="openGate">
        <span class="hscroll-body" aria-hidden="true">
          <span class="hscroll-roll hscroll-roll--top"></span>
          <span class="hscroll-paper">
            <span class="hscroll-han">{{ props.hanTitle || '家譜' }}</span>
            <span class="hscroll-title">{{ props.title }}</span>
          </span>
          <span class="hscroll-roll hscroll-roll--bottom"></span>
          <span class="hscroll-tie">
            <span class="hscroll-tag">{{ props.title }}</span>
          </span>
        </span>
        <span class="gate-hint">Nhấn để mở dây cuộn thư</span>
      </button>
    </div>
    <!-- entrance = 'seal': the family's name carved on a seal, stamped on paper -->
    <div v-else-if="shown !== 'open' && shown !== 'welcome' && props.entrance === 'seal'" class="gate-seal">
      <button type="button" class="seal" aria-label="Nhấn ấn để xem gia phả" @click="openGate">
        <span class="seal-body" aria-hidden="true">
          <span class="seal-stamp">
            <span class="seal-chars" :class="{ 'seal-chars--one': sealChars.length < 3 }">
              <span v-for="(char, index) in sealChars" :key="index">{{ char }}</span>
            </span>
          </span>
          <span class="seal-title">{{ props.title }}</span>
        </span>
        <span class="gate-hint">Nhấn vào ấn để mở gia phả</span>
      </button>
    </div>
    <!-- entrance = 'modern': a clean cover page -->
    <div v-else-if="shown !== 'open' && shown !== 'welcome'" class="gate-modern">
      <div class="modern-card">
        <span class="modern-mark" aria-hidden="true">{{ props.hanTitle || '家譜' }}</span>
        <p class="modern-eyebrow">Gia phả dòng họ</p>
        <p class="modern-title">{{ props.title }}</p>
        <p v-if="props.hanTitle" class="modern-han">{{ props.hanTitle }}</p>
        <span class="modern-rule" aria-hidden="true"></span>
        <p v-if="props.loiNgo.teaser" class="modern-teaser">{{ props.loiNgo.teaser }}</p>
        <button type="button" class="modern-cta" @click="openGate">
          Mở gia phả <span class="modern-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </div>
    </Transition>
  </div>
</template>

<style scoped>
.gate {
  position: relative;
}

/* Closed: a door-sized window; the tree is laid out underneath but not visible yet */
.gate--closed,
.gate--unlocking,
.gate--opening {
  height: clamp(420px, 72vh, 760px);
  overflow: hidden;
}

.gate-content {
  transition: opacity 1.2s ease 0.3s;
}

/* "Vào xem gia phả": the tree fades in instead of popping up (opacity only, so sticky bars keep working) */
.gate--open .gate-content {
  animation: content-in 0.6s ease both;
}

@keyframes content-in {
  from {
    opacity: 0;
  }
}

/* Lời ngỏ page: the tree stays laid out but out of sight until the reader goes in */
.gate--opening .gate-content,
.gate--welcome .gate-content {
  position: absolute;
  inset: 0 0 auto;
  height: 0;
  overflow: hidden;
  visibility: hidden;
}

.gate-welcome {
  width: min(860px, 100%);
  margin: 0 auto 2rem;
  outline: none;
  animation: welcome-in 0.7s ease both;
}

/* wooden rods at both ends of the scroll */
.scroll-rod {
  height: 18px;
  margin: 0 -14px;
  border-radius: 9px;
  background:
    radial-gradient(circle at 9px 50%, #f3cf6e 0 5px, #9a6a1c 6px, transparent 7px) left center / 18px 18px no-repeat,
    radial-gradient(circle at 9px 50%, #f3cf6e 0 5px, #9a6a1c 6px, transparent 7px) right center / 18px 18px no-repeat,
    linear-gradient(#8a3a1c, var(--lac-5e1f0c, #5e1f0c) 60%, var(--lac-3e1306, #3e1306));
  box-shadow: 0 3px 6px rgba(40, 10, 4, 0.4);
  position: relative;
  z-index: 1;
}

.scroll-paper {
  padding: 2rem clamp(1.1rem, 5vw, 3.25rem) 2.25rem;
  background:
    linear-gradient(90deg, rgba(120, 70, 20, 0.12), transparent 6%, transparent 94%, rgba(120, 70, 20, 0.12)),
    linear-gradient(180deg, #fbf3dc 0%, #f4e6c1 100%);
  border-left: 1px solid #c9a24a;
  border-right: 1px solid #c9a24a;
  color: #3d2a17;
  font-family: 'Noto Serif', Georgia, serif;
  transform-origin: top center;
  animation: scroll-unroll 1.1s cubic-bezier(0.22, 0.8, 0.3, 1) 0.15s both;
}

.welcome-kicker {
  margin: 0;
  text-align: center;
  font-size: 0.85rem;
  letter-spacing: 0.18em;
  color: #8a5a2b;
}

.welcome-title {
  margin: 0.35rem 0 0;
  text-align: center;
  font-size: clamp(1.6rem, 4vw, 2.2rem);
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--lac-7a1d16, #7a1d16);
}

.welcome-divider {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: min(280px, 70%);
  margin: 0.6rem auto 0.4rem;
  color: #b8892f;
}

.welcome-divider::before,
.welcome-divider::after {
  content: '';
  flex: 1;
  border-top: 1px solid #c9a24a;
}

.welcome-text {
  margin: 1rem 0 0;
  font-size: 1.05rem;
  line-height: 1.85;
  text-align: justify;
  text-indent: 2em;
}

.welcome-sign {
  margin: 1.25rem 0 0;
  text-align: right;
  font-style: italic;
  font-weight: 600;
}

.welcome-enter {
  display: block;
  margin: 1.75rem auto 0;
  padding: 0.65rem 1.6rem;
  border: 2px solid #c9a24a;
  border-radius: 999px;
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f));
  color: #f6dfa0;
  font-family: 'Noto Serif', Georgia, serif;
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: 0 4px 10px rgba(60, 20, 8, 0.3);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.welcome-enter:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 14px rgba(60, 20, 8, 0.38);
}

.welcome-enter:focus-visible {
  outline: 3px solid #f3cf6e;
  outline-offset: 3px;
}

@keyframes welcome-in {
  from {
    opacity: 0;
  }
}

@keyframes scroll-unroll {
  from {
    opacity: 0;
    transform: scaleY(0.05);
  }
}

.gate--closed .gate-content,
.gate--unlocking .gate-content {
  opacity: 0;
  pointer-events: none;
}


.gate-doors {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: flex;
  perspective: 2200px;
  padding-top: 26px; /* under the beam */
}

/* warm light shining through as the doors part */
.gate-doors::before {
  content: '';
  position: absolute;
  inset: 26px 0 0;
  background:
    radial-gradient(ellipse at 50% 45%, #fffaf0 0%, #fbf0d2 35%, #f1dfb0 70%, #e6cd92 100%);
  opacity: 0;
  transition: opacity 0.9s ease 0.2s;
}

.gate--opening .gate-doors::before {
  opacity: 1;
}

/* doors are open: the frame fades away while the Lời ngỏ scroll unrolls */
.doors-fade-leave-active {
  transition: opacity 0.45s ease;
}

/* the gate is already in "welcome" while the frame fades: keep it as it was at the end of the swing */
.doors-fade-leave-active::before {
  opacity: 1;
}

.doors-fade-leave-active .gate-beam,
.doors-fade-leave-active .gate-lock {
  opacity: 0;
}

.doors-fade-leave-active .door--left {
  transform: rotateY(-104deg);
}

.doors-fade-leave-active .door--right {
  transform: rotateY(104deg);
}

.doors-fade-leave-to {
  opacity: 0;
}

/* carved lintel across the top, with gold hồi văn */
.gate-beam {
  position: absolute;
  inset: 0 0 auto;
  height: 26px;
  z-index: 3;
  border-radius: 6px 6px 0 0;
  background:
    url('/gia-pha-hoi-van.svg') repeat-x left 0 center / 26px 16px,
    linear-gradient(var(--lac-5a120c, #5a120c), var(--lac-3e0b07, #3e0b07));
  box-shadow:
    inset 0 -2px 0 #c9a24a,
    0 4px 10px rgba(40, 10, 4, 0.45);
  transition: opacity 0.6s ease 1.2s;
}

.gate--opening .gate-beam {
  opacity: 0;
}

.door {
  position: relative;
  flex: 1 1 50%;
  display: flex;
  flex-direction: column;
  gap: 4%;
  padding: 5% 6% 6%;
  /* red lacquer with gold studs */
  background:
    radial-gradient(circle at center, #f6d77c 0 3px, #9a6a1c 3.6px, transparent 4.5px) 0 0 / 46px 46px,
    linear-gradient(90deg, rgba(0, 0, 0, 0.22), transparent 18%, transparent 82%, rgba(0, 0, 0, 0.28)),
    linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f) 55%, var(--lac-66110b, #66110b));
  border: 3px solid #c9a24a;
  box-shadow:
    inset 0 0 0 6px var(--lac-5a120c, #5a120c),
    inset 0 0 0 8px #c9a24a,
    inset 0 0 40px rgba(0, 0, 0, 0.35);
  transition: transform 1.6s cubic-bezier(0.45, 0.05, 0.25, 1);
  backface-visibility: hidden;
  /* own GPU layer: the lacquer, studs and shadows are painted once, then only rotated */
  will-change: transform;
  z-index: 1;
}

/* the door darkens as it turns away from the light (opacity only, cheap to animate) */
.door::after {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(20, 4, 2, 0.55);
  opacity: 0;
  pointer-events: none;
  transition: opacity 1.4s ease-in;
}

.gate--opening .door::after {
  opacity: 1;
}

.door--left {
  transform-origin: left center;
  border-right-width: 1.5px;
}

.door--right {
  transform-origin: right center;
  border-left-width: 1.5px;
}

.gate--opening .door--left {
  transform: rotateY(-104deg);
}

.gate--opening .door--right {
  transform: rotateY(104deg);
}

/* raised inner panels */
.door-panel {
  position: relative;
  border: 2px solid #d9b45c;
  border-radius: 4px;
  background: linear-gradient(var(--lac-8f1d14, #8f1d14), var(--lac-741410, #741410));
  box-shadow:
    inset 0 0 0 5px var(--lac-6a130d, #6a130d),
    inset 0 0 0 7px rgba(217, 180, 92, 0.75),
    0 3px 8px rgba(0, 0, 0, 0.35);
}

.door-panel--top {
  flex: 3 1 0;
  display: grid;
  place-items: center;
}

.door-panel--bottom {
  flex: 1.4 1 0;
}

/* the character, with its Vietnamese reading underneath (stays inside the panel at any width) */
.door-glyph {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15em;
  max-width: 100%;
  color: #f3cf6e;
  text-shadow:
    0 2px 0 #6a3f0c,
    0 0 18px rgba(243, 207, 110, 0.35);
}

.glyph-han {
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(3rem, 10vw, 7rem);
  line-height: 1;
}

.glyph-reading {
  font-family: 'Noto Serif', Georgia, serif;
  font-size: clamp(0.85rem, 2.2vw, 1.5rem);
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1;
}

/* door knockers */
.door-ring {
  position: absolute;
  top: 55%;
  width: 46px;
  height: 46px;
  border: 5px solid #e2b34d;
  border-radius: 50%;
  box-shadow:
    0 0 0 2px #7a4f12,
    inset 0 0 0 2px #7a4f12,
    0 4px 6px rgba(0, 0, 0, 0.4);
}

.door-ring::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -16px;
  width: 22px;
  height: 22px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff0b8, #c99332 60%, #7a4f12);
}

.door-ring--left {
  right: 34px;
}

.door-ring--right {
  left: 34px;
}

/* the lock on the seam */
.gate-lock {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  /* `translate` (not `transform`): the global button:active press transform must not undo the centering */
  translate: -50% -38%;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition: opacity 0.4s ease;
}

.lock-icon {
  position: relative;
  width: 72px;
  height: 90px;
  filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.5));
  /* `scale` (not `transform`) so the hover zoom and the unlock shake don't override each other */
  transition: scale 0.25s ease;
}

/* pulsing halo behind the lock: an opacity/scale animation instead of an animated filter (no repaint each frame) */
.lock-glow {
  position: absolute;
  top: -12px;
  left: 50%;
  width: 116px;
  height: 116px;
  margin-left: -58px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(246, 215, 124, 0.7) 0%, rgba(246, 215, 124, 0.25) 40%, transparent 68%);
  pointer-events: none;
  will-change: opacity, transform;
  animation: lock-glow 2.4s ease-in-out infinite;
}

.lock-shackle {
  transition: transform 0.45s cubic-bezier(0.3, 1.4, 0.5, 1);
}

.gate-lock:hover .lock-icon,
.gate-lock:focus-visible .lock-icon {
  scale: 1.06;
}

.gate-lock:focus-visible {
  outline: 3px solid #f3cf6e;
  outline-offset: 6px;
  border-radius: 12px;
}

.lock-text {
  padding: 0.35rem 0.9rem;
  border: 1px solid #c9a24a;
  border-radius: 999px;
  background: rgba(58, 12, 7, 0.85);
  color: #f6dfa0;
  font-family: 'Noto Serif', serif;
  font-size: 0.95rem;
  font-weight: 600;
  white-space: nowrap;
}

.gate--unlocking .lock-shackle {
  transform: translateY(-9px);
}

.gate--unlocking .lock-icon {
  animation: lock-shake 0.45s ease;
}

/* ---- the visitor: waits below the lock, walks in once the doors open ---- */
.visitor {
  position: absolute;
  z-index: 5;
  left: 50%;
  bottom: 3%;
  width: clamp(46px, 6.2vw, 80px);
  translate: -50% 0;
  transform-origin: bottom center;
  pointer-events: none;
}

/* on the lacquered doors a family-colored áo dài would vanish: a gold one there (wooden doors keep the family color) */
.gate:not(.gate--house) .visitor {
  --visitor-ao-1: #f6e3b0;
  --visitor-ao-2: #d9b45c;
  --visitor-ao-3: #8a5f1a;
  --visitor-sleeve-1: #e8c97a;
  --visitor-sleeve-2: #9a6a1c;
}

.visitor-figure {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  filter: drop-shadow(0 4px 6px rgba(40, 10, 4, 0.3));
}

.visitor-shadow {
  fill: rgba(40, 20, 5, 0.32);
}

.visitor-body,
.visitor-leg,
.visitor-arm {
  transform-box: fill-box;
}

/* waiting: breathing slowly */
.visitor-body {
  transform-origin: bottom center;
  animation: visitor-breathe 3.2s ease-in-out infinite;
}

.visitor-leg,
.visitor-arm {
  transform-origin: top center;
}

/* the doors open: one step back while they swing, then walking into the light, smaller and smaller */
.gate--opening .visitor {
  animation: visitor-enter 2.1s cubic-bezier(0.45, 0.05, 0.4, 1) both;
}

.gate--opening .visitor-body {
  animation: visitor-bob 0.24s ease-in-out infinite alternate;
}

.gate--opening .visitor-leg--left {
  animation: visitor-step 0.48s ease-in-out infinite;
}

.gate--opening .visitor-leg--right {
  animation: visitor-step 0.48s ease-in-out -0.24s infinite;
}

.gate--opening .visitor-arm--left {
  animation: visitor-swing 0.48s ease-in-out infinite alternate;
}

.gate--opening .visitor-arm--right {
  animation: visitor-swing 0.48s ease-in-out -0.48s infinite alternate-reverse;
}

.doors-fade-leave-active .visitor {
  opacity: 0;
}

@keyframes visitor-breathe {
  50% {
    transform: scaleY(1.015);
  }
}

@keyframes visitor-enter {
  0%,
  12% {
    bottom: 3%;
    scale: 1;
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  /* to the far end of the path, on the ground (not into the sky) */
  100% {
    bottom: 19%;
    scale: 0.32;
    opacity: 0;
  }
}

/* an earth path narrowing toward the hills; appears as the doors open */
.visitor-path {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 34%;
  height: 22%;
  translate: -50% 0;
  clip-path: polygon(44% 0, 56% 0, 100% 100%, 0 100%);
  background:
    repeating-linear-gradient(180deg, transparent 0 14px, rgba(120, 80, 30, 0.1) 14px 16px),
    linear-gradient(180deg, #e3d2a4, #c9b07a);
  opacity: 0;
  transition: opacity 0.8s ease 0.35s;
}

.gate--opening .visitor-path,
.doors-fade-leave-active .visitor-path {
  opacity: 1;
}

@keyframes visitor-bob {
  to {
    transform: translateY(-1.5px);
  }
}

@keyframes visitor-step {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px) scaleY(0.92);
  }
}

@keyframes visitor-swing {
  from {
    transform: rotate(-10deg);
  }
  to {
    transform: rotate(10deg);
  }
}

.gate--opening .gate-lock {
  opacity: 0;
}

@keyframes lock-glow {
  0%,
  100% {
    opacity: 0.15;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes lock-shake {
  20% {
    transform: rotate(-8deg);
  }
  50% {
    transform: rotate(7deg);
  }
  80% {
    transform: rotate(-3deg);
  }
}

/* ==== entrance = 'book': a closed, thread-bound gia phả book lying in warm light ==== */
.gate-book {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  container-type: size;
  background: radial-gradient(ellipse at 50% 55%, rgba(255, 246, 214, 0.9), rgba(241, 223, 176, 0.35) 55%, transparent 75%);
}

.book {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  /* moves right while the cover turns, so the open book stays centered */
  transition: translate 1.3s cubic-bezier(0.45, 0.05, 0.25, 1);
}

/* no press-shrink on a 3D book (global button:active) */
.book:active {
  transform: none;
}

.book:focus-visible {
  outline: none;
}

.book:focus-visible .book-body {
  outline: 3px solid #f3cf6e;
  outline-offset: 8px;
}

.book-body {
  position: relative;
  display: block;
  height: min(76cqh, 100cqw);
  aspect-ratio: 3 / 4;
  /* the cover's text is sized from the book (cqh below) */
  container-type: size;
  perspective: 2200px;
  transition: scale 0.25s ease;
}

.book:hover .book-body {
  scale: 1.02;
}

/* the first page under the cover, with the edges of the other pages below it */
.book-page {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 12%;
  border-radius: 2px 6px 6px 2px;
  background:
    linear-gradient(90deg, rgba(120, 70, 20, 0.18), transparent 10%),
    linear-gradient(180deg, #fbf3dc, #f1e1b8);
  box-shadow:
    2px 2px 0 #efe0b9,
    4px 4px 0 #e2cf9f,
    6px 6px 0 #efe0b9,
    8px 8px 0 #d9c28b,
    10px 10px 0 var(--lac-5a120c, #5a120c),
    14px 18px 26px rgba(40, 10, 4, 0.4);
  color: #8a5a2b;
  font-family: 'Noto Serif', Georgia, serif;
  text-align: center;
}

.book-page-kicker {
  font-size: clamp(0.8rem, 2vw, 1rem);
  letter-spacing: 0.14em;
}

.book-page-mark {
  color: #b8892f;
}

.book-cover {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  transform-style: preserve-3d;
  transition: transform 1.3s cubic-bezier(0.45, 0.05, 0.25, 1);
  will-change: transform;
}

.book-cover-front,
.book-cover-inside {
  position: absolute;
  inset: 0;
  border-radius: 3px 8px 8px 3px;
  backface-visibility: hidden;
}

/* lacquer cover with the thread binding along the spine */
.book-cover-front {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6%;
  padding: 10% 10% 10% 18%;
  background:
    /* stitches over the spine */
    repeating-linear-gradient(180deg, transparent 0 calc(16.66% - 3px), #e2b34d calc(16.66% - 3px) calc(16.66% + 1px), transparent calc(16.66% + 1px) 16.66%) left 0 top 0 / 9% 100% no-repeat,
    /* thread down the binding */
    linear-gradient(#e2b34d, #e2b34d) left 7% top 0 / 2px 100% no-repeat,
    linear-gradient(90deg, rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0.08) 9%, transparent 12%, transparent 92%, rgba(0, 0, 0, 0.22)),
    linear-gradient(160deg, var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f) 55%, var(--lac-66110b, #66110b));
  box-shadow: inset 0 0 0 1px var(--lac-3e0b07, #3e0b07);
}

/* gold frame inside the cover, clear of the binding */
.book-cover-front::before {
  content: '';
  position: absolute;
  inset: 5% 5% 5% 14%;
  border: 2px solid #c9a24a;
  border-radius: 4px;
  box-shadow:
    inset 0 0 0 4px var(--lac-5a120c, #5a120c),
    inset 0 0 0 5px rgba(217, 180, 92, 0.7);
  pointer-events: none;
}

/* the title slip pasted on the cover, written top to bottom */
.book-label {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 48%;
  padding: 0.6em 0.35em;
  border: 2px solid #c9a24a;
  background: linear-gradient(180deg, #fbf3dc, #efdcae);
  box-shadow:
    inset 0 0 0 3px #fbf3dc,
    inset 0 0 0 4px var(--lac-8f1d14, #8f1d14),
    0 3px 8px rgba(0, 0, 0, 0.35);
}

.book-label-han {
  writing-mode: vertical-rl;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(1rem, 9cqh, 3.4rem);
  line-height: 1.05;
  white-space: nowrap;
  color: var(--lac-6a130d, #6a130d);
}

.book-title {
  position: relative;
  font-family: 'Noto Serif', Georgia, serif;
  font-size: clamp(0.7rem, 3.6cqh, 1.2rem);
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.35;
  text-align: center;
  color: #f3cf6e;
  text-shadow: 0 2px 0 #6a3f0c;
}

/* back of the cover (seen once it has turned): plain paper */
.book-cover-inside {
  transform: rotateY(180deg);
  background:
    linear-gradient(270deg, rgba(120, 70, 20, 0.22), transparent 12%),
    linear-gradient(180deg, #f4e6c1, #e9d5a2);
  box-shadow: inset 0 0 0 6px var(--lac-7e160f, #7e160f);
}

.gate-hint {
  padding: 0.35rem 0.9rem;
  border: 1px solid #c9a24a;
  border-radius: 999px;
  background: rgba(58, 12, 7, 0.85);
  color: #f6dfa0;
  font-family: 'Noto Serif', serif;
  font-size: 0.95rem;
  font-weight: 600;
  white-space: nowrap;
  animation: gate-hint 2.4s ease-in-out infinite;
  transition: opacity 0.3s ease;
}

@keyframes gate-hint {
  50% {
    box-shadow: 0 0 0 6px rgba(246, 215, 124, 0.35);
  }
}

/* click: the cover lifts a little, then turns over to the left */
.gate--unlocking .book-cover {
  transform: rotateY(-14deg);
}

.gate--opening .book-cover,
.doors-fade-leave-active .book-cover {
  transform: rotateY(-178deg);
}

.gate--opening .book,
.doors-fade-leave-active .book {
  translate: 50% 0;
}

.gate--unlocking .gate-hint,
.gate--opening .gate-hint,
.doors-fade-leave-active .gate-hint {
  opacity: 0;
}

/* ==== the other first pages share the gate window ==== */
.gate-scroll,
.gate-seal,
.gate-modern {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  container-type: size;
}

.hscroll,
.seal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.hscroll:active,
.seal:active {
  transform: none;
}

.hscroll:focus-visible,
.seal:focus-visible {
  outline: none;
}

.hscroll:focus-visible .hscroll-body,
.seal:focus-visible .seal-body {
  outline: 3px solid #f3cf6e;
  outline-offset: 8px;
  border-radius: 8px;
}

/* ---- Cuộn thư: a rolled scroll hanging from a hook, tied with a silk ribbon ---- */
.gate-scroll {
  /* the scroll unrolls downward from a fixed top */
  place-items: start center;
  padding-top: clamp(70px, 13vh, 120px);
  background: radial-gradient(ellipse at 50% 35%, rgba(255, 246, 214, 0.9), rgba(241, 223, 176, 0.3) 55%, transparent 75%);
}

.hscroll-body {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(620px, 80cqw);
}

/* the cord and the hook it hangs from */
.hscroll-body::before {
  content: '';
  position: absolute;
  bottom: 100%;
  left: 32%;
  width: 36%;
  height: 52px;
  background:
    linear-gradient(to top left, transparent calc(50% - 1.5px), #8a5a2b calc(50% - 1.5px) calc(50% + 1.5px), transparent calc(50% + 1.5px)) left / 50% 100% no-repeat,
    linear-gradient(to top right, transparent calc(50% - 1.5px), #8a5a2b calc(50% - 1.5px) calc(50% + 1.5px), transparent calc(50% + 1.5px)) right / 50% 100% no-repeat;
}

.hscroll-body::after {
  content: '';
  position: absolute;
  bottom: calc(100% + 46px);
  left: 50%;
  width: 14px;
  height: 14px;
  margin-left: -7px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff0b8, #c99332 60%, #7a4f12);
}

/* paper rolled on a lacquered rod with gold end caps */
.hscroll-roll {
  position: relative;
  z-index: 2;
  display: block;
  width: 100%;
  height: 32px;
  border-radius: 16px;
  background: linear-gradient(180deg, #fffaf0 0%, #f1e1b8 38%, #d9c28b 78%, #b8955a 100%);
  box-shadow: 0 6px 12px rgba(40, 10, 4, 0.28);
}

.hscroll-roll::before,
.hscroll-roll::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 26px;
  height: 18px;
  margin-top: -9px;
  border-radius: 4px;
  background:
    radial-gradient(circle at 50% 50%, #f3cf6e 0 4px, transparent 5px),
    linear-gradient(var(--lac-7e160f, #7e160f), var(--lac-3e0b07, #3e0b07));
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.35);
}

.hscroll-roll::before {
  left: -22px;
}

.hscroll-roll::after {
  right: -22px;
}

.hscroll-paper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  width: 94%;
  height: 0;
  overflow: hidden;
  background:
    linear-gradient(90deg, rgba(120, 70, 20, 0.14), transparent 6%, transparent 94%, rgba(120, 70, 20, 0.14)),
    linear-gradient(180deg, #fbf3dc, #f4e6c1);
  border-left: 1px solid #c9a24a;
  border-right: 1px solid #c9a24a;
  transition: height 1.25s cubic-bezier(0.22, 0.8, 0.3, 1);
}

.hscroll-han {
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(2.4rem, 10cqh, 4.6rem);
  line-height: 1;
  white-space: nowrap;
  color: var(--lac-7a1d16, #7a1d16);
}

.hscroll-title {
  font-family: 'Noto Serif', Georgia, serif;
  font-size: clamp(0.85rem, 2.6cqh, 1.15rem);
  font-weight: 700;
  letter-spacing: 0.16em;
  color: #5a3518;
}

/* the silk ribbon around both rolls, with a name tag hanging from its knot */
.hscroll-tie {
  position: absolute;
  z-index: 3;
  top: -6px;
  left: 50%;
  width: 34px;
  height: 76px;
  margin-left: -17px;
  border-radius: 4px;
  background: linear-gradient(90deg, var(--lac-66110b, #66110b), var(--lac-a3241a, #a3241a) 50%, var(--lac-66110b, #66110b));
  box-shadow: 0 3px 6px rgba(40, 10, 4, 0.35);
  transition: opacity 0.35s ease, translate 0.45s ease;
}

.hscroll-tie::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 22px;
  height: 22px;
  margin: -11px 0 0 -11px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #fff0b8, #c99332 60%, #7a4f12);
}

.hscroll-tag {
  position: absolute;
  top: calc(100% + 18px);
  left: 50%;
  translate: -50% 0;
  padding: 0.35rem 0.8rem;
  border: 1px solid #c9a24a;
  background: linear-gradient(180deg, #fffaf0, #f1e1b8);
  box-shadow: 0 4px 10px rgba(40, 10, 4, 0.2);
  color: var(--lac-7a1d16, #7a1d16);
  font-family: 'Noto Serif', Georgia, serif;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  white-space: nowrap;
}

.hscroll-tag::before {
  content: '';
  position: absolute;
  bottom: 100%;
  left: 50%;
  width: 1px;
  height: 18px;
  background: #8a5a2b;
}

/* the hint sits below the tag */
.gate-scroll .gate-hint {
  margin-top: 4.25rem;
  transition: opacity 0.3s ease, margin 1.25s cubic-bezier(0.22, 0.8, 0.3, 1);
}

.gate--unlocking .hscroll-tie,
.gate--opening .hscroll-tie,
.doors-fade-leave-active .hscroll-tie {
  opacity: 0;
  translate: 0 40px;
}

.gate--opening .hscroll-paper,
.doors-fade-leave-active .hscroll-paper {
  height: min(50cqh, 400px);
}

/* ---- Ấn triện: the name carved on a seal, stamped on a sheet of paper ---- */
.gate-seal {
  background: radial-gradient(ellipse at 50% 50%, rgba(255, 250, 235, 0.95), rgba(241, 223, 176, 0.35) 58%, transparent 78%);
}

.seal-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.2rem;
  padding: clamp(1.4rem, 5cqh, 2.4rem) clamp(1.6rem, 6cqh, 3rem) clamp(1.1rem, 4cqh, 1.8rem);
  border: 1px solid #e3cf9e;
  border-radius: 4px;
  background: linear-gradient(180deg, #fffcf3, #f6ead0);
  box-shadow:
    0 18px 40px rgba(60, 30, 8, 0.18),
    0 2px 6px rgba(60, 30, 8, 0.12);
  transition: opacity 0.75s ease, scale 0.75s ease;
}

/* a "negative" seal: cream characters cut out of the colored stone, inside a double border */
.seal-stamp {
  position: relative;
  display: grid;
  place-items: center;
  width: clamp(140px, 36cqh, 240px);
  aspect-ratio: 1;
  border-radius: 9%;
  background:
    radial-gradient(circle at 28% 22%, rgba(255, 255, 255, 0.14), transparent 55%),
    var(--lac-a3241a, #a3241a);
  box-shadow:
    inset 0 0 0 7px var(--lac-a3241a, #a3241a),
    inset 0 0 0 10px #fbf3dc,
    0 1px 0 rgba(0, 0, 0, 0.08);
  rotate: -3deg;
  transition: scale 0.25s ease, filter 0.25s ease;
}

.seal-stamp::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 3px solid var(--lac-a3241a, #a3241a);
  border-radius: 9%;
  opacity: 0;
  pointer-events: none;
}

.seal-chars {
  display: flex;
  flex-wrap: wrap;
  align-content: center;
  justify-content: center;
  height: 2.1em;
  writing-mode: vertical-rl;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(2.5rem, 12.5cqh, 4.8rem);
  line-height: 1.05;
  color: #fbf3dc;
}

.seal-chars--one {
  height: auto;
}

.seal-title {
  font-family: 'Noto Serif', Georgia, serif;
  font-size: clamp(0.85rem, 2.6cqh, 1.1rem);
  font-weight: 700;
  letter-spacing: 0.2em;
  color: #3d2a17;
}

.seal:hover .seal-stamp {
  scale: 1.03;
}

/* pressed down, then lifted off: a ring of ink spreads and the sheet fades */
.gate--unlocking .seal-stamp {
  scale: 0.9;
  filter: brightness(0.88);
}

.gate--opening .seal-stamp::after {
  animation: seal-ripple 0.8s ease-out both;
}

.gate--opening .seal-body,
.doors-fade-leave-active .seal-body {
  opacity: 0;
  scale: 1.06;
}

@keyframes seal-ripple {
  from {
    opacity: 0.85;
    scale: 1;
  }
  to {
    opacity: 0;
    scale: 1.7;
  }
}

/* ---- Hiện đại: a clean cover page, large type and one clear button ---- */
.modern-card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  box-sizing: border-box;
  width: min(1000px, 94cqw);
  height: 88cqh;
  padding: clamp(1.5rem, 7cqw, 5rem);
  border-radius: 22px;
  background:
    radial-gradient(120% 90% at 88% 8%, rgba(255, 255, 255, 0.13), transparent 55%),
    linear-gradient(135deg, var(--lac-7e160f, #7e160f), var(--lac-3e0b07, #3e0b07));
  box-shadow:
    0 30px 60px -22px rgba(40, 10, 4, 0.6),
    inset 0 0 0 1px rgba(243, 207, 110, 0.32);
  color: #fbf3dc;
  text-align: left;
  transition: opacity 0.7s ease, translate 0.7s cubic-bezier(0.45, 0.05, 0.25, 1);
}

/* the Hán title as a large, faint watermark */
.modern-mark {
  position: absolute;
  top: 50%;
  right: 0.15em;
  translate: 0 -50%;
  writing-mode: vertical-rl;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(4.5rem, 18cqh, 11rem);
  line-height: 1;
  white-space: nowrap;
  color: rgba(243, 207, 110, 0.09);
  pointer-events: none;
}

.modern-eyebrow,
.modern-teaser,
.modern-cta {
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}

.modern-eyebrow {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: #e2b34d;
}

.modern-title {
  position: relative;
  max-width: 75%;
  margin: 0.8rem 0 0;
  font-family: 'Noto Serif', Georgia, serif;
  font-size: clamp(1.9rem, 6cqw, 3.8rem);
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.1;
}

.modern-han {
  position: relative;
  margin: 0.55rem 0 0;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: clamp(1.4rem, 3.6cqw, 2.2rem);
  line-height: 1;
  color: #f3cf6e;
}

.modern-rule {
  display: block;
  width: 64px;
  height: 2px;
  margin: 1.5rem 0 1.15rem;
  background: linear-gradient(90deg, #e2b34d, transparent);
}

.modern-teaser {
  position: relative;
  max-width: 34rem;
  margin: 0;
  font-size: clamp(0.92rem, 1.9cqw, 1.05rem);
  line-height: 1.65;
  white-space: pre-line;
  color: rgba(251, 243, 220, 0.78);
}

.modern-cta {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: 2rem;
  padding: 0.85rem 1.6rem;
  border: 0;
  border-radius: 999px;
  background: #fbf3dc;
  color: var(--lac-5a120c, #5a120c);
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  cursor: pointer;
  box-shadow: 0 12px 26px -10px rgba(0, 0, 0, 0.5);
  transition: background 0.2s ease, translate 0.2s ease;
}

.modern-cta:hover {
  background: #ffffff;
  translate: 0 -1px;
}

.modern-cta:focus-visible {
  outline: 3px solid #f3cf6e;
  outline-offset: 3px;
}

.modern-arrow {
  transition: translate 0.2s ease;
}

.modern-cta:hover .modern-arrow,
.gate--unlocking .modern-arrow {
  translate: 4px 0;
}

.gate--opening .modern-card,
.doors-fade-leave-active .modern-card {
  opacity: 0;
  translate: 0 -24px;
}

/* tablets & phones: the câu đối scrolls hang beside the plaque. The door and the Lời ngỏ page move up
   into the gap between them (--couplet-lift is the spacer height set by App.vue). */
@media (max-width: 1099px) {
  .gate:not(.gate--open) {
    margin-top: calc(-1 * var(--couplet-lift, 0px));
  }

  .gate-doors,
  .gate-book,
  .gate-scroll,
  .gate-seal,
  .gate-modern {
    left: 5.25rem;
    right: 5.25rem;
  }

  .gate-welcome {
    width: auto;
    margin: 0 5.25rem 2rem;
  }
}

@media (max-width: 640px) {
  .gate-doors,
  .gate-book,
  .gate-scroll,
  .gate-seal,
  .gate-modern {
    left: 3.65rem;
    right: 3.65rem;
  }

  .modern-card {
    border-radius: 16px;
  }

  .modern-title {
    max-width: 100%;
  }

  .gate-hint {
    padding: 0.3rem 0.75rem;
    font-size: 0.78rem;
  }

  /* phones: App.vue hides the scrolls on the Lời ngỏ page, so it uses the full width */
  .gate-welcome {
    margin: 0 auto 2rem;
  }

  .gate--closed,
  .gate--unlocking,
  .gate--opening {
    height: clamp(360px, 64vh, 560px);
  }

  .door {
    background-size: 30px 30px, auto, auto;
  }

  .visitor {
    width: 42px;
    bottom: 2%;
  }

  /* narrow doors: the knockers would sit under the lock and its label */
  .door-ring {
    display: none;
  }

  .door {
    padding: 7% 7% 8%;
    gap: 5%;
  }

  .door-panel {
    box-shadow:
      inset 0 0 0 3px var(--lac-6a130d, #6a130d),
      inset 0 0 0 4px rgba(217, 180, 92, 0.75),
      0 2px 5px rgba(0, 0, 0, 0.35);
  }

  /* character in the upper part of the panel, clear of the lock in the middle */
  .door-panel--top {
    place-items: start center;
    padding-top: 14%;
  }

  .glyph-han {
    font-size: clamp(2.6rem, 14vw, 3.6rem);
  }

  .glyph-reading {
    font-size: 0.85rem;
  }

  .gate-lock {
    translate: -50% -30%;
    gap: 0.45rem;
  }

  .lock-icon {
    width: 50px;
    height: 62px;
  }

  .lock-glow {
    top: -9px;
    width: 80px;
    height: 80px;
    margin-left: -40px;
  }

  .lock-text {
    padding: 0.3rem 0.75rem;
    font-size: 0.78rem;
  }

  .welcome-text {
    font-size: 0.98rem;
    line-height: 1.7;
    text-align: left;
    text-indent: 1.25em;
  }

  .scroll-rod {
    margin: 0 -6px;
  }
}

/* ==== "Nhà 3D": the entrance of a wooden house (roof, lanterns, plank doors) opening onto the hills,
   and the Lời ngỏ pinned on a wooden notice board under a small roof ==== */
.gate--house {
  --roof: 96px;
}

.gate--house .gate-doors {
  padding-top: var(--roof);
}

/* through the open doors: sky and hills, like the tree */
.gate--house .gate-doors::before {
  inset: var(--roof) 0 0;
  background:
    url('/gia-pha-house-hills.svg') center bottom / 100% 45% no-repeat,
    radial-gradient(ellipse at 50% 30%, rgba(255, 246, 214, 0.95), transparent 55%),
    linear-gradient(180deg, #a9cde6, #dcebf2 55%, #f4ead4);
}

/* the roof: dark shingles, wider than the doors */
.gate--house .gate-beam {
  inset: 0 -3% auto;
  height: calc(var(--roof) + 6px);
  border-radius: 0;
  background:
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.25) 0 2px, transparent 2px 12px),
    linear-gradient(180deg, #6a3d1d, #3a200e);
  clip-path: polygon(50% 0, 100% 80%, 100% 100%, 0 100%, 0 80%);
  box-shadow: none;
}

/* planked gable with a glowing round window */
.gate--house .gate-beam::after {
  content: '';
  position: absolute;
  left: 22%;
  right: 22%;
  bottom: 6px;
  height: calc(var(--roof) - 22px);
  background:
    radial-gradient(circle at 50% 62%, #fff0b8 0 9px, #ffc65c 10px 13px, #5a3518 13px 16px, transparent 16px),
    repeating-linear-gradient(90deg, #b47c46 0 18px, #8f5d31 18px 19px);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}

/* two red lanterns hanging from the eaves */
.gate--house .gate-doors::after {
  content: '';
  position: absolute;
  top: var(--roof);
  left: 7%;
  right: 7%;
  height: 78px;
  z-index: 3;
  pointer-events: none;
  background:
    /* cords */
    linear-gradient(#3a200e, #3a200e) left 21px top 0 / 2px 18px no-repeat,
    linear-gradient(#3a200e, #3a200e) right 21px top 0 / 2px 18px no-repeat,
    /* lanterns */
    radial-gradient(ellipse 21px 26px at 50% 50%, #ffd27a 0, #e2452c 45%, var(--lac-a3241a, #a3241a) 80%, transparent 82%) left 0 top 18px / 44px 56px no-repeat,
    radial-gradient(ellipse 21px 26px at 50% 50%, #ffd27a 0, #e2452c 45%, var(--lac-a3241a, #a3241a) 80%, transparent 82%) right 0 top 18px / 44px 56px no-repeat;
  filter: drop-shadow(0 0 10px rgba(255, 170, 70, 0.55));
  transition: opacity 0.5s ease;
}

.gate--house.gate--opening .gate-doors::after {
  opacity: 0;
}

/* plank doors: vertical boards, two cross battens, a dark wooden frame */
.gate--house .door {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.25), transparent 16%, transparent 84%, rgba(0, 0, 0, 0.3)),
    linear-gradient(transparent 21%, #6e4220 21% 25%, transparent 25% 77%, #6e4220 77% 81%, transparent 81%),
    repeating-linear-gradient(90deg, transparent 0 52px, rgba(50, 25, 8, 0.55) 52px 54px),
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.04) 0 3px, transparent 3px 9px),
    linear-gradient(#b27a43, #94602f 55%, #7d4c25);
  border-color: #4b2b12;
  box-shadow:
    inset 0 0 0 6px #5a3518,
    inset 0 0 0 8px #c08a4f,
    inset 0 0 40px rgba(40, 20, 5, 0.4);
}

/* recessed wooden panels; the characters are carved in gold */
.gate--house .door-panel {
  border-color: #c08a4f;
  background: linear-gradient(#6e4220, #573318);
  box-shadow:
    inset 0 6px 12px rgba(0, 0, 0, 0.45),
    inset 0 0 0 5px #4b2b12,
    inset 0 0 0 7px rgba(192, 138, 79, 0.7),
    0 3px 8px rgba(0, 0, 0, 0.3);
}

.gate--house .lock-text {
  border-color: #c08a4f;
  background: rgba(58, 32, 14, 0.88);
  color: #fbecd0;
}

/* Lời ngỏ page: a wooden notice board under a small roof */
.gate--house .gate-welcome {
  padding-top: 8px;
}

.gate--house .scroll-rod:first-child {
  height: 70px;
  margin: 0 -38px -4px;
  border-radius: 0;
  background:
    repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.25) 0 2px, transparent 2px 11px),
    linear-gradient(180deg, #6a3d1d, #3a200e);
  clip-path: polygon(50% 0, 100% 82%, 100% 100%, 0 100%, 0 82%);
  box-shadow: none;
}

.gate--house .scroll-rod:last-child {
  height: 16px;
  margin: 0 -10px;
  border-radius: 3px;
  background: linear-gradient(#8a552a, #5a3518);
  box-shadow: 0 8px 14px rgba(40, 20, 5, 0.4);
}

.gate--house .scroll-paper {
  border: 12px solid #7a4a24;
  border-image: linear-gradient(160deg, #a06a3a, #5a3518 45%, #7a4a24 55%, #a06a3a) 1;
  background:
    radial-gradient(ellipse 70% 40% at 50% 0%, rgba(255, 232, 170, 0.55), transparent 75%),
    linear-gradient(180deg, #fcf4de, #f0deb3);
  box-shadow:
    inset 0 12px 18px -10px rgba(60, 30, 8, 0.35),
    6px 7px 0 #4b2b12;
}

.gate--house .welcome-title {
  color: #5a3518;
}

.gate--house .welcome-enter {
  border-color: #c08a4f;
  background: linear-gradient(#8a552a, #5a3518);
  color: #fbecd0;
  box-shadow: 0 3px 0 #3a200e, 0 6px 12px rgba(40, 20, 5, 0.35);
}

@media (max-width: 640px) {
  .gate--house {
    --roof: 64px;
  }

  /* narrow doors: the lanterns would hang over the characters */
  .gate--house .gate-doors::after {
    display: none;
  }

  .gate--house .door {
    background-size: auto, auto, 34px 100%, auto, auto;
    background-repeat: no-repeat, no-repeat, repeat, repeat, no-repeat;
  }

  /* full-width board: no overhang past the screen edge */
  .gate--house .scroll-rod:first-child {
    height: 48px;
    margin: 0 0 -4px;
  }

  .gate--house .scroll-rod:last-child {
    margin: 0;
  }

  .gate--house .scroll-paper {
    border-width: 8px;
    box-shadow: inset 0 12px 18px -10px rgba(60, 30, 8, 0.35);
  }
}

@media (prefers-reduced-motion: reduce) {
  .door,
  .door::after,
  .lock-icon,
  .lock-glow,
  .lock-shackle,
  .gate-content,
  .gate-welcome,
  .scroll-paper,
  .book,
  .book-body,
  .book-cover,
  .gate-hint,
  .hscroll-paper,
  .hscroll-tie,
  .seal-body,
  .seal-stamp,
  .seal-stamp::after,
  .modern-card,
  .visitor-body {
    transition: none;
    animation: none;
  }
}
</style>
