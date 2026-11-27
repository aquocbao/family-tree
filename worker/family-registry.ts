// The list of families and the SSA (super super admin) API. Shared by the Worker (worker/index.ts, KV)
// and the Vite dev server (vite.config.ts, src/data/families.json): they only supply the storage and
// the secrets.
//
//   GET  /api/families                  public list (slug + names)
//   GET  /api/families/resolve?path=…    which family/mode (or the SSA page) a URL shows; 404 if none
//   POST /api/families/manage            SSA only (X-SSA-Password): { action: 'list' } | { action: 'create', family }
//
// Built-in families (src/families.ts + src/admin-paths.ts) are always there; created ones are stored
// as one JSON record { families: CreatedFamily[] }.
import { FAMILY_ADMIN_PATHS, FAMILY_KEYS, SSA_KEY, SSA_PATH } from '../src/admin-paths'
import {
  FAMILIES,
  MAX_BRANDING_LINE,
  familyFromInfo,
  familySecretName,
  findFamily,
  isValidSlug,
  toFamilyInfo,
  type FamilyAdminPaths,
  type FamilyConfig,
  type FamilyInfo,
  type ResolvedPage,
} from '../src/families'

/** Where the created families are kept (KV key "families" / src/data/families.json) */
export interface RegistryStore {
  get(): Promise<string | null>
  put(value: string): Promise<void>
}

/** Secret by name (Cloudflare secret / .env.local); '' when not set */
export type SecretLookup = (name: string) => string

interface CreatedFamily extends FamilyInfo {
  adminKey: string
  superAdminKey: string
  approvePassword: string
  downloadPassword: string
  createdAt: string
}

/** One row of the SSA page. A password is null when a Cloudflare secret replaces it. */
export interface SsaFamilyRow extends FamilyInfo {
  builtIn: boolean
  createdAt?: string
  paths: FamilyAdminPaths & { view: string }
  approvePassword: string | null
  downloadPassword: string | null
}

const CONTRIBUTOR_SEGMENT = 'dong-gop'

const isString = (value: unknown): value is string => typeof value === 'string'

const isCreatedFamily = (value: unknown): value is CreatedFamily => {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    isValidSlug(v.slug) &&
    ['title', 'hanTitle', 'contact', 'adminKey', 'superAdminKey', 'approvePassword', 'downloadPassword', 'createdAt'].every((key) =>
      isString(v[key]),
    )
  )
}

const readCreated = async (store: RegistryStore): Promise<CreatedFamily[]> => {
  const text = await store.get()
  if (!text) return []
  const parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as { families?: unknown }
  return Array.isArray(parsed.families) ? parsed.families.filter(isCreatedFamily) : []
}

const createdPaths = (family: CreatedFamily): FamilyAdminPaths => ({
  admin: `/${family.slug}/${family.adminKey}`,
  superAdmin: `/${family.slug}/${family.superAdminKey}`,
  contributor: `/${family.slug}/${CONTRIBUTOR_SEGMENT}`,
})

const infoOf = ({ slug, title, hanTitle, contact }: FamilyInfo): FamilyInfo => ({ slug, title, hanTitle, contact })

export const listFamilies = async (store: RegistryStore): Promise<FamilyInfo[]> => [
  ...FAMILIES.map(toFamilyInfo),
  ...(await readCreated(store)).map(infoOf),
]

/** Any family (built-in or created) by slug */
export const getFamily = async (store: RegistryStore, slug: string): Promise<FamilyConfig | undefined> => {
  const builtIn = findFamily(slug)
  if (builtIn) return builtIn
  const created = (await readCreated(store)).find((family) => family.slug === slug)
  return created ? familyFromInfo(infoOf(created)) : undefined
}

/** Approve / download passwords of a family; a Cloudflare secret (APPROVE_PASSWORD_<SLUG>, …) wins. */
export const familyPasswords = async (
  store: RegistryStore,
  secrets: SecretLookup,
  family: FamilyConfig,
): Promise<{ approve: string; download: string }> => {
  const fromSecret = {
    approve: secrets(familySecretName('APPROVE_PASSWORD', family)),
    download: secrets(familySecretName('DOWNLOAD_PASSWORD', family)),
  }
  const stored = FAMILY_KEYS[family.slug] ?? (await (async () => {
    const created = (await readCreated(store)).find((item) => item.slug === family.slug)
    return created ? { approve: created.approvePassword, download: created.downloadPassword } : undefined
  })())
  return {
    approve: fromSecret.approve || stored?.approve || '',
    download: fromSecret.download || stored?.download || '',
  }
}

// ---- Which page a URL is ----
const normalizePath = (path: string): string => {
  const trimmed = path.replace(/\/+$/, '')
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

export const resolvePath = async (store: RegistryStore, rawPath: string): Promise<ResolvedPage | null> => {
  const path = normalizePath(rawPath)
  if (path === SSA_PATH) return { kind: 'ssa' }

  for (const family of FAMILIES) {
    const info = toFamilyInfo(family)
    if (path === `/${family.slug}`) return { kind: 'family', family: info, mode: 'view', paths: {} }
    const paths = FAMILY_ADMIN_PATHS[family.slug]
    if (!paths) continue
    if (path === paths.superAdmin) return { kind: 'family', family: info, mode: 'super-admin', paths }
    if (path === paths.admin) return { kind: 'family', family: info, mode: 'admin', paths: { admin: paths.admin } }
    if (path === paths.contributor) {
      return { kind: 'family', family: info, mode: 'contributor', paths: { contributor: paths.contributor } }
    }
  }

  const [slug, key, ...rest] = path.split('/').filter(Boolean)
  if (!slug || rest.length) return null
  const family = (await readCreated(store)).find((item) => item.slug === slug)
  if (!family) return null
  const info = infoOf(family)
  const paths = createdPaths(family)
  if (key === undefined) return { kind: 'family', family: info, mode: 'view', paths: {} }
  if (key === family.superAdminKey) return { kind: 'family', family: info, mode: 'super-admin', paths }
  if (key === family.adminKey) return { kind: 'family', family: info, mode: 'admin', paths: { admin: paths.admin } }
  if (key === CONTRIBUTOR_SEGMENT) {
    return { kind: 'family', family: info, mode: 'contributor', paths: { contributor: paths.contributor } }
  }
  return null
}

// ---- Passwords and random keys ----
const sha256 = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** Compares fixed-length hashes so the check does not leak timing information. */
export const passwordMatches = async (given: string, expected: string): Promise<boolean> => {
  if (!given || !expected) return false
  const [a, b] = await Promise.all([sha256(given), sha256(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i]
  return diff === 0
}

const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const randomToken = (length: number): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (byte) => TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length]).join('')
}

// ---- SSA ----
const ssaRows = async (store: RegistryStore, secrets: SecretLookup): Promise<SsaFamilyRow[]> => {
  const builtIn = FAMILIES.map((family): SsaFamilyRow => {
    const paths = FAMILY_ADMIN_PATHS[family.slug]
    const keys = FAMILY_KEYS[family.slug]
    return {
      ...toFamilyInfo(family),
      builtIn: true,
      paths: { view: `/${family.slug}`, admin: paths?.admin ?? '', superAdmin: paths?.superAdmin ?? '', contributor: paths?.contributor ?? '' },
      approvePassword: secrets(familySecretName('APPROVE_PASSWORD', family)) ? null : (keys?.approve ?? ''),
      downloadPassword: secrets(familySecretName('DOWNLOAD_PASSWORD', family)) ? null : (keys?.download ?? ''),
    }
  })
  const created = (await readCreated(store)).map((family): SsaFamilyRow => {
    const config = familyFromInfo(infoOf(family))
    return {
      ...infoOf(family),
      builtIn: false,
      createdAt: family.createdAt,
      paths: { view: `/${family.slug}`, ...createdPaths(family) },
      approvePassword: secrets(familySecretName('APPROVE_PASSWORD', config)) ? null : family.approvePassword,
      downloadPassword: secrets(familySecretName('DOWNLOAD_PASSWORD', config)) ? null : family.downloadPassword,
    }
  })
  return [...builtIn, ...created]
}

/** URL slugs a new family may not take: other pages, the API, and the first part of every secret path. */
const reservedSlugs = (): Set<string> => {
  const firstSegment = (path: string) => path.split('/').filter(Boolean)[0] ?? ''
  return new Set([
    'api',
    'assets',
    'view',
    CONTRIBUTOR_SEGMENT,
    firstSegment(SSA_PATH),
    ...FAMILIES.map((family) => family.slug),
    ...Object.values(FAMILY_ADMIN_PATHS).flatMap((paths) => [paths.admin, paths.superAdmin, paths.contributor].map(firstSegment)),
  ])
}

const cleanLine = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length <= MAX_BRANDING_LINE ? value.trim().replace(/\s+/g, ' ') : null

const createFamily = async (
  store: RegistryStore,
  input: unknown,
): Promise<{ status: number; payload: unknown }> => {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : ''
  const title = cleanLine(raw.title)
  const hanTitle = cleanLine(raw.hanTitle ?? '')
  const contact = cleanLine(raw.contact ?? '')

  if (!isValidSlug(slug)) {
    return { status: 400, payload: { error: 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự), ví dụ: vo-thi.' } }
  }
  if (!title) return { status: 400, payload: { error: `Vui lòng nhập tên gia phả (tối đa ${MAX_BRANDING_LINE} ký tự).` } }
  if (hanTitle === null || contact === null) {
    return { status: 400, payload: { error: `Chữ Hán và người liên hệ tối đa ${MAX_BRANDING_LINE} ký tự.` } }
  }

  const created = await readCreated(store)
  if (reservedSlugs().has(slug) || created.some((family) => family.slug === slug)) {
    return { status: 409, payload: { error: `Đường dẫn /${slug} đã được dùng. Vui lòng chọn đường dẫn khác.` } }
  }

  const family: CreatedFamily = {
    slug,
    title: title.toLocaleUpperCase('vi'),
    hanTitle,
    contact,
    adminKey: randomToken(48),
    superAdminKey: randomToken(48),
    approvePassword: randomToken(32),
    downloadPassword: randomToken(32),
    createdAt: new Date().toISOString(),
  }
  await store.put(JSON.stringify({ families: [...created, family] }, null, 2))
  return { status: 201, payload: { family: { ...infoOf(family), builtIn: false, createdAt: family.createdAt, paths: { view: `/${slug}`, ...createdPaths(family) }, approvePassword: family.approvePassword, downloadPassword: family.downloadPassword } satisfies SsaFamilyRow } }
}

export interface FamiliesRequest {
  method: string
  pathname: string
  searchParams: URLSearchParams
  header(name: string): string
  text(): Promise<string>
}

/** Handles /api/families*; null when the path is not one of them. */
export const handleFamiliesApi = async (
  request: FamiliesRequest,
  store: RegistryStore,
  secrets: SecretLookup,
): Promise<{ status: number; payload: unknown; headers?: Record<string, string> } | null> => {
  const { method, pathname } = request

  if (pathname === '/api/families') {
    if (method !== 'GET') return { status: 405, payload: { error: 'Method Not Allowed' }, headers: { Allow: 'GET' } }
    return { status: 200, payload: { families: await listFamilies(store) } }
  }

  if (pathname === '/api/families/resolve') {
    if (method !== 'GET') return { status: 405, payload: { error: 'Method Not Allowed' }, headers: { Allow: 'GET' } }
    const page = await resolvePath(store, request.searchParams.get('path') ?? '/')
    return page ? { status: 200, payload: page } : { status: 404, payload: { error: 'Không tìm thấy trang.' } }
  }

  if (pathname === '/api/families/manage') {
    if (method !== 'POST') return { status: 405, payload: { error: 'Method Not Allowed' }, headers: { Allow: 'POST' } }
    if (!(await passwordMatches(request.header('x-ssa-password'), secrets('SSA_PASSWORD') || SSA_KEY))) {
      // Small delay slows down password guessing.
      await new Promise((resolve) => setTimeout(resolve, 800))
      return { status: 401, payload: { error: 'Sai mật khẩu SSA.' } }
    }
    let body: { action?: unknown; family?: unknown }
    try {
      body = JSON.parse((await request.text()) || '{}') as typeof body
    } catch {
      return { status: 400, payload: { error: 'Payload không hợp lệ: JSON bị lỗi định dạng.' } }
    }
    if (body.action === 'list') return { status: 200, payload: { families: await ssaRows(store, secrets) } }
    if (body.action === 'create') return createFamily(store, body.family)
    return { status: 400, payload: { error: 'Hành động không hợp lệ.' } }
  }

  return null
}
