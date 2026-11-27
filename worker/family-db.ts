// /api/family-db handlers: replace the Vite dev-server middleware for /api/family-db in production.
// Storage: Workers KV namespace bound as FAMILY_DB_KV. If KV is empty (or not bound), GET falls back
// to the bundled src/data/family-db.json so the site still loads.
// Several dòng họ (src/families.ts): ?family=<slug> picks one. The first family uses the KV key
// "family-db" (as before), the others "family-db:<slug>" and start from an empty seed. Families the SSA
// created are looked up in the registry (worker/family-registry.ts, KV key "families").
import seedDatabase from '../src/data/family-db.json'
import { DEFAULT_LUNAR_EVENTS, isValidLunarEventList } from '../src/utils/lunar-events'
import { DEFAULT_LOI_NGO, isValidLoiNgo } from '../src/data/loi-ngo'
import {
  DEFAULT_FAMILY,
  cleanBranding,
  createSeedDatabase,
  familySuffix,
  isValidBranding,
  type FamilyBranding,
  type FamilyConfig,
} from '../src/families'
import { familyPasswords, getFamily, type FamilyDbStore, type RegistryStore, type SecretLookup } from './family-registry'

interface KVNamespaceLike {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export interface Env {
  FAMILY_DB_KV?: KVNamespaceLike
  /**
   * Optional Worker secrets overriding the stored keys, per family: DOWNLOAD_PASSWORD / APPROVE_PASSWORD
   * (first family), DOWNLOAD_PASSWORD_VO_THI / APPROVE_PASSWORD_VO_THI, …; SSA_PASSWORD for the SSA page.
   */
  [secret: string]: unknown
}

type Context = { request: Request; env: Env }

export const REGISTRY_KV_KEY = 'families'

export const registryStore = (env: Env): RegistryStore => ({
  get: async () => (env.FAMILY_DB_KV ? env.FAMILY_DB_KV.get(REGISTRY_KV_KEY) : null),
  put: async (value) => {
    if (!env.FAMILY_DB_KV) throw new Error('Chưa cấu hình lưu trữ KV (FAMILY_DB_KV).')
    await env.FAMILY_DB_KV.put(REGISTRY_KV_KEY, value)
  },
})

export const secretLookup = (env: Env): SecretLookup => (name) => {
  const value = env[name]
  return typeof value === 'string' ? value : ''
}

/** The family named by ?family= (none = the first family, for older clients); undefined if unknown. */
const familyOf = async (request: Request, env: Env): Promise<FamilyConfig | undefined> => {
  const slug = new URL(request.url).searchParams.get('family')
  return slug === null ? DEFAULT_FAMILY : getFamily(registryStore(env), slug)
}

const kvKey = (family: FamilyConfig): string => `family-db${familySuffix(family, ':')}`

const seedFor = (family: FamilyConfig): Record<string, unknown> =>
  (family.slug === DEFAULT_FAMILY.slug ? seedDatabase : createSeedDatabase(family)) as Record<string, unknown>

const UNKNOWN_FAMILY = 'Không tìm thấy dòng họ.'

const json = (status: number, payload: unknown): Response =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const isOptionalString = (v: unknown) => v === undefined || v === null || typeof v === 'string'
const isOptionalBool = (v: unknown) => v === undefined || typeof v === 'boolean'

const isValidMember = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false
  const m = value as Record<string, unknown>
  return (
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    (m.gender === 'female' || m.gender === 'male' || m.gender === 'other') &&
    (m.position === undefined ||
      (typeof m.position === 'number' && Number.isInteger(m.position) && m.position >= 0)) &&
    isOptionalString(m.birthDate) &&
    isOptionalString(m.deathDate) &&
    isOptionalString(m.deathDateLunar) &&
    isOptionalString(m.memorialPlace) &&
    isOptionalString(m.memorialHostId) &&
    isOptionalString(m.fatherId) &&
    isOptionalString(m.motherId) &&
    isOptionalString(m.spouseId) &&
    isOptionalString(m.formerSpouseId) &&
    (m.spouseIds === undefined ||
      (Array.isArray(m.spouseIds) && m.spouseIds.length <= 20 && m.spouseIds.every((id: unknown) => typeof id === 'string'))) &&
    isOptionalBool(m.spouseOnRight) &&
    isOptionalBool(m.deceased) &&
    isOptionalBool(m.isHidden)
  )
}

const isValidSettings = (value: unknown): boolean => {
  if (value === undefined) return true
  if (!value || typeof value !== 'object') return false
  const s = value as Record<string, unknown>
  const months = s.notificationMonths
  return (
    ['showBirthDate', 'showDeathDate', 'showSpouse', 'showViewDetail', 'showDateInfo', 'showMemorialPlace'].every((k) => isOptionalBool(s[k])) &&
    (months === undefined || (typeof months === 'number' && Number.isInteger(months) && months >= 0 && months <= 12)) &&
    (s.lunarEvents === undefined || isValidLunarEventList(s.lunarEvents)) &&
    (s.loiNgo === undefined || isValidLoiNgo(s.loiNgo)) &&
    (s.branding === undefined || isValidBranding(s.branding))
  )
}

const validate = (payload: Record<string, unknown>): string | null => {
  if (!Array.isArray(payload.members)) return 'members phải là mảng.'
  if (!payload.members.every(isValidMember)) return 'có thành viên sai định dạng.'
  if (!isValidSettings(payload.settings)) return 'các trường settings phải là boolean.'
  if (payload.pendingMembers !== undefined && !Array.isArray(payload.pendingMembers))
    return 'pendingMembers phải là mảng nếu có.'
  if (Array.isArray(payload.pendingMembers) && !payload.pendingMembers.every(isValidMember))
    return 'pendingMembers có thành viên sai định dạng.'
  if (!isValidSettings(payload.pendingSettings)) return 'các trường pendingSettings phải là boolean.'
  if (payload.pendingUpdatedAt !== undefined && typeof payload.pendingUpdatedAt !== 'string')
    return 'pendingUpdatedAt phải là chuỗi nếu có.'
  return null
}

const pick = (p: Record<string, unknown>) => ({
  members: p.members,
  settings: p.settings,
  pendingMembers: p.pendingMembers,
  pendingSettings: p.pendingSettings,
  pendingUpdatedAt: p.pendingUpdatedAt,
})

/** One family's stored database, for the SSA (worker/family-registry.ts) */
export const familyDbStore = (env: Env): FamilyDbStore => ({
  read: async (family) => {
    const stored = env.FAMILY_DB_KV ? await env.FAMILY_DB_KV.get(kvKey(family)) : null
    return (stored ? JSON.parse(stored) : seedFor(family)) as Record<string, unknown>
  },
  write: async (family, data) => {
    if (!env.FAMILY_DB_KV) throw new Error('Chưa cấu hình lưu trữ KV (FAMILY_DB_KV).')
    await env.FAMILY_DB_KV.put(kvKey(family), JSON.stringify(pick(data)))
  },
})

export const onRequestGet = async ({ request, env }: Context): Promise<Response> => {
  const family = await familyOf(request, env)
  if (!family) return json(404, { error: UNKNOWN_FAMILY })
  try {
    const stored = env.FAMILY_DB_KV ? await env.FAMILY_DB_KV.get(kvKey(family)) : null
    const payload = (stored ? JSON.parse(stored) : seedFor(family)) as Record<string, unknown>
    const error = validate(payload)
    if (error) return json(500, { error: `Dữ liệu family-db không hợp lệ: ${error}` })
    return json(200, pick(payload))
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : ''
    return json(500, { error: `Không thể đọc dữ liệu family-db.${detail}` })
  }
}

export const onRequestPut = async ({ request, env }: Context): Promise<Response> => {
  const family = await familyOf(request, env)
  if (!family) return json(404, { error: UNKNOWN_FAMILY })
  if (!env.FAMILY_DB_KV) {
    return json(501, {
      error: 'Chưa cấu hình lưu trữ: hãy tạo KV namespace và khai báo binding FAMILY_DB_KV trong wrangler.toml.',
    })
  }

  let payload: Record<string, unknown>
  try {
    payload = (await request.json()) as Record<string, unknown>
  } catch {
    return json(400, { error: 'Payload không hợp lệ: JSON bị lỗi định dạng.' })
  }

  const error = validate(payload)
  if (error) return json(400, { error: `Payload không hợp lệ: ${error}` })

  // Changing the approved data (members/settings) = approving. That needs the approval password;
  // ordinary edits only touch the pending copy and stay open to admins.
  try {
    const stored = await env.FAMILY_DB_KV.get(kvKey(family))
    const current = (stored ? JSON.parse(stored) : seedFor(family)) as Record<string, unknown>
    // Discarding the pending copy (Từ chối) is a super admin action too.
    if (changesApprovedData(current, payload) || discardsPending(current, payload)) {
      const given = request.headers.get('X-Approve-Password') ?? ''
      const expected = (await familyPasswords(registryStore(env), secretLookup(env), family)).approve
      if (!given || !expected || !(await passwordMatches(given, expected))) {
        await new Promise((resolve) => setTimeout(resolve, 800))
        return json(401, { error: 'Sai mật khẩu phê duyệt.' })
      }
    }
  } catch (err) {
    const detail = err instanceof Error ? ` ${err.message}` : ''
    return json(500, { error: `Không thể đọc dữ liệu hiện tại.${detail}` })
  }

  try {
    await env.FAMILY_DB_KV.put(kvKey(family), JSON.stringify(pick(payload)))
    return json(200, { ok: true })
  } catch (err) {
    const detail = err instanceof Error ? ` ${err.message}` : ''
    return json(500, { error: `Không thể ghi dữ liệu family-db.${detail}` })
  }
}

// Canonical JSON: sorted keys, null/undefined dropped, so harmless differences don't count as changes.
const canonical = (value: unknown): string => {
  const normalize = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(normalize)
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        const item = (v as Record<string, unknown>)[key]
        if (item !== undefined && item !== null) out[key] = normalize(item)
      }
      return out
    }
    return v
  }
  return JSON.stringify(normalize(value) ?? null)
}

// Settings with defaults filled in, so "missing" and "default value" compare as equal.
const withDefaultSettings = (value: unknown): Record<string, unknown> => {
  const s = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const legacy = s.showDateInfo
  return {
    showBirthDate: s.showBirthDate ?? legacy ?? true,
    showDeathDate: s.showDeathDate ?? legacy ?? true,
    showSpouse: s.showSpouse ?? true,
    showViewDetail: s.showViewDetail ?? true,
    showMemorialPlace: s.showMemorialPlace ?? true,
    notificationMonths: s.notificationMonths ?? 3,
    lunarEvents: s.lunarEvents ?? DEFAULT_LUNAR_EVENTS,
    loiNgo: s.loiNgo ?? DEFAULT_LOI_NGO,
    branding: cleanBranding(s.branding as FamilyBranding | undefined),
  }
}

const changesApprovedData = (current: Record<string, unknown>, next: Record<string, unknown>): boolean =>
  canonical(current.members) !== canonical(next.members) ||
  canonical(withDefaultSettings(current.settings)) !== canonical(withDefaultSettings(next.settings))

const hasPending = (db: Record<string, unknown>): boolean =>
  Array.isArray(db.pendingMembers) && db.pendingMembers.length > 0

const discardsPending = (current: Record<string, unknown>, next: Record<string, unknown>): boolean =>
  hasPending(current) && !hasPending(next) && !changesApprovedData(current, next)

// ---- Authenticated download of the whole database ----
const sha256 = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

// Compare via fixed-length hashes so the check does not leak timing information.
const passwordMatches = async (given: string, expected: string): Promise<boolean> => {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

export const onRequestExport = async ({ request, env }: Context): Promise<Response> => {
  const family = await familyOf(request, env)
  if (!family) return json(404, { error: UNKNOWN_FAMILY })
  const expected = (await familyPasswords(registryStore(env), secretLookup(env), family)).download
  const given = request.headers.get('X-Download-Password') ?? ''
  if (!given || !expected || !(await passwordMatches(given, expected))) {
    // Small delay slows down password guessing.
    await new Promise((resolve) => setTimeout(resolve, 800))
    return json(401, { error: 'Sai mật khẩu.' })
  }

  const response = await onRequestGet({ request, env })
  if (!response.ok) {
    return response
  }

  const headers = new Headers(response.headers)
  headers.set('Content-Disposition', `attachment; filename="family-db${familySuffix(family, '-')}.json"`)
  return new Response(response.body, { status: 200, headers })
}
