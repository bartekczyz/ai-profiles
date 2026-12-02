import type { VendorUpdateStatus } from '@/lib/types'

import { useInstallVendorUpdate, useRestartProfileForUpdate, useVendorUpdateStatus } from '../api/use-vendor-update'

type Props = {
  profileId: string
  /**
   * The pane's error line: cleared when an action starts, given the reason
   * when it fails.
   */
  onError: (message: string | null) => void
}

const buttonClasses =
  'inline-flex h-7 shrink-0 cursor-default items-center rounded-md border border-border bg-cream px-2.5 text-[12px] text-ink-soft active:bg-cream-2 disabled:opacity-80 dark:bg-white/[0.04]'

/**
 * Where installing a Claude update stands for this Dock-icon profile, with
 * the one action that moves it on: quitting the stock Claude so the update
 * can install, or restarting this profile so it switches to the installed one.
 * Renders nothing when the status isn't about this profile.
 */
export function ProfileDetailVendorUpdate({ profileId, onError }: Props) {
  const status = useVendorUpdateStatus()
  const install = useInstallVendorUpdate()
  const restart = useRestartProfileForUpdate()
  if (!status || status.state === 'idle' || !status.profileIds.includes(profileId)) {
    return null
  }
  const reportError = (error: unknown) => onError(String(error))
  return (
    <div className="mb-3 flex min-h-[42px] items-center justify-between gap-3.5 rounded-md border border-border-soft px-[13px] py-[9px]">
      <p className="text-[11px] text-amber">{message(status)}</p>
      {status.state === 'waiting' ? (
        <button
          type="button"
          disabled={install.isPending}
          className={buttonClasses}
          onClick={() => {
            onError(null)
            install.mutate(undefined, { onError: reportError })
          }}
        >
          Install update
        </button>
      ) : null}
      {status.state === 'done' ? (
        <button
          type="button"
          disabled={restart.isPending}
          className={buttonClasses}
          onClick={() => {
            onError(null)
            restart.mutate(profileId, { onError: reportError })
          }}
        >
          {restart.isPending ? 'Restarting…' : 'Restart to update'}
        </button>
      ) : null}
    </div>
  )
}

function message(status: VendorUpdateStatus): string {
  switch (status.state) {
    case 'waiting':
      return 'A Claude update is ready. Installing it closes your main Claude.'
    case 'running':
      return 'Updating Claude…'
    case 'done':
      return `Claude ${status.version ?? 'update'} is ready for this profile. Restart it to update.`
    case 'failed':
      return "Couldn't update Claude. It'll try again when another update shows up."
    case 'idle':
      return ''
  }
}
