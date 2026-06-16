'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getIdTokenResult, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';
import { getErrorMessage } from '@/lib/api-utils';
import { hasAdminAccess } from '@/lib/admin-access';

function getFirebaseErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}

export default function AdminLoginPage() {
  const [error, setError] = useState('');
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const router = useRouter();

  const handleGoogleLogin = async () => {
    setError('');
    setIsGoogleLoading(true);

    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      const credentials = await signInWithPopup(auth, googleProvider);
      const tokenResult = await getIdTokenResult(credentials.user, true);
      const allowed = hasAdminAccess({
        claims: tokenResult.claims,
        email: credentials.user.email,
      });

      if (!allowed) {
        await signOut(auth);
        setError('This Google account is not allowed to access the admin panel.');
        return;
      }

      router.replace('/admin/dashboard');
      router.refresh();
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google sign-in was cancelled.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('Google sign-in is blocked because this domain is not authorized in Firebase Authentication.');
      } else if (code === 'auth/network-request-failed') {
        setError('Google sign-in failed because Firebase could not be reached from this device.');
      } else {
        setError(getErrorMessage(err) || 'Google admin sign-in failed.');
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:px-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <h1 className="font-serif text-3xl font-bold text-primary">CVOPTIMIZER</h1>
          <p className="mt-2 text-muted-foreground">Admin Login</p>
        </div>

        <div className="mt-8 space-y-6">
          {error && (
            <div className="rounded-lg border border-destructive bg-red-50 p-4 dark:bg-red-900/20">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isGoogleLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 font-medium text-foreground transition hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGoogleLoading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-primary" />
            ) : (
              <GoogleIcon />
            )}
            Continue with Google
          </button>
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Sign in with the approved Google admin account. Access is checked against the admin email and role rules.
        </p>

        <div className="mt-6 border-t border-border pt-6">
          <Link href="/" className="text-sm text-primary hover:underline">
            Back to Website
          </Link>
        </div>
      </div>
    </div>
  );
}
