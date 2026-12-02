import type { VendorUpdateStatus } from '@/lib/types'

import { useInstallVendorUpdate, useVendorUpdateStatus } from '../api/use-vendor-update'

type Props = {
  profileId: string
  /**
   * The pane's error line: cleared when an install starts, given the reason
   * when it fails.
   */
  onError: (message: string | null) => void
}

/**
 * Where installing a Claude update stands for this Dock-icon profile, and the
 * button that quits the stock Claude when that is what holds the install up.
 * Renders nothing when the status isn't about this profile.
 */
export function ProfileDetailVendorUpdate({ profileId, onError }: Props) {
  const status = useVendorUpdateStatus()
  const install = useInstallVendorUpdate()
  if (!status || status.state === 'idle' || !status.profileIds.includes(profileId)) {
    return null
  }
  return (
    <div className="mb-3 flex min-h-[42px] items-center justify-between gap-3.5 rounded-md border border-border-soft px-[13px] py-[9px]">
      <p className="text-[11px] text-amber">{message(status)}</p>
      {status.state === 'waiting' ? (
        <button
          type="button"
          disabled={install.isPending}
          className="inline-flex h-7 shrink-0 cursor-default items-center rounded-md border border-border bg-cream px-2.5 text-[12px] text-ink-soft active:bg-cream-2 disabled:opacity-80 dark:bg-white/[0.04]"
          onClick={() => {
            onError(null)
            install.mutate(undefined, { onError: (error) => onError(String(error)) })
          }}
        >
          Install update
        </button>
      ) : null}
    </div>
  )
}

function message(status: VendorUpdateStatus): string {
  switch (status.state) {
    case 'waiting':
      return 'Claude update ready. Main Claude must be closed to install it.'
    case 'running':
      return 'Updating Claude…'
    case 'done':
      return `Claude ${status.version ?? 'update'} is installed. Reopen this profile to switch.`
    case 'failed':
      return "Couldn't update Claude. It'll try again when another update shows up."
    case 'idle':
      return ''
  }
}
