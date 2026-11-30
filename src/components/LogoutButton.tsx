'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Dictionary } from '@/i18n';

interface LogoutButtonProps {
  labels: Pick<Dictionary['nav'], 'logoutButton' | 'loggingOut'>;
  variant?: 'dark' | 'light';
}

export function LogoutButton({ labels, variant = 'dark' }: LogoutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/connexion');
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className={
        variant === 'dark'
          ? 'inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#d5dce6] transition hover:border-white/30 hover:bg-white/10 hover:text-white disabled:opacity-60'
          : 'inline-flex items-center gap-1.5 rounded-xl border border-[#e5dccb] bg-white px-3.5 py-2 text-xs font-medium text-[#12161f] transition hover:bg-[#f7f3ec] disabled:opacity-60'
      }
    >
      <LogOut className="h-3.5 w-3.5" />
      {loading ? labels.loggingOut : labels.logoutButton}
    </button>
  );
}
