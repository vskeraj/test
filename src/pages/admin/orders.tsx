import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Pagination from "@/components/Pagination";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, PackageCheck, X } from "lucide-react";
import { useState } from "react";

const PAGE_SIZE = 10;

type OrderItem = { title: string; price: number; quantity: number };

type AdminOrder = {
  id: string;
  items: OrderItem[];
  total_amount: number;
  paymentStatus: "unpaid" | "paid" | "failed";
  fulfilled: boolean;
  createdAt: string;
  customer?: { email?: string; name?: string };
};

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return body?.error || body?.message || fallback;
  } catch {
    return fallback;
  }
}

const AdminOrders = () => {
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const { data: orders, isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: async () => {
      const res = await fetch("/api/orders");
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load orders"));
      return (await res.json()) as AdminOrder[];
    },
  });

  const fulfillMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fulfilled: true }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to mark order as fulfilled"));
    },
    onSuccess: () => {
      setMutationError(null);
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  const paidOrders = orders?.filter((o) => o.paymentStatus === "paid") ?? [];
  const pageCount = Math.max(1, Math.ceil(paidOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedOrders = paidOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 lg:px-8 py-12">
        <div className="mb-8">
          <h1 className="font-display text-3xl text-foreground mb-1">Orders</h1>
          <p className="text-muted-foreground text-sm tabular-nums">{paidOrders.length} paid orders</p>
        </div>

        {mutationError && (
          <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <span>{mutationError}</span>
            <button onClick={() => setMutationError(null)} aria-label="Dismiss error" className="p-1 hover:opacity-80">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 text-primary animate-spin" /></div>
        ) : paidOrders.length === 0 ? (
          <div className="rounded-2xl bg-card card-surface p-8 text-center text-sm text-muted-foreground">No paid orders yet.</div>
        ) : (
          <div className="rounded-2xl bg-card card-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50">
                    {["Date", "Customer", "Items", "Total", "Fulfillment"].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedOrders.map((order) => (
                    <tr key={order.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-3 text-muted-foreground tabular-nums">{new Date(order.createdAt).toLocaleDateString()}</td>
                      <td className="px-5 py-3 text-foreground">{order.customer?.email ?? "—"}</td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {order.items.map((i) => `${i.title} ×${i.quantity}`).join(", ")}
                      </td>
                      <td className="px-5 py-3 text-foreground tabular-nums">${Number(order.total_amount).toFixed(2)}</td>
                      <td className="px-5 py-3">
                        {order.fulfilled ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs">
                            <PackageCheck className="h-3.5 w-3.5" /> Fulfilled
                          </span>
                        ) : (
                          <button
                            onClick={() => fulfillMutation.mutate(order.id)}
                            disabled={fulfillMutation.isPending}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-display hover:bg-primary/90 transition-all disabled:opacity-50"
                          >
                            <PackageCheck className="h-3.5 w-3.5" /> Mark as fulfilled
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} className="py-5 border-t border-border/50" />
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
};

export default AdminOrders;
