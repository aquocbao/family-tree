<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MAX_BRANDING_LINE, MAX_SLUG, isValidSlug, slugify } from '../families'
import { ENTRANCES, THEMES, VIEW_STYLES, findTheme, randomLook, themeVariables, type Entrance, type ViewStyle } from '../themes'

// SSA (super super admin): sees every gia phả with its links and passwords, creates new ones (random
// look unless chosen), and changes a gia phả's name, color theme, view style and first page at once (no approval).
// The password is only kept in this page's memory (typed again after a reload).
interface SsaFamilyRow {
  /** fixed ID (data, passwords) */
  slug: string
  /** public đường dẫn (changeable) and earlier ones, which redirect */
  path: string
  oldPaths: string[]
  title: string
  hanTitle: string
  contact: string
  theme: string
  viewStyle: ViewStyle
  entrance: Entrance
  builtIn: boolean
  createdAt?: string
  paths: { view: string; admin: string; superAdmin: string; contributor: string }
  approvePassword: string | null
  downloadPassword: string | null
}

const password = ref('')
const isUnlocked = ref(false)
const isBusy = ref(false)
const loginError = ref('')
const families = ref<SsaFamilyRow[]>([])
const passwordRef = ref<HTMLInputElement | null>(null)

const manage = async <T,>(body: unknown): Promise<T> => {
  const response = await fetch('/api/families/manage', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-SSA-Password': password.value },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) {
    const error = new Error(payload.error ?? `Lỗi máy chủ (${response.status}).`) as Error & { status?: number }
    error.status = response.status
    throw error
  }
  return payload
}

const loadFamilies = async (): Promise<void> => {
  const payload = await manage<{ families: SsaFamilyRow[] }>({ action: 'list' })
  families.value = payload.families
}

const unlock = async (): Promise<void> => {
  if (!password.value) return
  isBusy.value = true
  loginError.value = ''
  try {
    await loadFamilies()
    isUnlocked.value = true
  } catch (error) {
    loginError.value = error instanceof Error ? error.message : 'Không thể đăng nhập.'
    password.value = ''
    await nextTick()
    passwordRef.value?.focus()
  } finally {
    isBusy.value = false
  }
}

const RANDOM = 'random'
const themeName = (id: string) => findTheme(id).name
const viewStyleName = (id: string) => VIEW_STYLES.find((style) => style.id === id)?.name ?? id
const entranceName = (id: string) => ENTRANCES.find((entrance) => entrance.id === id)?.name ?? id

// ---- New gia phả ----
const emptyForm = () => ({ title: '', hanTitle: '', contact: '', slug: '', theme: RANDOM, viewStyle: RANDOM, entrance: RANDOM })
const form = ref(emptyForm())
// The path follows the name until the SSA edits it
const slugEdited = ref(false)
watch(
  () => form.value.title,
  (title) => {
    if (!slugEdited.value) form.value.slug = slugify(title)
  },
)
const slugValid = computed(() => isValidSlug(form.value.slug))

// ---- Is a đường dẫn free? Checked by the server while typing (it also knows the secret paths), and
// again when saving. 'same' = the family's own current đường dẫn (editing, unchanged).
type PathStatus = 'idle' | 'checking' | 'free' | 'taken' | 'invalid' | 'same'
const usePathCheck = (path: () => string, owner: () => string | undefined, current: () => string | undefined) => {
  const status = ref<PathStatus>('idle')
  let timer = 0
  let request = 0
  watch(
    () => [path(), owner(), isUnlocked.value] as const,
    ([value]) => {
      clearTimeout(timer)
      const id = (request += 1)
      if (!value) status.value = 'idle'
      else if (!isValidSlug(value)) status.value = 'invalid'
      else if (value === current()) status.value = 'same'
      else {
        status.value = 'checking'
        timer = window.setTimeout(async () => {
          try {
            const result = await manage<{ free: boolean }>({ action: 'checkPath', family: { path: value, slug: owner() } })
            if (id === request) status.value = result.free ? 'free' : 'taken'
          } catch {
            if (id === request) status.value = 'idle' // checked again when saving
          }
        }, 350)
      }
    },
    { immediate: true },
  )
  return status
}

const createPathStatus = usePathCheck(
  () => (isUnlocked.value ? form.value.slug : ''),
  () => undefined,
  () => undefined,
)

const PATH_HINTS: Partial<Record<PathStatus, { text: (path: string) => string; tone: 'ok' | 'bad' | 'muted' }>> = {
  checking: { text: () => 'Đang kiểm tra…', tone: 'muted' },
  free: { text: (path) => `✓ /${path} chưa có ai dùng.`, tone: 'ok' },
  same: { text: () => 'Đường dẫn hiện tại.', tone: 'muted' },
  taken: { text: (path) => `✗ /${path} đã được dùng (bởi gia phả khác, đường dẫn cũ của gia phả khác, hoặc trang khác).`, tone: 'bad' },
  invalid: { text: () => '✗ Chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự).', tone: 'bad' },
}

const createError = ref('')
const createdSlug = ref('')
const created = computed(() => families.value.find((family) => family.slug === createdSlug.value) ?? null)

const createFamily = async (): Promise<void> => {
  createError.value = ''
  createdSlug.value = ''
  if (!form.value.title.trim()) {
    createError.value = 'Vui lòng nhập tên gia phả.'
    return
  }
  if (!slugValid.value) {
    createError.value = 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự), ví dụ: vo-thi.'
    return
  }
  if (createPathStatus.value === 'taken') {
    createError.value = `Đường dẫn /${form.value.slug} đã được dùng. Vui lòng chọn đường dẫn khác.`
    return
  }
  isBusy.value = true
  try {
    const payload = await manage<{ family: { slug: string } }>({ action: 'create', family: form.value })
    form.value = emptyForm()
    slugEdited.value = false
    await loadFamilies()
    createdSlug.value = payload.family.slug
  } catch (error) {
    createError.value = error instanceof Error ? error.message : 'Không tạo được gia phả.'
    if ((error as { status?: number }).status === 401) isUnlocked.value = false
  } finally {
    isBusy.value = false
  }
}

// ---- Change a gia phả's name and look ----
const editingSlug = ref('')
const editForm = ref({ path: '', title: '', hanTitle: '', contact: '', theme: THEMES[0].id, viewStyle: 'house' as ViewStyle, entrance: 'door' as Entrance })
const editPathValid = computed(() => isValidSlug(editForm.value.path))
const editPathStatus = usePathCheck(
  () => (editingSlug.value ? editForm.value.path : ''),
  () => editingSlug.value || undefined,
  () => families.value.find((family) => family.slug === editingSlug.value)?.path,
)
const editError = ref('')
const savedSlug = ref('')

const startEdit = (family: SsaFamilyRow): void => {
  editingSlug.value = family.slug
  editError.value = ''
  savedSlug.value = ''
  editForm.value = {
    path: family.path,
    title: family.title,
    hanTitle: family.hanTitle,
    contact: family.contact,
    theme: family.theme,
    viewStyle: family.viewStyle,
    entrance: family.entrance,
  }
}

const randomizeEdit = (): void => {
  // a different theme than now, so the button always changes something
  let look = randomLook()
  for (let i = 0; i < 10 && look.theme === editForm.value.theme; i += 1) look = randomLook()
  editForm.value = { ...editForm.value, ...look }
}

const saveEdit = async (): Promise<void> => {
  editError.value = ''
  if (!editForm.value.title.trim()) {
    editError.value = 'Vui lòng nhập tên gia phả.'
    return
  }
  if (!editPathValid.value) {
    editError.value = 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự), ví dụ: vo-thi.'
    return
  }
  if (editPathStatus.value === 'taken') {
    editError.value = `Đường dẫn /${editForm.value.path} đã được dùng. Vui lòng chọn đường dẫn khác.`
    return
  }
  isBusy.value = true
  try {
    await manage({ action: 'update', family: { slug: editingSlug.value, ...editForm.value } })
    await loadFamilies()
    savedSlug.value = editingSlug.value
    editingSlug.value = ''
  } catch (error) {
    editError.value = error instanceof Error ? error.message : 'Không lưu được.'
    if ((error as { status?: number }).status === 401) isUnlocked.value = false
  } finally {
    isBusy.value = false
  }
}

// ---- Links ----
const fullUrl = (path: string): string => `${window.location.origin}${path}`
const copied = ref('')
const copy = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = text
    setTimeout(() => {
      if (copied.value === text) copied.value = ''
    }, 1500)
  } catch {
    // clipboard blocked: the text is shown and can be selected by hand
  }
}

const linkRows = (family: SsaFamilyRow) => [
  { label: 'Trang xem', path: family.paths.view },
  { label: 'Quản trị (admin)', path: family.paths.admin },
  { label: 'Super admin', path: family.paths.superAdmin },
  { label: 'Người đóng góp', path: family.paths.contributor },
]

const formatDate = (iso?: string): string => (iso ? new Date(iso).toLocaleString('vi-VN') : '')

onMounted(() => {
  document.title = 'SSA · Quản lý gia phả'
  passwordRef.value?.focus()
})
</script>

<template>
  <main class="ssa">
    <header class="ssa-head">
      <h1>Quản lý gia phả</h1>
      <p>SSA: tạo gia phả mới và xem đường dẫn, mật khẩu của từng gia phả.</p>
    </header>

    <form v-if="!isUnlocked" class="ssa-card ssa-login" @submit.prevent="unlock">
      <label class="field">
        <span class="field-label">Mật khẩu SSA</span>
        <input
          ref="passwordRef"
          v-model="password"
          type="password"
          autocomplete="current-password"
          :disabled="isBusy"
        />
      </label>
      <button type="submit" class="btn btn--primary" :disabled="isBusy || !password">
        {{ isBusy ? 'Đang kiểm tra...' : 'Vào trang quản lý' }}
      </button>
      <p v-if="loginError" class="form-error" role="alert">{{ loginError }}</p>
    </form>

    <template v-else>
      <section class="ssa-card">
        <h2>Tạo gia phả mới</h2>
        <form class="ssa-form" @submit.prevent="createFamily">
          <label class="field">
            <span class="field-label">Tên gia phả *</span>
            <input v-model="form.title" type="text" :maxlength="MAX_BRANDING_LINE" placeholder="Ví dụ: NGUYỄN THỊ GIA PHẢ" />
          </label>
          <label class="field">
            <span class="field-label">Chữ Hán <small>(không bắt buộc)</small></span>
            <input v-model="form.hanTitle" type="text" :maxlength="MAX_BRANDING_LINE" placeholder="Ví dụ: 阮氏家谱" />
          </label>
          <label class="field">
            <span class="field-label">Người liên hệ <small>(cuối trang, không bắt buộc)</small></span>
            <input v-model="form.contact" type="text" :maxlength="MAX_BRANDING_LINE" placeholder="Ví dụ: ông NGUYỄN VĂN AN" />
          </label>
          <label class="field">
            <span class="field-label">Đường dẫn *</span>
            <span class="slug-input" :class="{ 'slug-input--invalid': createPathStatus === 'taken' || createPathStatus === 'invalid' }">
              <span class="slug-prefix">{{ fullUrl('/') }}</span>
              <input
                v-model="form.slug"
                type="text"
                :maxlength="MAX_SLUG"
                placeholder="nguyen-thi"
                autocapitalize="off"
                spellcheck="false"
                @input="slugEdited = true"
              />
            </span>
            <small v-if="PATH_HINTS[createPathStatus]" class="path-hint" :class="`path-hint--${PATH_HINTS[createPathStatus]!.tone}`" role="status">{{ PATH_HINTS[createPathStatus]!.text(form.slug) }}</small>
            <small class="field-hint">Chữ thường không dấu, số và dấu gạch ngang. SSA có thể đổi sau (đường dẫn cũ tự chuyển sang đường dẫn mới).</small>
          </label>
          <label class="field">
            <span class="field-label">Màu sắc</span>
            <span class="theme-select">
              <span class="swatch" :style="form.theme === RANDOM ? undefined : themeVariables(form.theme)" :class="{ 'swatch--random': form.theme === RANDOM }"></span>
              <select v-model="form.theme">
                <option :value="RANDOM">🎲 Ngẫu nhiên</option>
                <option v-for="theme in THEMES" :key="theme.id" :value="theme.id">{{ theme.name }}</option>
              </select>
            </span>
          </label>
          <label class="field">
            <span class="field-label">Kiểu giao diện</span>
            <select v-model="form.viewStyle">
              <option :value="RANDOM">🎲 Ngẫu nhiên</option>
              <option v-for="style in VIEW_STYLES" :key="style.id" :value="style.id">{{ style.name }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">Trang đầu</span>
            <select v-model="form.entrance">
              <option :value="RANDOM">🎲 Ngẫu nhiên</option>
              <option v-for="entrance in ENTRANCES" :key="entrance.id" :value="entrance.id">{{ entrance.name }}</option>
            </select>
            <small class="field-hint">Người xem thấy gì trước khi vào gia phả: cánh cửa có khóa, hoặc cuốn sách gia phả để lật bìa.</small>
          </label>
          <div class="ssa-actions">
            <button type="submit" class="btn btn--primary" :disabled="isBusy || createPathStatus === 'taken'">
              {{ isBusy ? 'Đang tạo...' : 'Tạo gia phả' }}
            </button>
          </div>
          <p v-if="createError" class="form-error" role="alert">{{ createError }}</p>
        </form>

        <div v-if="created" class="ssa-created" role="status">
          <strong>Đã tạo {{ created.title }}</strong>
          ({{ themeName(created.theme) }} · {{ viewStyleName(created.viewStyle) }} · {{ entranceName(created.entrance) }}).
          Gửi đường dẫn quản trị và mật khẩu cho người quản lý gia phả này (xem bên dưới).
        </div>
      </section>

      <section class="ssa-card">
        <h2>Các gia phả ({{ families.length }})</h2>
        <article
          v-for="family in families"
          :key="family.slug"
          class="ssa-family"
          :class="{ 'ssa-family--new': created?.slug === family.slug }"
        >
          <header class="ssa-family-head">
            <span class="swatch" :style="themeVariables(family.theme)" :title="themeName(family.theme)"></span>
            <span v-if="family.hanTitle" class="ssa-han">{{ family.hanTitle }}</span>
            <span class="ssa-title">{{ family.title }}</span>
            <span class="ssa-tag">
              {{ themeName(family.theme) }} · {{ viewStyleName(family.viewStyle) }} · {{ entranceName(family.entrance) }} ·
              {{ family.builtIn ? 'Có sẵn' : `Tạo lúc ${formatDate(family.createdAt)}` }}
            </span>
            <button v-if="editingSlug !== family.slug" type="button" class="copy-btn edit-btn" @click="startEdit(family)">
              Sửa
            </button>
          </header>
          <p v-if="savedSlug === family.slug" class="ssa-saved" role="status">Đã lưu. Trang của gia phả đã đổi ngay.</p>
          <p v-if="family.oldPaths.length" class="ssa-old-paths">
            Đường dẫn cũ (tự chuyển sang /{{ family.path }}):
            <code v-for="old in family.oldPaths" :key="old">/{{ old }}</code>
          </p>

          <form v-if="editingSlug === family.slug" class="ssa-form ssa-edit" @submit.prevent="saveEdit">
            <label class="field">
              <span class="field-label">Tên gia phả *</span>
              <input v-model="editForm.title" type="text" :maxlength="MAX_BRANDING_LINE" />
            </label>
            <label class="field">
              <span class="field-label">Đường dẫn *</span>
              <span class="slug-input" :class="{ 'slug-input--invalid': editPathStatus === 'taken' || editPathStatus === 'invalid' }">
                <span class="slug-prefix">{{ fullUrl('/') }}</span>
                <input v-model="editForm.path" type="text" :maxlength="MAX_SLUG" autocapitalize="off" spellcheck="false" />
              </span>
              <small v-if="PATH_HINTS[editPathStatus]" class="path-hint" :class="`path-hint--${PATH_HINTS[editPathStatus]!.tone}`" role="status">{{ PATH_HINTS[editPathStatus]!.text(editForm.path) }}</small>
              <small class="field-hint">Đường dẫn cũ vẫn dùng được: tự chuyển sang đường dẫn mới (cả đường dẫn quản trị).</small>
            </label>
            <label class="field">
              <span class="field-label">Chữ Hán</span>
              <input v-model="editForm.hanTitle" type="text" :maxlength="MAX_BRANDING_LINE" />
            </label>
            <label class="field">
              <span class="field-label">Người liên hệ</span>
              <input v-model="editForm.contact" type="text" :maxlength="MAX_BRANDING_LINE" />
            </label>
            <label class="field">
              <span class="field-label">Màu sắc</span>
              <span class="theme-select">
                <span class="swatch" :style="themeVariables(editForm.theme)"></span>
                <select v-model="editForm.theme">
                  <option v-for="theme in THEMES" :key="theme.id" :value="theme.id">{{ theme.name }}</option>
                </select>
              </span>
            </label>
            <label class="field">
              <span class="field-label">Kiểu giao diện</span>
              <select v-model="editForm.viewStyle">
                <option v-for="style in VIEW_STYLES" :key="style.id" :value="style.id">{{ style.name }}</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">Trang đầu</span>
              <select v-model="editForm.entrance">
                <option v-for="entrance in ENTRANCES" :key="entrance.id" :value="entrance.id">{{ entrance.name }}</option>
              </select>
            </label>
            <div class="ssa-actions">
              <button type="button" class="btn btn--ghost" :disabled="isBusy" @click="randomizeEdit">🎲 Ngẫu nhiên</button>
              <button type="button" class="btn btn--ghost" :disabled="isBusy" @click="editingSlug = ''">Hủy</button>
              <button type="submit" class="btn btn--primary" :disabled="isBusy || editPathStatus === 'taken'">{{ isBusy ? 'Đang lưu...' : 'Lưu' }}</button>
            </div>
            <p v-if="editError" class="form-error" role="alert">{{ editError }}</p>
          </form>
          <dl class="ssa-links">
            <template v-for="row in linkRows(family)" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd>
                <code>{{ fullUrl(row.path) }}</code>
                <button type="button" class="copy-btn" @click="copy(fullUrl(row.path))">
                  {{ copied === fullUrl(row.path) ? 'Đã chép' : 'Sao chép' }}
                </button>
              </dd>
            </template>
            <dt>Mật khẩu phê duyệt</dt>
            <dd>
              <template v-if="family.approvePassword">
                <code>{{ family.approvePassword }}</code>
                <button type="button" class="copy-btn" @click="copy(family.approvePassword)">
                  {{ copied === family.approvePassword ? 'Đã chép' : 'Sao chép' }}
                </button>
              </template>
              <em v-else>Đặt bằng Cloudflare secret</em>
            </dd>
            <dt>Mật khẩu tải file</dt>
            <dd>
              <template v-if="family.downloadPassword">
                <code>{{ family.downloadPassword }}</code>
                <button type="button" class="copy-btn" @click="copy(family.downloadPassword)">
                  {{ copied === family.downloadPassword ? 'Đã chép' : 'Sao chép' }}
                </button>
              </template>
              <em v-else>Đặt bằng Cloudflare secret</em>
            </dd>
          </dl>
        </article>
      </section>
    </template>
  </main>
</template>

<style scoped>
.ssa {
  min-height: 100vh;
  padding: 2.5rem 16px 4rem;
  box-sizing: border-box;
  background: linear-gradient(180deg, #fbf3dc 0%, #f1dfb0 100%);
  color: #3d2a17;
  font-family: 'Noto Serif', Georgia, serif;
}

.ssa-head {
  width: min(900px, 100%);
  margin: 0 auto 1.5rem;
}

.ssa-head h1 {
  margin: 0;
  font-size: clamp(1.6rem, 4vw, 2.1rem);
  color: var(--lac-7a1d16, #7a1d16);
}

.ssa-head p {
  margin: 0.4rem 0 0;
  color: #8a5a2b;
}

.ssa-card {
  width: min(900px, 100%);
  margin: 0 auto 1.25rem;
  padding: 1.25rem clamp(1rem, 3vw, 1.75rem);
  box-sizing: border-box;
  border: 1px solid #d9b45c;
  border-radius: 10px;
  background: #fffaf0;
  box-shadow: 0 4px 12px rgba(60, 20, 8, 0.08);
}

.ssa-card h2 {
  margin: 0 0 1rem;
  font-size: 1.2rem;
  color: var(--lac-7a1d16, #7a1d16);
}

.ssa-login {
  display: grid;
  gap: 0.9rem;
  max-width: 420px;
}

.ssa-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.9rem 1.25rem;
}

.field {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
}

.field-label {
  font-weight: 600;
  font-size: 0.95rem;
}

.field-label small,
.field-hint {
  font-weight: 400;
  color: #8a6a4a;
  font-size: 0.82rem;
}

.field input,
.field select {
  width: 100%;
  box-sizing: border-box;
  padding: 0.55rem 0.7rem;
  border: 1px solid #c9a24a;
  border-radius: 6px;
  background: #fff;
  font: inherit;
  color: inherit;
}

.slug-input {
  display: flex;
  align-items: stretch;
  border: 1px solid #c9a24a;
  border-radius: 6px;
  background: #fff;
  overflow: hidden;
}

.slug-input--invalid {
  border-color: #b3261e;
}

.slug-prefix {
  display: flex;
  align-items: center;
  padding: 0 0.5rem;
  background: #f4e6c1;
  color: #8a5a2b;
  font-size: 0.85rem;
  white-space: nowrap;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.slug-input input {
  border: 0;
  border-radius: 0;
  min-width: 0;
}

.ssa-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

/* a small lacquer plaque in the theme's colors (its --lac-* variables are set inline) */
.swatch {
  flex: none;
  display: inline-block;
  width: 1.6rem;
  height: 1.6rem;
  border: 2px solid #c9a24a;
  border-radius: 5px;
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-66110b, #66110b));
  box-shadow: inset 0 0 0 2px var(--lac-5a120c, #5a120c);
}

.swatch--random {
  background: conic-gradient(var(--lac-a3241a, #a3241a), #2a7a5c, #2f4f9b, #6b3f8f, #7a5230, #5a6b2a, var(--lac-a3241a, #a3241a));
}

.theme-select {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.btn--ghost {
  background: #fff;
  color: var(--lac-7a1d16, #7a1d16);
}

.edit-btn {
  margin-left: auto;
}

.ssa-edit {
  margin: 0.25rem 0 1rem;
  padding: 1rem;
  border: 1px dashed #d9b45c;
  border-radius: 8px;
  background: #fffdf6;
}

.path-hint {
  font-size: 0.85rem;
}

.path-hint--ok {
  color: #2f5a1c;
}

.path-hint--bad {
  color: #b3261e;
}

.path-hint--muted {
  color: #8a6a4a;
}

.ssa-old-paths {
  margin: 0 0 0.6rem;
  color: #8a6a4a;
  font-size: 0.85rem;
}

.ssa-old-paths code {
  margin-left: 0.4rem;
}

.ssa-saved {
  margin: 0 0 0.6rem;
  color: #2f5a1c;
  font-size: 0.9rem;
}

.btn {
  padding: 0.6rem 1.3rem;
  border: 2px solid #c9a24a;
  border-radius: 999px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.btn--primary {
  background: linear-gradient(var(--lac-a3241a, #a3241a), var(--lac-7e160f, #7e160f));
  color: #f6dfa0;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.form-error {
  grid-column: 1 / -1;
  margin: 0;
  color: #b3261e;
}

.ssa-created {
  margin-top: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 8px;
  background: #e6f2dc;
  color: #2f5a1c;
}

.ssa-family {
  padding: 1rem 0;
  border-top: 1px solid #ecdcb4;
}

.ssa-family:first-of-type {
  border-top: 0;
  padding-top: 0;
}

.ssa-family--new {
  margin: 0 -0.75rem;
  padding: 1rem 0.75rem;
  border-radius: 8px;
  background: #fdf3d6;
}

.ssa-family-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4rem 0.75rem;
  margin-bottom: 0.6rem;
}

.ssa-han {
  font-family: 'Ma Shan Zheng', 'LXGW WenKai TC', serif;
  font-size: 1.5rem;
  color: var(--lac-7a1d16, #7a1d16);
}

.ssa-title {
  font-weight: 700;
  letter-spacing: 0.06em;
}

.ssa-tag {
  font-size: 0.8rem;
  color: #8a6a4a;
}

.ssa-links {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.4rem 1rem;
  margin: 0;
  font-size: 0.9rem;
}

.ssa-links dt {
  color: #8a5a2b;
}

.ssa-links dd {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  margin: 0;
}

.ssa-links code {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 0.82rem;
}

.copy-btn {
  flex: none;
  padding: 0.15rem 0.6rem;
  border: 1px solid #c9a24a;
  border-radius: 999px;
  background: #fff;
  color: var(--lac-7a1d16, #7a1d16);
  font: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

@media (max-width: 600px) {
  .ssa-links {
    grid-template-columns: minmax(0, 1fr);
  }

  .ssa-links dt {
    margin-top: 0.35rem;
  }
}
</style>
