<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MAX_BRANDING_LINE, MAX_SLUG, isValidSlug, slugify } from '../families'

// SSA (super super admin): sees every gia phả with its links and passwords, and creates new ones.
// The password is only kept in this page's memory (typed again after a reload).
interface SsaFamilyRow {
  slug: string
  title: string
  hanTitle: string
  contact: string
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

// ---- New gia phả ----
const form = ref({ title: '', hanTitle: '', contact: '', slug: '' })
// The path follows the name until the SSA edits it
const slugEdited = ref(false)
watch(
  () => form.value.title,
  (title) => {
    if (!slugEdited.value) form.value.slug = slugify(title)
  },
)
const slugValid = computed(() => isValidSlug(form.value.slug))
const createError = ref('')
const created = ref<SsaFamilyRow | null>(null)

const createFamily = async (): Promise<void> => {
  createError.value = ''
  created.value = null
  if (!form.value.title.trim()) {
    createError.value = 'Vui lòng nhập tên gia phả.'
    return
  }
  if (!slugValid.value) {
    createError.value = 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự), ví dụ: vo-thi.'
    return
  }
  isBusy.value = true
  try {
    const payload = await manage<{ family: SsaFamilyRow }>({ action: 'create', family: form.value })
    created.value = payload.family
    form.value = { title: '', hanTitle: '', contact: '', slug: '' }
    slugEdited.value = false
    await loadFamilies()
  } catch (error) {
    createError.value = error instanceof Error ? error.message : 'Không tạo được gia phả.'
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
            <span class="slug-input" :class="{ 'slug-input--invalid': form.slug && !slugValid }">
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
            <small class="field-hint">Chữ thường không dấu, số và dấu gạch ngang. Không đổi được sau khi tạo.</small>
          </label>
          <div class="ssa-actions">
            <button type="submit" class="btn btn--primary" :disabled="isBusy">
              {{ isBusy ? 'Đang tạo...' : 'Tạo gia phả' }}
            </button>
          </div>
          <p v-if="createError" class="form-error" role="alert">{{ createError }}</p>
        </form>

        <div v-if="created" class="ssa-created" role="status">
          <strong>Đã tạo {{ created.title }}.</strong>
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
            <span v-if="family.hanTitle" class="ssa-han">{{ family.hanTitle }}</span>
            <span class="ssa-title">{{ family.title }}</span>
            <span class="ssa-tag">{{ family.builtIn ? 'Có sẵn' : `Tạo lúc ${formatDate(family.createdAt)}` }}</span>
          </header>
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
  color: #7a1d16;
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
  color: #7a1d16;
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

.field input {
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
  background: linear-gradient(#a3241a, #7e160f);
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
  color: #7a1d16;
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
  color: #7a1d16;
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
