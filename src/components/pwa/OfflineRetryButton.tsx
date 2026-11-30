'use client';

interface OfflineRetryButtonProps {
  label: string;
}

export function OfflineRetryButton({ label }: OfflineRetryButtonProps) {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
    >
      {label}
    </button>
  );
}

