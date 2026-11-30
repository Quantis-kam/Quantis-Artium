'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Dictionary } from '@/i18n';

interface LoginFormProps {
  labels: Dictionary['auth']['login'];
}

export function LoginForm({ labels }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }

      router.push('/espace');
      router.refresh();
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="qa-luxury-card w-full max-w-md rounded-[2rem] p-8 sm:p-10">
      <div className="space-y-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5ebd8] px-3 py-1 text-xs font-semibold text-[#8b6429]">
          <Lock className="h-3.5 w-3.5" />
          {labels.securityBadge}
        </span>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#12161f]">
          {labels.title}
        </h1>
        <p className="text-sm text-[#565e6d]">{labels.subtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-xs font-medium text-[#14181f]"
          >
            {labels.emailLabel}
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={labels.emailPlaceholder}
            className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none transition focus:border-[#b88a44] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="block text-xs font-medium text-[#14181f]"
          >
            {labels.passwordLabel}
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={labels.passwordPlaceholder}
            className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none transition focus:border-[#b88a44] focus:bg-white"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="qa-gold-btn w-full rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60"
        >
          {submitting ? labels.submittingButton : labels.submitButton}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#5a6270]">
        {labels.noAccountPrompt}{' '}
        <Link
          href="/inscription"
          className="font-semibold text-[#8b6429] hover:underline"
        >
          {labels.createAccountLink}
        </Link>
      </p>
    </div>
  );
}

