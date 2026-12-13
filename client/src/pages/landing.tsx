import { Link } from "wouter";
import { ArrowRight, Lock, Radio, Video, Palette, Moon, Sun } from "lucide-react";
import { useState, useEffect } from "react";
import { TalkoLogo } from "@/components/brand/TalkoLogo";
import { WelcomeCorrespondenceIllustration } from "@/components/brand/Illustrations";
import { InteractivePreview } from "@/components/landing/InteractivePreview";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between">
          <TalkoLogo size="md" />
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle appearance"
              className="rounded-xl"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
            {isAuthenticated ? (
              <Link href="/chat">
                <Button size="sm" className="gap-1.5 rounded-xl">
                  Open Talko
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/auth?mode=login">
                  <Button variant="ghost" size="sm" className="rounded-xl" data-testid="landing-signin">
                    Sign In
                  </Button>
                </Link>
                <Link href="/auth?mode=signup">
                  <Button size="sm" className="gap-1.5 rounded-xl" data-testid="landing-signup">
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="border-b border-border">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-12 lg:pb-16">
            <div className="max-w-3xl mx-auto text-center space-y-4 mb-9">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
                <span className="w-2 h-2 rounded-full bg-primary" />
                Thoughtful real-time messaging • Custom wallpapers • Private peer calls
              </div>
              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.4rem] font-medium tracking-tight leading-[1.08] text-foreground">
                Quiet clarity for the conversations that matter.
              </h1>
              <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                Talko pairs instant group channels, private threads, voice notes, and peer-to-peer calling with warm paper textures, curated wallpapers, and zero noise.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link href={isAuthenticated ? "/chat" : "/auth?mode=signup"}>
                  <Button size="lg" className="px-7 gap-2 font-medium rounded-xl">
                    {isAuthenticated ? "Launch Workspace" : "Create Account"}
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                {!isAuthenticated && (
                  <Link href="/auth?mode=login">
                    <Button variant="outline" size="lg" className="px-7 rounded-xl bg-card/80">
                      Sign In
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            <div className="max-w-4xl mx-auto">
              <InteractivePreview dark={dark} />
            </div>
          </div>
        </section>

        {/* Craft & Feature Pillars */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 text-center lg:text-left">
              <p className="text-xs font-mono uppercase tracking-widest text-primary">
                Crafted for Everyday Focus
              </p>
              <h2 className="font-editorial text-3xl font-medium tracking-tight">
                Warm, personal, and dependable across every device.
              </h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Every message carries an idempotency key, persistent delivery receipts, and cursor-based sync recovery so brief connection drops never leave gaps.
              </p>
              <div className="pt-2">
                <WelcomeCorrespondenceIllustration />
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-card border border-border rounded-2xl p-6 space-y-2.5">
                <Radio className="w-5 h-5 text-primary" />
                <h3 className="font-display font-semibold text-base">Resilient Real-Time Sync</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Multi-tab WebSockets with automatic reconnect recovery, read synchronization, and optional Redis scaling.
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-6 space-y-2.5">
                <Lock className="w-5 h-5 text-accent" />
                <h3 className="font-display font-semibold text-base">Cookie-Backed Security</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Rotating HttpOnly session cookies, reuse revocation, CSRF protection, and per-user history controls.
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-6 space-y-2.5">
                <Video className="w-5 h-5 text-primary" />
                <h3 className="font-display font-semibold text-base">Voice Notes &amp; WebRTC</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Waveform voice recording, drag-and-drop shared media galleries, and 1:1 audio/video calling.
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-6 space-y-2.5">
                <Palette className="w-5 h-5 text-accent" />
                <h3 className="font-display font-semibold text-base">Wallpapers &amp; Daily Thought</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Botanical ivory themes, original SVG chat wallpapers, custom uploads, and calm daily reflections.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-6 px-4 sm:px-6 bg-card/40">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <TalkoLogo size="sm" />
          <p>Talko Messaging Platform • Warm Light &amp; Charcoal Themes</p>
        </div>
      </footer>
    </div>
  );
}
