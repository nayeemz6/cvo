'use client'

import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import {
  doc,
  getDoc,
  setDoc,
  Timestamp,
} from 'firebase/firestore'
import { Crown, FlaskConical, Plus, Radio, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { db } from '@/lib/firebase'
import {
  DEFAULT_PREMIUM_SETTINGS,
  FREE_CATEGORY_DEFINITIONS,
  mergePremiumSettings,
  PREMIUM_CATEGORY_DEFINITIONS,
} from '@/lib/premium'
import { premiumSettingsSchema, type PremiumSettingsInput } from '@/lib/schemas'
import { premiumPageSettings } from '@/lib/premium-settings-write'

export default function AdminPremiumPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const form = useForm<PremiumSettingsInput>({
    resolver: zodResolver(premiumSettingsSchema),
    defaultValues: DEFAULT_PREMIUM_SETTINGS,
  })

  const premiumFeatures = form.watch('premiumFeatures')

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)

      try {
        const [settingsResult] = await Promise.allSettled([
          getDoc(doc(db, 'site_config', 'premium_settings')),
        ])

        if (settingsResult.status === 'fulfilled') {
          const settingsSnap = settingsResult.value
          if (settingsSnap.exists()) {
            form.reset(mergePremiumSettings(settingsSnap.data() as Partial<PremiumSettingsInput>))
          } else {
            form.reset(DEFAULT_PREMIUM_SETTINGS)
          }
        } else {
          console.error('Error fetching premium settings:', settingsResult.reason)
          form.reset(DEFAULT_PREMIUM_SETTINGS)
          toast.error('Premium settings could not be loaded. Check Firestore rules for site_config.')
        }
      } catch (error) {
        console.error('Unexpected error fetching premium data:', error)
        toast.error('Failed to load premium settings.')
      } finally {
        setLoading(false)
      }
    }

    void fetchData()
  }, [form])

  const premiumEnabled = form.watch('premiumEnabled')
  const adsEnabled = form.watch('adsEnabled')
  const premiumCategories = form.watch('premiumCategories')
  const freeCategories = form.watch('freeCategories')
  const monthlyPrice = form.watch('premiumMonthlyPrice')
  const yearlyPrice = form.watch('premiumYearlyPrice')
  const calculatedYearlySavings =
    monthlyPrice > 0
      ? Math.max(0, Math.min(100, Math.round((1 - yearlyPrice / (monthlyPrice * 12)) * 100)))
      : 0

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true)

    try {
      await setDoc(doc(db, 'site_config', 'premium_settings'), {
        ...premiumPageSettings(values),
        premiumPrice: values.premiumMonthlyPrice,
        premiumYearlyDiscountPercentage: calculatedYearlySavings,
        updatedAt: Timestamp.now(),
      }, { merge: true })

      toast.success('Premium settings saved successfully.')
    } catch (error) {
      console.error('Error saving premium settings:', error)
      toast.error('Failed to save premium settings.')
    } finally {
      setSaving(false)
    }
  })

  const statusLabel = premiumEnabled ? 'ACTIVE' : 'INACTIVE'

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-72 animate-pulse rounded bg-muted" />
        {[...Array(5)].map((_, index) => (
          <div key={index} className="h-56 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-foreground">Premium</h1>
        <p className="text-muted-foreground">Control premium access, premium categories, pricing, and ads.</p>
      </div>

      <Card className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold">
              <Crown className="h-5 w-5 text-amber-600" />
              Premium System
            </h2>
            <p className="text-sm text-muted-foreground">
              Turn the premium system on or off globally. When it is off the site behaves exactly like it does today.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              premiumEnabled ? 'bg-green-100 text-green-800' : 'bg-muted text-muted-foreground'
            }`}
          >
            {statusLabel}
          </span>
        </div>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium text-foreground">Enable Premium System</p>
            <p className="text-sm text-muted-foreground">When off, all users have access to every category.</p>
          </div>
          <Switch checked={premiumEnabled} onCheckedChange={(checked) => form.setValue('premiumEnabled', checked)} />
        </label>
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold">
              {form.watch('stripeMode') === 'test' ? (
                <FlaskConical className="h-5 w-5 text-amber-600" />
              ) : (
                <Radio className="h-5 w-5 text-emerald-600" />
              )}
              Stripe Environment
            </h2>
            <p className="text-sm text-muted-foreground">
              Test mode uses Stripe test data. Live mode creates real subscriptions and charges.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              form.watch('stripeMode') === 'test'
                ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-900'
            }`}
          >
            {form.watch('stripeMode') === 'test' ? 'TEST MODE' : 'LIVE MODE'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-1" role="group" aria-label="Stripe environment">
          <Button
            type="button"
            variant={form.watch('stripeMode') === 'test' ? 'default' : 'ghost'}
            onClick={() => form.setValue('stripeMode', 'test', { shouldDirty: true })}
          >
            <FlaskConical className="h-4 w-4" />
            Test
          </Button>
          <Button
            type="button"
            variant={form.watch('stripeMode') === 'live' ? 'default' : 'ghost'}
            onClick={() => form.setValue('stripeMode', 'live', { shouldDirty: true })}
          >
            <Radio className="h-4 w-4" />
            Live
          </Button>
        </div>

        <p className="text-xs leading-5 text-muted-foreground">
          This setting affects new checkouts only. Existing subscriptions remain attached to the Stripe environment where they were created.
          Stripe secret keys and webhook secrets remain protected on the backend.
        </p>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="text-xl font-semibold">Pricing</h2>
          <p className="text-sm text-muted-foreground">Plan name, pricing, and headline description for the premium page.</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm font-medium">Premium plan name</label>
            <Input {...form.register('premiumName')} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Weekly price</label>
            <Input type="number" min="0" step="0.01" {...form.register('premiumWeeklyPrice', { valueAsNumber: true })} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Monthly price</label>
            <Input type="number" min="0" step="0.01" {...form.register('premiumMonthlyPrice', { valueAsNumber: true })} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Yearly price</label>
            <Input type="number" min="0" step="0.01" {...form.register('premiumYearlyPrice', { valueAsNumber: true })} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Yearly savings label (%)</label>
            <Input
              type="number"
              value={calculatedYearlySavings}
              readOnly
              aria-describedby="yearly-savings-help"
            />
            <p id="yearly-savings-help" className="text-xs text-muted-foreground">
              Calculated automatically from the monthly and yearly prices.
            </p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Currency</label>
            <select
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
              value={form.watch('premiumCurrency')}
              onChange={(event) => form.setValue('premiumCurrency', event.target.value as PremiumSettingsInput['premiumCurrency'])}
            >
              <option value="GBP">GBP</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Interval</label>
            <select
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
              value={form.watch('premiumInterval')}
              onChange={(event) => form.setValue('premiumInterval', event.target.value as PremiumSettingsInput['premiumInterval'])}
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Description</label>
          <Textarea rows={3} {...form.register('premiumDescription')} />
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Features List</h2>
            <p className="text-sm text-muted-foreground">Add or edit the benefits shown on the premium page.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              form.setValue('premiumFeatures', [...(premiumFeatures || []), 'New premium feature'], { shouldDirty: true })
            }
          >
            <Plus className="h-4 w-4" />
            Add Feature
          </Button>
        </div>

        <div className="space-y-3">
          {(premiumFeatures || []).map((_, index) => (
            <div key={index} className="flex gap-2">
              <Input {...form.register(`premiumFeatures.${index}`)} />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() =>
                  form.setValue(
                    'premiumFeatures',
                    premiumFeatures.filter((_, featureIndex) => featureIndex !== index),
                    { shouldDirty: true }
                  )
                }
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="text-xl font-semibold">Premium Categories</h2>
          <p className="text-sm text-muted-foreground">Choose which special categories are premium and which remain free.</p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {PREMIUM_CATEGORY_DEFINITIONS.map((category) => {
            const checked = premiumCategories.includes(category.id)
            return (
              <label key={category.id} className="flex items-center gap-3 rounded-xl border p-4">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(nextChecked) => {
                    form.setValue(
                      'premiumCategories',
                      nextChecked
                        ? [...premiumCategories, category.id]
                        : premiumCategories.filter((value) => value !== category.id),
                      { shouldDirty: true }
                    )
                  }}
                />
                <span className="text-sm font-medium">
                  {category.label}
                </span>
              </label>
            )
          })}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {FREE_CATEGORY_DEFINITIONS.slice(0, 8).map((category) => {
            const checked = freeCategories.includes(category.id)
            return (
              <label key={category.id} className="flex items-center gap-3 rounded-xl border p-4">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(nextChecked) => {
                    form.setValue(
                      'freeCategories',
                      nextChecked
                        ? [...freeCategories, category.id]
                        : freeCategories.filter((value) => value !== category.id),
                      { shouldDirty: true }
                    )
                  }}
                />
                <span className="text-sm font-medium">
                  {category.label}
                </span>
              </label>
            )
          })}
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <div>
          <h2 className="text-xl font-semibold">Ad Settings</h2>
          <p className="text-sm text-muted-foreground">Control global ads and whether premium users browse ad-free.</p>
        </div>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium">Ads enabled globally</p>
            <p className="text-sm text-muted-foreground">Master ad toggle across the site.</p>
          </div>
          <Switch checked={adsEnabled} onCheckedChange={(checked) => form.setValue('adsEnabled', checked)} />
        </label>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium">Premium users see no ads</p>
            <p className="text-sm text-muted-foreground">When on, premium users bypass all ad slots.</p>
          </div>
          <Switch checked={form.watch('premiumUsersAdFree')} onCheckedChange={(checked) => form.setValue('premiumUsersAdFree', checked)} />
        </label>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save Premium Settings'}
        </Button>
      </div>
    </form>
  )
}
