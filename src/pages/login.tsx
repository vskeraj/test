import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { useRouter } from "next/router";
import { Flame } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import OAuthButtons from "@/components/OAuthButtons";
import { useEffect, useState } from "react";

const loginSchema = z.object({
  email: z.string().trim().email("Invalid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginForm = z.infer<typeof loginSchema>;

const Login = () => {
  const { signIn, user } = useAuth();
  const router = useRouter();
  const [authError, setAuthError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (user) {
      router.replace("/dashboard");
    }
  }, [user, router]);

  const oauthErrorMessage =
    router.query.error === "OAuthAccountNotLinked"
      ? "An account with this email already exists. Please sign in with your password."
      : router.query.error
        ? "Could not sign in with that provider. Please try again."
        : null;

  if (user) return null;

  const onSubmit = async (data: LoginForm) => {
    setAuthError(null);
    const { error } = await signIn(data.email, data.password);
    if (error) {
      setAuthError("The lantern flickers... check your credentials.");
    } else {
      router.push("/dashboard");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 py-16 flex items-center justify-center">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <Flame className="h-10 w-10 text-primary mx-auto mb-3" />
            <h1 className="font-display text-2xl text-foreground mb-1">Welcome back</h1>
            <p className="text-sm text-muted-foreground">Sign in to your Firefly account</p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <input {...register("email")} type="email" placeholder="Email" className="w-full px-4 py-2.5 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              {errors.email && <p className="text-xs text-destructive mt-1">{errors.email.message}</p>}
            </div>
            <div>
              <input {...register("password")} type="password" placeholder="Password" className="w-full px-4 py-2.5 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              {errors.password && <p className="text-xs text-destructive mt-1">{errors.password.message}</p>}
            </div>
            {(authError || oauthErrorMessage) && (
              <p className="text-sm text-destructive text-center">{authError || oauthErrorMessage}</p>
            )}
            <button type="submit" disabled={isSubmitting} className="w-full px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm hover:bg-primary/90 transition-all active:scale-[0.98] disabled:opacity-50">
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
            <div className="text-center">
              <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-primary transition-colors">Forgot your password?</Link>
            </div>
          </form>

          <OAuthButtons />

          <p className="text-center text-sm text-muted-foreground mt-6">
            Don't have an account? <Link href="/register" className="text-primary hover:underline">Create one</Link>
          </p>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default Login;
