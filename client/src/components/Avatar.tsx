interface AvatarProps {
  username: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
  online?: boolean;
}

const WARM_PALETTE = [
  "#4A745C", // sage forest
  "#738559", // muted olive
  "#9B7A54", // warm sand ochre
  "#A95F4D", // muted terracotta
  "#5D6E68", // lichen slate
  "#846B5A", // warm espresso
  "#6B7F6E", // eucalyptus
];

export function Avatar({ username, avatarUrl, size = "md", online }: AvatarProps) {
  const sizeClasses = {
    sm: "w-8 h-8 text-xs",
    md: "w-10 h-10 text-sm",
    lg: "w-12 h-12 text-base",
  };

  const getTone = (name: string) => {
    const hash = name.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return WARM_PALETTE[hash % WARM_PALETTE.length];
  };

  const initial = (username || "?").charAt(0).toUpperCase();

  return (
    <div className="relative inline-block flex-shrink-0">
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={username}
          loading="lazy"
          className={`${sizeClasses[size]} rounded-full object-cover border border-border`}
          data-testid={`avatar-${username}`}
        />
      ) : (
        <div
          className={`${sizeClasses[size]} rounded-full flex items-center justify-center font-semibold text-[#FAF7F0] border border-black/10`}
          style={{ backgroundColor: getTone(username) }}
          data-testid={`avatar-${username}`}
        >
          {initial}
        </div>
      )}
      {online !== undefined && (
        <div
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-background ${
            online ? "bg-chart-2" : "bg-muted-foreground/45"
          }`}
          data-testid={`status-${online ? "online" : "offline"}`}
        />
      )}
    </div>
  );
}
