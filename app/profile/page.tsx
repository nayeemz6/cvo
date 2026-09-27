'use client';

import { MarketingPreferences } from '@/components/marketing-preferences';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { doc, getDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { ArrowLeft, Briefcase, Crown, Download, Eye, Heart, Loader2, MapPin, RefreshCcw, User2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { db } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import { getLastBuildCvId, setLastBuildCvId } from '@/lib/build-cv-cache';
import {
  DEFAULT_CV_TEMPLATES,
  getCvTemplateLabel,
  normalizeCvTemplateId,
  normalizeCvToolConfig,
  type CvTemplateOption,
} from '@/lib/cv-templates';
import {
  TARGET_INDUSTRY_OPTIONS,
  TARGET_ROLE_OPTIONS,
} from '@/lib/cv-builder-options';
import { hasPremiumAccess, parseFirestoreDate } from '@/lib/premium';
import { userProfileSchema, type UserProfileInput } from '@/lib/schemas';
import { downloadBuildCv, getBuildCv, getPreviewHtml, listBuildCvs, type TemplateId } from '@/lib/services/build-cv-service';
import { openPdfEditHubWindow, sendPdfToPdfEditHub } from '@/lib/pdfedithub-handoff';
import { useUserAuth } from '@/lib/user-auth-context';
import { LoginDialog } from '@/components/auth/login-dialog';

interface SavedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  slug: string;
  type?: string;
  jobType?: string;
  jobTypes?: string[];
}

interface SavedCvDraft {
  id: string;
  label: string;
  status: string;
  templateId: TemplateId;
}

type PublicPageVisibilityResponse = {
  builtIn?: Partial<Record<'jobs', boolean>>;
};

function normalizeSavedCvDrafts(value: unknown, templates: CvTemplateOption[]): SavedCvDraft[] {
  const looksLikeSingleDraft =
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (typeof (value as { id?: unknown }).id === 'string' ||
      typeof (value as { version_name?: unknown }).version_name === 'string' ||
      typeof (value as { user_id?: unknown }).user_id === 'string' ||
      typeof (value as { status?: unknown }).status === 'string');

  const candidates = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? [
          ...(Array.isArray((value as { items?: unknown[] }).items) ? (value as { items: unknown[] }).items : []),
          ...(Array.isArray((value as { results?: unknown[] }).results) ? (value as { results: unknown[] }).results : []),
          ...(Array.isArray((value as { build_cvs?: unknown[] }).build_cvs) ? (value as { build_cvs: unknown[] }).build_cvs : []),
          ...(Array.isArray((value as { cvs?: unknown[] }).cvs) ? (value as { cvs: unknown[] }).cvs : []),
          ...(looksLikeSingleDraft ? [value] : []),
        ]
      : [];

  return candidates
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const record = item as Record<string, unknown>;
      const id =
        typeof record.id === 'string'
          ? record.id
          : typeof record.cv_id === 'string'
            ? record.cv_id
            : null;

      if (!id) {
        return null;
      }

      const versionName =
        typeof record.version_name === 'string'
          ? record.version_name
          : typeof record.versionName === 'string'
            ? record.versionName
            : null;
      const name =
        typeof record.full_name === 'string'
          ? record.full_name
          : typeof record.fullName === 'string'
            ? record.fullName
            : null;
      const role =
        record.target && typeof record.target === 'object' && typeof (record.target as Record<string, unknown>).target_role === 'string'
          ? ((record.target as Record<string, unknown>).target_role as string)
          : null;
      const preferences =
        record.preferences && typeof record.preferences === 'object'
          ? (record.preferences as Record<string, unknown>)
          : {};
      const exportOptions =
        record.export_options && typeof record.export_options === 'object'
          ? (record.export_options as Record<string, unknown>)
          : {};

      return {
        id,
        label: versionName || role || name || 'Saved CV draft',
        status: typeof record.status === 'string' ? record.status : 'draft',
        templateId: normalizeCvTemplateId(exportOptions.template_id ?? preferences.template_id, templates),
      };
    })
    .filter((item): item is SavedCvDraft => Boolean(item));
}

export default function ProfilePage() {
  const router = useRouter();
  const {
    user,
    profile,
    loading,
    updateProfile,
    updateNotificationPreferences,
    sendVerificationLink,
    removeFromWishlist,
    cancelPremiumSubscription,
  } = useUserAuth();
  const [saving, setSaving] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [cancellingSubscription, setCancellingSubscription] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(true);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [activeTab, setActiveTab] = useState<'details' | 'cvs' | 'wishlist'>('details');
  const [loginOpen, setLoginOpen] = useState(false);
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(true);
  const [jobAlertsEnabled, setJobAlertsEnabled] = useState(false);
  const [availableTemplates, setAvailableTemplates] = useState<CvTemplateOption[]>(DEFAULT_CV_TEMPLATES);
  const [savedCvLoading, setSavedCvLoading] = useState(true);
  const [savedCvDrafts, setSavedCvDrafts] = useState<SavedCvDraft[]>([]);
  const [selectedCvId, setSelectedCvId] = useState('');
  const [selectedCvTemplate, setSelectedCvTemplate] = useState<TemplateId>(DEFAULT_CV_TEMPLATES[0].id);
  const [selectedCvPreviewHtml, setSelectedCvPreviewHtml] = useState('');
  const [selectedCvPreviewError, setSelectedCvPreviewError] = useState('');
  const [selectedCvPreviewLoading, setSelectedCvPreviewLoading] = useState(false);
  const [downloadingCv, setDownloadingCv] = useState(false);
  const [viewingCv, setViewingCv] = useState(false);
  const [savedCvRefreshNonce, setSavedCvRefreshNonce] = useState(0);
  const [jobsPageEnabled, setJobsPageEnabled] = useState(true);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<UserProfileInput>({
    resolver: zodResolver(userProfileSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      location: '',
      jobTitle: '',
      targetRole: '',
      targetIndustry: '',
      linkedin: '',
      website: '',
      portfolio: '',
      bio: '',
      avatarUrl: '',
    },
  });

  useEffect(() => {
    if (!loading && !user) {
      setLoginOpen(true);
    }
  }, [loading, user]);

  useEffect(() => {
    if (!profile) {
      return;
    }
    setEmailNotificationsEnabled(profile.notificationPreferences?.emailEnabled ?? true);
    setJobAlertsEnabled(profile.notificationPreferences?.jobAlertsEnabled ?? false);

    reset({
      firstName: profile.firstName || '',
      lastName: profile.lastName || '',
      email: profile.email || '',
      phone: profile.phone || '',
      location: profile.location || '',
      jobTitle: profile.jobTitle || '',
      targetRole: profile.targetRole || profile.jobTitle || '',
      targetIndustry: profile.targetIndustry || '',
      linkedin: profile.linkedin || '',
      website: profile.website || '',
      portfolio: profile.portfolio || '',
      bio: profile.bio || '',
      avatarUrl: profile.avatarUrl || '',
    });
  }, [profile, reset]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const updateTabFromHash = () => {
      if (window.location.hash === '#wishlist') {
        setActiveTab('wishlist');
      } else if (window.location.hash === '#cvs') {
        setActiveTab('cvs');
      } else {
        setActiveTab('details');
      }
    };

    updateTabFromHash();
    window.addEventListener('hashchange', updateTabFromHash);

    return () => window.removeEventListener('hashchange', updateTabFromHash);
  }, []);

  useEffect(() => {
    let active = true;

    const loadPageVisibility = async () => {
      try {
        const response = await fetch('/api/public/page-visibility', { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(`Failed to load page visibility: ${response.status}`);
        }

        const payload = (await response.json()) as PublicPageVisibilityResponse;
        if (!active) {
          return;
        }

        setJobsPageEnabled(payload.builtIn?.jobs !== false);
      } catch (error) {
        console.error('Error fetching page visibility:', error);
        if (active) {
          setJobsPageEnabled(true);
        }
      }
    };

    void loadPageVisibility();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!jobsPageEnabled && activeTab === 'wishlist') {
      setActiveTab('details');
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/profile');
      }
    }
  }, [activeTab, jobsPageEnabled]);

  useEffect(() => {
    const fetchSavedJobs = async () => {
      if (!profile?.wishlistedJobs?.length) {
        setSavedJobs([]);
        setWishlistLoading(false);
        return;
      }

      setWishlistLoading(true);
      try {
        const docs = await Promise.all(
          profile.wishlistedJobs.map(async (jobId) => {
            const jobDoc = await getDoc(doc(db, 'jobs', jobId));
            if (!jobDoc.exists()) {
              return null;
            }

            return {
              id: jobDoc.id,
              ...(jobDoc.data() as Omit<SavedJob, 'id'>),
            };
          })
        );

        setSavedJobs(docs.filter(Boolean) as SavedJob[]);
      } catch (error) {
        console.error('Error fetching saved jobs:', error);
        toast.error('Unable to load saved jobs right now.');
      } finally {
        setWishlistLoading(false);
      }
    };

    fetchSavedJobs();
  }, [profile?.wishlistedJobs]);

  useEffect(() => {
    let active = true;

    const loadTemplateSettings = async () => {
      try {
        const templateSnap = await getDoc(doc(db, 'site_config', 'cv_tools'));

        if (!active) {
          return;
        }

        setAvailableTemplates(
          templateSnap.exists() ? normalizeCvToolConfig(templateSnap.data()).templates : DEFAULT_CV_TEMPLATES
        );
      } catch {
        if (active) {
          setAvailableTemplates(DEFAULT_CV_TEMPLATES);
        }
      }
    };

    void loadTemplateSettings();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadSavedCvs = async () => {
      if (loading) {
        return;
      }

      if (!user) {
        setSavedCvDrafts([]);
        setSelectedCvId('');
        setSavedCvLoading(false);
        return;
      }

      setSavedCvLoading(true);

      try {
        const response = await listBuildCvs();
        const drafts = normalizeSavedCvDrafts(response, availableTemplates);

        if (!active) {
          return;
        }

        setSavedCvDrafts(drafts);

        if (drafts.length > 0) {
          const cachedCvId = getLastBuildCvId(user.uid);
          const resolvedCvId =
            (cachedCvId && drafts.some((draft) => draft.id === cachedCvId) ? cachedCvId : null) ||
            drafts[0].id;
          const resolvedDraft = drafts.find((draft) => draft.id === resolvedCvId) || drafts[0];
          setSelectedCvId((current) => (current && drafts.some((draft) => draft.id === current) ? current : resolvedCvId));
          setSelectedCvTemplate(resolvedDraft.templateId);
          setLastBuildCvId(user.uid, resolvedCvId);
        } else {
          const cachedCvId = getLastBuildCvId(user.uid);
          const fallbackCvId = cachedCvId || user.uid;

          if (fallbackCvId) {
            try {
              const draftDetails = await getBuildCv(fallbackCvId);
              const draftRecord = draftDetails && typeof draftDetails === 'object' ? (draftDetails as Record<string, unknown>) : {};
              const preferences =
                draftRecord.preferences && typeof draftRecord.preferences === 'object'
                  ? (draftRecord.preferences as Record<string, unknown>)
                  : {};
              const exportOptions =
                draftRecord.export_options && typeof draftRecord.export_options === 'object'
                  ? (draftRecord.export_options as Record<string, unknown>)
                  : {};
              const templateId = normalizeCvTemplateId(exportOptions.template_id ?? preferences.template_id, availableTemplates);
              const normalizedDraft =
                normalizeSavedCvDrafts([{ id: fallbackCvId, ...draftRecord }], availableTemplates)[0] || {
                  id: fallbackCvId,
                  label: 'Saved CV draft',
                  status: typeof draftRecord.status === 'string' ? draftRecord.status : 'draft',
                  templateId,
                };
              setSavedCvDrafts([{ ...normalizedDraft, templateId }]);
              setSelectedCvId(fallbackCvId);
              setSelectedCvTemplate(templateId);
              setLastBuildCvId(user.uid, fallbackCvId);
            } catch {
              setSelectedCvId('');
              setSelectedCvPreviewHtml('');
              setLastBuildCvId(user.uid, '');
            }
          } else {
            setSelectedCvId('');
            setSelectedCvPreviewHtml('');
          }
        }
      } catch {
        if (active) {
          setSavedCvDrafts([]);
          setSelectedCvId('');
          setSelectedCvPreviewHtml('');
        }
      } finally {
        if (active) {
          setSavedCvLoading(false);
        }
      }
    };

    void loadSavedCvs();

    return () => {
      active = false;
    };
  }, [availableTemplates, loading, savedCvRefreshNonce, user]);

  useEffect(() => {
    let active = true;

    const loadSelectedCvPreview = async () => {
      if (!selectedCvId) {
        setSelectedCvPreviewHtml('');
        setSelectedCvPreviewError('');
        return;
      }

      setSelectedCvPreviewLoading(true);
      setSelectedCvPreviewError('');

      try {
        const draftDetails = await getBuildCv(selectedCvId);
        const draftRecord = draftDetails && typeof draftDetails === 'object' ? (draftDetails as Record<string, unknown>) : {};
        const preferences =
          draftRecord.preferences && typeof draftRecord.preferences === 'object'
            ? (draftRecord.preferences as Record<string, unknown>)
            : {};
        const exportOptions =
          draftRecord.export_options && typeof draftRecord.export_options === 'object'
            ? (draftRecord.export_options as Record<string, unknown>)
            : {};
        const resolvedTemplate = normalizeCvTemplateId(
          exportOptions.template_id ?? preferences.template_id ?? selectedCvTemplate,
          availableTemplates
        );
        const previewHtml = await getPreviewHtml(selectedCvId, resolvedTemplate);

        if (!active) {
          return;
        }

        setSelectedCvTemplate(resolvedTemplate);
        setSelectedCvPreviewHtml(previewHtml);
        setLastBuildCvId(user?.uid, selectedCvId);
      } catch (error) {
        if (active) {
          setSelectedCvPreviewHtml('');
          setSelectedCvPreviewError(getErrorMessage(error));
        }
      } finally {
        if (active) {
          setSelectedCvPreviewLoading(false);
        }
      }
    };

    void loadSelectedCvPreview();

    return () => {
      active = false;
    };
  }, [availableTemplates, selectedCvId, selectedCvTemplate, user?.uid]);

  useEffect(() => {
    setSelectedCvTemplate((current) => normalizeCvTemplateId(current, availableTemplates));
  }, [availableTemplates]);

  const handleDownloadSavedCv = async () => {
    if (!selectedCvId) {
      return;
    }

    setSelectedCvPreviewError('');
    setDownloadingCv(true);

    try {
      const result = await downloadBuildCv(selectedCvId, selectedCvTemplate);

      if (result.mode === 'url') {
        window.open(result.url, '_blank', 'noopener,noreferrer');
        return;
      }

      const objectUrl = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setSelectedCvPreviewError(getErrorMessage(error));
    } finally {
      setDownloadingCv(false);
    }
  };

  const handleViewSavedCv = async () => {
    if (!selectedCvId) {
      return;
    }

    setSelectedCvPreviewError('');
    setViewingCv(true);

    let target: ReturnType<typeof openPdfEditHubWindow> | null = null;

    try {
      target = openPdfEditHubWindow('cv.pdf');
      const result = await downloadBuildCv(selectedCvId, selectedCvTemplate);
      await sendPdfToPdfEditHub(target, result);
    } catch (error) {
      target?.popup.close();
      setSelectedCvPreviewError(getErrorMessage(error));
    } finally {
      setViewingCv(false);
    }
  };

  const fullName = useMemo(() => {
    if (!profile) {
      return 'User';
    }

    return profile.displayName || `${profile.firstName} ${profile.lastName}`.trim() || 'User';
  }, [profile]);

  const hasActivePremium = useMemo(() => hasPremiumAccess(profile), [profile]);
  const isCancelledPremium = profile?.subscriptionStatus === 'cancelled';
  const hasManagedSubscription = Boolean(profile?.subscriptionId);

  const premiumExpiryLabel = useMemo(() => {
    const parsedDate = parseFirestoreDate(profile?.premiumExpiry);

    if (!parsedDate) {
      return 'No renewal date set';
    }

    return parsedDate.toLocaleDateString();
  }, [profile?.premiumExpiry]);

  const onSubmit = async (values: UserProfileInput) => {
    setSaving(true);
    try {
      await updateProfile({
        firstName: values.firstName,
        lastName: values.lastName,
        phone: values.phone || '',
        location: values.location || '',
        jobTitle: values.jobTitle || '',
        targetRole: values.targetRole || '',
        targetIndustry: values.targetIndustry || '',
        linkedin: values.linkedin || '',
        website: values.website || '',
        portfolio: values.portfolio || '',
        bio: values.bio || '',
        avatarUrl: values.avatarUrl || '',
      });
      toast.success('Profile updated.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update your profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnsave = async (jobId: string) => {
    try {
      await removeFromWishlist(jobId);
      toast.success('Removed from saved jobs.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to remove this saved job.');
    }
  };

  const handleSaveNotifications = async () => {
    setSavingNotifications(true);
    try {
      await updateNotificationPreferences({
        emailEnabled: emailNotificationsEnabled,
        jobAlertsEnabled,
      });
      toast.success('Notification preferences updated.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update notification preferences.');
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleSendVerification = async () => {
    setSendingVerification(true);
    try {
      await sendVerificationLink();
      toast.success('Verification email sent.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to send verification email.');
    } finally {
      setSendingVerification(false);
    }
  };

  const handleCancelRenewal = async () => {
    if (!hasManagedSubscription || cancellingSubscription) {
      return;
    }

    setCancellingSubscription(true);
    try {
      await cancelPremiumSubscription();
      setCancelDialogOpen(false);
      toast.success('Automatic renewal has been cancelled.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to cancel automatic renewal right now.');
    } finally {
      setCancellingSubscription(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12">
        <div className="space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </main>
    );
  }

  if (!user || !profile) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
        <>
          <div className="text-center text-muted-foreground">
            <p className="mb-2">Sign in to access your profile and saved jobs.</p>
            <Button onClick={() => setLoginOpen(true)}>Open Sign In</Button>
          </div>
          <LoginDialog
            open={loginOpen}
            onOpenChange={(open) => {
              setLoginOpen(open);
              if (!open) {
                router.push('/');
              }
            }}
          />
        </>
      </main>
    );
  }

  return (
    <>
      <main className="mx-auto max-w-6xl px-4 py-12">
        <div className="mb-8 space-y-2">
          <Button asChild variant="ghost" className="mb-2 px-0">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" />
              Back to Home
            </Link>
          </Button>
          <h1 className="font-serif text-4xl">My Profile</h1>
          <p className="max-w-2xl text-muted-foreground">
            {jobsPageEnabled
              ? 'Manage your account details and keep track of the jobs you have saved.'
              : 'Manage your account details, preferences, and saved CV drafts.'}
          </p>
        </div>

        <Tabs value={activeTab} className="space-y-6">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-2 rounded-xl bg-transparent p-0">
          <TabsTrigger value="details" onClick={() => {
            setActiveTab('details');
            if (typeof window !== 'undefined') {
              window.history.replaceState(null, '', '/profile');
            }
          }}>
            <User2 className="h-4 w-4" />
            My Details
          </TabsTrigger>
          <TabsTrigger value="cvs" onClick={() => {
            setActiveTab('cvs');
            if (typeof window !== 'undefined') {
              window.history.replaceState(null, '', '/profile#cvs');
            }
          }}>
            <Briefcase className="h-4 w-4" />
            Saved CVs
          </TabsTrigger>
          {jobsPageEnabled ? (
            <TabsTrigger value="wishlist" onClick={() => {
              setActiveTab('wishlist');
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', '/profile#wishlist');
              }
            }}>
              <Heart className="h-4 w-4" />
              Saved Jobs
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="details">
          <div className="space-y-6">
            {hasActivePremium ? (
              <Card className="border-yellow-300 bg-yellow-50/60">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Crown className="h-5 w-5 text-yellow-600" />
                    Premium Subscription
                  </CardTitle>
                  <CardDescription>
                    {isCancelledPremium
                      ? 'Your premium access stays active until your current billing period ends.'
                      : 'You currently have premium access and it will renew automatically on the date below.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-sm text-muted-foreground">
                    <p>
                      Status:{' '}
                      <span className="font-medium text-foreground">
                        {isCancelledPremium ? 'Cancels at period end' : 'Active'}
                      </span>
                    </p>
                    <p>Plan: <span className="font-medium text-foreground capitalize">{profile.premiumInterval || 'monthly'}</span></p>
                    <p>
                      {isCancelledPremium ? 'Access until' : 'Renews'}:{' '}
                      <span className="font-medium text-foreground">{premiumExpiryLabel}</span>
                    </p>
                  </div>
                  {isCancelledPremium ? (
                    <div className="space-y-2 text-right">
                      <Button variant="outline" disabled>
                        Renewal Cancelled
                      </Button>
                      <p className="max-w-xs text-xs text-muted-foreground">
                        Your premium access will remain active until the date above.
                      </p>
                    </div>
                  ) : hasManagedSubscription ? (
                    <div className="space-y-2 text-right">
                      <Button
                        variant="outline"
                        onClick={() => setCancelDialogOpen(true)}
                        disabled={cancellingSubscription}
                      >
                        {cancellingSubscription ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Cancel Renewal
                      </Button>
                      <p className="max-w-xs text-xs text-muted-foreground">
                        Automatic renewal is enabled for this premium plan.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 text-right">
                      <Button variant="outline" disabled>
                        Premium granted manually
                      </Button>
                      <p className="max-w-xs text-xs text-muted-foreground">
                        This premium access is active without an automatic renewal schedule.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>{fullName}</CardTitle>
                <CardDescription>{profile.email}</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-6" onSubmit={handleSubmit(onSubmit)}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="firstName">First name</Label>
                      <Input id="firstName" {...register('firstName')} />
                      {errors.firstName ? <p className="text-sm text-destructive">{errors.firstName.message}</p> : null}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName">Last name</Label>
                      <Input id="lastName" {...register('lastName')} />
                      {errors.lastName ? <p className="text-sm text-destructive">{errors.lastName.message}</p> : null}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" {...register('email')} readOnly className="bg-muted/40" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="phone">Phone</Label>
                      <Input id="phone" placeholder="+44 20 7946 0958" {...register('phone')} />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="location">Location</Label>
                      <Input id="location" placeholder="London, UK" {...register('location')} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="targetRole">Target Role</Label>
                      <Input id="targetRole" placeholder="Software Engineer" {...register('targetRole')} />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <p className="text-sm font-medium text-foreground">Popular target roles</p>
                    <div className="flex flex-wrap gap-2">
                      {TARGET_ROLE_OPTIONS.map((role) => (
                        <button
                          key={role}
                          type="button"
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            watch('targetRole') === role
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border text-muted-foreground hover:border-primary hover:text-foreground'
                          }`}
                          onClick={() => {
                            setValue('targetRole', role, { shouldDirty: true })
                          }}
                        >
                          {role}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="targetIndustry">Target Industry</Label>
                    <Input id="targetIndustry" placeholder="Technology" {...register('targetIndustry')} />
                  </div>

                  <div className="space-y-3">
                    <p className="text-sm font-medium text-foreground">Popular target industries</p>
                    <div className="flex flex-wrap gap-2">
                      {TARGET_INDUSTRY_OPTIONS.map((industry) => (
                        <button
                          key={industry}
                          type="button"
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            watch('targetIndustry') === industry
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border text-muted-foreground hover:border-primary hover:text-foreground'
                          }`}
                          onClick={() => setValue('targetIndustry', industry, { shouldDirty: true })}
                        >
                          {industry}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="linkedin">LinkedIn</Label>
                      <Input id="linkedin" placeholder="https://linkedin.com/in/yourname" {...register('linkedin')} />
                      {errors.linkedin ? <p className="text-sm text-destructive">{errors.linkedin.message}</p> : null}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="website">GitHub</Label>
                      <Input id="website" placeholder="https://github.com/yourname" {...register('website')} />
                      {errors.website ? <p className="text-sm text-destructive">{errors.website.message}</p> : null}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="portfolio">Portfolio</Label>
                    <Input id="portfolio" placeholder="https://portfolio.example.com" {...register('portfolio')} />
                    {errors.portfolio ? <p className="text-sm text-destructive">{errors.portfolio.message}</p> : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="bio">Bio</Label>
                    <Textarea id="bio" rows={5} placeholder="Tell employers a little about yourself." {...register('bio')} />
                    {errors.bio ? <p className="text-sm text-destructive">{errors.bio.message}</p> : null}
                  </div>

                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save Details
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>Choose how you want account and subscription updates delivered.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!user.emailVerified ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p>Your email address is not verified yet. Please verify it to keep account emails working smoothly.</p>
                      <Button type="button" variant="outline" onClick={handleSendVerification} disabled={sendingVerification}>
                        {sendingVerification ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Resend Verification
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center justify-between rounded-xl border p-4">
                  <div>
                    <p className="font-medium text-foreground">Email notifications</p>
                    <p className="text-sm text-muted-foreground">Receive emails for signup, premium, and account status updates.</p>
                  </div>
                  <Switch checked={emailNotificationsEnabled} onCheckedChange={setEmailNotificationsEnabled} />
                </div>

                <div className="flex items-center justify-between rounded-xl border p-4">
                  <div>
                    <p className="font-medium text-foreground">Job alert emails</p>
                    <p className="text-sm text-muted-foreground">Receive new job emails only when you opt in here.</p>
                  </div>
                  <Switch checked={jobAlertsEnabled} onCheckedChange={setJobAlertsEnabled} />
                </div>

                <Button type="button" onClick={handleSaveNotifications} disabled={savingNotifications}>
                  {savingNotifications ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save Notification Settings
                </Button>
              </CardContent>
            </Card>

            <MarketingPreferences />

            <Card className="border-destructive/20 bg-destructive/5">
              <CardHeader>
                <CardTitle>Danger Zone</CardTitle>
                <CardDescription>
                  Permanently delete your account, saved jobs, and profile access from a dedicated confirmation page.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-2xl text-sm text-muted-foreground">
                  This action is irreversible. You will be asked to confirm why you are leaving and verify the account email before deletion.
                </p>
                <Button asChild variant="destructive">
                  <Link href="/profile/delete-account">Delete Account</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="cvs">
          <Card>
            <CardHeader>
              <CardTitle>Saved CVs</CardTitle>
              <CardDescription>
                Your saved Build CV drafts appear here and use the backend preview with the chosen PDF template style.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {savedCvLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <Skeleton className="h-[28rem] w-full rounded-xl" />
                </div>
              ) : savedCvDrafts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                  No saved CV drafts yet. Save a draft in Build CV and it will appear here.
                </div>
              ) : (
                <>
                  <div className="grid gap-4 md:grid-cols-[minmax(0,18rem)_1fr]">
                    <div className="space-y-4">
                      <div className="rounded-xl border border-border px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <Label>Saved drafts</Label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2"
                            onClick={() => setSavedCvRefreshNonce((current) => current + 1)}
                            disabled={savedCvLoading}
                          >
                            <RefreshCcw className={`h-4 w-4 ${savedCvLoading ? 'animate-spin' : ''}`} />
                          </Button>
                        </div>
                        <div className="mt-3 space-y-2">
                          {savedCvDrafts.map((draft) => {
                            const isSelected = draft.id === selectedCvId;

                            return (
                              <button
                                key={draft.id}
                                type="button"
                                onClick={() => {
                                  setSelectedCvId(draft.id);
                                  setSelectedCvTemplate(draft.templateId);
                                }}
                                className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                                  isSelected ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/40'
                                }`}
                              >
                                <p className="text-sm font-medium text-foreground">{draft.label}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {draft.status} · {getCvTemplateLabel(draft.templateId, availableTemplates)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-xl border border-border px-4 py-3">
                        <Label>Saved template</Label>
                        <p className="mt-2 text-sm font-medium text-foreground">
                          {getCvTemplateLabel(selectedCvTemplate, availableTemplates)}
                        </p>
                        <Button
                          type="button"
                          variant="link"
                          className="mt-1 h-auto px-0 text-sm"
                          onClick={() => router.push('/cvoptimizer?tab=build')}
                        >
                          Change template
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleViewSavedCv}
                          disabled={!selectedCvId || viewingCv || downloadingCv}
                        >
                          {viewingCv ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                          View CV
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleDownloadSavedCv}
                          disabled={!selectedCvId || downloadingCv || viewingCv}
                        >
                          {downloadingCv ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                          Download CV
                        </Button>
                      </div>

                      {selectedCvPreviewError ? <p className="text-sm text-destructive">{selectedCvPreviewError}</p> : null}

                      {selectedCvPreviewLoading ? (
                        <div className="flex min-h-[32rem] items-center justify-center rounded-xl border border-border bg-muted/40">
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                      ) : selectedCvPreviewHtml ? (
                        <iframe
                          title="Saved CV preview"
                          srcDoc={selectedCvPreviewHtml}
                          className="min-h-[32rem] w-full rounded-xl border border-border bg-white"
                        />
                      ) : (
                        <div className="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground">
                          Select a saved CV to load its backend-generated preview.
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {jobsPageEnabled ? (
        <TabsContent value="wishlist">
          <Card>
            <CardHeader>
              <CardTitle>Saved Jobs</CardTitle>
              <CardDescription>Keep the roles you want to revisit in one place.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {wishlistLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-24 w-full rounded-xl" />
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
              ) : savedJobs.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center">
                  <p className="mb-4 text-sm text-muted-foreground">You have not saved any jobs yet.</p>
                  <Button asChild>
                    <Link href="/jobs">Browse Jobs</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {savedJobs.map((job) => {
                    const jobTypeLabel =
                      job.jobTypes && job.jobTypes.length > 0 ? job.jobTypes.join(', ') : job.type || job.jobType || 'Role';

                    return (
                      <div key={job.id} className="flex flex-col gap-4 rounded-xl border p-5 md:flex-row md:items-center md:justify-between">
                        <div className="space-y-2">
                          <Link href={`/jobs/${job.slug}`} className="font-semibold text-foreground hover:text-primary">
                            {job.title}
                          </Link>
                          <p className="text-sm text-muted-foreground">{job.company}</p>
                          <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <MapPin className="h-4 w-4" />
                              {job.location}
                            </span>
                            <span className="flex items-center gap-1">
                              <Briefcase className="h-4 w-4" />
                              {jobTypeLabel}
                            </span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" asChild>
                            <Link href={`/jobs/${job.slug}`}>View Job</Link>
                          </Button>
                          <Button variant="destructive" onClick={() => handleUnsave(job.id)}>
                            Remove
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        ) : null}
        </Tabs>
      </main>

      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader className="space-y-3">
            <AlertDialogTitle className="font-serif text-2xl">Cancel automatic renewal?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6 text-muted-foreground">
              Your premium access will stay active until the end of the current billing period. You can still use all
              premium features until then.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/80 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
            Renewal will be turned off, but your current access will not end immediately.
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancellingSubscription}>Keep renewal</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleCancelRenewal();
              }}
              disabled={cancellingSubscription}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancellingSubscription ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Cancel renewal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
