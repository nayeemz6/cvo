'use client'

import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Receipt } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  DEFAULT_FEATURE_PRICING_SETTINGS,
  FEATURE_PRICING_FIELDS,
  getAdminFeaturePricingSettings,
  updateAdminFeaturePricingSettings,
} from '@/lib/admin-settings'
import { getErrorMessage } from '@/lib/api-utils'
import {
  featurePricingSettingsSchema,
  type FeaturePricingSettingsInput,
} from '@/lib/schemas'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'

export function FeaturePricingSection() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const form = useForm<FeaturePricingSettingsInput>({
    resolver: zodResolver(featurePricingSettingsSchema),
    defaultValues: DEFAULT_FEATURE_PRICING_SETTINGS,
  })

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true)
      setSaveError(null)

      try {
        const settings = await getAdminFeaturePricingSettings()
        form.reset(settings)
      } catch (error) {
        const message = getErrorMessage(error) || 'Feature pricing could not be loaded.'
        setSaveError(message)
      } finally {
        setLoading(false)
      }
    }

    void loadSettings()
  }, [form])

  const handleSubmit = form.handleSubmit(async (values) => {
    setSaving(true)
    setSaveError(null)

    try {
      const savedSettings = await updateAdminFeaturePricingSettings(values)
      form.reset(savedSettings)
      toast.success('Feature Pricing saved successfully.')
    } catch (error) {
      const message = getErrorMessage(error) || 'Feature pricing could not be saved.'
      setSaveError(message)
    } finally {
      setSaving(false)
    }
  })

  return (
    <Card className="border-border/80">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Receipt className="h-5 w-5 text-primary" />
          Feature Pricing
        </CardTitle>
        <CardDescription>
          Configure the point cost for each CVOPTIMIZER feature that is billed through the backend.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {FEATURE_PRICING_FIELDS.map((field) => (
              <div key={field.key} className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {saveError ? (
              <Alert variant="destructive">
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              {FEATURE_PRICING_FIELDS.map((field) => {
                const error = form.formState.errors[field.key]

                return (
                  <div key={field.key} className="space-y-2">
                    <Label htmlFor={field.key}>{field.label}</Label>
                    <Input
                      id={field.key}
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      aria-invalid={error ? 'true' : 'false'}
                      {...form.register(field.key, { valueAsNumber: true })}
                    />
                    {error ? (
                      <p className="text-xs text-destructive">{error.message}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </CardContent>

      <CardFooter className="justify-end">
        <Button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={loading || saving || !form.formState.isDirty}
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            'Save Feature Pricing'
          )}
        </Button>
      </CardFooter>
    </Card>
  )
}
