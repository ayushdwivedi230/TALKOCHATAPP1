interface TalkoLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
}

export function TalkoLogo({
  size = "md",
  showWordmark = true,
  className = "",
}: TalkoLogoProps) {
  const iconSizes = {
    sm: "w-7 h-7",
    md: "w-9 h-9",
    lg: "w-11 h-11",
  };

  const textSizes = {
    sm: "text-base",
    md: "text-xl",
    lg: "text-2xl",
  };

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={iconSizes[size]}
        aria-hidden="true"
      >
        <rect x="2" y="2" width="36" height="36" rx="11" className="fill-primary" />
        {/* Warm correspondence speech mark */}
        <path
          d="M11.5 14.5C11.5 12.8431 12.8431 11.5 14.5 11.5H25.5C27.1569 11.5 28.5 12.8431 28.5 14.5V21.5C28.5 23.1569 27.1569 24.5 25.5 24.5H18.4L12.5 29V14.5Z"
          fill="#FAF7F0"
        />
        <rect x="15.5" y="15.8" width="9" height="2" rx="1" className="fill-primary" />
        <rect x="15.5" y="19.4" width="5.8" height="2" rx="1" className="fill-accent" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight text-foreground ${textSizes[size]}`}
        >
          Talko
        </span>
      )}
    </div>
  );
}
