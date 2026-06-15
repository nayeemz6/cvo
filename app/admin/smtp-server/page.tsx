import { EmailDeliverySection } from '@/components/admin/app-settings/email-delivery-section'
import { SmtpServerSettings } from '@/components/admin/smtp-server-settings'

export default function AdminSmtpServerPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-foreground">SMTP Server</h1>
        <p className="mt-1 text-muted-foreground">
          Manage the email server used for contact form notifications.
        </p>
      </div>

      <div className="space-y-6">
        <EmailDeliverySection />
        <SmtpServerSettings />
      </div>
    </div>
  )
}
