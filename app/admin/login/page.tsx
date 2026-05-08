'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { auth } from '@/lib/firebase';
import { loginSchema, type LoginInput } from '@/lib/schemas';
import { getErrorMessage } from '@/lib/api-utils';

function getFirebaseErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}

export default function AdminLoginPage() {
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginInput) => {
    setError('');
    setIsLoading(true);

    try {
      const credentials = await signInWithEmailAndPassword(auth, data.email, data.password);
      await credentials.user.getIdToken(true);
      router.replace('/admin/dashboard');
      router.refresh();
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Invalid email or password.');
      } else if (code === 'auth/network-request-failed') {
        setError('Login failed because Firebase could not be reached from this device. If you are signing in from your phone, make sure the site is open on the same network and Firebase Authentication is enabled correctly.');
      } else {
        setError(getErrorMessage(err) || 'Failed to login. Please check your credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:px-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <h1 className="font-serif text-3xl font-bold text-primary">CVOPTIMIZER</h1>
          <p className="mt-2 text-muted-foreground">Admin Login</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-6">
          {error && (
            <div className="rounded-lg border border-destructive bg-red-50 p-4 dark:bg-red-900/20">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium">Email</label>
            <input
              {...register('email')}
              type="email"
              placeholder="admin@example.com"
              autoComplete="email"
              className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium">Password</label>
            <input
              {...register('password')}
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              className="w-full rounded-lg border border-border bg-background px-4 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {errors.password && <p className="text-sm text-destructive">{errors.password.message}</p>}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground transition-all hover:bg-opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Sign in with your Firebase admin email and password.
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
