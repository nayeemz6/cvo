'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useUserAuth } from '@/lib/user-auth-context';

const DELETE_REASONS = [
  { id: 'privacy', label: 'Privacy concerns', description: 'I do not want my account data kept anymore.' },
  { id: 'not-useful', label: 'Not useful enough', description: 'The product is not helping me enough.' },
  { id: 'too-many-emails', label: 'Too many emails', description: 'I am getting more messages than I want.' },
  { id: 'technical-issues', label: 'Technical issues', description: 'Bugs or reliability issues are blocking me.' },
  { id: 'new-account', label: 'Creating a new account', description: 'I want to start over with a different account.' },
  { id: 'other', label: 'Other', description: 'My reason is not listed above.' },
] as const;

type DeleteAccountPageProps = {
  backHref?: string;
  backLabel?: string;
};

export function DeleteAccountPage({
  backHref = '/profile',
  backLabel = 'Back to Profile',
}: DeleteAccountPageProps) {
  const router = useRouter();
  const { user, profile, loading, deleteAccount } = useUserAuth();
  const [reason, setReason] = useState<(typeof DELETE_REASONS)[number]['id']>('privacy');
  const [feedback, setFeedback] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const accountEmail = profile?.email || user?.email || '';
  const emailMatches = useMemo(
    () => confirmEmail.trim().toLowerCase() === accountEmail.trim().toLowerCase(),
    [confirmEmail, accountEmail]
  );

  const selectedReason = DELETE_REASONS.find((item) => item.id === reason)?.label || 'Other';
  const canDelete = Boolean(user && profile && accountEmail && emailMatches && confirmChecked && !submitting);

  const handleDelete = async () => {
    if (!canDelete) {
      return;
    }

    setSubmitting(true);
    try {
      await deleteAccount({
        reason: selectedReason,
        feedback: feedback.trim(),
      });
      toast.success('Your account has been deleted.');
      router.replace('/');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to delete your account right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </main>
    );
  }

  if (!user || !profile) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-12">
        <Card className="w-full">
          <CardHeader>
            <CardTitle>Sign in required</CardTitle>
            <CardDescription>You need to be signed in before you can manage account deletion.</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            <Button asChild>
              <Link href="/auth/login">Sign In</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={backHref}>{backLabel}</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <div className="mb-8 space-y-2">
        <Button variant="ghost" className="mb-2 px-0" onClick={() => router.push(backHref)}>
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </Button>
        <h1 className="font-serif text-4xl">Delete Account</h1>
        <p className="max-w-2xl text-muted-foreground">
          This page permanently removes access to your account. Review the impact carefully before you continue.
        </p>
      </div>

      <div className="space-y-6">
        <Card className="border-destructive/20 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              What happens next
            </CardTitle>
            <CardDescription>This action cannot be undone.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>Your sign-in access will be permanently removed.</p>
            <p>Your profile data and saved-job access under this account will no longer be available.</p>
            <p>If you have an active subscription, cancel renewal first from your profile before deleting the account.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tell us why you are leaving</CardTitle>
            <CardDescription>This helps improve the product. It is optional, but useful.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <RadioGroup value={reason} onValueChange={(value) => setReason(value as (typeof DELETE_REASONS)[number]['id'])}>
              {DELETE_REASONS.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 transition hover:border-primary/40 hover:bg-muted/20"
                >
                  <RadioGroupItem value={item.id} id={`delete-reason-${item.id}`} className="mt-1" />
                  <div className="space-y-1">
                    <p className="font-medium text-foreground">{item.label}</p>
                    <p className="text-sm text-muted-foreground">{item.description}</p>
                  </div>
                </label>
              ))}
            </RadioGroup>

            <div className="space-y-2">
              <Label htmlFor="delete-feedback">Anything else you want us to know?</Label>
              <Textarea
                id="delete-feedback"
                rows={5}
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                placeholder="Optional feedback"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Final confirmation</CardTitle>
            <CardDescription>Type your account email exactly and confirm that you understand the impact.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="confirm-email">Confirm your email</Label>
              <Input
                id="confirm-email"
                value={confirmEmail}
                onChange={(event) => setConfirmEmail(event.target.value)}
                placeholder={accountEmail}
                autoComplete="email"
              />
              <p className="text-sm text-muted-foreground">
                Required email: <span className="font-medium text-foreground">{accountEmail}</span>
              </p>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-border p-4">
              <Checkbox checked={confirmChecked} onCheckedChange={(checked) => setConfirmChecked(checked === true)} className="mt-0.5" />
              <span className="text-sm text-muted-foreground">
                I understand that deleting this account is permanent and I will lose access to this profile and its saved data.
              </span>
            </label>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild variant="outline">
                <Link href={backHref}>Keep My Account</Link>
              </Button>
              <Button variant="destructive" onClick={() => void handleDelete()} disabled={!canDelete}>
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Delete My Account
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
