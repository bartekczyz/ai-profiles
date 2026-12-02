import type { AppId } from './app-registry'

export type { AppId } from './app-registry'

export type Surfaces = {
  gui: boolean
  cli: boolean
}

export type Profile = {
  id: string
  app: AppId
  name: string
  slug: string
  color: string
  createdAt: string
  surfaces: Surfaces
  /**
   * Whether the desktop launcher is a wrapper app with a Dock identity of its
   * own (icon, label, pinnable tile) rather than a script that opens the stock
   * app. Off for profiles saved before the setting existed.
   */
  distinctDockIcon: boolean
  /**
   * RFC 3339 timestamp of the profile's last use: an in-app Open or Copy CLI
   * command, or activity in its data dir (launches from its own launcher or
   * CLI wrapper). `null` if this profile has never been used.
   */
  lastUsedAt: string | null
}

export type DefaultEntry = {
  id: string
  app: AppId
  /** The custom name when the user gave one, else the app's display name. */
  name: string
  /** The name the user gave this entry, or `null` for the stock label. */
  customName: string | null
  /** The colour the user gave this entry (`#rrggbb`), or `null` for none. */
  color: string | null
  surfaces: Surfaces
}

export type SidebarEntry = { kind: 'managed'; profile: Profile } | { kind: 'default'; entry: DefaultEntry }

export type Surface = 'gui' | 'cli'

export type ProfilePatch = {
  name?: string
  color?: string
  /**
   * Switching this rebuilds the launcher in the other shape.
   */
  distinctDockIcon?: boolean
}

/**
 * Why a profile's own Dock-icon launcher was skipped for one launch.
 */
export type WrapperBypass = {
  /**
   * A sentence on what went wrong with the launcher.
   */
  reason: string
}

/**
 * What opening a profile's desktop app came to.
 */
export type LaunchResult = {
  /**
   * The profile, with its last-used time stamped.
   */
  profile: Profile
  /**
   * Set when the profile asks for a launcher of its own that was left out of
   * this launch, with why. The setting itself is untouched.
   */
  wrapperBypass: WrapperBypass | null
}

export type ProfilePaths = {
  dataDir: string
  guiDataDir: string
  cliConfigDir: string
  guiLauncherPath: string | null
  cliWrapperPath: string | null
}

export type ExistingInstallInfo = {
  guiPath: string | null
  cliPath: string | null
  /**
   * Bytes on disk for each detected install. `null` when the corresponding
   * path is also `null` (nothing detected) OR when the size walk hasn't
   * run yet — the boot-time `detect_existing_install` IPC returns `null`
   * here to keep startup fast; sizes arrive later via `detect_existing_sizes`.
   * Permission-denied subpaths during the walk are silently skipped on the
   * Rust side, so the eventual value is best-effort.
   */
  guiSizeBytes: number | null
  cliSizeBytes: number | null
}

export type ExistingInstallSizes = {
  guiSizeBytes: number | null
  cliSizeBytes: number | null
}

export type ImportExistingInput = {
  name: string
  color: string
  includeGui: boolean
  includeCli: boolean
}

export type MigrationBackupInfo = {
  path: string
  createdAtMs: number
  sizeBytes: number
  eligibleForCleanup: boolean
}

export type AppDependency = {
  guiInstalled: boolean
  cliInstalled: boolean
}

export type Dependencies = {
  apps: Record<AppId, AppDependency>
  localBinOnPath: boolean
}

export type Shell = 'zsh' | 'bash' | 'fish'

export type PathHookOutcome =
  | { outcome: 'alreadyInstalled'; rcPath: string }
  | { outcome: 'installed'; rcPath: string; backupPath: string }

export type ThemeMode = 'light' | 'system' | 'dark'

export type AppState = {
  welcomeShown: boolean
  migrationDismissedAt: string | null
  pathBannerDismissedAt: string | null
  themeMode: ThemeMode
  selectedEntryId: string | null
  /**
   * When the user first confirmed they understand what giving a profile its own
   * Dock icon involves. `null` until then, which is when the explanation is shown.
   */
  dockIconAcknowledgedAt: string | null
  /** Names the user gave the stock-install entries. Absent key → stock label. */
  defaultProfileNames: Partial<Record<AppId, string>>
  /**
   * The sessions the user said not now to repairing, by profile id: the ones
   * that needed repair when the offer was dismissed. It stays away until a
   * session not among them needs repair.
   */
  dismissedRepairSessions: Record<string, Array<string>>
  /** Colours the user gave the stock-install entries. Absent key → no colour. */
  defaultProfileColors: Partial<Record<AppId, string>>
}

export type AppStatePatch = {
  welcomeShown?: boolean
  migrationDismissedAt?: string
  pathBannerDismissedAt?: string
  themeMode?: ThemeMode
  clearMigrationDismissed?: boolean
  clearPathBannerDismissed?: boolean
  selectedEntryId?: string | null
  clearSelectedEntryId?: boolean
  /**
   * Records the acknowledgement. It cannot be taken back.
   */
  dockIconAcknowledgedAt?: string
  /**
   * Renames one app's stock-install entry. An empty name restores the stock label.
   */
  defaultProfileName?: { app: AppId; name: string }
  /**
   * Sets the sessions a profile's repair offer was dismissed for. An empty
   * list forgets the dismissal.
   */
  dismissedRepair?: { profileId: string; sessionIds: Array<string> }
  /**
   * Colours one app's stock-install entry. An empty colour removes it.
   */
  defaultProfileColor?: { app: AppId; color: string }
}

/**
 * What the About dialog renders. Sourced from `Cargo.toml` via Cargo's
 * `env!` macros on the Rust side, so editing the manifest (e.g. setting
 * `repository = "https://github.com/…"`) automatically populates the
 * dialog on next build.
 */
export type AppMetadata = {
  name: string
  version: string
  description: string
  authors: Array<string>
  repository: string | null
  homepage: string | null
  license: string | null
}

export type UsageWindow = {
  utilization: number | null
  resetsAt: string | null
  windowDurationMins?: number | null
  /**
   * Server-supplied display name for a window the client can't label on its
   * own — the model a scoped weekly quota applies to, e.g. `Fable`. Absent
   * for windows whose label is fixed copy.
   */
  label?: string | null
}

export type RateLimitResetCredits = {
  availableCount: number
  credits: Array<{ title: string | null; status: string; expiresAt: number | null }> | null
}

/**
 * Pay-as-you-go credit spend. Amounts stay in the currency's minor units
 * (pence, cents) exactly as the backend reports them, so no rounding
 * happens before the formatter sees them.
 */
export type Spend = {
  /**
   * Amount consumed this period, in minor units.
   */
  usedMinor: number
  /**
   * ISO-4217 code the amounts are denominated in, e.g. `GBP`.
   */
  currency: string
  /**
   * Decimal places the minor units carry — 2 for `GBP`, 0 for `JPY`.
   */
  exponent: number
  /**
   * Spend cap in minor units. Null for an uncapped account.
   */
  limitMinor: number | null
  /**
   * Server-computed share of the cap consumed, on a 0..=100 scale.
   */
  percent: number | null
}

export type QuotaUsage = {
  primary: UsageWindow | null
  secondary: UsageWindow | null
  /**
   * Weekly sub-quotas scoped to a single model, each carrying its own
   * `label`. Empty for apps that have none.
   */
  scopedWeekly: Array<UsageWindow>
  rateLimitResetCredits?: RateLimitResetCredits
  spend?: Spend
}

export type QuotaError =
  | 'no_credentials'
  | 'unauthorized'
  | 'forbidden'
  | 'needs_login'
  | 'account_mismatch'
  | 'desktop_only'
  | 'rate_limited'
  | 'network'
  | 'unknown'

export type ProfileUsage = {
  quota: QuotaUsage | null
  quotaError: QuotaError | null
  /**
   * With `account_mismatch`, the email of the account the stored login belongs to.
   */
  storedAccountEmail?: string
  fetchedAt: string
}

/**
 * What one model cost, in USD.
 */
export type ModelCost = { model: string; usd: number }

/**
 * The days an API cost estimate covers: yesterday alone, or the last ones up
 * to today.
 */
export type Period = 'today' | 'yesterday' | 'last7Days' | 'last30Days' | 'last90Days' | 'last6Months' | 'year'

/**
 * An estimate of what a profile's Claude Code or Codex use over a period
 * would cost at API prices, in USD, read from its transcripts. Not the
 * profile's bill.
 */
export type ApiCost = {
  totalUsd: number
  /**
   * What the whole period would cost at the same pace, when the transcripts
   * on disk cover only part of it, and at least a week.
   */
  projectedUsd: number | null
  /**
   * How many days of the period the transcripts reach back to, its last
   * included: 0 when they start after it.
   */
  coveredDays: number
  /**
   * Whether the transcripts record any use at all, in the period or not.
   */
  hasUse: boolean
  /**
   * Each day of the period, oldest first.
   */
  days: Array<{ date: string; totalUsd: number; byModel: Array<ModelCost> }>
  /**
   * By what was billed. Codex's cache writes, which have no duration, are in
   * `cacheWrite5m`.
   */
  byKind: {
    input: number
    output: number
    cacheWrite5m: number
    cacheWrite1h: number
    cacheRead: number
    webSearch: number
  }
  /**
   * Most expensive first.
   */
  byModel: Array<ModelCost>
  /**
   * By the repository each session worked in, or outside one the folder it
   * started in, most expensive first.
   */
  projects: Array<{ path: string | null; usd: number }>
  /**
   * Use the price list has no rates for, by model (named as in `byModel`)
   * and by what it lacks (`null` for the model itself, else e.g. "fast-mode
   * rates"). Its tokens are in none of the costs.
   */
  unpriced: Array<{ model: string; missing: string | null; tokens: number }>
  /**
   * How much of the use the costs cover: `partial` when some of it has no
   * price, `unpriced` when none of it does, so the total means nothing.
   */
  coverage: 'complete' | 'partial' | 'unpriced'
  /**
   * The day the price list is of, `YYYY-MM-DD`.
   */
  pricesAsOf: string
}

/**
 * What one session's Claude Code or Codex use would cost at API list prices
 * over its whole life, in USD: what an API key, or Claude's extra usage, is
 * billed for it. Within a plan's limits, the plan covers it.
 */
export type SessionCost = {
  /**
   * The sum of `byModel`.
   */
  totalUsd: number
  /**
   * Most expensive first.
   */
  byModel: Array<ModelCost>
  /**
   * Use the price list has no rates for, as in `ApiCost`. Its tokens are in
   * none of the costs.
   */
  unpriced: ApiCost['unpriced']
  /**
   * How much of the session's use the costs cover.
   */
  coverage: ApiCost['coverage']
}

/**
 * What a profile's sessions would cost at API prices.
 */
export type SessionCosts = {
  /**
   * By each session's id in the Sessions list. A session that used nothing
   * has none.
   */
  sessions: Record<string, SessionCost>
  /**
   * The day the price list is of, `YYYY-MM-DD`.
   */
  pricesAsOf: string
}

/** The account a profile is signed in under, from what its CLI keeps on disk. */
export type ProfileAccount = {
  email: string | null
  /** The person's name, as the app recorded it. */
  name: string | null
  organization: string | null
  /** The subscription, e.g. "Max" or "Pro". */
  plan: string | null
}

/**
 * Whether a profile is signed in, and as whom. `unknown` is signed in, or may
 * be, as an account nothing on disk names: a Claude desktop app signed in as
 * someone its `.claude.json` doesn't mention.
 */
export type AccountStatus =
  | { status: 'signedIn'; account: ProfileAccount }
  | { status: 'signedOut' }
  | { status: 'unknown' }

/**
 * Where a session was started: the desktop app (Claude's Code tab, Codex
 * desktop) or the CLI (including IDE extensions).
 */
export type SessionKind = 'desktop' | 'cli'

/**
 * What a session's files are doing right now. `transcriptMissing` is a
 * desktop record whose transcript was cleaned up.
 */
export type SessionState = 'idle' | 'openInTerminal' | 'openInDesktop' | 'transcriptMissing'

/**
 * One coding session a profile owns, as its row shows it: a Claude Code
 * session (CLI or the desktop app's Code tab) or a Codex thread.
 */
export type Session = {
  /**
   * Claude: the id of the transcript shown, which for a desktop session is its
   * record's `cliSessionId`, else the last used of its `priorCliSessionIds`. A
   * desktop session whose transcripts are all gone keeps its `cliSessionId`,
   * else its record's `local_<uuid>`. Codex: the thread id.
   */
  id: string
  /**
   * Where the session was started.
   */
  kind: SessionKind
  /**
   * The desktop title, else the `/rename` name, else the generated title,
   * else the first prompt. Null when none of those says anything.
   */
  title: string | null
  /**
   * The folder the session works in.
   */
  cwd: string | null
  /**
   * The last thing typed into the session.
   */
  lastPrompt: string | null
  /**
   * When the session was last used, ISO 8601.
   */
  lastUsedAt: string
  /**
   * The session is archived.
   */
  archived: boolean
  /**
   * What the session's files are doing right now.
   */
  state: SessionState
  /**
   * One of the session's transcripts sits in another profile's config dir and
   * should be moved into this one's.
   */
  needsRepair: boolean
  /**
   * Why the session can't be moved to another profile, if it can't.
   */
  unmovableReason: string | null
}

/**
 * What listing a profile's sessions returns: every session it owns, and how
 * many of them need repair.
 */
export type SessionList = {
  /**
   * Active and archived, most recently used first.
   */
  sessions: Array<Session>
  /**
   * How many of the sessions need repair.
   */
  repairCount: number
}

/**
 * What can be done to a session: put it in the Archived tab, or bring it back.
 */
export type SessionAction = 'archive' | 'restore'

/**
 * A desktop app instance that has to quit before a session action can run.
 */
export type AppToQuit = {
  /**
   * The profile (or `default:<app>`) whose instance it is.
   */
  homeId: string
  /**
   * How the instance is named: `Claude (Work)`.
   */
  label: string
}

/**
 * What stands between a session and an action.
 */
export type ActionCheck = {
  /**
   * Why the action can't run, when only the user can change that.
   */
  blocker: string | null
  /**
   * The desktop app that has to quit first, when it holds files the action
   * writes and is running.
   */
  appToQuit: AppToQuit | null
}

/**
 * What a move does with one of the session's files or folders at the
 * destination: copies it there, leaves the same one there alone, or backs up
 * a different one there and replaces it.
 */
export type ItemAction = 'copy' | 'same' | 'replace'

/**
 * What a move does about the destination's desktop app: lists the session
 * there, finds it listed already, can't as the app isn't signed in, or can't
 * as the destination has no desktop app.
 */
export type DesktopAction = 'add' | 'alreadyListed' | 'signInNeeded' | 'noDesktop'

/**
 * One file or folder a move copies.
 */
export type PlannedItem = {
  /**
   * Where it goes, relative to the destination's config dir.
   */
  path: string
  /**
   * What the move does with it.
   */
  action: ItemAction
}

/**
 * What moving a session to another profile would do.
 */
export type MovePlan = {
  /**
   * One line saying what moves where: `Moves 3 files from Work to Personal,
   * and 2 memory files`.
   */
  summary: string
  /**
   * The files and folders the move copies, then the project memory files it
   * copies, then the transcripts.
   */
  items: Array<PlannedItem>
  /**
   * The destination has a copy that was used more recently, which the move
   * only replaces when the user agrees.
   */
  destinationNewer: boolean
  /**
   * What the move does about the destination's desktop app.
   */
  desktop: DesktopAction
  /**
   * Why the move can't be done, when only the user can change that.
   */
  blockers: Array<string>
  /**
   * The desktop apps that have to quit first, at the source, the destination
   * or both.
   */
  appsToQuit: Array<AppToQuit>
  /**
   * Things worth knowing that don't stop the move.
   */
  notes: Array<string>
}

/**
 * What a move did that the user should hear about.
 */
export type MoveReport = {
  /**
   * The memory files both profiles have, differently; the destination's were
   * kept.
   */
  memoryConflicts: Array<string>
}

/**
 * A session a repair left as it was, and why.
 */
export type SkippedSession = {
  /**
   * The session's id.
   */
  id: string
  /**
   * Why it was left as it was.
   */
  reason: string
}

/**
 * What repairing a profile's sessions did.
 */
export type RepairReport = {
  /**
   * How many sessions were repaired.
   */
  repaired: number
  /**
   * The sessions that needed repair but were left as they were.
   */
  skipped: Array<SkippedSession>
  /**
   * The memory files both folders have, differently; the profile's own were
   * kept.
   */
  memoryConflicts: Array<string>
  /**
   * What the repair did that it didn't mean to, such as a copy it left
   * behind, for the user to tidy.
   */
  warnings: Array<string>
}

/**
 * Dev only: a theme the Developer menu can put the window in, for screenshots.
 */
export type DevTheme = 'light' | 'dark'

/**
 * Where installing a Claude update for the Dock-icon profiles stands; mirrors
 * `vendor_update::VendorUpdateStatus`.
 */
export type VendorUpdateStatus = {
  /**
   * `waiting`: an update is pending but the stock Claude runs. `done`: the
   * stock Claude is newer than these profiles, and reopening them catches up.
   */
  state: 'idle' | 'waiting' | 'running' | 'done' | 'failed'
  /**
   * The stock version, for `done`.
   */
  version: string | null
  /**
   * The profiles the state is about.
   */
  profileIds: Array<string>
}
