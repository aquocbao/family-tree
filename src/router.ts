import { createRouter, createWebHistory } from 'vue-router'
import GamePage from './components/GamePage.vue'
import FamilyPage from './components/FamilyPage.vue'

export type { AppMode } from './families'

// "/" is a small game (nothing about the family trees). Every other URL (a family page, a secret admin
// page, the private homepage with the list of families, the SSA page) is resolved by the server
// (/api/families/resolve), so the secret paths are not in the bundle; unknown URLs go back to "/".
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'game', component: GamePage },
    { path: '/:pathMatch(.*)*', name: 'page', component: FamilyPage },
  ],
})
