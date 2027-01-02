import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  page: number; // 1-based current page
  pageCount: number;
  onPageChange: (page: number) => void;
  className?: string;
}

// Build the list of page buttons to show, collapsing long runs with an ellipsis.
function pageItems(page: number, pageCount: number): (number | "…")[] {
  const items: (number | "…")[] = [];
  const window = 1; // pages shown on each side of the current page
  for (let i = 1; i <= pageCount; i++) {
    if (i === 1 || i === pageCount || (i >= page - window && i <= page + window)) {
      items.push(i);
    } else if (items[items.length - 1] !== "…") {
      items.push("…");
    }
  }
  return items;
}

const Pagination = ({ page, pageCount, onPageChange, className = "" }: PaginationProps) => {
  if (pageCount <= 1) return null;
  const go = (p: number) => onPageChange(Math.min(Math.max(1, p), pageCount));

  return (
    <nav className={`flex items-center justify-center gap-1 ${className}`} aria-label="Pagination">
      <button
        onClick={() => go(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:border-primary/30 disabled:opacity-40 disabled:pointer-events-none transition-colors"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {pageItems(page, pageCount).map((it, idx) =>
        it === "…" ? (
          <span key={`ellipsis-${idx}`} className="px-2 text-muted-foreground select-none">
            …
          </span>
        ) : (
          <button
            key={it}
            onClick={() => go(it)}
            aria-current={it === page ? "page" : undefined}
            className={`h-9 min-w-9 px-3 rounded-lg text-sm font-medium transition-colors ${
              it === page
                ? "bg-primary text-primary-foreground"
                : "border border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
            }`}
          >
            {it}
          </button>
        )
      )}

      <button
        onClick={() => go(page + 1)}
        disabled={page >= pageCount}
        aria-label="Next page"
        className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:border-primary/30 disabled:opacity-40 disabled:pointer-events-none transition-colors"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
};

export default Pagination;
