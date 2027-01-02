import Header from "@/components/Header";
import Footer from "@/components/Footer";
import CheckoutForm from "@/components/CheckoutForm";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { Loader2, ArrowLeft } from "lucide-react";

// Loaded once with the publishable key (safe to expose on the client).
const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "");

export function pendingOrderStorageKey(userId: string) {
  return `firefly_pending_order_${userId}`;
}

const Checkout = () => {
  const { items } = useCart();
  const { user, isAdmin, loading } = useAuth();
  const router = useRouter();
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missingProfileField, setMissingProfileField] = useState<null | "address" | "phone">(null);

  const userId = (user as { id?: string } | null)?.id;

  const cartKey = useMemo(
    () => items.map((i) => `${i.book.id}x${i.quantity}`).join(","),
    [items]
  );

  useEffect(() => {
    if (loading) return;
    if (isAdmin) {
      router.replace("/");
      return;
    }
    if (!user || !userId) {
      router.replace("/login");
      return;
    }
    if (items.length === 0) return;

    let active = true;
    const storageKey = pendingOrderStorageKey(userId);
    let existingOrderId: string | undefined;
    try {
      existingOrderId = sessionStorage.getItem(storageKey) || undefined;
    } catch {
      existingOrderId = undefined;
    }

    const body = {
      items: items.map((i) => ({ productId: i.book.id, quantity: i.quantity })),
      ...(existingOrderId ? { orderId: existingOrderId } : {}),
    };

    setError(null);
    setMissingProfileField(null);
    fetch("/api/checkout/create-payment-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(async (r) => {
        const data = await r.json();
        if (r.status === 409 && data.alreadyPaid && data.paymentIntentId) {
          router.replace(`/checkout/success?payment_intent=${encodeURIComponent(data.paymentIntentId)}`);
          return null;
        }
        if (r.status === 400 && (data.code === "ADDRESS_REQUIRED" || data.code === "PHONE_REQUIRED")) {
          if (active) {
            setMissingProfileField(data.code === "PHONE_REQUIRED" ? "phone" : "address");
            setError(data.error || "Please complete your profile before ordering.");
          }
          return null;
        }
        if (!r.ok) throw new Error(data.error || "Could not start checkout");
        return data;
      })
      .then((data) => {
        if (!active || !data) return;
        try {
          sessionStorage.setItem(storageKey, data.orderId);
        } catch {
          /* ignore storage errors */
        }
        setClientSecret(data.clientSecret);
        setAmount(data.amount);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });

    return () => {
      active = false;
    };
    // Re-use or update the pending order if the cart contents change.
  }, [cartKey, user, userId, isAdmin, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 lg:px-8 py-12">
        <Link href="/cart" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to cart
        </Link>
        <div className="max-w-md mx-auto">
          <h1 className="font-display text-3xl text-foreground mb-8">Checkout</h1>

          {items.length === 0 ? (
            <div className="p-6 rounded-2xl bg-card card-surface text-center">
              <p className="text-muted-foreground mb-4">Your cart is empty.</p>
              <Link href="/products" className="text-sm text-primary hover:underline">
                Browse books
              </Link>
            </div>
          ) : missingProfileField ? (
            <div className="p-6 rounded-2xl bg-card card-surface text-center">
              <p className="text-destructive text-sm mb-4">
                {error ||
                  (missingProfileField === "phone"
                    ? "Please provide a phone number before ordering."
                    : "Please provide a delivery address before ordering.")}
              </p>
              <Link
                href={`/profile?${missingProfileField}=required`}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm hover:bg-primary/90 transition-all"
              >
                {missingProfileField === "phone" ? "Add phone number" : "Add delivery address"}
              </Link>
            </div>
          ) : error ? (
            <div className="p-6 rounded-2xl bg-card card-surface text-center">
              <p className="text-destructive text-sm mb-4">{error}</p>
              <Link href="/cart" className="text-sm text-primary hover:underline">
                Return to cart
              </Link>
            </div>
          ) : !clientSecret || amount === null ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 text-primary animate-spin" />
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-card card-surface">
              <Elements
                // Remount when the intent changes — <Elements> ignores a
                // changed clientSecret after mount, which can keep a stale
                // (non-card-only) payment form on screen.
                key={clientSecret}
                stripe={stripePromise}
                options={{
                  clientSecret,
                  appearance: { theme: "night", variables: { colorPrimary: "#f59e0b" } },
                }}
              >
                <CheckoutForm amount={amount} />
              </Elements>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
};

export default Checkout;
