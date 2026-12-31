import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { pendingOrderStorageKey } from "@/pages/checkout";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle, XCircle, ArrowRight, Loader2 } from "lucide-react";

type VerifyState = "verifying" | "succeeded" | "failed" | "missing";

// Landing page for both inline card payments and redirect-based payment methods.
// Always verifies payment status with the server before showing success or clearing the cart.
const CheckoutSuccess = () => {
  const router = useRouter();
  const { clearCart } = useCart();
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<VerifyState>("verifying");

  const paymentIntent =
    typeof router.query.payment_intent === "string" ? router.query.payment_intent : undefined;
  const userId = (user as { id?: string } | null)?.id;

  useEffect(() => {
    if (!router.isReady || authLoading) return;
    if (!paymentIntent) {
      setState("missing");
      return;
    }

    let active = true;
    fetch(`/api/checkout/verify-payment?payment_intent=${encodeURIComponent(paymentIntent)}`)
      .then(async (r) => {
        if (!r.ok) return { verified: false };
        return r.json();
      })
      .then((data) => {
        if (!active) return;
        if (data?.verified) {
          clearCart();
          if (userId) {
            try {
              sessionStorage.removeItem(pendingOrderStorageKey(userId));
            } catch {
              /* ignore */
            }
          }
          setState("succeeded");
        } else {
          setState("failed");
        }
      })
      .catch(() => {
        if (active) setState("failed");
      });

    return () => {
      active = false;
    };
  }, [router.isReady, authLoading, paymentIntent, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 py-20 text-center">
        {state === "verifying" ? (
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-12 w-12 text-primary animate-spin" />
            <p className="text-muted-foreground text-sm">Verifying your payment...</p>
          </div>
        ) : state === "succeeded" ? (
          <>
            <CheckCircle className="h-16 w-16 text-primary mx-auto mb-4" />
            <h1 className="font-display text-2xl text-foreground mb-2">Payment successful!</h1>
            <p className="text-muted-foreground mb-6">
              Thank you — your order is confirmed and your books are on their way.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm"
            >
              View your orders <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        ) : state === "missing" ? (
          <>
            <XCircle className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
            <h1 className="font-display text-2xl text-foreground mb-2">No payment confirmation found</h1>
            <p className="text-muted-foreground mb-6">
              Check your dashboard for completed orders or return to your cart to complete checkout.
            </p>
            <div className="flex items-center justify-center gap-4">
              <Link
                href="/cart"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm"
              >
                Back to cart <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/dashboard" className="text-sm text-primary hover:underline">
                View dashboard
              </Link>
            </div>
          </>
        ) : (
          <>
            <XCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
            <h1 className="font-display text-2xl text-foreground mb-2">Payment not completed</h1>
            <p className="text-muted-foreground mb-6">
              Your payment has not been confirmed yet. Your cart has been preserved so you can try again.
            </p>
            <Link
              href="/cart"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm"
            >
              Back to cart <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        )}
      </div>
      <Footer />
    </div>
  );
};

export default CheckoutSuccess;
