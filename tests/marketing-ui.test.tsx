// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MarketingPreferences } from '../components/marketing-preferences'
import { LoginDialog } from '../components/auth/login-dialog'
import { MARKETING_CONSENT_TEXT } from '../lib/marketing'

const mocks = vi.hoisted(() => ({
  getPreference: vi.fn(), choose: vi.fn(), signup: vi.fn(), google: vi.fn(),
  auth: { user: { uid: 'test-user', providerData: [{ providerId: 'google.com' }] }, loading: false, registrationInProgress: false },
}))
vi.mock('@/lib/user-auth-context', () => ({ useUserAuth: () => ({ ...mocks.auth, signUp: mocks.signup, signInWithGoogle: mocks.google }) }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/marketing', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/marketing')>(),
  getMarketingPreference: mocks.getPreference, chooseMarketingPreference: mocks.choose,
}))
vi.mock('@/lib/api-client', () => ({ apiRequest: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }))

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.clearAllMocks()
  localStorage.clear()
  mocks.auth.registrationInProgress = false
  mocks.getPreference.mockResolvedValue({ status: 'not_subscribed', hasChosen: false })
  mocks.choose.mockResolvedValue({ status: 'pending', hasChosen: true, deliveryStatus: 'queued' })
  mocks.signup.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('marketing registration and account UI', () => {
  it('registration is optional and unchecked, separate from terms', async () => {
    render(<LoginDialog open onOpenChange={() => {}} defaultMode="signup" />)
    const checkbox = screen.getByRole('checkbox', { name: MARKETING_CONSENT_TEXT })
    expect(checkbox.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('button', { name: 'Create Account' }).hasAttribute('disabled')).toBe(false)
    expect(screen.getAllByRole('link', { name: 'Privacy Policy' }).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Person' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'validPassword123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'validPassword123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }))
    await waitFor(() => expect(mocks.signup).toHaveBeenCalledWith(expect.objectContaining({ marketingOptIn: false, acceptedTerms: true })))
  })

  it('Google sign-in never inherits the email signup checkbox', async () => {
    render(<LoginDialog open onOpenChange={() => {}} defaultMode="signup" />)
    fireEvent.click(screen.getByRole('checkbox', { name: MARKETING_CONSENT_TEXT }))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await waitFor(() => expect(mocks.google).toHaveBeenCalledWith({ acceptedTerms: true }))
    expect(mocks.choose).not.toHaveBeenCalled()
  })

  it('checked registration passes explicit marketing consent independently of terms', async () => {
    render(<LoginDialog open onOpenChange={() => {}} defaultMode="signup" />)
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Person' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'validPassword123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'validPassword123' } })
    fireEvent.click(screen.getByRole('checkbox', { name: MARKETING_CONSENT_TEXT }))
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }))
    await waitFor(() => expect(mocks.signup).toHaveBeenCalledWith(expect.objectContaining({ marketingOptIn: true, acceptedTerms: true })))
  })

  it('Google and existing-user prompt requires a separate affirmative choice', async () => {
    render(<MarketingPreferences prompt />)
    const checkbox = await screen.findByRole('checkbox', { name: MARKETING_CONSENT_TEXT }, { timeout: 3000 })
    expect(screen.getByRole('button', { name: 'Send confirmation' }).hasAttribute('disabled')).toBe(true)
    expect(mocks.choose).not.toHaveBeenCalled()
    fireEvent.click(checkbox)
    fireEvent.click(screen.getByRole('button', { name: 'Send confirmation' }))
    await waitFor(() => expect(mocks.choose).toHaveBeenCalledWith('subscribe', 'google_prompt', expect.any(String)))
  })

  it('dismisses without blocking and remembers the choice across mounts', async () => {
    mocks.choose.mockResolvedValue({ status: 'dismissed', hasChosen: true })
    const { unmount } = render(<MarketingPreferences prompt />)
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss email preference prompt' }, { timeout: 3000 }))
    await waitFor(() => expect(mocks.choose).toHaveBeenCalledWith('dismiss', 'google_prompt', expect.any(String)))
    expect(localStorage.getItem('marketing-dismissed:test-user')).toBeTruthy()
    unmount()
    render(<MarketingPreferences prompt />)
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('hides the prompt for users who already chose', async () => {
    mocks.getPreference.mockResolvedValue({ status: 'declined', hasChosen: true })
    render(<MarketingPreferences prompt />)
    await waitFor(() => expect(mocks.getPreference).toHaveBeenCalled(), { timeout: 3000 })
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('waits until password signup preference has been recorded', () => {
    mocks.auth.registrationInProgress = true
    render(<MarketingPreferences prompt />)
    expect(mocks.getPreference).not.toHaveBeenCalled()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('pending preferences provide resend and unsubscribe controls', async () => {
    mocks.getPreference.mockResolvedValue({ status: 'pending', hasChosen: true })
    render(<MarketingPreferences />)
    fireEvent.click(await screen.findByRole('button', { name: 'Resend confirmation' }))
    await waitFor(() => expect(mocks.choose).toHaveBeenCalledWith('resend', 'account_settings', expect.any(String)))
    expect(screen.getByRole('button', { name: 'Cancel subscription request' })).toBeTruthy()
  })

  it('shows a save error and leaves the account usable', async () => {
    mocks.getPreference.mockResolvedValue({ status: 'active', hasChosen: true })
    mocks.choose.mockRejectedValue(new Error('Connection unavailable'))
    render(<MarketingPreferences />)
    fireEvent.click(await screen.findByRole('button', { name: 'Unsubscribe' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unsubscribe' }).hasAttribute('disabled')).toBe(false)
  })
})
