'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePremium } from '@/lib/premium-context';
import { isPremiumCategory, normalizeCategoryId } from '@/lib/premium';
import { useUserAuth } from '@/lib/user-auth-context';
import { LoginDialog } from '@/components/auth/login-dialog';

interface ApplyJobButtonProps {
  applyUrl?: string;
  category?: string;
  isPremium?: boolean | null;
  className?: string;
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg';
}

export function ApplyJobButton({ applyUrl, category, isPremium, className, size = 'lg' }: ApplyJobButtonProps) {
  const { user, loading } = useUserAuth();
  const { canAccessCategory, openPremiumDialog, premiumEnabled, premiumSettings, isLoading: premiumLoading } = usePremium();
  const [loginOpen, setLoginOpen] = useState(false);

  const handleApply = () => {
    if (premiumLoading) {
      return;
    }

    const categoryId = normalizeCategoryId(category);

    const shouldTreatAsPremium = categoryId ? (isPremium ?? isPremiumCategory(categoryId, premiumSettings)) : false

    if (categoryId && premiumEnabled && shouldTreatAsPremium && !canAccessCategory(categoryId)) {
      openPremiumDialog();
      return;
    }

    if (!user) {
      setLoginOpen(true);
      return;
    }

    if (!applyUrl) {
      toast.error('No application link is available for this job yet.');
      return;
    }

    window.open(applyUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <Button className={className} size={size} onClick={handleApply} disabled={loading || premiumLoading}>
        Apply Now
      </Button>
      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        title="Sign in to apply for jobs"
        description="Keep browsing jobs freely. Sign in when you're ready to apply."
      />
    </>
  );
}
