'use client';

import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  type DocumentData,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type UpdateData,
  updateDoc,
} from 'firebase/firestore';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { auth, db, googleProvider } from '@/lib/firebase';
import { ApiError } from '@/lib/api-utils';
import { apiRequest } from '@/lib/api-client';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  mergeNotificationPreferences,
  type NotificationPreferences,
  queueNotification,
} from '@/lib/notifications';
import { cancelPremiumSubscriptionRequest } from '@/lib/services/premium-service';
import type { PremiumInterval } from '@/lib/premium';
import { chooseMarketingPreference } from '@/lib/marketing';
import { toast } from 'sonner';

export interface UserProfile {
  uid: string;
  email: string;
  emailVerified?: boolean;
  deviceType?: string;
  notificationPreferences?: NotificationPreferences;
  firstName: string;
  lastName: string;
  displayName: string;
  phone: string;
  location: string;
  jobTitle: string;
  targetRole?: string;
  targetIndustry?: string;
  defaultCoverLetterTone?: 'formal' | 'confident' | 'concise';
  cvMode?: 'technology' | 'general';
  linkedin?: string;
  website?: string;
  portfolio?: string;
  bio: string;
  avatarUrl: string;
  wishlistedJobs: string[];
  hasBuiltCv?: boolean;
  firstCvCreatedAt?: unknown;
  role: 'user';
  active: boolean;
  isPremium?: boolean;
  premiumSince?: unknown;
  premiumExpiry?: unknown;
  premiumInterval?: PremiumInterval | null;
  subscriptionId?: string | null;
  subscriptionStatus?: string | null;
  termsAcceptedAt?: unknown;
  termsVersion?: string | null;
  privacyPolicyAcknowledgedAt?: unknown;
  privacyPolicyVersion?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastLoginAt?: unknown;
}

interface UserProfileUpdate {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  phone?: string;
  location?: string;
  jobTitle?: string;
  targetRole?: string;
  targetIndustry?: string;
  defaultCoverLetterTone?: 'formal' | 'confident' | 'concise';
  cvMode?: 'technology' | 'general';
  linkedin?: string;
  website?: string;
  portfolio?: string;
  bio?: string;
  avatarUrl?: string;
}

interface SignUpInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  acceptedTerms: true;
  marketingOptIn?: boolean;
}

interface PolicyAgreement {
  acceptedTerms: true;
}

interface DeleteAccountInput {
  reason: string;
  feedback?: string;
}

interface DeleteAccountResponseEnvelope {
  success?: boolean;
  data?: {
    deleted?: boolean;
  };
  error?: string | null;
}

interface UserAuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  registrationInProgress: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<void>;
  signInWithGoogle: (agreement?: PolicyAgreement) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (updates: UserProfileUpdate) => Promise<void>;
  updateNotificationPreferences: (updates: Partial<NotificationPreferences>) => Promise<void>;
  sendVerificationLink: () => Promise<void>;
  addToWishlist: (jobId: string) => Promise<void>;
  removeFromWishlist: (jobId: string) => Promise<void>;
  isWishlisted: (jobId: string) => boolean;
  deleteAccount: (input: DeleteAccountInput) => Promise<void>;
  cancelPremiumSubscription: () => Promise<void>;
  updatePremiumSubscriptionPlan: (interval: PremiumInterval) => Promise<void>;
}

const UserAuthContext = createContext<UserAuthContextValue | undefined>(undefined);

const TERMS_VERSION = '2026-06-19';
const PRIVACY_POLICY_VERSION = '2026-06-19';

function mapFirebaseAuthError(error: unknown) {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return new Error('Incorrect password.');
  }

  if (code === 'auth/user-not-found') {
    return new Error('No account was found with that email address.');
  }

  if (code === 'auth/invalid-email') {
    return new Error('Please enter a valid email address.');
  }

  if (code === 'auth/email-already-in-use') {
    return new Error('An account with this email already exists.');
  }

  if (code === 'auth/weak-password') {
    return new Error('Password is too weak. Please choose a stronger password.');
  }

  if (code === 'auth/network-request-failed') {
    return new Error('Unable to reach Firebase right now. Please check your connection and try again.');
  }

  if (code === 'auth/requires-recent-login') {
    return new Error('For security reasons, please sign out, sign back in, and try deleting your account again.');
  }

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'Google sign-in is blocked for this site because the hosted domain is not authorized in Firebase Authentication. Add this App Hosting domain to Firebase Auth > Settings > Authorized domains and try again.'
    );
  }

  return error;
}

function splitDisplayName(name: string | null) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { firstName: '', lastName: '' };
  }

  const parts = trimmed.split(/\s+/);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
  };
}

async function ensureUserProfile(user: User, agreement?: PolicyAgreement) {
  const profileRef = doc(db, 'users', user.uid);
  const profileSnap = await getDoc(profileRef);
  const nameParts = splitDisplayName(user.displayName);
  const baseDisplayName = user.displayName || [nameParts.firstName, nameParts.lastName].filter(Boolean).join(' ').trim();

  if (!profileSnap.exists()) {
    const newProfile: Omit<UserProfile, 'createdAt' | 'updatedAt' | 'lastLoginAt'> & {
      createdAt: unknown;
      updatedAt: unknown;
      lastLoginAt: unknown;
    } = {
      uid: user.uid,
      email: user.email || '',
      emailVerified: user.emailVerified,
      deviceType: 'web',
      notificationPreferences: DEFAULT_NOTIFICATION_PREFERENCES,
      firstName: nameParts.firstName,
      lastName: nameParts.lastName,
      displayName: baseDisplayName || user.email?.split('@')[0] || 'User',
      phone: '',
      location: '',
      jobTitle: '',
      targetRole: '',
      targetIndustry: '',
      defaultCoverLetterTone: 'confident',
      cvMode: 'technology',
      linkedin: '',
      website: '',
      portfolio: '',
      bio: '',
      avatarUrl: user.photoURL || '',
      wishlistedJobs: [],
      role: 'user',
      active: true,
      isPremium: false,
      premiumSince: null,
      premiumExpiry: null,
      premiumInterval: null,
      subscriptionId: null,
      subscriptionStatus: null,
      termsAcceptedAt: agreement ? serverTimestamp() : null,
      termsVersion: agreement ? TERMS_VERSION : null,
      privacyPolicyAcknowledgedAt: agreement ? serverTimestamp() : null,
      privacyPolicyVersion: agreement ? PRIVACY_POLICY_VERSION : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    };

    await setDoc(profileRef, newProfile);
    await queueNotification({
      userId: user.uid,
      email: user.email || '',
      type: 'signup_welcome',
      title: 'Welcome to CVOPTIMIZER',
      message: 'Your account has been created successfully.',
      preferences: newProfile.notificationPreferences,
    });
    return {
      ...newProfile,
      createdAt: undefined,
      updatedAt: undefined,
      lastLoginAt: undefined,
    } as UserProfile;
  }

  const currentProfile = profileSnap.data() as UserProfile;
  const syncPayload: UpdateData<DocumentData> = {
    email: user.email || currentProfile.email || '',
    emailVerified: user.emailVerified,
    avatarUrl: user.photoURL || currentProfile.avatarUrl || '',
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  };

  if (!currentProfile.deviceType) {
    syncPayload.deviceType = 'web';
  }

  if (!currentProfile.displayName) {
    syncPayload.displayName = baseDisplayName || currentProfile.email?.split('@')[0] || 'User';
  }

  if (!currentProfile.firstName && nameParts.firstName) {
    syncPayload.firstName = nameParts.firstName;
  }

  if (!currentProfile.lastName && nameParts.lastName) {
    syncPayload.lastName = nameParts.lastName;
  }

  if (agreement?.acceptedTerms && !currentProfile.termsAcceptedAt) {
    syncPayload.termsAcceptedAt = serverTimestamp();
    syncPayload.termsVersion = TERMS_VERSION;
    syncPayload.privacyPolicyAcknowledgedAt = serverTimestamp();
    syncPayload.privacyPolicyVersion = PRIVACY_POLICY_VERSION;
  }

  await updateDoc(profileRef, syncPayload);

  return {
    ...currentProfile,
    ...syncPayload,
  } as UserProfile;
}

export function UserAuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [registrationInProgress, setRegistrationInProgress] = useState(false);

  useEffect(() => {
    if (pathname?.startsWith('/admin')) {
      setProfile(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
      unsubscribeProfile?.();
      unsubscribeProfile = null;

      if (!currentUser) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setUser(currentUser);

      try {
        const ensuredProfile = await ensureUserProfile(currentUser);
        if (!ensuredProfile.active) {
          await signOut(auth);
          setUser(null);
          setProfile(null);
          return;
        }
        setProfile(ensuredProfile);
        unsubscribeProfile = onSnapshot(doc(db, 'users', currentUser.uid), (profileSnapshot) => {
          if (!profileSnapshot.exists()) {
            setProfile(null);
            return;
          }

          const liveProfile = profileSnapshot.data() as UserProfile;
          if (liveProfile.active === false) {
            void signOut(auth);
            setUser(null);
            setProfile(null);
            return;
          }

          setProfile({
            ...liveProfile,
            uid: currentUser.uid,
          email: liveProfile.email || currentUser.email || '',
          emailVerified: currentUser.emailVerified,
        });
        });
      } catch (error) {
        console.error('Error loading user profile:', error);
        setProfile(null);
      } finally {
        setLoading(false);
      }
    });

    return () => {
      unsubscribeProfile?.();
      unsubscribe();
    };
  }, [pathname]);

  const value = useMemo<UserAuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      registrationInProgress,
      async signIn(email, password) {
        try {
          const credentials = await signInWithEmailAndPassword(auth, email, password);
          await credentials.user.getIdToken(true);
          const ensuredProfile = await ensureUserProfile(credentials.user);

          if (!ensuredProfile.active) {
            await signOut(auth);
            throw new Error('Your account is currently inactive. Please contact support.');
          }

          setUser(credentials.user);
          setProfile(ensuredProfile);
        } catch (error) {
          throw mapFirebaseAuthError(error);
        }
      },
      async signUp(input) {
        setRegistrationInProgress(true);
        try {
          const credentials = await createUserWithEmailAndPassword(auth, input.email, input.password);
          const displayName = `${input.firstName} ${input.lastName}`.trim();

          if (displayName) {
            await updateFirebaseProfile(credentials.user, { displayName });
          }

          const profileRef = doc(db, 'users', credentials.user.uid);
          const payload = {
            uid: credentials.user.uid,
            email: input.email,
            emailVerified: credentials.user.emailVerified,
            deviceType: 'web',
            notificationPreferences: DEFAULT_NOTIFICATION_PREFERENCES,
            firstName: input.firstName,
            lastName: input.lastName,
            displayName: displayName || input.email.split('@')[0],
            phone: '',
            location: '',
            jobTitle: '',
            targetRole: '',
            targetIndustry: '',
            defaultCoverLetterTone: 'confident' as const,
            cvMode: 'technology' as const,
            linkedin: '',
            website: '',
            portfolio: '',
            bio: '',
            avatarUrl: credentials.user.photoURL || '',
            wishlistedJobs: [],
            role: 'user' as const,
            active: true,
            isPremium: false,
            premiumSince: null,
            premiumExpiry: null,
            premiumInterval: null,
            subscriptionId: null,
            subscriptionStatus: null,
            termsAcceptedAt: serverTimestamp(),
            termsVersion: TERMS_VERSION,
            privacyPolicyAcknowledgedAt: serverTimestamp(),
            privacyPolicyVersion: PRIVACY_POLICY_VERSION,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          };

          await setDoc(profileRef, payload);
          try {
            await chooseMarketingPreference(input.marketingOptIn === true ? 'subscribe' : 'decline', 'email_signup');
          } catch {
            // An optional marketing failure must never turn account creation into a failure.
            toast.warning('Your account is ready, but your email preference could not be saved. Review Email Preferences in your profile.');
          }
          await sendEmailVerification(credentials.user);
          await queueNotification({
            userId: credentials.user.uid,
            email: input.email,
            type: 'signup_welcome',
            title: 'Welcome to CVOPTIMIZER',
            message: 'Your account has been created successfully.',
            preferences: payload.notificationPreferences,
          });
          await queueNotification({
            userId: credentials.user.uid,
            email: input.email,
            type: 'email_verification',
            title: 'Verify your email address',
            message: 'A verification link has been sent to your email address.',
            preferences: payload.notificationPreferences,
          });
          setUser(credentials.user);
          setProfile({
            ...payload,
            createdAt: undefined,
            updatedAt: undefined,
            lastLoginAt: undefined,
          });
        } catch (error) {
          throw mapFirebaseAuthError(error);
        } finally {
          setRegistrationInProgress(false);
        }
      },
      async signInWithGoogle(agreement) {
        try {
          googleProvider.setCustomParameters({ prompt: 'select_account' });
          const result = await signInWithPopup(auth, googleProvider as GoogleAuthProvider);
          const isNewUser = getAdditionalUserInfo(result)?.isNewUser === true;

          await result.user.getIdToken(true);
          const ensuredProfile = await ensureUserProfile(result.user, isNewUser ? agreement : undefined);

          if (!ensuredProfile.active) {
            await signOut(auth);
            throw new Error('Your account is currently inactive. Please contact support.');
          }

          setUser(result.user);
          setProfile(ensuredProfile);
        } catch (error) {
          throw mapFirebaseAuthError(error);
        }
      },
      async sendResetEmail(email) {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (error) {
          throw mapFirebaseAuthError(error);
        }
      },
      async logout() {
        await signOut(auth);
        setUser(null);
        setProfile(null);
      },
      async updateProfile(updates) {
        if (!user) {
          throw new Error('You must be signed in to update your profile.');
        }

        const profileRef = doc(db, 'users', user.uid);
        const currentFirstName = updates.firstName ?? profile?.firstName ?? '';
        const currentLastName = updates.lastName ?? profile?.lastName ?? '';
        const nextDisplayName =
          updates.displayName ??
          [currentFirstName, currentLastName].filter(Boolean).join(' ').trim() ??
          profile?.displayName ??
          user.displayName ??
          '';

        const payload: UpdateData<DocumentData> = {
          ...updates,
          displayName: nextDisplayName || profile?.displayName || user.displayName || user.email?.split('@')[0] || 'User',
          updatedAt: serverTimestamp(),
        };

        await updateDoc(profileRef, payload);

        if (payload.displayName !== user.displayName || payload.avatarUrl !== user.photoURL) {
          await updateFirebaseProfile(user, {
            displayName: String(payload.displayName),
            photoURL: typeof payload.avatarUrl === 'string' ? payload.avatarUrl : user.photoURL,
          });
        }

        setProfile((currentProfile) =>
          currentProfile
            ? {
                ...currentProfile,
                ...payload,
              }
            : currentProfile
        );
      },
      async updateNotificationPreferences(updates) {
        if (!user) {
          throw new Error('You must be signed in to manage notifications.');
        }

        const nextPreferences = mergeNotificationPreferences({
          ...profile?.notificationPreferences,
          ...updates,
        });

        await updateDoc(doc(db, 'users', user.uid), {
          notificationPreferences: nextPreferences,
          updatedAt: serverTimestamp(),
        });

        setProfile((currentProfile) =>
          currentProfile
            ? {
                ...currentProfile,
                notificationPreferences: nextPreferences,
              }
            : currentProfile
        );
      },
      async sendVerificationLink() {
        if (!user) {
          throw new Error('You must be signed in to verify your email.');
        }

        await sendEmailVerification(user);
        await queueNotification({
          userId: user.uid,
          email: user.email || profile?.email || '',
          type: 'email_verification',
          title: 'Verify your email address',
          message: 'A verification link has been sent to your email address.',
          preferences: profile?.notificationPreferences,
        });
      },
      async addToWishlist(jobId) {
        if (!user) {
          throw new Error('Please sign in to save jobs.');
        }

        await updateDoc(doc(db, 'users', user.uid), {
          wishlistedJobs: arrayUnion(jobId),
          updatedAt: serverTimestamp(),
        });

        setProfile((currentProfile) =>
          currentProfile
            ? {
                ...currentProfile,
                wishlistedJobs: Array.from(new Set([...(currentProfile.wishlistedJobs || []), jobId])),
              }
            : currentProfile
        );
      },
      async removeFromWishlist(jobId) {
        if (!user) {
          throw new Error('Please sign in to manage saved jobs.');
        }

        await updateDoc(doc(db, 'users', user.uid), {
          wishlistedJobs: arrayRemove(jobId),
          updatedAt: serverTimestamp(),
        });

        setProfile((currentProfile) =>
          currentProfile
            ? {
                ...currentProfile,
                wishlistedJobs: (currentProfile.wishlistedJobs || []).filter((id) => id !== jobId),
              }
            : currentProfile
        );
      },
      isWishlisted(jobId) {
        return Boolean(profile?.wishlistedJobs?.includes(jobId));
      },
      async deleteAccount(input) {
        const currentUser = auth.currentUser ?? user;

        if (!currentUser) {
          throw new Error('You must be signed in to delete your account.');
        }

        try {
          await addDoc(collection(db, 'account_deletion_feedback'), {
            uid: currentUser.uid,
            email: currentUser.email || profile?.email || '',
            reason: input.reason,
            feedback: input.feedback || '',
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          console.error('Unable to store account deletion feedback:', error);
        }

        try {
          const response = await apiRequest<DeleteAccountResponseEnvelope>('/api/account', {
            method: 'DELETE',
          });

          if (response.success === false) {
            throw new Error(response.error || 'Unable to delete your account right now.');
          }
        } catch (error) {
          throw mapFirebaseAuthError(error);
        }

        try {
          await signOut(auth);
        } catch (error) {
          console.error('Unable to sign out after account deletion:', error);
        }

        setUser(null);
        setProfile(null);
      },
      async cancelPremiumSubscription() {
        if (!user) {
          throw new Error('You must be signed in to manage your subscription.');
        }

        try {
          const result = await cancelPremiumSubscriptionRequest({ uid: user.uid });
          const nextExpiry = result.current_period_end ?? profile?.premiumExpiry ?? null;
          const nextStatus = result.status || 'cancelled';

          await queueNotification({
            userId: user.uid,
            email: user.email || profile?.email || '',
            type: 'premium_cancelled',
            title: 'Automatic renewal cancelled',
            message: 'Your premium access will stay active until the end of the current billing period.',
            preferences: profile?.notificationPreferences,
            metadata: {
              subscription_id: result.subscription_id ?? null,
              cancel_at_period_end: result.cancel_at_period_end ?? true,
              current_period_end: nextExpiry,
              interval: profile?.premiumInterval ?? null,
            },
          });

          setProfile((currentProfile) =>
            currentProfile
              ? {
                  ...currentProfile,
                  subscriptionStatus: nextStatus,
                  premiumExpiry: nextExpiry,
                }
              : currentProfile
          );
        } catch (error) {
          if (error instanceof ApiError && [404, 405, 501].includes(error.status)) {
            throw new Error('Subscription cancellation is not available right now.');
          }

          throw error;
        }
      },
      async updatePremiumSubscriptionPlan(interval) {
        throw new Error(
          `Subscription plan changes are not available right now. The requested ${interval} change must be handled by the backend subscription management endpoint.`
        );
      },
    }),
    [loading, profile, user, registrationInProgress]
  );

  return <UserAuthContext.Provider value={value}>{children}</UserAuthContext.Provider>;
}

export function useUserAuth() {
  const context = useContext(UserAuthContext);

  if (!context) {
    throw new Error('useUserAuth must be used within a UserAuthProvider');
  }

  return context;
}
