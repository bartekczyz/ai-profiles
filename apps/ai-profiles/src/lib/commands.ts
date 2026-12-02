import type { AppId } from './app-registry'
import type {
  AccountStatus,
  ActionCheck,
  ApiCost,
  AppMetadata,
  AppState,
  AppStatePatch,
  Dependencies,
  DevTheme,
  ExistingInstallInfo,
  ExistingInstallSizes,
  ImportExistingInput,
  LaunchResult,
  MigrationBackupInfo,
  MovePlan,
  MoveReport,
  PathHookOutcome,
  Period,
  Profile,
  ProfilePatch,
  ProfilePaths,
  ProfileUsage,
  RepairReport,
  SessionAction,
  SessionCosts,
  SessionList,
  Shell,
  Surface,
  Surfaces,
  VendorUpdateStatus,
} from './types'

import { invoke as backendInvoke } from '@tauri-apps/api/core'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'

/**
 * How a command below reaches the backend.
 */
type Invoke = typeof backendInvoke

let invoke: Invoke = backendInvoke

/**
 * Dev only: puts `intercept` between every command below and the backend,
 * which it is handed to pass commands on to. Tauri's own `invoke` can't be
 * wrapped: it is a read-only property of the webview's internals.
 */
export function interceptCommands(intercept: (backend: Invoke) => Invoke): void {
  invoke = intercept(backendInvoke)
}

export function listProfiles(): Promise<Array<Profile>> {
  return invoke<Array<Profile>>('list_profiles')
}

export function createProfile(input: {
  app: AppId
  name: string
  color: string
  surfaces: Surfaces
  /**
   * Opt-in: leaving it out gives the profile the plain script launcher.
   */
  distinctDockIcon?: boolean
}): Promise<Profile> {
  return invoke<Profile>('create_profile', input)
}

export function updateProfile(input: { id: string; patch: ProfilePatch }): Promise<Profile> {
  return invoke<Profile>('update_profile', input)
}

export function deleteProfile(input: { id: string; moveToTrash: boolean }): Promise<void> {
  return invoke('delete_profile', input)
}

export function reorderProfiles(ids: Array<string>): Promise<Array<Profile>> {
  return invoke<Array<Profile>>('reorder_profiles', { ids })
}

export function toggleSurface(input: { id: string; surface: Surface; enabled: boolean }): Promise<Profile> {
  return invoke<Profile>('toggle_surface', input)
}

export function openProfileInApp(id: string): Promise<LaunchResult> {
  return invoke<LaunchResult>('open_profile_in_app', { id })
}

export function touchProfileLastUsed(id: string): Promise<Profile> {
  return invoke<Profile>('touch_profile_last_used', { id })
}

export function openInFinder(path: string): Promise<void> {
  return invoke('open_in_finder', { path })
}

export function openDefaultGui(app: AppId, dataDir: string): Promise<void> {
  return invoke('open_default_gui', { app, dataDir })
}

export function vendorUpdateStatus(): Promise<VendorUpdateStatus> {
  return invoke<VendorUpdateStatus>('vendor_update_status')
}

export function installVendorUpdate(): Promise<void> {
  return invoke('install_vendor_update')
}

export function restartProfileForUpdate(id: string): Promise<LaunchResult> {
  return invoke<LaunchResult>('restart_profile_for_update', { id })
}

export function profilePaths(id: string): Promise<ProfilePaths> {
  return invoke<ProfilePaths>('profile_paths', { id })
}

export function profileAccount(id: string): Promise<AccountStatus> {
  return invoke<AccountStatus>('profile_account', { id })
}

/**
 * The PNG profile `id` picked for its launcher, as it was given; empty when it
 * has none.
 */
export function customIcon(id: string): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>('custom_icon', { id })
}

/**
 * The icon a launcher of `app` gets in `color` without a picked image, as a
 * small PNG.
 */
export function generatedIconPreview(app: AppId, color: string): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>('generated_icon_preview', { app, color })
}

/**
 * Whether `png` can be a launcher icon; rejects with what is wrong with it.
 * Sent as the request's raw body, like `setCustomIcon`.
 */
export function checkCustomIcon(png: Uint8Array): Promise<void> {
  return invoke('check_custom_icon', png)
}

/**
 * Sends the PNG as the request's raw body, with the profile's id in a header.
 * As a named argument a `Uint8Array` would reach Rust as an object keyed by
 * index rather than as bytes, and as a plain array it would be several times
 * the size of the file.
 */
export function setCustomIcon(id: string, png: Uint8Array): Promise<void> {
  return invoke('set_custom_icon', png, { headers: { 'profile-id': id } })
}

export function clearCustomIcon(id: string): Promise<void> {
  return invoke('clear_custom_icon', { id })
}

export function copyToClipboard(text: string): Promise<void> {
  return writeText(text)
}

export function detectExistingInstall(app: AppId): Promise<ExistingInstallInfo> {
  return invoke<ExistingInstallInfo>('detect_existing_install', { app })
}

export function detectExistingSizes(app: AppId): Promise<ExistingInstallSizes> {
  return invoke<ExistingInstallSizes>('detect_existing_sizes', { app })
}

export function importExistingInstall(app: AppId, input: ImportExistingInput): Promise<Profile> {
  return invoke<Profile>('import_existing_install', { app, input })
}

export function listMigrationBackups(): Promise<Array<MigrationBackupInfo>> {
  return invoke<Array<MigrationBackupInfo>>('list_migration_backups')
}

export function deleteMigrationBackup(path: string): Promise<void> {
  return invoke('delete_migration_backup', { path })
}

export function checkDependencies(): Promise<Dependencies> {
  return invoke<Dependencies>('check_dependencies')
}

export function detectShell(): Promise<Shell> {
  return invoke<Shell>('detect_shell')
}

export function installPathHook(shell: Shell): Promise<PathHookOutcome> {
  return invoke<PathHookOutcome>('install_path_hook', { shell })
}

export function loadAppState(): Promise<AppState> {
  return invoke<AppState>('load_app_state')
}

export function updateAppState(patch: AppStatePatch): Promise<AppState> {
  return invoke<AppState>('update_app_state', { patch })
}

export function getAppMetadata(): Promise<AppMetadata> {
  return invoke<AppMetadata>('get_app_metadata')
}

export function openExternalUrl(url: string): Promise<void> {
  return invoke('open_external_url', { url })
}

export function openCliLogin(id: string): Promise<void> {
  return invoke('open_cli_login', { id })
}

export function getProfileUsage(profileId: string): Promise<ProfileUsage> {
  return invoke<ProfileUsage>('get_profile_usage', { profileId })
}

export function getProfileApiCost(profileId: string, period: Period): Promise<ApiCost> {
  return invoke<ApiCost>('get_profile_api_cost', { profileId, period })
}

export function getProfileApiCostBetween(profileId: string, from: string, to: string): Promise<ApiCost> {
  return invoke<ApiCost>('get_profile_api_cost_between', { profileId, from, to })
}

/**
 * The sessions profile `profileId` (or `default:<app>`) owns, active and archived.
 */
export function listSessions(profileId: string): Promise<SessionList> {
  return invoke<SessionList>('list_sessions', { profileId })
}

/**
 * What each session profile `profileId` (or `default:<app>`) owns would cost at
 * API prices over its whole life, by its id in the Sessions list.
 */
export function getSessionCosts(profileId: string): Promise<SessionCosts> {
  return invoke<SessionCosts>('get_session_costs', { profileId })
}

/**
 * What stands between session `sessionId` of profile `profileId` and `action`:
 * a reason only the user can clear, or the desktop app that has to quit first.
 */
export function checkSessionAction(profileId: string, sessionId: string, action: SessionAction): Promise<ActionCheck> {
  return invoke<ActionCheck>('check_session_action', { profileId, sessionId, action })
}

/**
 * Archives session `sessionId` of profile `profileId`, quitting the desktop app
 * in the way first when `quitApp`.
 */
export function archiveSession(profileId: string, sessionId: string, quitApp: boolean): Promise<void> {
  return invoke('archive_session', { profileId, sessionId, quitApp })
}

/**
 * Restores archived session `sessionId` of profile `profileId`, quitting the
 * desktop app in the way first when `quitApp`.
 */
export function restoreSession(profileId: string, sessionId: string, quitApp: boolean): Promise<void> {
  return invoke('restore_session', { profileId, sessionId, quitApp })
}

/**
 * What moving session `sessionId` of profile `profileId` to profile
 * `destinationId` would do, without doing any of it.
 */
export function planSessionMove(profileId: string, sessionId: string, destinationId: string): Promise<MovePlan> {
  return invoke<MovePlan>('plan_session_move', { profileId, sessionId, destinationId })
}

/**
 * Moves session `sessionId` of profile `profileId` to profile `destinationId`:
 * copies it there, then archives it here. A newer copy there is only replaced
 * if `replaceNewer`; the desktop apps in the way are quit first if `quitApps`.
 */
export function moveSession(
  profileId: string,
  sessionId: string,
  destinationId: string,
  replaceNewer: boolean,
  quitApps: boolean,
): Promise<MoveReport> {
  return invoke<MoveReport>('move_session', { profileId, sessionId, destinationId, replaceNewer, quitApps })
}

/**
 * What stands between the sessions of profile `profileId` that need repair and
 * their repair: the profile's desktop app, when it runs.
 */
export function checkSessionRepair(profileId: string): Promise<ActionCheck> {
  return invoke<ActionCheck>('check_session_repair', { profileId })
}

/**
 * Repairs the sessions profile `profileId`'s desktop app started before the
 * profile had its own folder, quitting that app first if `quitApp`.
 */
export function repairSessions(profileId: string, quitApp: boolean): Promise<RepairReport> {
  return invoke<RepairReport>('repair_sessions', { profileId, quitApp })
}

/**
 * Dev only: puts the window's native parts (title bar, sidebar material) in
 * `theme`, or back to following the system with `null`.
 */
export function devSetWindowTheme(theme: DevTheme | null): Promise<void> {
  return invoke('dev_set_window_theme', { theme })
}

/**
 * Dev only: gives the window the screenshot size, centred, remembering where
 * it was.
 */
export function devPrepareScreenshotWindow(): Promise<void> {
  return invoke('dev_prepare_screenshot_window')
}

/**
 * Dev only: puts the window back where `devPrepareScreenshotWindow` found it.
 */
export function devRestoreWindow(): Promise<void> {
  return invoke('dev_restore_window')
}

/**
 * Dev only: saves the window as the README's and landing page's screenshot
 * in `theme`, resolving with where.
 */
export function devCaptureWindow(theme: DevTheme): Promise<string> {
  return invoke<string>('dev_capture_window', { theme })
}
