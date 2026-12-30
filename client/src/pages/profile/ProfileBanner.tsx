/** Decorative water across the full width of the page. It takes its colours from the theme. */
export function ProfileBanner() {
  return (
    <div
      aria-hidden="true"
      className="h-36 overflow-hidden bg-gradient-to-br from-primary/60 via-primary/30 to-success/40 sm:h-52"
    >
      <svg viewBox="0 0 1200 200" preserveAspectRatio="none" className="h-full w-full fill-card">
        <path
          opacity="0.14"
          d="M0 60 C150 10 300 110 480 60 S800 10 960 65 S1140 90 1200 50 V200 H0 Z"
        />
        <path
          opacity="0.18"
          d="M0 115 C200 60 340 160 560 110 S880 70 1020 120 S1160 130 1200 100 V200 H0 Z"
        />
        <path
          opacity="0.24"
          d="M0 165 C180 125 380 195 620 155 S960 135 1200 165 V200 H0 Z"
        />
      </svg>
    </div>
  );
}
