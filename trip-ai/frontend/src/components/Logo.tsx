/** TRIP.AI logo: a navigation arrow over a dotted route ending in a location marker. */
export function LogoMark({ size = 42 }: { size?: number }) {
  return (
    <div className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 32 32" fill="none">
        <path d="M27 5 6 14.4l9 3.1 3.1 9z" fill="#04121a" />
        <path d="M6 27c4.5-.6 7.5-3 9.5-7" stroke="#04121a" strokeWidth="2" strokeDasharray="2.4 2.6" strokeLinecap="round" opacity=".6" />
        <circle cx="6" cy="27" r="2.6" fill="#04121a" opacity=".6" />
      </svg>
    </div>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <LogoMark />
      {!compact && (
        <div>
          <div className="brand-name">TRIP<span>.ai</span></div>
          <div className="brand-sub">Bengaluru Traffic Intelligence</div>
        </div>
      )}
    </div>
  );
}
