import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Upload,
  Bell,
  Shield,
  Laptop,
  UserCheck,
  LogOut,
  Palette,
  Image as ImageIcon,
  User,
  Sun,
  Moon,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/Avatar";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { uploadAvatarFile, uploadWallpaperFile } from "@/lib/upload";
import {
  DEFAULT_WALLPAPER_ID,
  WALLPAPER_PRESETS,
  getWallpaperLayerStyle,
} from "@/lib/wallpapers";
import type { CallPrivacyOption, ThemeMode } from "@shared/schema";
import type { PublicUser, SessionDTO } from "@shared/types";
import { formatDistanceToNow } from "date-fns";

export type SettingsTab =
  | "profile"
  | "appearance"
  | "wallpapers"
  | "notifications"
  | "privacy"
  | "blocked"
  | "account";

interface SettingsViewProps {
  user: PublicUser;
  initialSection?: SettingsTab;
  darkMode: boolean;
  onDarkModeChange: (dark: boolean) => void;
  onUserUpdated: (user: PublicUser) => void;
  onLoggedOutAll: () => void;
  onAccountDeleted: () => void;
}

export function SettingsView({
  user,
  initialSection = "profile",
  darkMode,
  onDarkModeChange,
  onUserUpdated,
  onLoggedOutAll,
  onAccountDeleted,
}: SettingsViewProps) {
  const { toast } = useToast();
  const [section, setSection] = useState<SettingsTab>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.profile?.displayName ?? "");
  const [bio, setBio] = useState(user.profile?.bio ?? "");
  const [statusText, setStatusText] = useState(user.profile?.statusText ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user.profile?.avatarUrl ?? "");

  const prefs = user.profile?.preferences;
  const [themeMode, setThemeMode] = useState<ThemeMode>(prefs?.themeMode ?? (darkMode ? "dark" : "light"));
  const [wallpaperId, setWallpaperId] = useState(prefs?.wallpaperId ?? DEFAULT_WALLPAPER_ID);
  const [wallpaperCustomUrl, setWallpaperCustomUrl] = useState<string | null>(
    prefs?.wallpaperCustomUrl ?? null,
  );
  const [wallpaperOpacity, setWallpaperOpacity] = useState(prefs?.wallpaperOpacity ?? 85);

  const [showOnlineStatus, setShowOnlineStatus] = useState(prefs?.showOnlineStatus ?? true);
  const [showLastSeen, setShowLastSeen] = useState(prefs?.showLastSeen ?? true);
  const [allowReadReceipts, setAllowReadReceipts] = useState(prefs?.allowReadReceipts ?? true);
  const [allowCallsFrom, setAllowCallsFrom] = useState<CallPrivacyOption>(
    prefs?.allowCallsFrom ?? "everyone",
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    prefs?.notificationsEnabled ?? true,
  );
  const [soundEnabled, setSoundEnabled] = useState(prefs?.soundEnabled ?? true);
  const [desktopNotifications, setDesktopNotifications] = useState(
    prefs?.desktopNotifications ?? true,
  );

  // Account deletion state
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  useEffect(() => {
    setUsername(user.username);
    setDisplayName(user.profile?.displayName ?? "");
    setBio(user.profile?.bio ?? "");
    setStatusText(user.profile?.statusText ?? "");
    setAvatarUrl(user.profile?.avatarUrl ?? "");
    const p = user.profile?.preferences;
    if (p) {
      setThemeMode(p.themeMode);
      setWallpaperId(p.wallpaperId);
      setWallpaperCustomUrl(p.wallpaperCustomUrl);
      setWallpaperOpacity(p.wallpaperOpacity);
      setShowOnlineStatus(p.showOnlineStatus);
      setShowLastSeen(p.showLastSeen);
      setAllowReadReceipts(p.allowReadReceipts);
      setAllowCallsFrom(p.allowCallsFrom);
      setNotificationsEnabled(p.notificationsEnabled);
      setSoundEnabled(p.soundEnabled);
      setDesktopNotifications(p.desktopNotifications);
    }
  }, [user]);

  const { data: sessionsData, refetch: refetchSessions } = useQuery<{ sessions: SessionDTO[] }>({
    queryKey: ["/api/auth/sessions"],
    enabled: section === "account",
  });

  const { data: blocksData, refetch: refetchBlocks } = useQuery<{ users: PublicUser[] }>({
    queryKey: ["/api/users/blocks"],
    enabled: section === "blocked",
  });

  const saveProfileMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ user: PublicUser }>("PATCH", "/api/users/me/profile", {
        username: username.trim(),
        displayName: displayName.trim() || null,
        bio: bio.trim() || null,
        statusText: statusText.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
      }),
    onSuccess: (res) => {
      onUserUpdated(res.user);
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "Profile updated" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Save failed", description: err.message });
    },
  });

  const savePrefsMutation = useMutation({
    mutationFn: async (override?: Partial<{
      themeMode: ThemeMode;
      wallpaperId: string;
      wallpaperCustomUrl: string | null;
      wallpaperOpacity: number;
      showOnlineStatus: boolean;
      showLastSeen: boolean;
      allowReadReceipts: boolean;
      allowCallsFrom: CallPrivacyOption;
      notificationsEnabled: boolean;
      soundEnabled: boolean;
      desktopNotifications: boolean;
    }>) =>
      apiRequest<{ user: PublicUser }>("PATCH", "/api/users/me/preferences", {
        themeMode: override?.themeMode ?? themeMode,
        wallpaperId: override?.wallpaperId ?? wallpaperId,
        wallpaperCustomUrl:
          override?.wallpaperCustomUrl !== undefined
            ? override.wallpaperCustomUrl
            : wallpaperCustomUrl,
        wallpaperOpacity: override?.wallpaperOpacity ?? wallpaperOpacity,
        showOnlineStatus,
        showLastSeen,
        allowReadReceipts,
        allowCallsFrom,
        notificationsEnabled,
        soundEnabled,
        desktopNotifications,
      }),
    onSuccess: (res) => {
      onUserUpdated(res.user);
      toast({ title: "Preferences saved" });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "Save failed", description: err.message });
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: async (sessionId: string) =>
      apiRequest("DELETE", `/api/auth/sessions/${sessionId}`),
    onSuccess: () => {
      void refetchSessions();
      toast({ title: "Session revoked" });
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/auth/logout-all"),
    onSuccess: () => {
      onLoggedOutAll();
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: async () =>
      apiRequest("POST", "/api/auth/delete-account", {
        password: deletePassword,
        confirmation: deleteConfirmText.trim(),
      }),
    onSuccess: () => {
      toast({ title: "Account permanently deleted" });
      onAccountDeleted();
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "Account deletion failed",
        description: err.message,
      });
    },
  });

  const unblockMutation = useMutation({
    mutationFn: async (targetId: number) => apiRequest("DELETE", `/api/users/${targetId}/block`),
    onSuccess: () => {
      void refetchBlocks();
      queryClient.invalidateQueries({ queryKey: ["/api/friends"] });
      queryClient.invalidateQueries({ queryKey: ["/api/conversations"] });
      toast({ title: "User unblocked" });
    },
  });

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadAvatarFile(file);
      setAvatarUrl(url);
      toast({ title: "Avatar uploaded", description: "Click Save Profile to apply." });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload image",
      });
    }
  };

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadWallpaperFile(file);
      setWallpaperCustomUrl(url);
      setWallpaperId("custom");
      savePrefsMutation.mutate({ wallpaperId: "custom", wallpaperCustomUrl: url });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload wallpaper",
      });
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: typeof User }[] = [
    { id: "profile", label: "Profile", icon: User },
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "wallpapers", label: "Chat Wallpapers", icon: ImageIcon },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "privacy", label: "Privacy", icon: Shield },
    { id: "blocked", label: "Blocked Users", icon: UserCheck },
    { id: "account", label: "Account", icon: Laptop },
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-background">
      <header className="h-16 border-b border-border px-4 sm:px-6 flex items-center justify-between bg-card/75">
        <div>
          <h1 className="font-display text-lg font-bold">Settings</h1>
          <p className="text-xs text-muted-foreground">
            Profile, warm appearance, wallpapers, notifications, privacy, and account security
          </p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Section Nav */}
          <aside className="md:col-span-4 lg:col-span-3 space-y-1">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  data-testid={`settings-tab-${item.id}`}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors text-left ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Content Pane */}
          <div className="md:col-span-8 lg:col-span-9 space-y-6">
            {section === "profile" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-4">
                <h2 className="font-display text-base font-bold">Your Profile</h2>
                <div className="flex items-center gap-4">
                  <Avatar
                    username={username || user.username}
                    avatarUrl={avatarUrl || null}
                    size="lg"
                  />
                  <div className="space-y-1">
                    <label className="cursor-pointer inline-block">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleAvatarUpload(e)}
                      />
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-border hover:bg-muted">
                        <Upload className="w-3.5 h-3.5" />
                        Change Avatar
                      </span>
                    </label>
                    <p className="text-[11px] text-muted-foreground">PNG, JPEG, WebP, or GIF up to 5 MB</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Username</label>
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="mt-1 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Display Name</label>
                    <Input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your display name"
                      className="mt-1 rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground">Status Message</label>
                  <Input
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="e.g. Reading quietly, available for calls"
                    className="mt-1 rounded-xl"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground">Bio</label>
                  <Input
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Short bio visible on your profile"
                    className="mt-1 rounded-xl"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="button"
                    disabled={saveProfileMutation.isPending}
                    onClick={() => saveProfileMutation.mutate()}
                    className="rounded-xl"
                  >
                    {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
                  </Button>
                </div>
              </div>
            )}

            {section === "appearance" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-5">
                <div>
                  <h2 className="font-display text-base font-bold">Theme &amp; Appearance</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Choose between warm daylight ivory and low-glare charcoal. Saved to your account.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setThemeMode("light");
                      onDarkModeChange(false);
                      savePrefsMutation.mutate({ themeMode: "light" });
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all space-y-3 ${
                      themeMode === "light"
                        ? "border-primary ring-2 ring-primary/25 bg-secondary/35"
                        : "border-border hover:border-muted-foreground/40"
                    }`}
                  >
                    <div className="h-20 rounded-xl border border-[#DFD8CA] bg-[#F8F5EF] p-2.5 flex flex-col justify-between">
                      <div className="w-24 h-4 rounded-full bg-white border border-[#DFD8CA]" />
                      <div className="w-28 h-4 rounded-full bg-[#D2E6DA] self-end" />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold flex items-center gap-1.5">
                        <Sun className="w-4 h-4 text-primary" />
                        Warm Ivory (Default)
                      </span>
                      {themeMode === "light" && <Badge>Active</Badge>}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setThemeMode("dark");
                      onDarkModeChange(true);
                      savePrefsMutation.mutate({ themeMode: "dark" });
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all space-y-3 ${
                      themeMode === "dark"
                        ? "border-primary ring-2 ring-primary/25 bg-secondary/35"
                        : "border-border hover:border-muted-foreground/40"
                    }`}
                  >
                    <div className="h-20 rounded-xl border border-[#3A3630] bg-[#1C1A17] p-2.5 flex flex-col justify-between">
                      <div className="w-24 h-4 rounded-full bg-[#2E2B26]" />
                      <div className="w-28 h-4 rounded-full bg-[#2E4D3C] self-end" />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold flex items-center gap-1.5">
                        <Moon className="w-4 h-4 text-primary" />
                        Warm Charcoal
                      </span>
                      {themeMode === "dark" && <Badge>Active</Badge>}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {section === "wallpapers" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold">Chat Wallpapers</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Customize the backdrop behind your conversation threads.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-xs rounded-xl"
                    onClick={() => {
                      setWallpaperId(DEFAULT_WALLPAPER_ID);
                      setWallpaperCustomUrl(null);
                      setWallpaperOpacity(85);
                      savePrefsMutation.mutate({
                        wallpaperId: DEFAULT_WALLPAPER_ID,
                        wallpaperCustomUrl: null,
                        wallpaperOpacity: 85,
                      });
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to Default
                  </Button>
                </div>

                {/* Live Mini Preview */}
                <div
                  className="relative h-40 rounded-2xl border border-border overflow-hidden p-4 flex flex-col justify-center gap-2"
                  style={{ backgroundColor: "hsl(var(--workspace-bg))" }}
                >
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={getWallpaperLayerStyle(
                      wallpaperId,
                      wallpaperCustomUrl,
                      wallpaperOpacity,
                      darkMode,
                    )}
                  />
                  <div
                    className="relative z-10 self-start px-3.5 py-2 rounded-2xl rounded-bl-sm border border-border text-xs shadow-2xs"
                    style={{
                      backgroundColor: "hsl(var(--bubble-peer))",
                      color: "hsl(var(--bubble-peer-foreground))",
                    }}
                  >
                    Morning tea before our architecture review?
                  </div>
                  <div
                    className="relative z-10 self-end px-3.5 py-2 rounded-2xl rounded-br-sm border border-primary/15 text-xs shadow-2xs"
                    style={{
                      backgroundColor: "hsl(var(--bubble-own))",
                      color: "hsl(var(--bubble-own-foreground))",
                    }}
                  >
                    Sounds calm — joining in five minutes.
                  </div>
                </div>

                {/* Opacity Slider & Custom Upload */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted-foreground">Wallpaper Opacity</span>
                      <span className="font-mono">{wallpaperOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={wallpaperOpacity}
                      onChange={(e) => setWallpaperOpacity(Number(e.target.value))}
                      onMouseUp={() => savePrefsMutation.mutate({ wallpaperOpacity })}
                      onTouchEnd={() => savePrefsMutation.mutate({ wallpaperOpacity })}
                      className="w-full accent-primary cursor-pointer"
                      aria-label="Wallpaper opacity"
                    />
                  </div>

                  <div className="flex sm:justify-end">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleWallpaperUpload(e)}
                      />
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-xl border border-border hover:bg-muted">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Custom Image
                      </span>
                    </label>
                  </div>
                </div>

                {/* Preset Swatches */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {WALLPAPER_PRESETS.map((preset) => {
                    const selected = wallpaperId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setWallpaperId(preset.id);
                          savePrefsMutation.mutate({ wallpaperId: preset.id });
                        }}
                        className={`group rounded-xl border p-2 text-left transition-all ${
                          selected
                            ? "border-primary ring-2 ring-primary/25"
                            : "border-border hover:border-muted-foreground/45"
                        }`}
                      >
                        <div
                          className="relative h-20 rounded-lg border border-border/60 overflow-hidden mb-2"
                          style={{
                            backgroundColor: darkMode ? preset.swatchDark : preset.swatchLight,
                          }}
                        >
                          <div
                            className="absolute inset-0"
                            style={getWallpaperLayerStyle(preset.id, null, 95, darkMode)}
                          />
                        </div>
                        <p className="text-xs font-semibold truncate">{preset.name}</p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}

                  {wallpaperCustomUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setWallpaperId("custom");
                        savePrefsMutation.mutate({ wallpaperId: "custom" });
                      }}
                      className={`group rounded-xl border p-2 text-left transition-all ${
                        wallpaperId === "custom"
                          ? "border-primary ring-2 ring-primary/25"
                          : "border-border hover:border-muted-foreground/45"
                      }`}
                    >
                      <div
                        className="h-20 rounded-lg border border-border/60 bg-cover bg-center mb-2"
                        style={{ backgroundImage: `url("${wallpaperCustomUrl}")` }}
                      />
                      <p className="text-xs font-semibold truncate">Custom Upload</p>
                      <p className="text-[11px] text-muted-foreground">Your personal image</p>
                    </button>
                  )}
                </div>
              </div>
            )}

            {section === "notifications" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-4 text-sm">
                <h2 className="font-display text-base font-bold">Notifications</h2>
                {[
                  {
                    label: "Enable in-app message notifications",
                    val: notificationsEnabled,
                    set: setNotificationsEnabled,
                  },
                  {
                    label: "Desktop browser alerts when tab is in background",
                    val: desktopNotifications,
                    set: setDesktopNotifications,
                  },
                  { label: "Play subtle notification chimes", val: soundEnabled, set: setSoundEnabled },
                ].map((row) => (
                  <label
                    key={row.label}
                    className="flex items-center justify-between py-2 border-b border-border/60 last:border-0"
                  >
                    <span>{row.label}</span>
                    <Checkbox checked={row.val} onCheckedChange={(v) => row.set(Boolean(v))} />
                  </label>
                ))}

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={async () => {
                      if (typeof Notification === "undefined") {
                        toast({ variant: "destructive", title: "Unsupported in this browser" });
                        return;
                      }
                      const p = await Notification.requestPermission();
                      toast({ title: `Notification permission: ${p}` });
                    }}
                  >
                    <Bell className="w-4 h-4 mr-1.5" />
                    Request Browser Permission
                  </Button>
                  <Button
                    type="button"
                    disabled={savePrefsMutation.isPending}
                    onClick={() => savePrefsMutation.mutate({})}
                    className="rounded-xl"
                  >
                    {savePrefsMutation.isPending ? "Saving..." : "Save Notifications"}
                  </Button>
                </div>
              </div>
            )}

            {section === "privacy" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-4 text-sm">
                <h2 className="font-display text-base font-bold">Privacy Controls</h2>
                {[
                  {
                    label: "Show online status indicator to contacts",
                    val: showOnlineStatus,
                    set: setShowOnlineStatus,
                  },
                  { label: "Share last seen timestamp", val: showLastSeen, set: setShowLastSeen },
                  {
                    label: "Send read receipts when viewing threads",
                    val: allowReadReceipts,
                    set: setAllowReadReceipts,
                  },
                ].map((row) => (
                  <label
                    key={row.label}
                    className="flex items-center justify-between py-2 border-b border-border/60"
                  >
                    <span>{row.label}</span>
                    <Checkbox checked={row.val} onCheckedChange={(v) => row.set(Boolean(v))} />
                  </label>
                ))}

                <div className="flex items-center justify-between py-2">
                  <span>Allow incoming WebRTC calls from</span>
                  <select
                    value={allowCallsFrom}
                    onChange={(e) => setAllowCallsFrom(e.target.value as CallPrivacyOption)}
                    className="rounded-xl border border-border bg-background px-3 py-1.5 text-sm"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="contacts">Contacts</option>
                    <option value="nobody">Nobody</option>
                  </select>
                </div>

                <div className="pt-2">
                  <Button
                    type="button"
                    disabled={savePrefsMutation.isPending}
                    onClick={() => savePrefsMutation.mutate({})}
                    className="rounded-xl"
                  >
                    {savePrefsMutation.isPending ? "Saving..." : "Save Privacy"}
                  </Button>
                </div>
              </div>
            )}

            {section === "blocked" && (
              <div className="border border-border rounded-2xl bg-card p-6 space-y-3">
                <h2 className="font-display text-base font-bold">Blocked Users</h2>
                {(blocksData?.users ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    You have not blocked any users.
                  </p>
                ) : (
                  blocksData?.users.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-border"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar username={b.username} avatarUrl={b.profile?.avatarUrl} size="sm" />
                        <span className="text-sm font-medium">{b.username}</span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-xl"
                        onClick={() => unblockMutation.mutate(b.id)}
                      >
                        Unblock
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}

            {section === "account" && (
              <div className="space-y-6">
                <div className="border border-border rounded-2xl bg-card p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold">Active Devices &amp; Sessions</h2>
                      <p className="text-xs text-muted-foreground">
                        Rotating HttpOnly cookie sessions stored securely in PostgreSQL
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-xl text-destructive hover:text-destructive"
                      onClick={() => logoutAllMutation.mutate()}
                    >
                      <LogOut className="w-3.5 h-3.5 mr-1.5" />
                      Sign Out All Devices
                    </Button>
                  </div>

                  <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
                    {(sessionsData?.sessions ?? []).map((s) => (
                      <div key={s.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate">
                              {s.userAgent || "Browser Session"}
                            </span>
                            {s.isCurrent && <Badge variant="secondary">Current</Badge>}
                          </div>
                          <p className="text-muted-foreground font-mono mt-0.5">
                            Started {formatDistanceToNow(new Date(s.createdAt), { addSuffix: true })}
                            {s.ipAddress ? ` • ${s.ipAddress}` : ""}
                          </p>
                        </div>
                        {!s.isCurrent && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => revokeSessionMutation.mutate(s.id)}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Delete My Account */}
                <div className="border border-destructive/40 rounded-2xl bg-destructive/[0.04] p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-display text-base font-bold text-destructive">
                        Delete My Account
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Permanently removes your account, profile, active sessions, and sent messages. This cannot be undone.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-muted-foreground">
                        Current Password
                      </label>
                      <Input
                        type="password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder="Enter password to verify"
                        className="mt-1 rounded-xl bg-background"
                        data-testid="input-delete-account-password"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground">
                        Type DELETE to confirm
                      </label>
                      <Input
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="DELETE"
                        className="mt-1 rounded-xl bg-background font-mono"
                        data-testid="input-delete-account-confirm"
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="destructive"
                    disabled={
                      !deletePassword ||
                      deleteConfirmText.trim() !== "DELETE" ||
                      deleteAccountMutation.isPending
                    }
                    onClick={() => deleteAccountMutation.mutate()}
                    data-testid="button-delete-account-submit"
                  >
                    {deleteAccountMutation.isPending ? "Deleting Account..." : "Permanently Delete Account"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
