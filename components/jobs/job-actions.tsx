'use client';

import { useMemo, useState } from 'react';
import { Heart, Loader2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useUserAuth } from '@/lib/user-auth-context';
import { LoginDialog } from '@/components/auth/login-dialog';

interface JobActionsProps {
  jobId: string;
  slug: string;
  title: string;
  variant?: 'icon' | 'inline';
  className?: string;
}

export function JobActions({
  jobId,
  slug,
  title,
  variant = 'icon',
  className,
}: JobActionsProps) {
  const { user, loading, addToWishlist, removeFromWishlist, isWishlisted } = useUserAuth();
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const saved = isWishlisted(jobId);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return new URL(`/jobs/${slug}`, window.location.origin).toString();
  }, [slug]);

  const handleWishlistToggle = async () => {
    if (!user) {
      setLoginOpen(true);
      return;
    }

    setSaving(true);
    try {
      if (saved) {
        await removeFromWishlist(jobId);
        toast.success('Removed from saved jobs.');
      } else {
        await addToWishlist(jobId);
        toast.success('Saved to your jobs.');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update saved jobs.');
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const url = shareUrl || (typeof window !== 'undefined' ? window.location.href : '');
      if (!url) {
        throw new Error('No share URL available.');
      }

      if (navigator.share) {
        await navigator.share({
          title,
          text: `Check out this job: ${title}`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Job link copied to clipboard.');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }

      toast.error(error instanceof Error ? error.message : 'Unable to share this job.');
    } finally {
      setSharing(false);
    }
  };

  if (variant === 'inline') {
    return (
      <>
        <div className={`flex flex-wrap gap-2 ${className || ''}`}>
          <Button
            type="button"
            variant={saved ? 'destructive' : 'outline'}
            onClick={handleWishlistToggle}
            disabled={saving || loading}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />}
            {saved ? 'Saved' : 'Save Job'}
          </Button>
          <Button type="button" variant="outline" onClick={handleShare} disabled={sharing}>
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            Share
          </Button>
        </div>
        <LoginDialog
          open={loginOpen}
          onOpenChange={setLoginOpen}
          title="Sign in to save jobs"
          description="Create an account or sign in to keep a personal wishlist of jobs."
        />
      </>
    );
  }

  return (
    <>
      <div className={`flex items-center gap-2 ${className || ''}`}>
        <Button
          type="button"
          variant={saved ? 'destructive' : 'outline'}
          size="icon"
          onClick={handleWishlistToggle}
          disabled={saving || loading}
          aria-label={saved ? 'Remove from saved jobs' : 'Save job'}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={handleShare}
          disabled={sharing}
          aria-label="Share job"
        >
          {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
        </Button>
      </div>
      <LoginDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        title="Sign in to save jobs"
        description="Create an account or sign in to keep a personal wishlist of jobs."
      />
    </>
  );
}
