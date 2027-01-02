import Link from 'next/link';
import { useRouter } from 'next/router';
import { Heart, ShoppingCart, Star } from "lucide-react";
import { motion } from "framer-motion";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import type { BookDB } from "@/hooks/useBooks";

const BookCard = ({ book }: { book: BookDB }) => {
  const { addToCart, toggleFavorite, isFavorite } = useCart();
  const { user, isAdmin } = useAuth();
  const router = useRouter();
  const coverColor = book.cover_color || "from-blue-900 to-indigo-800";

  return (
    <motion.div
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      className="group relative rounded-2xl bg-card card-surface overflow-hidden transition-all duration-300 hover:glow-border"
    >
      <Link href={`/products/${book.id}`}>
        <div className={`relative h-48 bg-gradient-to-br ${coverColor} flex items-center justify-center overflow-hidden`}>
          {book.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={book.imageUrl} alt={book.title} className="absolute inset-0 h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-black/20" />
          {/* Spine + page-edge detail so covers read as real books */}
          <div className="absolute inset-y-0 left-0 w-1.5 bg-black/25 shadow-[inset_-1px_0_2px_rgba(255,255,255,0.12)]" />
          <div className="absolute inset-y-0 right-0 w-px bg-white/10" />
          {/* Light sweep on hover */}
          <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full" />
          {!book.imageUrl && (
            <span className="relative text-3xl font-display text-white/90 text-center px-4 leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]">{book.title}</span>
          )}
        </div>
      </Link>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-1">
          <Link href={`/products/${book.id}`} className="hover:text-primary transition-colors">
            <h3 className="font-display text-sm text-foreground line-clamp-1">{book.title}</h3>
          </Link>
          <div className="flex items-center gap-1 text-primary shrink-0">
            <Star className="h-3 w-3 fill-current" />
            <span className="text-xs tabular-nums">{book.rating}</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mb-3">{book.author}</p>
        <div className="flex items-center justify-between">
          <span className="font-display text-lg text-primary tabular-nums">${Number(book.price).toFixed(2)}</span>
          <div className="flex items-center gap-1">
            {!isAdmin && (
              <button
                onClick={() => {
                  if (!user) {
                    router.push("/login");
                    return;
                  }
                  toggleFavorite(book.id);
                }}
                className={`p-1.5 rounded-md transition-colors ${isFavorite(book.id) ? "text-red-400 bg-red-400/10" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
              >
                <Heart className={`h-4 w-4 ${isFavorite(book.id) ? "fill-current" : ""}`} />
              </button>
            )}
            {!isAdmin && (
              <button
                onClick={() => {
                  if (!user) {
                    router.push("/login");
                    return;
                  }
                  addToCart(book);
                  router.push("/cart");
                }}
                disabled={book.stock <= 0}
                aria-label={book.stock <= 0 ? "Out of stock" : "Add to cart"}
                title={book.stock <= 0 ? "Out of stock" : "Add to cart"}
                className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                <ShoppingCart className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default BookCard;
