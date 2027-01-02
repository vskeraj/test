import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { Send, CheckCircle, Mail, Check, MailOpen, Trash2, Loader2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";


const contactSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Invalid email address").max(255),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(1000),
});

type ContactForm = z.infer<typeof contactSchema>;

interface ContactMessage {
  _id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  read: boolean;
  createdAt: string;
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return body?.error || body?.message || fallback;
  } catch {
    return fallback;
  }
}

// Admin view: the contact-message inbox (moved here from the Admin panel).
const ContactInbox = () => {
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data: messages, isLoading } = useQuery({
    queryKey: ["admin-messages"],
    queryFn: async () => {
      const res = await fetch("/api/contact");
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load messages"));
      return (await res.json()) as ContactMessage[];
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async ({ id, read }: { id: string; read: boolean }) => {
      const res = await fetch(`/api/contact/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to update message"));
    },
    onSuccess: () => {
      setMutationError(null);
      queryClient.invalidateQueries({ queryKey: ["admin-messages"] });
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  const deleteMessageMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/contact/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to delete message"));
    },
    onSuccess: () => {
      setMutationError(null);
      queryClient.invalidateQueries({ queryKey: ["admin-messages"] });
    },
    onError: (err: Error) => setMutationError(err.message),
  });

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <Mail className="h-6 w-6 text-primary" />
        <h1 className="font-display text-3xl text-foreground">Contact Messages</h1>
        <span className="text-xs text-muted-foreground tabular-nums">{messages?.length ?? 0}</span>
        {messages && messages.some((m) => !m.read) && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary tabular-nums">{messages.filter((m) => !m.read).length} new</span>
        )}
      </div>

      {mutationError && (
        <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {mutationError}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 text-primary animate-spin" /></div>
      ) : messages && messages.length > 0 ? (
        <div className="space-y-3">
          {messages.map((m) => (
            <div key={m._id} className={`p-5 rounded-2xl bg-card card-surface transition-opacity ${m.read ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-4 mb-2">
                <div>
                  <p className="font-display text-sm text-foreground flex items-center gap-2">
                    {!m.read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" title="Unread" />}
                    {m.subject}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.name} &lt;<a href={`mailto:${m.email}?subject=Re: ${encodeURIComponent(m.subject)}`} className="text-primary hover:underline">{m.email}</a>&gt;
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs text-muted-foreground whitespace-nowrap mr-1">{new Date(m.createdAt).toLocaleDateString()}</span>
                  <button
                    onClick={() => markReadMutation.mutate({ id: m._id, read: !m.read })}
                    disabled={markReadMutation.isPending}
                    title={m.read ? "Mark as unread" : "Mark as read"}
                    className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
                  >
                    {m.read ? <MailOpen className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    onClick={() => deleteMessageMutation.mutate(m._id)}
                    disabled={deleteMessageMutation.isPending}
                    title="Delete message"
                    className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap border-l-2 border-primary/40 pl-3">{m.message}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-8 rounded-2xl bg-card card-surface text-center">
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        </div>
      )}
    </div>
  );
};

// Customer view: the contact form.
const ContactFormView = () => {
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
  });

  const onSubmit = async (formData: ContactForm) => {
    setSubmitError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) throw new Error("Request failed");
      setSubmitted(true);
      reset();
    } catch {
      setSubmitError("Failed to send message. Please try again.");
    }
  };

  return (
    <div className="max-w-lg mx-auto">
      <h1 className="font-display text-4xl text-foreground mb-2">Get in Touch</h1>
      <p className="text-muted-foreground mb-8">Have a question? We'd love to hear from you.</p>

      {submitted ? (
        <div className="p-8 rounded-2xl bg-card card-surface text-center">
          <CheckCircle className="h-12 w-12 text-primary mx-auto mb-4" />
          <h2 className="font-display text-xl text-foreground mb-2">Message Sent!</h2>
          <p className="text-muted-foreground text-sm mb-4">We'll get back to you within 24 hours.</p>
          <button onClick={() => setSubmitted(false)} className="text-sm text-primary hover:underline">Send another message</button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {(["name", "email", "subject"] as const).map((field) => (
            <div key={field}>
              <label className="block text-sm font-medium text-foreground mb-1.5 capitalize">{field}</label>
              <input {...register(field)} type={field === "email" ? "email" : "text"} className="w-full px-4 py-2.5 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder={`Your ${field}`} />
              {errors[field] && <p className="text-xs text-destructive mt-1">{errors[field]?.message}</p>}
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">Message</label>
            <textarea {...register("message")} rows={5} className="w-full px-4 py-2.5 rounded-lg bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none" placeholder="Your message..." />
            {errors.message && <p className="text-xs text-destructive mt-1">{errors.message.message}</p>}
          </div>
          {submitError && <p className="text-sm text-destructive">{submitError}</p>}
          <button type="submit" disabled={isSubmitting} className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-display text-sm hover:bg-primary/90 transition-all active:scale-[0.98] disabled:opacity-50">
            <Send className="h-4 w-4" /> {isSubmitting ? "Sending..." : "Send Message"}
          </button>
        </form>
      )}
    </div>
  );
};

const Contact = () => {
  const { isAdmin, loading } = useAuth();

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto px-4 lg:px-8 py-16">
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 text-primary animate-spin" /></div>
        ) : isAdmin ? (
          <ContactInbox />
        ) : (
          <ContactFormView />
        )}
      </div>
      <Footer />
    </div>
  );
};

export default Contact;
