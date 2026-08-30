type Props = { className?: string; withWordmark?: boolean };

/** Sirin Costruzioni mark — drawn as vector, no raster asset. */
export function SirinMark({ className = "h-16 w-32" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 96" role="img" aria-label="شعار Sirin Costruzioni" className={className}>
      <defs>
        <linearGradient id="sirin-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="oklch(0.55 0.11 68)" />
          <stop offset="45%" stopColor="oklch(0.94 0.11 92)" />
          <stop offset="100%" stopColor="oklch(0.72 0.15 78)" />
        </linearGradient>
      </defs>
      <g
        fill="none"
        stroke="url(#sirin-gold)"
        strokeLinecap="square"
        strokeLinejoin="miter"
      >
        {/* main roof */}
        <path d="M18 88 100 12l82 76" strokeWidth="13" />
        {/* left secondary ridge */}
        <path d="M6 88 52 46l24 22" strokeWidth="9" opacity="0.9" />
        {/* right secondary ridge */}
        <path d="M194 88 148 46l-24 22" strokeWidth="9" opacity="0.9" />
      </g>
      <g fill="url(#sirin-gold)">
        <rect x="90" y="56" width="8" height="8" />
        <rect x="102" y="56" width="8" height="8" />
        <rect x="90" y="68" width="8" height="8" />
        <rect x="102" y="68" width="8" height="8" />
      </g>
    </svg>
  );
}

export function SirinLogo({ className = "", withWordmark = true }: Props) {
  return (
    <div className={`flex flex-col items-center ${className}`}>
      <SirinMark className="h-16 w-36" />
      {withWordmark && (
        <>
          <span className="text-gold mt-2 text-4xl font-black leading-none tracking-[0.18em]">
            SIRIN
          </span>
          <span className="gold-rule mt-3 w-44" />
          <span className="mt-2 text-[11px] font-bold tracking-[0.32em] text-muted-foreground">
            COSTRUZIONI S.R.L
          </span>
        </>
      )}
    </div>
  );
}

/** Compact horizontal lockup for headers. */
export function SirinLockup({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <SirinMark className="h-6 w-14" />
      <span className="text-gold text-xl font-black tracking-[0.2em]">SIRIN</span>
    </span>
  );
}
