import { ref } from 'vue'
import { familyStorageKey } from './families'
import type { ViewStyle } from './themes'

/**
 * "Nhà 3D" or "Kiểu sổ" (the red book). Shared by the gate, the Lời ngỏ and the tree.
 * Each family has a default (its look, set by the SSA); this browser remembers the reader's own choice
 * per family.
 */
const VIEW_STYLE_KEY = 'gia-pha-view-style'
let storageKey = VIEW_STYLE_KEY

export const isHouseView = ref(true)

/** App.vue, when a family page opens: that family's remembered choice, else its default. */
export const initViewStyle = (familySlug: string, defaultStyle: ViewStyle): void => {
  storageKey = familyStorageKey(VIEW_STYLE_KEY, familySlug)
  let stored: string | null = null
  try {
    stored = localStorage.getItem(storageKey)
  } catch {
    // storage blocked: use the default
  }
  isHouseView.value = (stored === 'house' || stored === 'book' ? stored : defaultStyle) === 'house'
}

/** The family's default changed (SSA) and the reader has not picked one: follow it. */
export const applyDefaultViewStyle = (defaultStyle: ViewStyle): void => {
  try {
    if (localStorage.getItem(storageKey)) return
  } catch {
    // storage blocked: follow the default
  }
  isHouseView.value = defaultStyle === 'house'
}

export const setHouseView = (value: boolean): void => {
  isHouseView.value = value
  try {
    localStorage.setItem(storageKey, value ? 'house' : 'book')
  } catch {
    // storage blocked: the choice lasts until the page is reloaded
  }
}
