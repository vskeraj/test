import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useAuth } from "@/context/AuthContext";
import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { phoneSchema } from "@/lib/validators";
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";

const profileSchema = z.object({
  display_name: z.string().trim().min(1, "Name is required").max(100),
  city: z.string().trim().min(1, "City is required").max(100),
  road: z.string().trim().min(1, "Road is required").max(200),
  houseNumber: z.string().trim().min(1, "House number is required").max(50),
  phone: phoneSchema,
});

type ProfileForm = z.infer<typeof profileSchema>;

interface ProfileData {
  name: string;
  email: string;
  address: { city: string; road: string; houseNumber: string };
  phone: string;
}

const Profile = () => {
  const { user } = useAuth();
  const { update } = useSession();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);

  // When checkout redirects here because info is missing, call attention to it.
  // These are cleared once the profile is saved successfully.
  const [highlightAddress, setHighlightAddress] = useState(false);
  const [highlightPhone, setHighlightPhone] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.address === "required") setHighlightAddress(true);
    if (router.query.phone === "required") setHighlightPhone(true);
  }, [router.isReady, router.query.address, router.query.phone]);

  const currentName = user?.name || "";

  // Load the current profile (including address + phone) to prefill the form.
  useEffect(() => {
    let active = true;
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProfileData | null) => {
        if (active && data) setProfile(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: {
      display_name: profile?.name ?? currentName,
      city: profile?.address?.city ?? "",
      road: profile?.address?.road ?? "",
      houseNumber: profile?.address?.houseNumber ?? "",
      phone: profile?.phone ?? "",
    },
  });

  const onSubmit = async (data: ProfileForm) => {
    if (!user) return;
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.display_name,
          address: { city: data.city, road: data.road, houseNumber: data.houseNumber },
          phone: data.phone,
        }),
      });
      if (!res.ok) throw new Error("Request failed");
      const updated: ProfileData = await res.json();
      setProfile(updated);
      // The saved values are now valid — drop the "required" highlights.
      setHighlightAddress(false);
      setHighlightPhone(false);
      // Refresh the session so the Header/avatar reflect the new name immediately.
      await update({ name: data.display_name });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("Could not save your profile. Please try again.");
    }
  };

  const fieldClass = (highlight: boolean, hasError: boolean, rounded = "rounded-lg") =>
    `w-full px-4 py-2.5 ${rounded} bg-card border text-sm text-foreground focus:outline-none focus:ring-2 ${
      highlight || hasError
        ? "border-destructive ring-1 ring-destructive/40 focus:ring-destructive/50"
        : "border-border focus:ring-primary/50"
    }`;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 lg:px-8 py-12">
        <div className="max-w-lg mx-auto">
          <h1 className="font-display text-3xl text-foreground mb-8">Profile</h1>

          {(highlightAddress || highlightPhone) && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>
                Please add your{" "}
                {highlightAddress && highlightPhone
                  ? "delivery address and phone number"
                  : highlightPhone
                  ? "phone number"
                  : "delivery address"}{" "}
                below before placing an order.
              </span>
            </div>
          )}

          <div className="flex items-center gap-4 mb-8 p-6 rounded-2xl bg-card card-surface">
            <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center font-display text-2xl">
              {(currentName || user?.email || "U").charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="font-display text-foreground">{currentName || "Reader"}</p>
              <p className="text-sm text-muted-foreground">{user?.email}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Display Name</label>
              <input {...register("display_name")} className="w-full px-4 py-2.5 rounded-lg bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              {errors.display_name && <p className="text-xs text-destructive mt-1">{errors.display_name.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Email</label>
              <input value={user?.email || ""} disabled className="w-full px-4 py-2.5 rounded-lg bg-muted border border-border text-sm text-muted-foreground" />
            </div>

            <div className={`pt-2 ${highlightAddress ? "rounded-xl border border-destructive/40 bg-destructive/5 p-4" : ""}`}>
              <h2 className="font-display text-lg text-foreground mb-1">Delivery Address</h2>
              <p className="text-xs text-muted-foreground mb-3">Required to place orders. Your books are delivered here.</p>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">City</label>
                  <input {...register("city")} className={fieldClass(highlightAddress, !!errors.city)} placeholder="City" />
                  {errors.city && <p className="text-xs text-destructive mt-1">{errors.city.message}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">Road</label>
                  <input {...register("road")} className={fieldClass(highlightAddress, !!errors.road)} placeholder="Road / Street" />
                  {errors.road && <p className="text-xs text-destructive mt-1">{errors.road.message}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">House Number</label>
                  <input {...register("houseNumber")} className={fieldClass(highlightAddress, !!errors.houseNumber)} placeholder="House number" />
                  {errors.houseNumber && <p className="text-xs text-destructive mt-1">{errors.houseNumber.message}</p>}
                </div>
              </div>
            </div>

            <div className={`pt-2 ${highlightPhone ? "rounded-xl border border-destructive/40 bg-destructive/5 p-4" : ""}`}>
              <h2 className="font-display text-lg text-foreground mb-1">Phone Number</h2>
              <p className="text-xs text-muted-foreground mb-3">Required to place orders. Format: 04x xxx xxx.</p>
              <div className="flex">
                <span className="inline-flex items-center px-3 rounded-l-lg border border-r-0 border-border bg-muted text-muted-foreground text-sm select-none">
                  +383
                </span>
                <input
                  {...register("phone")}
                  type="tel"
                  inputMode="numeric"
                  placeholder="04x xxx xxx"
                  className={fieldClass(highlightPhone, !!errors.phone, "rounded-r-lg")}
                />
              </div>
              {errors.phone && <p className="text-xs text-destructive mt-1">{errors.phone.message}</p>}
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={isSubmitting} className="w-full px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm hover:bg-primary/90 transition-all active:scale-[0.98] disabled:opacity-50">
              {saved ? "✓ Saved!" : isSubmitting ? "Saving..." : "Update Profile"}
            </button>
          </form>
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default Profile;
