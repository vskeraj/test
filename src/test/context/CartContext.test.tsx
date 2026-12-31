import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import React from "react";

const mockUseSession = vi.fn();
vi.mock("next-auth/react", () => ({
  useSession: () => mockUseSession(),
}));

import { CartProvider, useCart } from "@/context/CartContext";

function FavProbe({ onIds }: { onIds: (ids: string[]) => void }) {
  const { favorites } = useCart();
  React.useEffect(() => {
    onIds(favorites);
  }, [favorites, onIds]);
  return null;
}

describe("CartContext guest favorites sync on login", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("syncs localStorage guest favorites to /api/favorites on sign-in and clears storage", async () => {
    const bookId = "507f1f77bcf86cd799439011";
    localStorage.setItem("firefly_favorites", JSON.stringify([bookId]));

    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [bookId, "507f1f77bcf86cd799439099"],
    } as Response);

    mockUseSession.mockReturnValue({
      data: { user: { id: "user1", role: "user" } },
      status: "authenticated",
    });

    const latest: string[][] = [];
    render(
      <CartProvider>
        <FavProbe onIds={(ids) => latest.push(ids)} />
      </CartProvider>
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/favorites",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ productIds: [bookId] }),
        })
      );
    });

    await waitFor(() => {
      expect(localStorage.getItem("firefly_favorites")).toBeNull();
      expect(latest[latest.length - 1]).toEqual([bookId, "507f1f77bcf86cd799439099"]);
    });
  });

  it("retains localStorage guest favorites if server sync fails", async () => {
    const bookId = "507f1f77bcf86cd799439011";
    localStorage.setItem("firefly_favorites", JSON.stringify([bookId]));

    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Server error" }),
    } as Response);

    mockUseSession.mockReturnValue({
      data: { user: { id: "user1", role: "user" } },
      status: "authenticated",
    });

    const latest: string[][] = [];
    render(
      <CartProvider>
        <FavProbe onIds={(ids) => latest.push(ids)} />
      </CartProvider>
    );

    await waitFor(() => {
      expect(latest[latest.length - 1]).toEqual([bookId]);
    });
    expect(localStorage.getItem("firefly_favorites")).toBe(JSON.stringify([bookId]));
  });
});
