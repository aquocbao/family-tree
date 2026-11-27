// The dòng họ hosted on this site. Each has its own public URL, its own data (KV key / JSON file),
// its own admin pages and passwords. Plain TS with no Vue imports: also used by the server
// (worker/, vite.config.ts).
//
// Two kinds: built-in families (FAMILIES below, paths/keys in src/admin-paths.ts) and families the SSA
// creates on its page (stored by the server, worker/family-registry.ts). The browser learns which
// family/mode a URL is from /api/families/resolve, so no secret path is in the bundle.
import { DEFAULT_LOI_NGO, type LoiNgo } from './data/loi-ngo'
import { DEFAULT_THEME, isEntrance, isThemeId, isViewStyle, type Entrance, type ViewStyle } from './themes'

/** What the public may know about a family (GET /api/families) */
export interface FamilyInfo {
  /** Fixed ID: names the data, passwords and browser keys (/api/family-db?family=<slug>). Never changes. */
  slug: string
  /** Public đường dẫn: the page is /<path>. Starts equal to slug; the SSA may change it (old ones redirect). */
  path: string
  title: string
  hanTitle: string
  contact: string
  /** Color theme (src/themes.ts) */
  theme: string
  /** Default view style, until the reader picks one */
  viewStyle: ViewStyle
  /** First page: the doors or the book */
  entrance: Entrance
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
  /** The private homepage (list of families, behind a password) */
  | { kind: 'home' }
  /** An old đường dẫn of a family: go to its current one */
  | { kind: 'redirect'; to: string }

export interface FamilyConfig {
  /** Fixed ID in the API and storage: /api/family-db?family=pham-thi */
  slug: string
  /** Public đường dẫn (/<path>); the SSA may change it */
  path: string
  /** Defaults for the name on the title plaque; super admin can change them in Settings (settings.branding) */
  title: string
  hanTitle: string
  /** Footer "liên hệ …" (empty = no contact line) */
  contact: string
  /** Default color theme and view style (the SSA may change them: settings.branding) */
  theme: string
  viewStyle: ViewStyle
  entrance: Entrance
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
    path: 'pham-thi',
    title: 'PHẠM THỊ GIA PHẢ',
    hanTitle: '范氏家谱',
    contact: 'ông PHẠM THÀNH CÔNG',
    theme: DEFAULT_THEME.id,
    viewStyle: 'house',
    entrance: 'door',
    defaultLoiNgo: DEFAULT_LOI_NGO,
  },
  {
    slug: 'vo-thi',
    path: 'vo-thi',
    title: 'VÕ THỊ GIA PHẢ',
    hanTitle: '武氏家谱',
    contact: '',
    theme: 'ngoc-bich',
    viewStyle: 'house',
    entrance: 'door',
    defaultLoiNgo: genericLoiNgo('VÕ'),
  },
]

/** The first family: older data, links and API calls without a family belong to it. */
export const DEFAULT_FAMILY = FAMILIES[0]

/** Built-in family by slug (created families: ask the server) */
export const findFamily = (slug: unknown): FamilyConfig | undefined =>
  typeof slug === 'string' ? FAMILIES.find((family) => family.slug === slug) : undefined

export const toFamilyInfo = ({ slug, path, title, hanTitle, contact, theme, viewStyle, entrance }: FamilyConfig): FamilyInfo => ({
  slug,
  path,
  title,
  hanTitle,
  contact,
  theme,
  viewStyle,
  entrance,
})

/** Full config of any family: a built-in one as defined above, a created one with a general Lời ngỏ. */
export const familyFromInfo = (info: FamilyInfo): FamilyConfig => {
  const builtIn = findFamily(info.slug)
  // (a built-in family keeps its code defaults; only its đường dẫn comes from the server)
  if (builtIn) return { ...builtIn, path: info.path || builtIn.path }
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

// ---- Name and look shown (settings.branding): name editable by the super admin, all of it by the SSA ----
export interface FamilyBranding {
  title?: string
  hanTitle?: string
  contact?: string
  theme?: string
  viewStyle?: ViewStyle
  entrance?: Entrance
}

export const MAX_BRANDING_LINE = 120
const BRANDING_TEXT_KEYS = ['title', 'hanTitle', 'contact'] as const

export const isValidBranding = (value: unknown): value is FamilyBranding => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return (
    BRANDING_TEXT_KEYS.every(
      (key) => v[key] === undefined || (typeof v[key] === 'string' && (v[key] as string).length <= MAX_BRANDING_LINE),
    ) &&
    (v.theme === undefined || isThemeId(v.theme)) &&
    (v.viewStyle === undefined || isViewStyle(v.viewStyle)) &&
    (v.entrance === undefined || isEntrance(v.entrance))
  )
}

/** Empty strings dropped, so "not set" has one form (undefined) for comparisons on the server. */
export const cleanBranding = (value: FamilyBranding | undefined): FamilyBranding | undefined => {
  if (!value) return undefined
  const out: FamilyBranding = {}
  for (const key of BRANDING_TEXT_KEYS) {
    const text = value[key]?.trim()
    if (text) out[key] = text
  }
  if (isThemeId(value.theme)) out.theme = value.theme
  if (isViewStyle(value.viewStyle)) out.viewStyle = value.viewStyle
  if (isEntrance(value.entrance)) out.entrance = value.entrance
  return Object.keys(out).length ? out : undefined
}

/** Only what differs from the family's defaults (what settings.branding stores) */
export const brandingDiff = (family: FamilyConfig, shown: Required<FamilyBranding>): FamilyBranding | undefined => {
  const out: FamilyBranding = {}
  for (const key of BRANDING_TEXT_KEYS) {
    const text = shown[key].trim()
    if (text !== family[key]) out[key] = text
  }
  if (shown.theme !== family.theme) out.theme = shown.theme
  if (shown.viewStyle !== family.viewStyle) out.viewStyle = shown.viewStyle
  if (shown.entrance !== family.entrance) out.entrance = shown.entrance
  return cleanBranding(out)
}

/** What is shown: the saved name and look, or the family's defaults. */
export const resolveBranding = (family: FamilyConfig, branding: FamilyBranding | undefined): Required<FamilyBranding> => ({
  title: branding?.title || family.title,
  hanTitle: branding?.hanTitle || family.hanTitle,
  contact: branding?.contact || family.contact,
  theme: branding?.theme || family.theme,
  viewStyle: branding?.viewStyle || family.viewStyle,
  entrance: branding?.entrance || family.entrance,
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
