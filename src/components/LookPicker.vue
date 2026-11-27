<script setup lang="ts">
import { computed, useId } from 'vue'
import { ENTRANCES, THEMES, VIEW_STYLES, themeVariables } from '../themes'

// SSA forms: the look of a gia phả, chosen visually: color swatches, first-page tiles (small drawings in
// the chosen color) and the view style. allowRandom adds a "🎲 Ngẫu nhiên" choice (new gia phả).
const props = defineProps<{ allowRandom?: boolean }>()
const theme = defineModel<string>('theme', { required: true })
const viewStyle = defineModel<string>('viewStyle', { required: true })
const entrance = defineModel<string>('entrance', { required: true })

const RANDOM = 'random'
const id = useId()
// The first-page drawings use the chosen color (the default red when it is random)
const previewColors = computed(() => (theme.value === RANDOM ? {} : themeVariables(theme.value)))
const entranceDescription = computed(
  () => ENTRANCES.find((item) => item.id === entrance.value)?.description ?? 'Mỗi lần tạo sẽ chọn ngẫu nhiên một kiểu.',
)
</script>

<template>
  <div class="look">
    <fieldset class="look-group">
      <legend>Màu sắc</legend>
      <div class="look-swatches">
        <label v-if="props.allowRandom" class="look-swatch" :title="'Ngẫu nhiên'">
          <input v-model="theme" type="radio" :name="`${id}-theme`" :value="RANDOM" />
          <span class="look-chip look-chip--random" aria-hidden="true">🎲</span>
          <span class="look-name">Ngẫu nhiên</span>
        </label>
        <label v-for="item in THEMES" :key="item.id" class="look-swatch" :title="item.name">
          <input v-model="theme" type="radio" :name="`${id}-theme`" :value="item.id" />
          <span class="look-chip" :style="themeVariables(item.id)" aria-hidden="true"></span>
          <span class="look-name">{{ item.name.replace(/\s*\(.*\)$/, '') }}</span>
        </label>
      </div>
    </fieldset>

    <fieldset class="look-group">
      <legend>Trang đầu</legend>
      <div class="look-tiles" :style="previewColors">
        <label v-if="props.allowRandom" class="look-tile">
          <input v-model="entrance" type="radio" :name="`${id}-entrance`" :value="RANDOM" />
          <span class="pv pv--random" aria-hidden="true">🎲</span>
          <span class="look-name">Ngẫu nhiên</span>
        </label>
        <label v-for="item in ENTRANCES" :key="item.id" class="look-tile" :title="item.description">
          <input v-model="entrance" type="radio" :name="`${id}-entrance`" :value="item.id" />
          <span class="pv" :class="`pv--${item.id}`" aria-hidden="true">
            <template v-if="item.id === 'door'"><i></i><i></i><b></b></template>
            <template v-else-if="item.id === 'book'"><i></i><b></b></template>
            <template v-else-if="item.id === 'scroll'"><i></i><i></i><b></b></template>
            <template v-else-if="item.id === 'seal'"><b>家</b></template>
            <template v-else><i></i><i></i><b></b></template>
          </span>
          <span class="look-name">{{ item.name }}</span>
        </label>
      </div>
      <small class="look-hint">{{ entranceDescription }}</small>
    </fieldset>

    <fieldset class="look-group">
      <legend>Kiểu giao diện</legend>
      <div class="look-segments">
        <label v-if="props.allowRandom" class="look-segment">
          <input v-model="viewStyle" type="radio" :name="`${id}-view`" :value="RANDOM" />
          <span>🎲 Ngẫu nhiên</span>
        </label>
        <label v-for="item in VIEW_STYLES" :key="item.id" class="look-segment">
          <input v-model="viewStyle" type="radio" :name="`${id}-view`" :value="item.id" />
          <span>{{ item.name }}</span>
        </label>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.look {
  grid-column: 1 / -1;
  display: grid;
  gap: 1.1rem;
}

.look-group {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.look-group legend {
  margin-bottom: 0.5rem;
  padding: 0;
  font-weight: 600;
  font-size: 0.95rem;
}

/* the radio itself stays for the keyboard and screen readers, out of sight */
.look input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}

.look-name {
  font-size: 0.78rem;
  line-height: 1.2;
  text-align: center;
  color: #5a3d22;
}

/* ---- colors ---- */
.look-swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
  gap: 0.5rem;
}

.look-swatch {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.25rem 0.45rem;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.look-swatch:hover {
  background: #fbf3dc;
}

.look-chip {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.28), transparent 45%),
    linear-gradient(145deg, var(--lac-a3241a, #a3241a), var(--lac-66110b, #66110b));
  box-shadow:
    inset 0 0 0 2px rgba(243, 207, 110, 0.85),
    0 2px 5px rgba(60, 30, 8, 0.25);
}

.look-chip--random {
  background: conic-gradient(var(--lac-a3241a, #a3241a), #2a7a5c, #2f4f9b, #6b3f8f, #7a5230, #5a6b2a, var(--lac-a3241a, #a3241a));
  font-size: 1.1rem;
}

.look-swatch:has(input:checked) {
  border-color: #c9a24a;
  background: #fff8e6;
}

.look-swatch:has(input:checked) .look-chip {
  box-shadow:
    inset 0 0 0 2px rgba(243, 207, 110, 0.85),
    0 0 0 3px #fffdf6,
    0 0 0 5px #8a5a2b;
}

/* ---- first page tiles ---- */
.look-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 0.6rem;
}

.look-tile {
  display: grid;
  justify-items: center;
  gap: 0.45rem;
  padding: 0.7rem 0.4rem 0.55rem;
  border: 1px solid #e6d3a3;
  border-radius: 12px;
  background: #fffdf6;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, translate 0.15s ease;
}

.look-tile:hover {
  translate: 0 -1px;
  box-shadow: 0 6px 14px -6px rgba(60, 30, 8, 0.3);
}

.look-tile:has(input:checked) {
  border-color: #8a5a2b;
  box-shadow: 0 0 0 2px #c9a24a;
  background: #fff8e6;
}

.look-swatch:has(input:focus-visible),
.look-tile:has(input:focus-visible),
.look-segment:has(input:focus-visible) {
  outline: 3px solid #e2b34d;
  outline-offset: 2px;
}

.look-hint {
  display: block;
  margin-top: 0.45rem;
  font-size: 0.82rem;
  color: #8a6a4a;
}

/* small drawings of each first page */
.pv {
  position: relative;
  display: block;
  width: 72px;
  height: 52px;
  border-radius: 6px;
  background: linear-gradient(180deg, #f8edd2, #efdcae);
  overflow: hidden;
}

.pv i,
.pv b {
  position: absolute;
  display: block;
  font-style: normal;
}

.pv--random {
  display: grid;
  place-items: center;
  font-size: 1.5rem;
}

/* two lacquered doors and the lock */
.pv--door i {
  top: 6px;
  bottom: 0;
  width: 30px;
  border: 1.5px solid #c9a24a;
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-66110b, #66110b));
}

.pv--door i:first-child {
  left: 6px;
}

.pv--door i:nth-child(2) {
  right: 6px;
}

.pv--door b {
  top: 24px;
  left: 50%;
  width: 9px;
  height: 10px;
  margin-left: -4.5px;
  border-radius: 2px;
  background: #e2b34d;
}

/* a closed book with its title slip */
.pv--book i {
  top: 5px;
  bottom: 5px;
  left: 20px;
  width: 34px;
  border-radius: 1px 4px 4px 1px;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.3) 0 4px, transparent 4px),
    linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-66110b, #66110b));
  box-shadow: 2px 2px 0 #e2cf9f;
}

.pv--book b {
  top: 12px;
  left: 33px;
  width: 9px;
  height: 22px;
  background: #fbf3dc;
  border: 1px solid #c9a24a;
}

/* a rolled scroll and its ribbon */
.pv--scroll i {
  left: 10px;
  right: 10px;
  height: 9px;
  border-radius: 5px;
  background: linear-gradient(180deg, #fffaf0, #d9c28b);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
}

.pv--scroll i:first-child {
  top: 17px;
}

.pv--scroll i:nth-child(2) {
  top: 26px;
}

.pv--scroll b {
  top: 14px;
  left: 50%;
  width: 8px;
  height: 24px;
  margin-left: -4px;
  border-radius: 2px;
  background: var(--lac-a3241a, #a3241a);
}

/* a seal */
.pv--seal b {
  top: 50%;
  left: 50%;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  translate: -50% -50%;
  rotate: -4deg;
  border-radius: 4px;
  background: var(--lac-a3241a, #a3241a);
  box-shadow: inset 0 0 0 2px var(--lac-a3241a, #a3241a), inset 0 0 0 3px #fbf3dc;
  color: #fbf3dc;
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: 1.2rem;
  font-weight: 400;
}

/* a modern cover: two lines of text and a button */
.pv--modern {
  background: linear-gradient(135deg, var(--lac-7e160f, #7e160f), var(--lac-3e0b07, #3e0b07));
}

.pv--modern i {
  left: 9px;
  height: 4px;
  border-radius: 2px;
  background: #fbf3dc;
}

.pv--modern i:first-child {
  top: 13px;
  width: 38px;
}

.pv--modern i:nth-child(2) {
  top: 21px;
  width: 24px;
  background: #e2b34d;
}

.pv--modern b {
  left: 9px;
  top: 32px;
  width: 22px;
  height: 9px;
  border-radius: 5px;
  background: #fbf3dc;
}

/* ---- view style: a segmented control ---- */
.look-segments {
  display: inline-flex;
  flex-wrap: wrap;
  padding: 3px;
  border: 1px solid #e6d3a3;
  border-radius: 999px;
  background: #fffdf6;
}

.look-segment span {
  display: block;
  padding: 0.4rem 1rem;
  border-radius: 999px;
  font-size: 0.9rem;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.look-segment:has(input:checked) span {
  background: var(--lac-7a1d16, #7a1d16);
  color: #fbf3dc;
}
</style>
