'use client'

import { AboutLinksSection } from '@/components/admin/app-settings/about-links-section'
import { EmailDeliverySection } from '@/components/admin/app-settings/email-delivery-section'
import { FeaturePricingSection } from '@/components/admin/app-settings/feature-pricing-section'

export default function AdminAppSettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-foreground">App Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Manage backend-driven app pricing and company/legal links without leaving the admin panel.
        </p>
      </div>

      <div className="space-y-6">
        <FeaturePricingSection />
        <AboutLinksSection />
        <EmailDeliverySection />
      </div>
    </div>
  )
}
