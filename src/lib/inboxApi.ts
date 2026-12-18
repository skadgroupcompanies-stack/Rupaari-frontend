// Contact form, newsletter sign-up and the admin inbox, through the RUPAARI backend.
import { useEffect, useState } from "react";
import { API_LIVE, api, apiAll, type ApiResult } from "./api";

export type MessageStatus = "new" | "replied" | "closed";
export interface InboxMessage { id: string; name: string; email: string; phone: string; message: string; status: MessageStatus; staff_notes: string; created_at: string }
export interface Subscriber { id: string; email: string | null; phone: string | null; source: string; consent_email: boolean; consent_whatsapp: boolean; unsubscribed: boolean; created_at: string }

export async function subscribeNewsletter(email: string): Promise<{ ok: boolean; message: string }> {
  const r = await api<{ status: string }>("/newsletter", { method: "POST", body: { email, source: "website_footer" }, retry: false });
  return r.ok ? { ok: true, message: "Thank you for subscribing. You are on the list." } : { ok: false, message: r.error.message };
}

export async function sendContactMessage(m: { name: string; email: string; message: string }): Promise<{ ok: boolean; message: string; fields?: Record<string, string> }> {
  const r = await api<{ message: string }>("/contact", { method: "POST", body: m, retry: false });
  if (r.ok) return { ok: true, message: r.data.message };
  const d = r.error.details as { details?: Record<string, string> } | null;
  return { ok: false, message: r.error.message, fields: d && typeof d === "object" ? (d.details ?? undefined) : undefined };
}

/* ---------- admin ---------- */
export const loadMessages = (): Promise<ApiResult<InboxMessage[]>> => apiAll<InboxMessage>("/admin/messages");
export const loadSubscribers = (): Promise<ApiResult<Subscriber[]>> => apiAll<Subscriber>("/admin/subscribers");
export const updateMessage = (id: string, patch: { status?: MessageStatus; staff_notes?: string }) => api<InboxMessage>(`/admin/messages/${id}`, { method: "PATCH", body: patch });
export const unsubscribe = (id: string) => api(`/admin/subscribers/${id}/unsubscribe`, { method: "POST", body: {} });

/** Number of messages nobody has answered yet, for the dashboard. Null until known, or when this role cannot see them. */
export function useNewMessageCount(): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!API_LIVE) return;
    void api<{ count: number }>("/admin/messages?status=new&page_size=1").then((r) => r.ok && setN(r.data.count));
  }, []);
  return n;
}
