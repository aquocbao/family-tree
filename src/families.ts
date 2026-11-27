// The dòng họ hosted on this site. Each has its own public URL, its own data (KV key / JSON file),
// its own admin pages and passwords. Plain TS with no Vue imports: also used by the server
// (worker/, vite.config.ts).
//
// Two kinds: built-in families (FAMILIES below, paths/keys in src/admin-paths.ts) and families the SSA
// creates on its page (stored by the server, worker/family-registry.ts). The browser learns which
// family/mode a URL is from /api/families/resolve, so no secret path is in the bundle.
import { DEFAULT_LOI_NGO, type LoiNgo } from './data/loi-ngo'

/** What the public may know about a family (GET /api/families) */
export interface FamilyInfo {
  slug: string
  title: string
  hanTitle: string
  contact: string
}

export interface FamilyAdminPaths {
  admin: string
  superAdmin: string
  contributor: string
}

export type AppMode = 'view' | 'admin' | 'super-admin' | 'contributor'

/** GET /api/families/resolve?path=…: what a URL shows. `paths` only lists the links this page may show. */
export type ResolvedPage =
  | { kind: 'family'; family: FamilyInfo; mode: AppMode; paths: Partial<FamilyAdminPaths> }
  | { kind: 'ssa' }

export interface FamilyConfig {
  /** In URLs and the API: /pham-thi, /api/family-db?family=pham-thi */
  slug: string
  /** Defaults for the name on the title plaque; super admin can change them in Settings (settings.branding) */
  title: string
  hanTitle: string
  /** Footer "liên hệ …" (empty = no contact line) */
  contact: string
  /** Lời ngỏ used when the data has none, and by "Khôi phục mặc định" */
  defaultLoiNgo: LoiNgo
}

export const genericLoiNgo = (surname: string): LoiNgo => ({
  teaser: '“Chim có tổ, người có tông” · “Cây có cội, nước có nguồn”',
  paragraphs: [
    `“Chim có tổ, người có tông”, “Cây có cội, nước có nguồn”. Gia phả này được lập để ghi lại cội nguồn dòng họ ${surname}, giúp con cháu dù ở nơi đâu cũng có thể tìm về tổ tiên của mình.`,
    `Việc biên soạn chắc chắn không tránh khỏi sai sót và thiếu, kính mong bà con cô bác họ ${surname} góp ý để gia phả ngày càng hoàn chỉnh.`,
  ],
  sign: 'Chào thân ái,',
})

export const FAMILIES: readonly FamilyConfig[] = [
  {
    slug: 'pham-thi',
    title: 'PHẠM THỊ GIA PHẢ',
    hanTitle: '范氏家谱',
    contact: 'ông PHẠM THÀNH CÔNG',
    defaultLoiNgo: DEFAULT_LOI_NGO,
  },
  {
    slug: 'vo-thi',
    title: 'VÕ THỊ GIA PHẢ',
    hanTitle: '武氏家谱',
    contact: '',
    defaultLoiNgo: genericLoiNgo('VÕ'),
  },
]

/** The first family: older data, links and API calls without a family belong to it. */
export const DEFAULT_FAMILY = FAMILIES[0]

/** Built-in family by slug (created families: ask the server) */
export const findFamily = (slug: unknown): FamilyConfig | undefined =>
  typeof slug === 'string' ? FAMILIES.find((family) => family.slug === slug) : undefined

export const toFamilyInfo = ({ slug, title, hanTitle, contact }: FamilyConfig): FamilyInfo => ({ slug, title, hanTitle, contact })

/** Full config of any family: a built-in one as defined above, a created one with a general Lời ngỏ. */
export const familyFromInfo = (info: FamilyInfo): FamilyConfig => {
  const builtIn = findFamily(info.slug)
  if (builtIn) return builtIn
  // "VÕ THỊ GIA PHẢ" → "VÕ"
  const surname = info.title.trim().split(/\s+/)[0] || info.title
  return { ...info, defaultLoiNgo: genericLoiNgo(surname.toLocaleUpperCase('vi')) }
}

// ---- URL slug of a created family ----
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const MAX_SLUG = 40

export const isValidSlug = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 2 && value.length <= MAX_SLUG && SLUG_PATTERN.test(value)

/** "VÕ THỊ GIA PHẢ" → "vo-thi-gia-pha" (suggested in the SSA form) */
export const slugify = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/, '')

/** The first family keeps its original storage names (KV key, JSON file, browser keys); others add "<sep><slug>". */
export const familySuffix = (family: FamilyConfig, separator: string): string =>
  family.slug === DEFAULT_FAMILY.slug ? '' : `${separator}${family.slug}`

/** Browser storage key of one family (the first family keeps the original key). */
export const familyStorageKey = (base: string, slug: string | undefined): string =>
  !slug || slug === DEFAULT_FAMILY.slug ? base : `${base}:${slug}`

/** Cloudflare secrets per family: APPROVE_PASSWORD (first family), APPROVE_PASSWORD_VO_THI, … */
export const familySecretName = (base: string, family: FamilyConfig): string =>
  family.slug === DEFAULT_FAMILY.slug ? base : `${base}_${family.slug.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`

// ---- Name shown on the plaque (settings.branding), editable by the super admin ----
export interface FamilyBranding {
  title?: string
  hanTitle?: string
  contact?: string
}

export const MAX_BRANDING_LINE = 120

export const isValidBranding = (value: unknown): value is FamilyBranding => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return (['title', 'hanTitle', 'contact'] as const).every(
    (key) => v[key] === undefined || (typeof v[key] === 'string' && (v[key] as string).length <= MAX_BRANDING_LINE),
  )
}

/** Empty strings dropped, so "not set" has one form (undefined) for comparisons on the server. */
export const cleanBranding = (value: FamilyBranding | undefined): FamilyBranding | undefined => {
  if (!value) return undefined
  const out: FamilyBranding = {}
  for (const key of ['title', 'hanTitle', 'contact'] as const) {
    const text = value[key]?.trim()
    if (text) out[key] = text
  }
  return Object.keys(out).length ? out : undefined
}

/** What is shown: the saved name, or the family's default. */
export const resolveBranding = (family: FamilyConfig, branding: FamilyBranding | undefined): Required<FamilyBranding> => ({
  title: branding?.title || family.title,
  hanTitle: branding?.hanTitle || family.hanTitle,
  contact: branding?.contact || family.contact,
})

/** Seed data for a family with nothing stored yet. */
export const createSeedDatabase = (family: FamilyConfig) => ({
  members: [] as unknown[],
  settings: {
    showBirthDate: true,
    showDeathDate: true,
    showSpouse: true,
    showViewDetail: true,
    loiNgo: family.defaultLoiNgo,
  },
})
