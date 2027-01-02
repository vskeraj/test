import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Pagination from "@/components/Pagination";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2, Edit2, Plus, X, Loader2, ImagePlus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { BookDB } from "@/hooks/useBooks";

const PAGE_SIZE = 10;

const bookSchema = z.object({
  title: z.string().trim().min(1, "Title required").max(200),
  author: z.string().trim().min(1, "Author required").max(200),
  price: z.coerce.number().min(0, "Price must be positive"),
  category: z.string().trim().min(1, "Category required"),
  description: z.string().trim().max(2000).optional(),
  stock: z.coerce.number().int().min(0).default(0),
  pages: z.coerce.number().int().min(0).optional(),
  year: z.coerce.number().int().optional(),
});

type BookForm = z.infer<typeof bookSchema>;
type ProductPayload = BookForm & { imageUrl?: string; imagePublicId?: string };

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return body?.error || body?.message || fallback;
  } catch {
    return fallback;
  }
}

const AdminInventory = () => {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [imageUrl, setImageUrl] = useState("");
  const [imagePublicId, setImagePublicId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const resetImage = () => {
    setImageUrl("");
    setImagePublicId("");
    setUploadError(null);
  };

  // Get a short-lived signature, then upload the file straight to Cloudinary.
  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please choose an image file.");
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const sigRes = await fetch("/api/admin/upload-signature", { method: "POST" });
      if (!sigRes.ok) throw new Error(await readApiError(sigRes, "Could not start upload"));
      const { cloudName, apiKey, timestamp, folder, signature } = await sigRes.json();

      const form = new FormData();
      form.append("file", file);
      form.append("api_key", apiKey);
      form.append("timestamp", timestamp);
      form.append("folder", folder);
      form.append("signature", signature);

      const upRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: "POST",
        body: form,
      });
      const data = await upRes.json();
      if (!upRes.ok) throw new Error(data?.error?.message || "Image upload failed");
      setImageUrl(data.secure_url);
      setImagePublicId(data.public_id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploading(false);
    }
  };

  const { data: books, isLoading } = useQuery({
    queryKey: ["admin-books"],
    queryFn: async () => {
      const res = await fetch("/api/products");
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load inventory"));
      return (await res.json()) as BookDB[];
    },
  });

  const invalidateBooks = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-books"] });
    queryClient.invalidateQueries({ queryKey: ["books"] });
  };

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to delete volume"));
    },
    onSuccess: () => {
      setMutationError(null);
      invalidateBooks();
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  const createMutation = useMutation({
    mutationFn: async (formData: ProductPayload) => {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to add volume"));
    },
    onSuccess: () => {
      setMutationError(null);
      invalidateBooks();
      setShowAdd(false);
      reset();
      resetImage();
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ProductPayload }) => {
      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to update volume"));
    },
    onSuccess: () => {
      setMutationError(null);
      invalidateBooks();
      setEditingId(null);
      setShowAdd(false);
      reset();
      resetImage();
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  const { register, handleSubmit, formState: { errors }, reset, setValue } = useForm<BookForm>({
    resolver: zodResolver(bookSchema),
  });

  const startEdit = (book: BookDB) => {
    setMutationError(null);
    setEditingId(book.id);
    setShowAdd(true);
    setUploadError(null);
    setImageUrl(book.imageUrl ?? "");
    setImagePublicId(book.imagePublicId ?? "");
    setValue("title", book.title);
    setValue("author", book.author);
    setValue("price", Number(book.price));
    setValue("category", book.category);
    setValue("description", book.description || "");
    setValue("stock", book.stock);
    setValue("pages", book.pages ?? 0);
    setValue("year", book.year ?? 2024);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const onSubmit = (data: BookForm) => {
    setMutationError(null);
    // Always send the image fields (possibly empty) so removing an image on an
    // existing book actually clears it in the database.
    const payload: ProductPayload = {
      ...data,
      imageUrl,
      imagePublicId,
    };
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const cancelForm = () => {
    setShowAdd(false);
    setEditingId(null);
    reset();
    resetImage();
  };

  const allBooks = books ?? [];
  const pageCount = Math.max(1, Math.ceil(allBooks.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedBooks = allBooks.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 lg:px-8 py-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-display text-3xl text-foreground mb-1">Inventory</h1>
            <p className="text-muted-foreground text-sm tabular-nums">{books?.length ?? 0} volumes in inventory</p>
          </div>
          <button onClick={() => showAdd ? cancelForm() : setShowAdd(true)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-display hover:bg-primary/90 transition-all">
            {showAdd ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAdd ? "Cancel" : "Add Book"}
          </button>
        </div>

        {mutationError && (
          <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <span>{mutationError}</span>
            <button onClick={() => setMutationError(null)} aria-label="Dismiss error" className="p-1 hover:opacity-80">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {showAdd && (
          <form onSubmit={handleSubmit(onSubmit)} className="p-6 rounded-2xl bg-card card-surface mb-8">
            <h2 className="font-display text-lg text-foreground mb-4">{editingId ? "Edit Volume" : "Add New Volume"}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["title", "author", "category"] as const).map((f) => (
                <div key={f}>
                  <input {...register(f)} placeholder={f.charAt(0).toUpperCase() + f.slice(1)} className="w-full px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
                  {errors[f] && <p className="text-xs text-destructive mt-1">{errors[f]?.message}</p>}
                </div>
              ))}
              <input {...register("price")} type="number" step="0.01" placeholder="Price" className="px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              <input {...register("stock")} type="number" placeholder="Stock" className="px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              <input {...register("pages")} type="number" placeholder="Pages" className="px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
              <input {...register("year")} type="number" placeholder="Year" className="px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
            </div>
            <textarea {...register("description")} placeholder="Description" rows={3} className="w-full mt-4 px-4 py-2.5 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none" />

            <div className="mt-4">
              <label className="block text-sm font-medium text-foreground mb-2">Cover image</label>
              <div className="flex items-center gap-4">
                <div className="h-24 w-20 shrink-0 rounded-lg overflow-hidden bg-muted border border-border flex items-center justify-center">
                  {imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageUrl} alt="Cover preview" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-6 w-6 text-muted-foreground" />
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-background border border-border text-sm text-foreground cursor-pointer hover:border-primary/40 transition-colors w-fit">
                    {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                    {uploading ? "Uploading..." : imageUrl ? "Replace image" : "Upload image"}
                    <input type="file" accept="image/*" onChange={handleImageChange} disabled={uploading} className="hidden" />
                  </label>
                  {imageUrl && !uploading && (
                    <button type="button" onClick={resetImage} className="text-xs text-muted-foreground hover:text-destructive transition-colors w-fit">
                      Remove image
                    </button>
                  )}
                  {uploadError && <p className="text-xs text-destructive">{uploadError}</p>}
                </div>
              </div>
            </div>

            <button type="submit" disabled={createMutation.isPending || updateMutation.isPending || uploading} className="mt-4 px-6 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-display hover:bg-primary/90 transition-all disabled:opacity-50">
              {createMutation.isPending || updateMutation.isPending ? "Saving..." : editingId ? "Update Volume" : "Save Volume"}
            </button>
          </form>
        )}

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 text-primary animate-spin" /></div>
        ) : (
          <div className="rounded-2xl bg-card card-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50">
                    {["Title", "Author", "Category", "Price", "Stock", "Actions"].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pagedBooks.map((book) => (
                    <tr key={book.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-3 text-foreground font-medium">
                        <div className="flex items-center gap-3">
                          {book.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={book.imageUrl} alt="" className="h-10 w-8 rounded object-cover shrink-0" />
                          )}
                          <span>{book.title}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{book.author}</td>
                      <td className="px-5 py-3"><span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs">{book.category}</span></td>
                      <td className="px-5 py-3 text-foreground tabular-nums">${Number(book.price).toFixed(2)}</td>
                      <td className="px-5 py-3 text-foreground tabular-nums">{book.stock}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => startEdit(book)} className="p-1.5 text-muted-foreground hover:text-primary transition-colors"><Edit2 className="h-3.5 w-3.5" /></button>
                          <button onClick={() => deleteMutation.mutate(book.id)} disabled={deleteMutation.isPending} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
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

export default AdminInventory;
