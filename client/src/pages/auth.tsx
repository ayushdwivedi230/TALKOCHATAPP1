import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff, ArrowLeft, ShieldCheck, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { TalkoLogo } from "@/components/brand/TalkoLogo";
import { WelcomeCorrespondenceIllustration } from "@/components/brand/Illustrations";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { loginInputSchema, registerInputSchema, type PublicUser } from "@shared/types";
import { apiRequest } from "@/lib/queryClient";
import { z } from "zod";

type AuthMode = "login" | "signup";

export default function AuthPage() {
  const searchStr = useSearch();
  const initialMode: AuthMode = new URLSearchParams(searchStr).get("mode") === "signup" ? "signup" : "login";
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [dark, setDark] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { login, isAuthenticated } = useAuth();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    if (isAuthenticated) {
      setLocation("/chat");
    }
  }, [isAuthenticated, setLocation]);

  const formSchema = mode === "login" ? loginInputSchema : registerInputSchema;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const watchedPassword = form.watch("password") ?? "";
  const passwordChecks = [
    { label: "8+ characters", ok: watchedPassword.length >= 8 },
    { label: "Uppercase", ok: /[A-Z]/.test(watchedPassword) },
    { label: "Lowercase", ok: /[a-z]/.test(watchedPassword) },
    { label: "Number", ok: /[0-9]/.test(watchedPassword) },
  ];

  const authMutation = useMutation({
    mutationFn: async (data: z.infer<typeof formSchema>) => {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      return apiRequest<{ user: PublicUser }>("POST", endpoint, data);
    },
    onSuccess: (data) => {
      login(data.user);
      toast({
        title: mode === "login" ? "Welcome back" : "Account created",
        description: `Signed in as ${data.user.username}`,
      });
      setLocation("/chat");
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Authentication failed",
        description: error.message || "Please check your credentials and try again.",
      });
    },
  });

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-background text-foreground">
      {/* Left Warm Editorial Pane */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 border-r border-border bg-sidebar">
        <div className="flex items-center justify-between">
          <Link href="/">
            <TalkoLogo size="md" />
          </Link>
        </div>

        <div className="space-y-6 max-w-md">
          <div className="py-2">
            <WelcomeCorrespondenceIllustration />
          </div>
          <h2 className="font-editorial text-3xl font-medium tracking-tight leading-tight">
            Focused correspondence, without the clutter.
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Warm ivory threads, botanical wallpapers, rotating HttpOnly session security, voice notes, and peer calling built for everyday calm.
          </p>
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground pt-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            HttpOnly cookie sessions • CSRF protected
          </div>
        </div>

        <p className="text-xs text-muted-foreground">Talko Messaging Platform</p>
      </aside>

      {/* Right Form Pane */}
      <main className="lg:col-span-7 flex flex-col justify-center items-center p-6 sm:p-10 relative">
        <div className="absolute top-5 right-5">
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
        </div>

        <div className="w-full max-w-md space-y-7">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to overview
            </Link>
            <div className="lg:hidden">
              <TalkoLogo size="sm" />
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-editorial text-3xl font-medium tracking-tight">
              {mode === "login" ? "Welcome back" : "Create your Talko account"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "login"
                ? "Sign in to pick up where your conversations left off."
                : "Choose a username and password to join Talko."}
            </p>
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) => authMutation.mutate(data))}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                      Username
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="e.g. elena.vance"
                        autoComplete="username"
                        disabled={authMutation.isPending}
                        className="h-11 bg-card rounded-xl"
                        data-testid="input-username"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                      Password
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          {...field}
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter your password"
                          autoComplete={mode === "login" ? "current-password" : "new-password"}
                          disabled={authMutation.isPending}
                          className="h-11 bg-card pr-10 rounded-xl"
                          data-testid="input-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </FormControl>
                    {mode === "signup" && (
                      <div className="flex flex-wrap gap-2 pt-1.5">
                        {passwordChecks.map((chk) => (
                          <span
                            key={chk.label}
                            className={`text-[11px] font-mono px-2 py-0.5 rounded-lg border ${
                              chk.ok
                                ? "border-primary/45 text-primary bg-primary/10"
                                : "border-border text-muted-foreground"
                            }`}
                          >
                            {chk.ok ? "✓" : "•"} {chk.label}
                          </span>
                        ))}
                      </div>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                className="w-full h-11 font-medium rounded-xl"
                disabled={authMutation.isPending}
                data-testid="button-submit"
              >
                {authMutation.isPending ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                    {mode === "login" ? "Signing in..." : "Creating account..."}
                  </span>
                ) : mode === "login" ? (
                  "Sign In"
                ) : (
                  "Create Account"
                )}
              </Button>
            </form>
          </Form>

          <div className="pt-2 border-t border-border text-center">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                form.reset();
              }}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              disabled={authMutation.isPending}
              data-testid="button-toggle-mode"
            >
              {mode === "login" ? (
                <>
                  New to Talko?{" "}
                  <span className="text-primary font-semibold">Create an account</span>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <span className="text-primary font-semibold">Sign in</span>
                </>
              )}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
