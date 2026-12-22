import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { developmentDemoAuthEnabled, useAuth } from './AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Truck,
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  Building2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react';
import { entraEnabled } from '@/lib/authClient';
import { apiFetch } from '@/lib/api';
import { TONE_SOFT } from '@/lib/tones';
import { cn } from '@/lib/utils';

const MIN_PASSWORD_LENGTH = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Eye toggle inside a password field: 32px target, pressed state, visible focus ring. */
function PasswordToggle({
  shown,
  onToggle,
  label,
}: {
  shown: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={shown}
      className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {shown ? (
        <EyeOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Eye className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}

interface SignupOptions {
  departments: Array<{ code: string; label: string }>;
  roles: Array<{ key: string; label: string }>;
}

export function LoginPage() {
  const navigate = useNavigate();
  const {
    login,
    signup,
    verifySignupEmail,
    loginWithEntra,
    requestPasswordReset,
    resetPassword,
    sessionNotice,
    clearSessionNotice,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupDepartmentCode, setSignupDepartmentCode] = useState('');
  const [requestedRole, setRequestedRole] = useState('');
  const [signupOptions, setSignupOptions] = useState<SignupOptions>({ departments: [], roles: [] });
  const [signupOptionsLoading, setSignupOptionsLoading] = useState(false);
  const [isSignup, setIsSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationUrl, setVerificationUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const emailRef = useRef<HTMLInputElement>(null);
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const resetToken = hashParams.get('token');
  const signupVerificationToken = hashParams.get('signupToken');

  useEffect(() => {
    if (!isSignup) return;
    let cancelled = false;
    setSignupOptionsLoading(true);
    void apiFetch('/api/auth/signup/options')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Unable to load signup options.');
        if (cancelled) return;
        const options = result as SignupOptions;
        setSignupOptions(options);
        setSignupDepartmentCode((current) => current || options.departments[0]?.code || '');
        setRequestedRole((current) => current || options.roles[0]?.key || '');
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setError(cause instanceof Error ? cause.message : 'Unable to load signup options.');
      })
      .finally(() => {
        if (!cancelled) setSignupOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isSignup]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    setError('');
    setNotice('');
    setVerificationUrl('');
    setLoading(true);
    try {
      if (signupVerificationToken) {
        const message = await verifySignupEmail(signupVerificationToken);
        window.history.replaceState({}, '', window.location.pathname);
        setNotice(message);
      } else if (resetToken) {
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        await resetPassword(resetToken, password);
        window.history.replaceState({}, '', window.location.pathname);
        setPassword('');
        setConfirmPassword('');
        setNotice('Password updated. Sign in with your new password.');
      } else if (isSignup) {
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const result = await signup({
          name: signupName,
          email,
          departmentCode: signupDepartmentCode,
          requestedRole,
          password,
        });
        if (!result.success) {
          setError(result.error ?? 'Unable to submit signup request.');
          return;
        }
        setIsSignup(false);
        setPassword('');
        setConfirmPassword('');
        setNotice(result.message ?? 'Check your email to verify your account request.');
        setVerificationUrl(result.verificationUrl ?? '');
      } else {
        const result = await login(email, password);
        if (!result.success) setError(result.error || 'Login failed.');
        else navigate('/', { replace: true });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete the request.');
    } finally {
      setLoading(false);
    }
  };

  const handleEntraLogin = async () => {
    clearSessionNotice();
    setError('');
    setLoading(true);
    try {
      const result = await loginWithEntra();
      if (!result.success) setError(result.error ?? 'Microsoft sign-in failed.');
      else navigate('/', { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Microsoft sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordResetRequest = async () => {
    clearSessionNotice();
    setError('');
    setNotice('');
    // A reset needs to know which account: ask for the email first instead of pretending.
    const trimmed = email.trim();
    if (!trimmed || !EMAIL_PATTERN.test(trimmed)) {
      setEmailError(
        trimmed
          ? 'Enter a valid email address to reset your password.'
          : 'Enter your email address first, then choose "Forgot password?".',
      );
      emailRef.current?.focus();
      return;
    }
    setEmailError('');
    setLoading(true);
    try {
      await requestPasswordReset(trimmed);
      setNotice('If the account supports local sign-in, reset instructions will be sent.');
    } catch {
      setError('Unable to request a password reset.');
    } finally {
      setLoading(false);
    }
  };

  const isNewPassword = !!resetToken || isSignup;
  const passwordLongEnough = password.length >= MIN_PASSWORD_LENGTH;
  const passwordsMismatch =
    isNewPassword && confirmPassword.length > 0 && password !== confirmPassword;

  const demoAccounts = developmentDemoAuthEnabled
    ? [
        {
          role: 'System Admin',
          email: 'admin@hulma.com',
          password: 'admin123',
          color: 'text-violet-700 dark:text-violet-300',
        },
        {
          role: 'Fleet Manager',
          email: 'marco.reyes@hulma.com',
          password: 'fleet123',
          color: 'text-blue-700 dark:text-blue-300',
        },
        {
          role: 'Finance Manager',
          email: 'sandra.cruz@hulma.com',
          password: 'finance123',
          color: 'text-emerald-700 dark:text-emerald-300',
        },
        {
          role: 'Procurement Officer',
          email: 'jose.lim@hulma.com',
          password: 'procure123',
          color: 'text-amber-800 dark:text-amber-300',
        },
        {
          role: 'Dept. Requester',
          email: 'ana.santos@hulma.com',
          password: 'request123',
          color: 'text-orange-700 dark:text-orange-300',
        },
      ]
    : [];

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 gap-8">
        {/* Left - Branding */}
        <div className="hidden md:flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 rounded-2xl bg-primary shadow-sm">
              <Truck className="h-8 w-8 text-primary-foreground" aria-hidden="true" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-foreground leading-tight">Fleet Hub</p>
            </div>
          </div>

          <p className="text-3xl font-semibold text-foreground mb-3 leading-tight">
            Integrated Fleet
            <br />
            <span className="text-primary">Logistics & Maintenance</span>
          </p>
          <p className="text-muted-foreground mb-8 leading-relaxed">
            Centralized vehicle operations, automated PMS scheduling, procurement gating, and
            logistics dispatch in one platform.
          </p>

          {/* Feature tags */}
          <div className="flex flex-wrap gap-2">
            {['Automatic PMS alerts', 'PR Gatekeeper', 'TSRF Dispatch', 'RBAC Security'].map(
              (f) => (
                <span
                  key={f}
                  className="text-xs px-2.5 py-1 rounded-md bg-muted/50 text-muted-foreground border border-border font-medium"
                >
                  {f}
                </span>
              ),
            )}
          </div>
        </div>

        {/* Right - Login Form */}
        <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 shadow-sm">
          {/* Mobile logo */}
          <div className="flex items-center gap-2 mb-6 md:hidden">
            <div className="p-2 rounded-xl bg-primary">
              <Truck className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
            </div>
            <span className="font-semibold text-foreground">Fleet Hub</span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-foreground mb-1">
            {signupVerificationToken
              ? 'Verify your email'
              : resetToken
                ? 'Reset your password'
                : isSignup
                  ? 'Request a Fleet account'
                  : 'Sign in to your account'}
          </h1>
          <p className="text-muted-foreground text-sm mb-6">
            {signupVerificationToken
              ? 'Confirm your email before your request is reviewed.'
              : resetToken
                ? 'Choose a new password for your Fleet account.'
                : isSignup
                  ? 'An administrator will assign your Fleet role after email verification.'
                  : 'Access the fleet management portal'}
          </p>

          {sessionNotice &&
            !isSignup &&
            !resetToken &&
            !signupVerificationToken &&
            !error &&
            !notice && (
              <div
                role="status"
                className={cn(
                  'mb-4 p-3 rounded-lg border flex items-start gap-2 text-sm',
                  TONE_SOFT.warning,
                )}
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{sessionNotice}</span>
              </div>
            )}

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30 flex items-start gap-2 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground/80"
            >
              <p>{notice}</p>
              {verificationUrl && (
                <a
                  className="mt-2 inline-block font-medium text-primary underline"
                  href={verificationUrl}
                >
                  Verify this email address
                </a>
              )}
            </div>
          )}

          {!resetToken && !signupVerificationToken && !isSignup && entraEnabled && (
            <Button
              type="button"
              variant="outline"
              className="mb-4 w-full"
              loading={loading}
              onClick={handleEntraLogin}
            >
              <Building2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Continue with Microsoft
            </Button>
          )}

          {!resetToken && !signupVerificationToken && !isSignup && entraEnabled && (
            <p className="mb-4 text-center text-xs text-muted-foreground">
              Or sign in with a Fleet account
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-name">Full name</Label>
                  <Input
                    id="signup-name"
                    value={signupName}
                    onChange={(event) => setSignupName(event.target.value)}
                    autoComplete="name"
                    minLength={2}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-department">Department</Label>
                  <Select
                    id="signup-department"
                    value={signupDepartmentCode}
                    onChange={(event) => setSignupDepartmentCode(event.target.value)}
                    required
                    disabled={signupOptionsLoading || signupOptions.departments.length === 0}
                  >
                    {signupOptions.departments.map((department) => (
                      <option key={department.code} value={department.code}>
                        {department.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-role">Requested role</Label>
                  <Select
                    id="signup-role"
                    value={requestedRole}
                    onChange={(event) => setRequestedRole(event.target.value)}
                    required
                    disabled={signupOptionsLoading || signupOptions.roles.length === 0}
                  >
                    {signupOptions.roles.map((role) => (
                      <option key={role.key} value={role.key}>
                        {role.label}
                      </option>
                    ))}
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    An administrator makes the final role assignment.
                  </p>
                </div>
              </>
            )}

            {!resetToken && !signupVerificationToken && (
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email Address</Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    ref={emailRef}
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    inputMode="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (emailError) setEmailError('');
                    }}
                    aria-invalid={!!emailError || undefined}
                    aria-describedby={emailError ? 'login-email-error' : undefined}
                    className="pl-9"
                    required
                  />
                </div>
                {emailError && (
                  <p
                    id="login-email-error"
                    role="alert"
                    className="text-xs font-medium text-destructive"
                  >
                    {emailError}
                  </p>
                )}
              </div>
            )}

            {!signupVerificationToken && (
              <div className="space-y-1.5">
                <Label htmlFor="login-password">
                  {resetToken ? 'New password' : isSignup ? 'Password' : 'Password'}
                </Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isNewPassword ? 'new-password' : 'current-password'}
                    placeholder={isNewPassword ? 'At least 12 characters' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby={isNewPassword ? 'password-rules' : undefined}
                    className="pl-9 pr-10"
                    required
                    minLength={isNewPassword ? MIN_PASSWORD_LENGTH : undefined}
                  />
                  <PasswordToggle
                    shown={showPassword}
                    onToggle={() => setShowPassword(!showPassword)}
                    label="Show password"
                  />
                </div>
                {isNewPassword && (
                  <p
                    id="password-rules"
                    className={cn(
                      'flex items-center gap-1.5 text-xs',
                      passwordLongEnough ? 'text-success' : 'text-muted-foreground',
                    )}
                  >
                    {passwordLongEnough && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    Use at least {MIN_PASSWORD_LENGTH} characters
                    {password.length > 0 && !passwordLongEnough
                      ? ` (${password.length} so far)`
                      : ''}
                    .
                  </p>
                )}
              </div>
            )}

            {(resetToken || isSignup) && (
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirm password</Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    aria-invalid={passwordsMismatch || undefined}
                    aria-describedby={passwordsMismatch ? 'confirm-password-error' : undefined}
                    className="pl-9 pr-10"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                  />
                  <PasswordToggle
                    shown={showConfirmPassword}
                    onToggle={() => setShowConfirmPassword(!showConfirmPassword)}
                    label="Show confirm password"
                  />
                </div>
                {passwordsMismatch && (
                  <p id="confirm-password-error" className="text-xs font-medium text-destructive">
                    Passwords do not match.
                  </p>
                )}
              </div>
            )}

            <Button
              type="submit"
              className="w-full h-10"
              loading={loading}
              disabled={
                isSignup &&
                (signupOptionsLoading ||
                  !signupOptions.departments.length ||
                  !signupOptions.roles.length)
              }
            >
              {signupVerificationToken
                ? 'Verify Email'
                : resetToken
                  ? 'Reset Password'
                  : isSignup
                    ? 'Submit Signup Request'
                    : 'Sign In'}
            </Button>
          </form>

          {!resetToken && !signupVerificationToken && !isSignup && (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="link"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => void handlePasswordResetRequest()}
                disabled={loading}
              >
                Forgot password?
              </Button>
            </div>
          )}

          {!resetToken && !signupVerificationToken && (
            <div className="mt-1 flex justify-center">
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-9 whitespace-normal text-center"
                onClick={() => {
                  clearSessionNotice();
                  setError('');
                  setNotice('');
                  setVerificationUrl('');
                  setShowPassword(false);
                  setShowConfirmPassword(false);
                  setEmailError('');
                  setIsSignup((value) => !value);
                }}
                disabled={loading}
              >
                {isSignup
                  ? 'Already have an account? Sign in'
                  : 'Need a Fleet account? Request access'}
              </Button>
            </div>
          )}

          {/* Demo accounts */}
          {!isSignup && !resetToken && !signupVerificationToken && demoAccounts.length > 0 && (
            <div className="mt-6 pt-6 border-t border-border">
              {!showDemoAccounts ? (
                <button
                  type="button"
                  id="toggle-demo-accounts-show"
                  onClick={() => setShowDemoAccounts(true)}
                  aria-expanded={false}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-dashed border-border bg-card/50 hover:bg-accent text-muted-foreground hover:text-foreground transition-colors text-xs font-medium group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Quick Access — Show Demo Accounts
                  </span>
                  <ChevronDown
                    className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-[color,transform] duration-150 ease-out group-hover:translate-y-0.5"
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Quick Access — Demo Accounts
                    </p>
                    <button
                      type="button"
                      id="toggle-demo-accounts-hide"
                      onClick={() => setShowDemoAccounts(false)}
                      aria-expanded={true}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 px-2 py-1 rounded-md hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label="Hide demo accounts"
                    >
                      <span>Hide Demo Accounts</span>
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword(acc.password);
                        }}
                        title={`Click to fill: ${acc.email} / ${acc.password}`}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-accent transition-colors flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${acc.color}`}>{acc.role}</span>
                          <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                            {acc.password}
                          </span>
                        </div>
                        <span className="text-muted-foreground group-hover:text-foreground transition-colors font-mono">
                          {acc.email}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
