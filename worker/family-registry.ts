// The list of families and the SSA (super super admin) API. Shared by the Worker (worker/index.ts, KV)
// and the Vite dev server (vite.config.ts, src/data/families.json): they only supply the storage and
// the secrets.
//
//   GET  /api/families                  list of families for the private homepage (X-Home-Password)
//   GET  /api/families/resolve?path=…    which family/mode (or the SSA page) a URL shows, or a redirect
//                                        from an old đường dẫn; 404 if none
//   POST /api/families/manage            SSA only (X-SSA-Password):
//                                        { action: 'list' | 'create' | 'update' | 'checkPath', family? }
//
// A family has a fixed slug (its ID: data, passwords, browser keys) and a public đường dẫn (path) the
// SSA may change; old đường dẫn keep redirecting. Built-in families (src/families.ts + src/admin-paths.ts)
// are always there; the registry record stores the created families and the built-in ones' đường dẫn:
//   { families: CreatedFamily[], builtIn: { [slug]: { path, oldPaths } } }
import { FAMILY_ADMIN_PATHS, FAMILY_KEYS, HOME_KEY, HOME_PATH, SSA_KEY, SSA_PATH } from '../src/admin-paths'
import {
  FAMILIES,
  MAX_BRANDING_LINE,
  brandingDiff,
  cleanBranding,
  familyFromInfo,
  familySecretName,
  isValidBranding,
  isValidSlug,
  resolveBranding,
  toFamilyInfo,
  type FamilyAdminPaths,
  type FamilyConfig,
  type FamilyInfo,
  type ResolvedPage,
} from '../src/families'
import { THEMES, VIEW_STYLES, isEntrance, isThemeId, isViewStyle, randomLook, type Entrance, type ViewStyle } from '../src/themes'

/** Where the registry record is kept (KV key "families" / src/data/families.json) */
export interface RegistryStore {
  get(): Promise<string | null>
  put(value: string): Promise<void>
}

/** One family's database (as worker/family-db.ts stores it); read() gives the seed when nothing is stored. */
export interface FamilyDbStore {
  read(family: FamilyConfig): Promise<Record<string, unknown>>
  write(family: FamilyConfig, data: Record<string, unknown>): Promise<void>
}

/** Secret by name (Cloudflare secret / .env.local); '' when not set */
export type SecretLookup = (name: string) => string

interface CreatedFamily extends FamilyInfo {
  /** Earlier đường dẫn, redirected to the current one */
  oldPaths: string[]
  adminKey: string
  superAdminKey: string
  approvePassword: string
  downloadPassword: string
  createdAt: string
}

interface Route {
  path: string
  oldPaths: string[]
}

interface Registry {
  families: CreatedFamily[]
  builtIn: Record<string, Route>
}

/** One row of the SSA page. A password is null when a Cloudflare secret replaces it. */
export interface SsaFamilyRow extends FamilyInfo {
  builtIn: boolean
  createdAt?: string
  oldPaths: string[]
  paths: FamilyAdminPaths & { view: string }
  approvePassword: string | null
  downloadPassword: string | null
}

const CONTRIBUTOR_SEGMENT = 'dong-gop'

const isString = (value: unknown): value is string => typeof value === 'string'

const pathList = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isValidSlug) : [])

const isCreatedFamily = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    isValidSlug(v.slug) &&
    ['title', 'hanTitle', 'contact', 'adminKey', 'superAdminKey', 'approvePassword', 'downloadPassword', 'createdAt'].every((key) =>
      isString(v[key]),
    )
  )
}

/** A stable pick from a list for an entry without a value (same slug → same choice) */
const stablePick = <T,>(slug: string, items: readonly T[]): T => {
  let hash = 0
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return items[hash % items.length]
}

const readRegistry = async (store: RegistryStore): Promise<Registry> => {
  const text = await store.get()
  if (!text) return { families: [], builtIn: {} }
  const parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as { families?: unknown; builtIn?: unknown }
  // entries written before themes / changeable đường dẫn existed get their missing fields here
  const families = (Array.isArray(parsed.families) ? parsed.families.filter(isCreatedFamily) : []).map((raw) => {
    const family = raw as CreatedFamily & Record<string, unknown>
    return {
      ...family,
      path: isValidSlug(family.path) ? family.path : family.slug,
      oldPaths: pathList(family.oldPaths),
      theme: isThemeId(family.theme) ? family.theme : stablePick(family.slug, THEMES).id,
      viewStyle: isViewStyle(family.viewStyle) ? family.viewStyle : stablePick(family.slug, VIEW_STYLES).id,
      // made before the book existed: keep the doors they had
      entrance: isEntrance(family.entrance) ? family.entrance : ('door' as Entrance),
    }
  })
  const builtIn: Record<string, Route> = {}
  const rawBuiltIn = (parsed.builtIn && typeof parsed.builtIn === 'object' ? parsed.builtIn : {}) as Record<string, { path?: unknown; oldPaths?: unknown }>
  for (const family of FAMILIES) {
    const route = rawBuiltIn[family.slug]
    if (route && isValidSlug(route.path)) builtIn[family.slug] = { path: route.path, oldPaths: pathList(route.oldPaths) }
  }
  return { families, builtIn }
}

const writeRegistry = (store: RegistryStore, registry: Registry): Promise<void> =>
  store.put(JSON.stringify(registry, null, 2))

const infoOf = ({ slug, path, title, hanTitle, contact, theme, viewStyle, entrance }: FamilyInfo): FamilyInfo => ({
  slug,
  path,
  title,
  hanTitle,
  contact,
  theme,
  viewStyle,
  entrance,
})

/** Every family with its current đường dẫn, old ones and management links */
interface FamilyEntry {
  info: FamilyInfo
  oldPaths: string[]
  paths: FamilyAdminPaths
  created?: CreatedFamily
}

const entriesOf = (registry: Registry): FamilyEntry[] => [
  ...FAMILIES.map((family): FamilyEntry => {
    const route = registry.builtIn[family.slug] ?? { path: family.path, oldPaths: [] }
    const base = FAMILY_ADMIN_PATHS[family.slug]
    // a secret path under the family's own đường dẫn (/vo-thi/<key>) follows it; a top-level one (Phạm) stays
    const follow = (secret: string | undefined) =>
      !secret ? '' : secret.startsWith(`/${family.slug}/`) ? `/${route.path}${secret.slice(family.slug.length + 1)}` : secret
    return {
      info: { ...toFamilyInfo(family), path: route.path },
      oldPaths: route.oldPaths,
      paths: { admin: follow(base?.admin), superAdmin: follow(base?.superAdmin), contributor: follow(base?.contributor) },
    }
  }),
  ...registry.families.map((family): FamilyEntry => ({
    info: infoOf(family),
    oldPaths: family.oldPaths,
    paths: {
      admin: `/${family.path}/${family.adminKey}`,
      superAdmin: `/${family.path}/${family.superAdminKey}`,
      contributor: `/${family.path}/${CONTRIBUTOR_SEGMENT}`,
    },
    created: family,
  })),
]

export const listFamilies = async (store: RegistryStore): Promise<FamilyInfo[]> =>
  entriesOf(await readRegistry(store)).map((entry) => entry.info)

/** Any family (built-in or created) by slug */
export const getFamily = async (store: RegistryStore, slug: string): Promise<FamilyConfig | undefined> => {
  const entry = entriesOf(await readRegistry(store)).find((item) => item.info.slug === slug)
  return entry ? familyFromInfo(entry.info) : undefined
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
    const created = (await readRegistry(store)).families.find((item) => item.slug === family.slug)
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

/** The page of a family at one of its current links, or null */
const pageAt = (entry: FamilyEntry, path: string): ResolvedPage | null => {
  const { info, paths } = entry
  if (path === `/${info.path}`) return { kind: 'family', family: info, mode: 'view', paths: {} }
  if (paths.superAdmin && path === paths.superAdmin) return { kind: 'family', family: info, mode: 'super-admin', paths }
  if (paths.admin && path === paths.admin) return { kind: 'family', family: info, mode: 'admin', paths: { admin: paths.admin } }
  if (paths.contributor && path === paths.contributor) {
    return { kind: 'family', family: info, mode: 'contributor', paths: { contributor: paths.contributor } }
  }
  return null
}

export const resolvePath = async (store: RegistryStore, rawPath: string): Promise<ResolvedPage | null> => {
  const path = normalizePath(rawPath)
  if (path === SSA_PATH) return { kind: 'ssa' }
  if (path === HOME_PATH) return { kind: 'home' }

  const entries = entriesOf(await readRegistry(store))
  for (const entry of entries) {
    const page = pageAt(entry, path)
    if (page) return page
  }
  // An old đường dẫn (or a management link under it): the same page at the current đường dẫn
  for (const entry of entries) {
    for (const old of entry.oldPaths) {
      if (path === `/${old}`) return { kind: 'redirect', to: `/${entry.info.path}` }
      if (path.startsWith(`/${old}/`)) {
        const moved = `/${entry.info.path}${path.slice(old.length + 1)}`
        if (pageAt(entry, moved)) return { kind: 'redirect', to: moved }
      }
    }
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
/** The name and look a family shows now: its defaults with its approved settings.branding on top */
const shownBranding = async (db: FamilyDbStore, family: FamilyConfig) => {
  const data = await db.read(family)
  const settings = (data.settings ?? {}) as { branding?: unknown }
  return resolveBranding(family, isValidBranding(settings.branding) ? cleanBranding(settings.branding) : undefined)
}

const ssaRows = async (store: RegistryStore, db: FamilyDbStore, secrets: SecretLookup): Promise<SsaFamilyRow[]> =>
  Promise.all(
    entriesOf(await readRegistry(store)).map(async (entry): Promise<SsaFamilyRow> => {
      const config = familyFromInfo(entry.info)
      const keys = entry.created
        ? { approve: entry.created.approvePassword, download: entry.created.downloadPassword }
        : FAMILY_KEYS[config.slug]
      return {
        ...entry.info,
        ...(await shownBranding(db, config)),
        builtIn: !entry.created,
        createdAt: entry.created?.createdAt,
        oldPaths: entry.oldPaths,
        paths: { view: `/${entry.info.path}`, ...entry.paths },
        approvePassword: secrets(familySecretName('APPROVE_PASSWORD', config)) ? null : (keys?.approve ?? ''),
        downloadPassword: secrets(familySecretName('DOWNLOAD_PASSWORD', config)) ? null : (keys?.download ?? ''),
      }
    }),
  )

/**
 * Whether a đường dẫn (or a new slug) is free. Taken: other pages, the API, the first part of a
 * top-level secret path, and every slug, đường dẫn and old đường dẫn of another family (old ones stay
 * reserved so their redirects keep working). A family may take back its own old ones.
 */
const isPathFree = (registry: Registry, candidate: string, ownerSlug?: string): boolean => {
  const firstSegment = (path: string) => path.split('/').filter(Boolean)[0] ?? ''
  const familySlugs = new Set([...FAMILIES.map((family) => family.slug), ...registry.families.map((family) => family.slug)])
  const fixed = new Set([
    'api',
    'assets',
    'view',
    CONTRIBUTOR_SEGMENT,
    firstSegment(SSA_PATH),
    firstSegment(HOME_PATH),
    ...Object.values(FAMILY_ADMIN_PATHS)
      .flatMap((paths) => [paths.admin, paths.superAdmin, paths.contributor].map(firstSegment))
      .filter((segment) => !familySlugs.has(segment)),
  ])
  if (fixed.has(candidate)) return false
  return entriesOf(registry).every(
    (entry) =>
      entry.info.slug === ownerSlug ||
      ![entry.info.slug, entry.info.path, ...entry.oldPaths].includes(candidate),
  )
}

const cleanLine = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length <= MAX_BRANDING_LINE ? value.trim().replace(/\s+/g, ' ') : null

type Result = { status: number; payload: unknown }

const PATH_RULE = 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang (2–40 ký tự), ví dụ: vo-thi.'
const pathTaken = (path: string): Result => ({
  status: 409,
  payload: { error: `Đường dẫn /${path} đã được dùng. Vui lòng chọn đường dẫn khác.` },
})

type Look = { theme: string; viewStyle: ViewStyle; entrance: Entrance }

/**
 * Name and look from the SSA form; theme / viewStyle / entrance: a known id or "random". Missing: random
 * for a new gia phả, unchanged (`current`) when editing one (e.g. a form from before a field existed).
 */
const readLookInput = (
  raw: Record<string, unknown>,
  current?: Look,
): { ok: true; title: string; hanTitle: string; contact: string; theme: string; viewStyle: ViewStyle; entrance: Entrance } | { ok: false; result: Result } => {
  const title = cleanLine(raw.title)
  const hanTitle = cleanLine(raw.hanTitle ?? '')
  const contact = cleanLine(raw.contact ?? '')
  if (!title) return { ok: false, result: { status: 400, payload: { error: `Vui lòng nhập tên gia phả (tối đa ${MAX_BRANDING_LINE} ký tự).` } } }
  if (hanTitle === null || contact === null) {
    return { ok: false, result: { status: 400, payload: { error: `Chữ Hán và người liên hệ tối đa ${MAX_BRANDING_LINE} ký tự.` } } }
  }
  const random = randomLook()
  const fallback = (key: keyof Look) => (raw[key] === undefined && current ? current[key] : random[key])
  return {
    ok: true,
    title: title.toLocaleUpperCase('vi'),
    hanTitle,
    contact,
    theme: isThemeId(raw.theme) ? raw.theme : fallback('theme'),
    viewStyle: isViewStyle(raw.viewStyle) ? raw.viewStyle : (fallback('viewStyle') as ViewStyle),
    entrance: isEntrance(raw.entrance) ? raw.entrance : (fallback('entrance') as Entrance),
  }
}

const createFamily = async (store: RegistryStore, input: unknown): Promise<Result> => {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : ''
  if (!isValidSlug(slug)) return { status: 400, payload: { error: PATH_RULE } }
  const look = readLookInput(raw)
  if (!look.ok) return look.result

  const registry = await readRegistry(store)
  if (!isPathFree(registry, slug)) return pathTaken(slug)

  const family: CreatedFamily = {
    slug,
    path: slug,
    oldPaths: [],
    title: look.title,
    hanTitle: look.hanTitle,
    contact: look.contact,
    theme: look.theme,
    viewStyle: look.viewStyle,
    entrance: look.entrance,
    adminKey: randomToken(48),
    superAdminKey: randomToken(48),
    approvePassword: randomToken(32),
    downloadPassword: randomToken(32),
    createdAt: new Date().toISOString(),
  }
  await writeRegistry(store, { ...registry, families: [...registry.families, family] })
  return { status: 201, payload: { family: { slug } } }
}

/**
 * SSA changes a family's đường dẫn, name and look, at once (no approval).
 * - Đường dẫn: the old one goes to oldPaths and keeps redirecting (also its management links).
 * - Name / look: a created family gets new defaults; for a built-in one (defaults in code) the
 *   difference goes into settings.branding, approved and pending copy, so the next approval keeps it.
 */
const updateFamily = async (store: RegistryStore, db: FamilyDbStore, input: unknown): Promise<Result> => {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const slug = typeof raw.slug === 'string' ? raw.slug : ''

  const registry = await readRegistry(store)
  const entry = entriesOf(registry).find((item) => item.info.slug === slug)
  if (!entry) return { status: 404, payload: { error: 'Không tìm thấy gia phả.' } }
  const look = readLookInput(raw, await shownBranding(db, familyFromInfo(entry.info)))
  if (!look.ok) return look.result

  // đường dẫn
  const newPath = raw.path === undefined ? entry.info.path : typeof raw.path === 'string' ? raw.path.trim() : ''
  if (!isValidSlug(newPath)) return { status: 400, payload: { error: PATH_RULE } }
  let route: Route = { path: entry.info.path, oldPaths: entry.oldPaths }
  if (newPath !== entry.info.path) {
    if (!isPathFree(registry, newPath, slug)) return pathTaken(newPath)
    route = {
      path: newPath,
      oldPaths: [...new Set([...entry.oldPaths, entry.info.path])].filter((path) => path !== newPath),
    }
  }

  let family: FamilyConfig
  if (entry.created) {
    const next: CreatedFamily = {
      ...entry.created,
      ...route,
      title: look.title,
      hanTitle: look.hanTitle,
      contact: look.contact,
      theme: look.theme,
      viewStyle: look.viewStyle,
      entrance: look.entrance,
    }
    await writeRegistry(store, { ...registry, families: registry.families.map((item) => (item.slug === slug ? next : item)) })
    family = familyFromInfo(infoOf(next))
  } else {
    if (route.path !== entry.info.path) await writeRegistry(store, { ...registry, builtIn: { ...registry.builtIn, [slug]: route } })
    family = familyFromInfo({ ...entry.info, path: route.path })
  }

  const branding = brandingDiff(family, {
    title: look.title,
    hanTitle: look.hanTitle,
    contact: look.contact,
    theme: look.theme,
    viewStyle: look.viewStyle,
    entrance: look.entrance,
  })
  const data = await db.read(family)
  const settings = (data.settings ?? {}) as { branding?: unknown }
  // only rewrite the family's data when its shown name / look really changes
  if (JSON.stringify(cleanBranding(isValidBranding(settings.branding) ? settings.branding : undefined)) !== JSON.stringify(branding)) {
    const withBranding = (value: unknown) => {
      const next = { ...((value && typeof value === 'object' ? value : {}) as Record<string, unknown>) }
      if (branding) next.branding = branding
      else delete next.branding
      return next
    }
    await db.write(family, {
      ...data,
      settings: withBranding(data.settings),
      ...(data.pendingSettings ? { pendingSettings: withBranding(data.pendingSettings) } : {}),
    })
  }
  return { status: 200, payload: { ok: true, path: route.path } }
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
  db: FamilyDbStore,
  secrets: SecretLookup,
): Promise<{ status: number; payload: unknown; headers?: Record<string, string> } | null> => {
  const { method, pathname } = request

  if (pathname === '/api/families') {
    if (method !== 'GET') return { status: 405, payload: { error: 'Method Not Allowed' }, headers: { Allow: 'GET' } }
    // the list of all gia phả is private: only for the homepage, with its password
    if (!(await passwordMatches(request.header('x-home-password'), secrets('HOME_PASSWORD') || HOME_KEY))) {
      await new Promise((resolve) => setTimeout(resolve, 800))
      return { status: 401, payload: { error: 'Sai mật khẩu.' } }
    }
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
    if (body.action === 'list') return { status: 200, payload: { families: await ssaRows(store, db, secrets) } }
    if (body.action === 'create') return createFamily(store, body.family)
    if (body.action === 'update') return updateFamily(store, db, body.family)
    if (body.action === 'checkPath') {
      // live check in the SSA forms: is this đường dẫn free (for this family, when editing)?
      const raw = (body.family && typeof body.family === 'object' ? body.family : {}) as Record<string, unknown>
      const path = typeof raw.path === 'string' ? raw.path.trim() : ''
      const owner = typeof raw.slug === 'string' && raw.slug ? raw.slug : undefined
      if (!isValidSlug(path)) return { status: 200, payload: { free: false, reason: 'invalid' } }
      const free = isPathFree(await readRegistry(store), path, owner)
      return { status: 200, payload: { free, reason: free ? undefined : 'taken' } }
    }
    return { status: 400, payload: { error: 'Hành động không hợp lệ.' } }
  }

  return null
}
