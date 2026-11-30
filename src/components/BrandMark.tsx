interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 22, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="32"
        cy="30"
        r="20"
        stroke="#d9b26f"
        strokeWidth="3.5"
      />
      <path
        d="M21 50L32 22L43 50"
        stroke="#f7f3eb"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="30" r="3.5" fill="#d9b26f" />
    </svg>
  );
}

