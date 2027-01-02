import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useSession } from "next-auth/react";
import type { BookDB } from "@/hooks/useBooks";

interface CartItem {
  book: BookDB;
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  favorites: string[];
  addToCart: (book: BookDB) => void;
  removeFromCart: (bookId: string) => void;
  updateQuantity: (bookId: string, quantity: number) => void;
  toggleFavorite: (bookId: string) => void;
  isFavorite: (bookId: string) => boolean;
  cartCount: number;
  cartTotal: number;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = "firefly_cart";
const FAVORITES_STORAGE_KEY = "firefly_favorites";

function readStoredFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { data: session, status } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id;

  const [items, setItems] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  // Gate localStorage writes until hydration completes, so initial empty state
  // never clobbers saved cart or guest favorites.
  const [cartHydrated, setCartHydrated] = useState(false);
  const [guestFavsHydrated, setGuestFavsHydrated] = useState(false);

  // Hydrate the cart from localStorage once on mount (SSR-safe).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) setItems(JSON.parse(raw));
    } catch {
      /* ignore corrupt storage */
    }
    setCartHydrated(true);
  }, []);

  // Persist the cart whenever it changes (after hydration).
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, cartHydrated]);

  // Synchronize favorites between guest localStorage and MongoDB on auth state changes.
  useEffect(() => {
    if (status === "loading") return;

    if (!userId) {
      setFavorites(readStoredFavorites());
      setGuestFavsHydrated(true);
      return;
    }

    let active = true;
    const guestIds = readStoredFavorites();

    const syncOrFetch = async () => {
      try {
        if (guestIds.length > 0) {
          const syncRes = await fetch("/api/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productIds: guestIds }),
          });
          if (syncRes.ok) {
            const mergedIds: string[] = await syncRes.json();
            try {
              localStorage.removeItem(FAVORITES_STORAGE_KEY);
            } catch {
              /* ignore */
            }
            if (active) setFavorites(mergedIds);
            return;
          }
        }

        const res = await fetch("/api/favorites");
        if (res.ok) {
          const dbIds: string[] = await res.json();
          if (active) {
            // If guest sync failed above, preserve guest favorites in state alongside DB ids.
            setFavorites(
              guestIds.length > 0 ? Array.from(new Set([...dbIds, ...guestIds])) : dbIds
            );
          }
        } else if (active && guestIds.length > 0) {
          setFavorites(guestIds);
        }
      } catch {
        if (active && guestIds.length > 0) {
          setFavorites(guestIds);
        }
      }
    };

    syncOrFetch();
    return () => {
      active = false;
    };
  }, [userId, status]);

  // Persist guest favorites to localStorage only when unauthenticated and hydrated.
  useEffect(() => {
    if (status !== "unauthenticated" || userId || !guestFavsHydrated) return;
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      /* ignore */
    }
  }, [favorites, userId, status, guestFavsHydrated]);

  const addToCart = useCallback((book: BookDB) => {
    if (!userId) return;
    if (book.stock <= 0) return;
    setItems((prev) => {
      const existing = prev.find((i) => i.book.id === book.id);
      if (existing) {
        const nextQty = Math.min(existing.quantity + 1, book.stock);
        return prev.map((i) => (i.book.id === book.id ? { ...i, book, quantity: nextQty } : i));
      }
      return [...prev, { book, quantity: 1 }];
    });
  }, [userId]);

  const removeFromCart = useCallback((bookId: string) => {
    setItems((prev) => prev.filter((i) => i.book.id !== bookId));
  }, []);

  const updateQuantity = useCallback((bookId: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.book.id !== bookId));
    } else {
      setItems((prev) =>
        prev.map((i) =>
          i.book.id === bookId ? { ...i, quantity: Math.min(quantity, Math.max(1, i.book.stock)) } : i
        )
      );
    }
  }, []);

  const toggleFavorite = useCallback(
    (bookId: string) => {
      if (!userId) return;
      const wasFavorite = favorites.includes(bookId);
      setFavorites((prev) =>
        wasFavorite ? prev.filter((id) => id !== bookId) : [...prev, bookId]
      );
      if (!userId) return;
      fetch("/api/favorites", {
        method: wasFavorite ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: bookId }),
      })
        .then((res) => {
          if (!res.ok) throw new Error("Failed to update favorite");
        })
        .catch(() => {
          // Revert on failure.
          setFavorites((prev) =>
            wasFavorite ? [...prev, bookId] : prev.filter((id) => id !== bookId)
          );
        });
    },
    [favorites, userId]
  );

  const isFavorite = useCallback((bookId: string) => favorites.includes(bookId), [favorites]);

  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = items.reduce((sum, i) => sum + Number(i.book.price) * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        favorites,
        addToCart,
        removeFromCart,
        updateQuantity,
        toggleFavorite,
        isFavorite,
        cartCount,
        cartTotal,
        clearCart: () => setItems([]),
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
};
