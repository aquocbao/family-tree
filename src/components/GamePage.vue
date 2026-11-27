<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

// The site root "/": a small memory game (find the pairs), nothing about the family trees. It makes no
// network request, so once loaded it keeps working offline. The gia phả are reached by their own links;
// the list of all of them is on a private homepage.
interface Card {
  id: number
  symbol: string
  flipped: boolean
  matched: boolean
}

const SYMBOLS = ['🍎', '🌸', '🐟', '⭐', '🍀', '🎈', '🐢', '🌙']
const LEVELS = [
  { id: 'easy', name: 'Dễ', pairs: 6 },
  { id: 'normal', name: 'Vừa', pairs: 8 },
] as const
type LevelId = (typeof LEVELS)[number]['id']

const level = ref<LevelId>('easy')
const cards = ref<Card[]>([])
const moves = ref(0)
const seconds = ref(0)
const opened = ref<number[]>([])
const locked = ref(false)
let timer = 0
let flipBack = 0

const pairs = computed(() => LEVELS.find((item) => item.id === level.value)!.pairs)
const matchedPairs = computed(() => cards.value.filter((card) => card.matched).length / 2)
const won = computed(() => cards.value.length > 0 && matchedPairs.value === pairs.value)
const timeLabel = computed(() => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`)

const BEST_KEY = 'lat-the-best'
const best = ref<Record<string, number>>({})
const readBest = (): void => {
  try {
    best.value = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') as Record<string, number>
  } catch {
    best.value = {}
  }
}
const saveBest = (): void => {
  const previous = best.value[level.value]
  if (previous !== undefined && previous <= moves.value) return
  best.value = { ...best.value, [level.value]: moves.value }
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best.value))
  } catch {
    // storage blocked: the record lasts until the page is closed
  }
}

const shuffle = <T,>(items: T[]): T[] => {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const stopTimer = (): void => {
  clearInterval(timer)
  timer = 0
}

const newGame = (): void => {
  stopTimer()
  clearTimeout(flipBack)
  const symbols = shuffle(SYMBOLS).slice(0, pairs.value)
  cards.value = shuffle([...symbols, ...symbols]).map((symbol, id) => ({ id, symbol, flipped: false, matched: false }))
  moves.value = 0
  seconds.value = 0
  opened.value = []
  locked.value = false
}

const setLevel = (next: LevelId): void => {
  level.value = next
  newGame()
}

const flip = (card: Card): void => {
  if (locked.value || card.flipped || card.matched) return
  if (!timer) timer = window.setInterval(() => (seconds.value += 1), 1000)
  card.flipped = true
  opened.value = [...opened.value, card.id]
  if (opened.value.length < 2) return

  moves.value += 1
  const [first, second] = opened.value.map((id) => cards.value[id])
  opened.value = []
  if (first.symbol === second.symbol) {
    first.matched = true
    second.matched = true
    if (won.value) {
      stopTimer()
      saveBest()
    }
    return
  }
  locked.value = true
  flipBack = window.setTimeout(() => {
    first.flipped = false
    second.flipped = false
    locked.value = false
  }, 750)
}

onMounted(() => {
  document.title = 'Lật thẻ'
  readBest()
  newGame()
})

onBeforeUnmount(() => {
  stopTimer()
  clearTimeout(flipBack)
})
</script>

<template>
  <main class="game">
    <div class="game-inner">
      <header class="game-head">
        <h1>Lật thẻ</h1>
        <p>Lật hai thẻ một lượt, tìm tất cả các cặp giống nhau.</p>
      </header>

      <div class="game-bar">
        <div class="game-levels" role="group" aria-label="Mức độ">
          <button
            v-for="item in LEVELS"
            :key="item.id"
            type="button"
            :class="{ active: level === item.id }"
            :aria-pressed="level === item.id"
            @click="setLevel(item.id)"
          >
            {{ item.name }}
          </button>
        </div>
        <dl class="game-stats">
          <div><dt>Lượt</dt><dd>{{ moves }}</dd></div>
          <div><dt>Thời gian</dt><dd>{{ timeLabel }}</dd></div>
          <div><dt>Kỷ lục</dt><dd>{{ best[level] ?? '–' }}</dd></div>
        </dl>
      </div>

      <div class="board" :class="`board--${pairs * 2}`">
        <button
          v-for="card in cards"
          :key="card.id"
          type="button"
          class="card"
          :class="{ 'card--open': card.flipped || card.matched, 'card--matched': card.matched }"
          :aria-label="card.flipped || card.matched ? card.symbol : 'Thẻ úp'"
          :disabled="card.matched"
          @click="flip(card)"
        >
          <span class="card-face card-back" aria-hidden="true">?</span>
          <span class="card-face card-front" aria-hidden="true">{{ card.symbol }}</span>
        </button>
      </div>

      <div v-if="won" class="game-won" role="status">
        <strong>Hoàn thành!</strong> {{ moves }} lượt trong {{ timeLabel }}.
        <button type="button" @click="newGame">Chơi lại</button>
      </div>
      <div v-else class="game-actions">
        <button type="button" @click="newGame">Ván mới</button>
      </div>
    </div>
  </main>
</template>

<style scoped>
/* its own page: covers the site's decorations; light and dark */
.game {
  --bg: #eef3f8;
  --panel: #ffffff;
  --text: #1f2a37;
  --muted: #5b6b7d;
  --accent: #2f6fdf;
  --accent-text: #ffffff;
  --card-back: #2f6fdf;
  --card-front: #ffffff;
  --matched: #dff3e4;
  --border: #d3dde8;

  position: fixed;
  inset: 0;
  z-index: 1000;
  overflow-y: auto;
  padding: 2rem 16px 3rem;
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}

@media (prefers-color-scheme: dark) {
  .game {
    --bg: #111821;
    --panel: #1b2430;
    --text: #e6edf5;
    --muted: #9aa9ba;
    --accent: #5b93f0;
    --accent-text: #0d1520;
    --card-back: #3b6fc9;
    --card-front: #243042;
    --matched: #1f3b2a;
    --border: #2c3a4b;
  }
}

.game-inner {
  width: min(560px, 100%);
  margin: 0 auto;
}

.game-head h1 {
  margin: 0;
  font-size: clamp(1.8rem, 6vw, 2.4rem);
}

.game-head p {
  margin: 0.35rem 0 1.25rem;
  color: var(--muted);
}

.game-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.game-levels {
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--panel);
}

.game-levels button {
  padding: 0.35rem 1rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.game-levels button.active {
  background: var(--accent);
  color: var(--accent-text);
}

.game-stats {
  display: flex;
  gap: 1.25rem;
  margin: 0;
}

.game-stats div {
  text-align: center;
}

.game-stats dt {
  font-size: 0.75rem;
  color: var(--muted);
}

.game-stats dd {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.board {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: clamp(0.4rem, 2vw, 0.75rem);
}

.card {
  position: relative;
  aspect-ratio: 3 / 4;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  perspective: 600px;
}

/* a found pair stays bright (the site's global style dims disabled buttons) */
.card:disabled {
  cursor: default;
  opacity: 1;
  filter: none;
}

.card:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
  border-radius: 12px;
}

.card-face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  backface-visibility: hidden;
  transition: transform 0.35s ease;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.card-back {
  background:
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.12) 0 6px, transparent 6px 12px),
    var(--card-back);
  color: rgba(255, 255, 255, 0.85);
  font-size: clamp(1.4rem, 6vw, 2rem);
  font-weight: 700;
}

.card-front {
  background: var(--card-front);
  border: 1px solid var(--border);
  font-size: clamp(1.8rem, 9vw, 2.8rem);
  transform: rotateY(180deg);
}

.card--open .card-back {
  transform: rotateY(-180deg);
}

.card--open .card-front {
  transform: rotateY(0);
}

.card--matched .card-front {
  background: var(--matched);
}

.game-actions,
.game-won {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 1.25rem;
}

.game-won {
  padding: 0.75rem 1rem;
  border-radius: 12px;
  background: var(--matched);
}

.game-actions button,
.game-won button {
  padding: 0.5rem 1.25rem;
  border: 0;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .card-face {
    transition: none;
  }
}
</style>
