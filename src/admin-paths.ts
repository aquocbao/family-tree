// SERVER-ONLY: only worker/ and vite.config.ts import this file. The browser asks the server which
// page a URL is (/api/families/resolve), so none of these paths or keys are in the browser bundle.
import type { FamilyAdminPaths } from './families'

// SSA (super super admin): creates new gia phả. Its page and the password it must type.
// A Cloudflare secret SSA_PASSWORD, if set, takes priority over SSA_KEY.
export const SSA_PATH = '/6ggMhrbDuAOuWMUvfEC3IMhYKNznyJUnE27mA7y7vh6P629pPznRjAgvZNA3Rvhn1GNZZJkRwkAoWCPlSwMtKdXmRExJ0hZ6gk73vg5pNr68qHffQyOedwdv7tdIRuAu'
export const SSA_KEY = 'hi99hiUKfgDfljPsqYype8eGLLVAP6mB'

// Private homepage: the list of all gia phả (the site root "/" only shows a small game).
// A Cloudflare secret HOME_PASSWORD, if set, takes priority over HOME_KEY.
export const HOME_PATH = '/nuNZ63cjPEMKoeAeCxetFmSj0isrCfbMUdNMi7HH'
export const HOME_KEY = '0hVa5TvlylnZGDs6n31EeI16'

// Secret paths for the management pages (the old /admin and /super-admin no longer work).
export const ADMIN_PATH = '/Nwd4aJiepNwDiD9BmRNrHnbYVqcGqqoyrLOW5r4h51RKMCf5JsTV2Z8gZQMWIkqUggsh0I47iXpeG6ATXUCYoGbWrvtucAKP'
export const SUPER_ADMIN_PATH = '/4aZcqAoC4LbKsWVf7RTFTvtKZeeUy2CBpfmOdNNcRBYlta40VVcjZNbTQeZiEqK86zXf187o2zIxh6sLq9wJl8XEX2C9yMwc'
// Người đóng góp: may only add members and edit/delete members not approved yet.
export const CONTRIBUTOR_PATH = '/dong-gop'

// Key the super admin must type to download the JSON file.
// Only the server code (worker/ and vite.config.ts) imports this, so it is not included in the
// browser bundle. A Cloudflare secret DOWNLOAD_PASSWORD, if set, takes priority over it.
export const DOWNLOAD_KEY = 'oCrYR0rX5yokG8iaJwK80Qcd57gqds7O'

// Password the super admin must type to approve pending changes (publish them to the view page).
// Server-only, like DOWNLOAD_KEY. A Cloudflare secret APPROVE_PASSWORD, if set, takes priority.
export const APPROVE_KEY = 'swwQ1oEixZ4k1XYziF7uuua1IozOAcyE'

// ---- Per family (src/families.ts): each dòng họ has its own management pages and passwords ----
// The first family keeps the paths and keys above, so existing links keep working.
// (Families created on the SSA page get theirs from the server, worker/family-registry.ts.)
export const FAMILY_ADMIN_PATHS: Record<string, FamilyAdminPaths> = {
  'pham-thi': { admin: ADMIN_PATH, superAdmin: SUPER_ADMIN_PATH, contributor: CONTRIBUTOR_PATH },
  'vo-thi': {
    admin: '/vo-thi/CLP7CWB3wGTsFQuTYouEbG2UR6vcxRcR9C9keZiqFIvaDF46',
    superAdmin: '/vo-thi/1ANlqNfUxV6zbEUBCnmdBhEgaoZcOVco3azrPpAPGxiaSdnA',
    contributor: '/vo-thi/dong-gop',
  },
}

// Server-only, like DOWNLOAD_KEY / APPROVE_KEY. Cloudflare secrets override them per family:
// DOWNLOAD_PASSWORD / APPROVE_PASSWORD for the first family, DOWNLOAD_PASSWORD_VO_THI / APPROVE_PASSWORD_VO_THI, …
export const FAMILY_KEYS: Record<string, { download: string; approve: string }> = {
  'pham-thi': { download: DOWNLOAD_KEY, approve: APPROVE_KEY },
  'vo-thi': { download: '0A7DKdDfEetJfaFHWKrmD9JnF2EHljNn', approve: 'cIOHoTdSOoKejTtaPNEetdzWzIDdVuBr' },
}
