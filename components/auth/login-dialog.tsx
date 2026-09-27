'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';
import {
  forgotPasswordSchema,
  loginSchema,
  userSignupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type UserSignupInput,
} from '@/lib/schemas';
import { useUserAuth } from '@/lib/user-auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { MARKETING_CONSENT_TEXT } from '@/lib/marketing';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type AuthMode = 'login' | 'signup' | 'forgot';

interface LoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onSuccess?: () => void;
  defaultMode?: AuthMode;
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
      <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.8 0 3.1.8 3.8 1.4l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.1 0 9.1-4.3 9.1-6.5 0-.4 0-.7-.1-1H12z" />
      <path fill="#34A853" d="M3.6 7.3l3.2 2.4C7.6 8 9.6 6.5 12 6.5c1.8 0 3.1.8 3.8 1.4l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5c-3.7 0-6.9 2.1-8.4 4.8z" />
      <path fill="#FBBC05" d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-3-2.5c-.8.6-1.9 1.1-3.3 1.1-3.1 0-5.7-2.1-6.6-5l-3.3 2.5c1.6 3.1 4.8 5.2 8.9 5.2z" />
      <path fill="#4285F4" d="M21.1 15c0-.4 0-.7-.1-1H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l3 2.5c1.8-1.6 2.8-4 2.8-6.9z" />
    </svg>
  );
}

export function LoginDialog({
  open,
  onOpenChange,
  title,
  description,
  onSuccess,
  defaultMode = 'login',
}: LoginDialogProps) {
  const router = useRouter();
  const { signIn, signUp, signInWithGoogle, sendResetEmail } = useUserAuth();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const loginForm = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const signupForm = useForm<UserSignupInput>({ resolver: zodResolver(userSignupSchema) });
  const forgotForm = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  useEffect(() => {
    if (open) {
      setMode(defaultMode);
    }
  }, [defaultMode, open]);

  const handleClose = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      loginForm.reset();
      signupForm.reset();
      forgotForm.reset();
      setShowPassword(false);
      setShowConfirmPassword(false);
      setMarketingOptIn(false);
      setMode(defaultMode);
    }
  };

  const handleAuthSuccess = () => {
    handleClose(false);
    onSuccess?.();
    router.refresh();
  };

  const resolvedTitle =
    title ||
    (mode === 'signup'
      ? 'Create your account'
      : mode === 'forgot'
        ? 'Reset your password'
        : 'Sign in to continue');

  const resolvedDescription =
    description ||
    (mode === 'signup'
      ? 'Create an account to save jobs and use the tools across the site.'
      : mode === 'forgot'
        ? 'Enter your email address and we will send you a reset link.'
        : 'Log in to use this feature and keep your activity saved to your profile.');

  const handleLogin = async (values: LoginInput) => {
    setSubmitting(true);
    try {
      await signIn(values.email, values.password);
      toast.success('Signed in successfully.');
      handleAuthSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (values: UserSignupInput) => {
    setSubmitting(true);
    try {
      await signUp({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        password: values.password,
        acceptedTerms: true,
        marketingOptIn,
      });
      toast.success('Your account has been created. Please check your email for the verification link.');
      handleAuthSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to create your account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (values: ForgotPasswordInput) => {
    setSubmitting(true);
    try {
      await sendResetEmail(values.email);
      toast.success('Password reset email sent.');
      forgotForm.reset();
      setMode('login');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    try {
      await signInWithGoogle({ acceptedTerms: true });
      toast.success(mode === 'signup' ? 'Your Google account is ready.' : 'Signed in with Google.');
      handleAuthSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Google sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <DialogTitle className="text-center font-serif text-2xl">{resolvedTitle}</DialogTitle>
          <DialogDescription className="text-center">{resolvedDescription}</DialogDescription>
        </DialogHeader>

        {mode === 'login' ? (
          <form className="space-y-4" onSubmit={loginForm.handleSubmit(handleLogin)}>
            <div className="space-y-2">
              <Label htmlFor="dialog-email">Email</Label>
              <Input id="dialog-email" type="email" placeholder="you@example.com" {...loginForm.register('email')} />
              {loginForm.formState.errors.email ? <p className="text-sm text-destructive">{loginForm.formState.errors.email.message}</p> : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="dialog-password">Password</Label>
                <button type="button" className="text-sm text-primary hover:underline" onClick={() => setMode('forgot')}>
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Input
                  id="dialog-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  className="pr-10"
                  {...loginForm.register('password')}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-3 text-muted-foreground"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {loginForm.formState.errors.password ? <p className="text-sm text-destructive">{loginForm.formState.errors.password.message}</p> : null}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Sign In
            </Button>
          </form>
        ) : null}

        {mode === 'signup' ? (
          <form className="space-y-4" onSubmit={signupForm.handleSubmit(handleSignup)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="signup-first-name">First name</Label>
                <Input id="signup-first-name" {...signupForm.register('firstName')} />
                {signupForm.formState.errors.firstName ? <p className="text-sm text-destructive">{signupForm.formState.errors.firstName.message}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="signup-last-name">Last name</Label>
                <Input id="signup-last-name" {...signupForm.register('lastName')} />
                {signupForm.formState.errors.lastName ? <p className="text-sm text-destructive">{signupForm.formState.errors.lastName.message}</p> : null}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="signup-email">Email</Label>
              <Input id="signup-email" type="email" placeholder="you@example.com" {...signupForm.register('email')} />
              {signupForm.formState.errors.email ? <p className="text-sm text-destructive">{signupForm.formState.errors.email.message}</p> : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="signup-password">Password</Label>
                <div className="relative">
                  <Input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Create a password"
                    className="pr-10"
                    {...signupForm.register('password')}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-3 text-muted-foreground"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {signupForm.formState.errors.password ? <p className="text-sm text-destructive">{signupForm.formState.errors.password.message}</p> : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="signup-confirm-password">Confirm password</Label>
                <div className="relative">
                  <Input
                    id="signup-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="Repeat your password"
                    className="pr-10"
                    {...signupForm.register('confirmPassword')}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-3 text-muted-foreground"
                    onClick={() => setShowConfirmPassword((current) => !current)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {signupForm.formState.errors.confirmPassword ? <p className="text-sm text-destructive">{signupForm.formState.errors.confirmPassword.message}</p> : null}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-start gap-3">
                <Checkbox id="signup-marketing" checked={marketingOptIn} disabled={submitting} onCheckedChange={value => setMarketingOptIn(value === true)} className="mt-1 shrink-0" />
                <Label htmlFor="signup-marketing" className="text-sm leading-6">{MARKETING_CONSENT_TEXT}</Label>
              </div>
              <p className="text-xs text-muted-foreground">Optional. Approximately once a week after email confirmation. <Link href="/privacy" target="_blank" className="text-primary underline">Privacy Policy</Link></p>
            </div>

            <p className="text-center text-xs leading-5 text-muted-foreground">
              By selecting Create Account or Continue with Google, you agree to the{' '}
              <Link href="/terms" target="_blank" className="font-medium text-primary hover:underline">
                Terms of Service
              </Link>{' '}
              and acknowledge the{' '}
              <Link href="/privacy" target="_blank" className="font-medium text-primary hover:underline">
                Privacy Policy
              </Link>
              .
            </p>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Create Account
            </Button>
          </form>
        ) : null}

        {mode === 'forgot' ? (
          <form className="space-y-4" onSubmit={forgotForm.handleSubmit(handleForgotPassword)}>
            <div className="space-y-2">
              <Label htmlFor="forgot-email">Email</Label>
              <Input id="forgot-email" type="email" placeholder="you@example.com" {...forgotForm.register('email')} />
              {forgotForm.formState.errors.email ? <p className="text-sm text-destructive">{forgotForm.formState.errors.email.message}</p> : null}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Send reset email
            </Button>
          </form>
        ) : null}

        {mode !== 'forgot' ? (
          <>
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleGoogleLogin}
              disabled={googleLoading}
            >
              {googleLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <GoogleIcon />}
              Continue with Google
            </Button>
            {mode === 'login' ? (
              <p className="text-center text-xs leading-5 text-muted-foreground">
                If Google creates a new account, continuing means you agree to the{' '}
                <Link href="/terms" target="_blank" className="font-medium text-primary hover:underline">
                  Terms of Service
                </Link>{' '}
                and acknowledge the{' '}
                <Link href="/privacy" target="_blank" className="font-medium text-primary hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>
            ) : null}
          </>
        ) : null}

        <div className="text-center text-sm text-muted-foreground">
          {mode === 'login' ? (
            <>
              New here?{' '}
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMode('signup')}>
                Create an account
              </button>
            </>
          ) : null}
          {mode === 'signup' ? (
            <>
              Already have an account?{' '}
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMode('login')}>
                Sign in
              </button>
            </>
          ) : null}
          {mode === 'forgot' ? (
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMode('login')}>
              Back to sign in
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
