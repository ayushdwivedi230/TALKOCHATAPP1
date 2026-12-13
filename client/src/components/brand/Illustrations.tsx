export function EmptyMessagesIllustration() {
  return (
    <svg
      viewBox="0 0 180 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-40 h-28 mx-auto"
      aria-hidden="true"
    >
      <rect
        x="24"
        y="18"
        width="96"
        height="42"
        rx="12"
        className="fill-card stroke-border"
        strokeWidth="1.5"
      />
      <rect x="38" y="32" width="44" height="5" rx="2.5" className="fill-muted-foreground/30" />
      <rect x="38" y="42" width="64" height="5" rx="2.5" className="fill-muted-foreground/20" />
      <rect
        x="60"
        y="70"
        width="96"
        height="42"
        rx="12"
        className="fill-primary/15 stroke-primary/35"
        strokeWidth="1.5"
      />
      <rect x="74" y="84" width="52" height="5" rx="2.5" className="fill-primary/55" />
      <rect x="74" y="94" width="34" height="5" rx="2.5" className="fill-primary/35" />
      <path
        d="M144 36 C149 26, 158 22, 166 22 C163 30, 154 36, 144 36 Z"
        className="fill-primary/25 stroke-primary/60"
        strokeWidth="1.2"
      />
      <circle cx="34" cy="96" r="4" className="fill-accent/45" />
    </svg>
  );
}

export function WelcomeCorrespondenceIllustration() {
  return (
    <svg
      viewBox="0 0 280 190"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-60 h-40 mx-auto"
      aria-hidden="true"
    >
      {/* Calm horizon arc */}
      <ellipse cx="140" cy="158" rx="108" ry="14" className="fill-secondary/60" />

      {/* Botanical stems */}
      <path
        d="M66 154 C62 122, 68 96, 82 74"
        className="stroke-primary/55"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M68 118 C52 110, 44 98, 44 86 C56 90, 66 102, 68 118 Z"
        className="fill-primary/20 stroke-primary/55"
        strokeWidth="1.2"
      />
      <path
        d="M73 98 C86 90, 96 78, 98 66 C85 70, 76 82, 73 98 Z"
        className="fill-accent/25 stroke-accent/65"
        strokeWidth="1.2"
      />

      <path
        d="M214 154 C218 128, 212 104, 198 84"
        className="stroke-primary/55"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M212 122 C226 114, 234 102, 234 90 C222 94, 214 106, 212 122 Z"
        className="fill-primary/20 stroke-primary/55"
        strokeWidth="1.2"
      />

      {/* Overlapping conversation cards */}
      <rect
        x="82"
        y="46"
        width="104"
        height="54"
        rx="14"
        className="fill-card stroke-border"
        strokeWidth="1.5"
      />
      <rect x="98" y="64" width="50" height="6" rx="3" className="fill-muted-foreground/30" />
      <rect x="98" y="76" width="72" height="6" rx="3" className="fill-muted-foreground/20" />

      <rect
        x="104"
        y="90"
        width="108"
        height="54"
        rx="14"
        className="fill-primary/15 stroke-primary/45"
        strokeWidth="1.5"
      />
      <rect x="120" y="108" width="60" height="6" rx="3" className="fill-primary/60" />
      <rect x="120" y="120" width="42" height="6" rx="3" className="fill-primary/35" />

      {/* Warm seal dot */}
      <circle cx="192" cy="54" r="6" className="fill-accent/35 stroke-accent" strokeWidth="1.4" />
    </svg>
  );
}

export function NetworkSyncIllustration() {
  return (
    <svg
      viewBox="0 0 260 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full max-w-[260px] h-auto"
      aria-hidden="true"
    >
      <circle cx="130" cy="80" r="62" className="stroke-border" strokeWidth="1.1" strokeDasharray="4 4" />
      <circle cx="130" cy="80" r="38" className="stroke-primary/35" strokeWidth="1.2" />
      <line x1="68" y1="80" x2="192" y2="80" className="stroke-border" strokeWidth="1.2" />
      <line x1="130" y1="18" x2="130" y2="142" className="stroke-border" strokeWidth="1.2" />
      <circle cx="130" cy="80" r="14" className="fill-primary/20 stroke-primary" strokeWidth="1.5" />
      <circle cx="130" cy="80" r="5" className="fill-primary" />
      <circle cx="68" cy="80" r="7" className="fill-card stroke-accent" strokeWidth="1.5" />
      <circle cx="192" cy="80" r="7" className="fill-card stroke-primary" strokeWidth="1.5" />
      <circle cx="130" cy="18" r="7" className="fill-card stroke-primary" strokeWidth="1.5" />
      <circle cx="130" cy="142" r="7" className="fill-card stroke-accent" strokeWidth="1.5" />
    </svg>
  );
}
