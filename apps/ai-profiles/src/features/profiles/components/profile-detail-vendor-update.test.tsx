import type { VendorUpdateStatus } from '@/lib/types'

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installVendorUpdate, restartProfileForUpdate, vendorUpdateStatus } from '@/lib/commands'
import { renderWithQuery } from '@/test/render-with-query'

import { ProfileDetailVendorUpdate } from './profile-detail-vendor-update'

vi.mock('@/lib/commands', async () => ({
  ...(await vi.importActual<typeof import('@/lib/commands')>('@/lib/commands')),
  vendorUpdateStatus: vi.fn(),
  installVendorUpdate: vi.fn(async () => {}),
  restartProfileForUpdate: vi.fn(async () => ({ profile: {}, wrapperBypass: null })),
}))

function answer(status: VendorUpdateStatus): void {
  vi.mocked(vendorUpdateStatus).mockResolvedValue(status)
}

describe('ProfileDetailVendorUpdate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('offers Install while the stock Claude blocks the update, and installs on click', async () => {
    answer({ state: 'waiting', version: null, profileIds: ['p1'] })
    const onError = vi.fn()
    renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={onError} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Install update' }))

    await waitFor(() => expect(installVendorUpdate).toHaveBeenCalledOnce())
    expect(onError).not.toHaveBeenCalledWith(expect.any(String))
  })

  it('reports a failed install through onError', async () => {
    answer({ state: 'waiting', version: null, profileIds: ['p1'] })
    vi.mocked(installVendorUpdate).mockRejectedValueOnce('Claude didn’t quit')
    const onError = vi.fn()
    renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={onError} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Install update' }))

    await waitFor(() => expect(onError).toHaveBeenCalledWith('Claude didn’t quit'))
  })

  it('shows no button while an update runs', async () => {
    answer({ state: 'running', version: null, profileIds: ['p1'] })
    renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={vi.fn()} />)

    await screen.findByText(/Updating Claude/)

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('names the installed version and restarts this profile on click once the stock Claude is ahead', async () => {
    answer({ state: 'done', version: '18.19841.1', profileIds: ['p1'] })
    renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={vi.fn()} />)

    await screen.findByText(/18\.19841\.1/)
    await userEvent.click(screen.getByRole('button', { name: 'Restart to update' }))

    await waitFor(() => expect(restartProfileForUpdate).toHaveBeenCalledWith('p1'))
    expect(installVendorUpdate).not.toHaveBeenCalled()
  })

  it('reports a failed restart through onError', async () => {
    answer({ state: 'done', version: '18.19841.1', profileIds: ['p1'] })
    vi.mocked(restartProfileForUpdate).mockRejectedValueOnce('Work didn’t quit')
    const onError = vi.fn()
    renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={onError} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Restart to update' }))

    await waitFor(() => expect(onError).toHaveBeenCalledWith('Work didn’t quit'))
  })

  it('renders nothing for a profile the status is not about', async () => {
    answer({ state: 'waiting', version: null, profileIds: ['other'] })
    const { container } = renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={vi.fn()} />)

    await waitFor(() => expect(vendorUpdateStatus).toHaveBeenCalled())

    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when idle', async () => {
    answer({ state: 'idle', version: null, profileIds: [] })
    const { container } = renderWithQuery(<ProfileDetailVendorUpdate profileId="p1" onError={vi.fn()} />)

    await waitFor(() => expect(vendorUpdateStatus).toHaveBeenCalled())

    expect(container).toBeEmptyDOMElement()
  })
})
