import { createRouter, createWebHistory } from 'vue-router'
import FamilyPicker from './components/FamilyPicker.vue'
import FamilyPage from './components/FamilyPage.vue'

export type { AppMode } from './families'

// "/" lists the families. Every other URL (a family page, a secret admin page, the SSA page) is
// resolved by the server (/api/families/resolve), so the secret paths are not in the bundle;
// unknown URLs go back to "/".
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'families', component: FamilyPicker },
    { path: '/:pathMatch(.*)*', name: 'page', component: FamilyPage },
  ],
})
