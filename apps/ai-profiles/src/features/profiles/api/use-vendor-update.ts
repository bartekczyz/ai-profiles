import type { VendorUpdateStatus } from '@/lib/types'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { installVendorUpdate, restartProfileForUpdate, vendorUpdateStatus } from '@/lib/commands'
import { queryKeys } from '@/lib/query/keys'

const runningPollMs = 5_000
const idlePollMs = 60_000

/**
 * Where installing a Claude update for the Dock-icon profiles stands,
 * re-read often while an update runs; `undefined` while it's read.
 */
export function useVendorUpdateStatus(): VendorUpdateStatus | undefined {
  const { data } = useQuery({
    queryKey: queryKeys.vendorUpdate,
    queryFn: vendorUpdateStatus,
    refetchInterval: (query) => (query.state.data?.state === 'running' ? runningPollMs : idlePollMs),
  })
  return data
}

/**
 * Quit the stock Claude and install the update a Dock-icon profile found.
 * The status is re-read when it starts, so the pane shows the run.
 */
export function useInstallVendorUpdate() {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.vendorUpdate })
  return useMutation({
    mutationFn: () => installVendorUpdate(),
    onMutate: refresh,
    onSettled: refresh,
  })
}

/**
 * Quit a Dock-icon profile and open it again, which brings it up to the
 * installed Claude. Its last-used time changes, so the list is re-read too.
 */
export function useRestartProfileForUpdate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (profileId: string) => restartProfileForUpdate(profileId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorUpdate })
      void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all, exact: true })
    },
  })
}
