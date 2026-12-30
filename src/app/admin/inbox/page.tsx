"use client";

import { useCallback, useEffect, useState } from "react";
import DataTable, { Toolbar, type Col } from "@/components/admin/DataTable";
import { Badge, Btn, Empty, Field, Modal, PageHeader, Tabs, inputCls, useQ } from "@/components/admin/ui";
import { useAdmin } from "@/components/admin/AdminShell";
import { API_LIVE } from "@/lib/api";
import { fetchAdminConsultations, updateAdminConsultation, type AdminConsultation } from "@/lib/admin/apiLiveOps";
import { loadMessages, loadSubscribers, unsubscribe, updateMessage, type InboxMessage, type MessageStatus, type Subscriber } from "@/lib/inboxApi";
import { fmtShort, fmtTime } from "@/lib/orders";

const TONE: Record<MessageStatus, "amber" | "green" | "grey"> = { new: "amber", replied: "green", closed: "grey" };
const LABEL: Record<MessageStatus, string> = { new: "New", replied: "Replied", closed: "Closed" };
const CTONE: Record<AdminConsultation["status"], "amber" | "blue" | "green" | "grey"> = {
  pending: "amber",
  confirmed: "blue",
  completed: "green",
  cancelled: "grey",
};
const CHANNEL_LABEL: Record<string, string> = {
  whatsapp_video: "Video call",
  google_meet: "Google Meet",
  phone_call: "Phone call",
  studio_visit: "Studio visit",
};

export default function Inbox() {
  const { role, toast } = useAdmin();
  const q = useQ();
  const term = q.get("q").toLowerCase();
  const initialTab = q.get("tab") === "consultations" ? "consultations" : q.get("tab") === "subscribers" ? "subscribers" : "messages";
  const [tab, setTab] = useState<"messages" | "consultations" | "subscribers">(initialTab);
  const [messages, setMessages] = useState<InboxMessage[] | null>(null);
  const [consults, setConsults] = useState<AdminConsultation[] | null>(null);
  const [subs, setSubs] = useState<Subscriber[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<InboxMessage | null>(null);
  const [notes, setNotes] = useState("");
  const [openConsult, setOpenConsult] = useState<AdminConsultation | null>(null);
  const [cStatus, setCStatus] = useState<AdminConsultation["status"]>("confirmed");
  const [cNotes, setCNotes] = useState("");
  const canSeeSubs = role === "owner" || role === "manager" || role === "marketing";

  const reload = useCallback(async () => {
    const [m, c] = await Promise.all([loadMessages(), fetchAdminConsultations()]);
    if (m.ok) setMessages(m.data);
    else setError(m.error.message);
    if (c.ok) setConsults(c.data);
    if (canSeeSubs) {
      const s = await loadSubscribers();
      if (s.ok) setSubs(s.data);
    }
  }, [canSeeSubs]);
  useEffect(() => {
    if (API_LIVE) void reload();
  }, [reload]);

  if (!API_LIVE)
    return (
      <>
        <PageHeader title="Inbox" sub="Contact form messages, bridal consultations and newsletter sign-ups." />
        <Empty title="Not connected" text="Set NEXT_PUBLIC_API_URL so the website's forms save to the database and appear here." />
      </>
    );

  const setStatus = async (m: InboxMessage, status: MessageStatus) => {
    const r = await updateMessage(m.id, { status, staff_notes: open?.id === m.id ? notes : m.staff_notes });
    if (!r.ok) return toast(r.error.message, "err");
    setMessages((all) => (all ?? []).map((x) => (x.id === m.id ? r.data : x)));
    setOpen(null);
    toast(`Marked ${LABEL[status].toLowerCase()}`, "ok");
  };

  const saveConsult = async () => {
    if (!openConsult) return;
    const r = await updateAdminConsultation(openConsult.id, { status: cStatus, notes: cNotes });
    if (!r.ok) return toast(r.error.message, "err");
    setConsults((all) => (all ?? []).map((x) => (x.id === openConsult.id ? r.data : x)));
    setOpenConsult(null);
    toast("Consultation updated", "ok");
  };

  const rows = (messages ?? []).filter((m) => (!q.get("status") || m.status === q.get("status")) && (!term || `${m.name} ${m.email} ${m.message}`.toLowerCase().includes(term)));
  const mcols: Col<InboxMessage>[] = [
    { key: "from", label: "From", sort: (m) => m.name, csv: (m) => `${m.name} <${m.email}>`, render: (m) => (<div><strong>{m.name}</strong><small>{m.email}</small></div>) },
    { key: "msg", label: "Message", csv: (m) => m.message, render: (m) => <span>{m.message.length > 90 ? m.message.slice(0, 90) + "…" : m.message}</span> },
    { key: "status", label: "Status", sort: (m) => m.status, csv: (m) => m.status, render: (m) => <Badge tone={TONE[m.status]}>{LABEL[m.status]}</Badge> },
    { key: "date", label: "Received", sort: (m) => m.created_at, csv: (m) => m.created_at, hideOnMobile: true, render: (m) => fmtShort(m.created_at) },
    { key: "open", label: "", render: (m) => <Btn size="sm" variant="ghost" onClick={() => { setOpen(m); setNotes(m.staff_notes); }}>Open</Btn> },
  ];

  const crows = (consults ?? []).filter((c) => !term || `${c.customer_name} ${c.contact} ${c.occasion} ${c.notes}`.toLowerCase().includes(term));
  const ccols: Col<AdminConsultation>[] = [
    { key: "cust", label: "Customer", sort: (c) => c.customer_name, csv: (c) => `${c.customer_name} (${c.contact})`, render: (c) => (<div><strong>{c.customer_name}</strong><small>{c.contact}</small></div>) },
    { key: "slot", label: "Preferred slot", sort: (c) => c.preferred_slot ?? "", csv: (c) => c.slot_label || (c.preferred_slot ?? ""), render: (c) => (<div><span>{c.preferred_slot ? fmtShort(c.preferred_slot) : "Flexible"}</span>{c.slot_label && <small>{c.slot_label}</small>}</div>) },
    { key: "mode", label: "Mode", sort: (c) => c.channel, hideOnMobile: true, render: (c) => CHANNEL_LABEL[c.channel] ?? c.channel },
    { key: "occ", label: "Occasion", sort: (c) => c.occasion, render: (c) => c.occasion },
    { key: "st", label: "Status", sort: (c) => c.status, render: (c) => <Badge tone={CTONE[c.status]}>{c.status}</Badge> },
    { key: "open", label: "", render: (c) => <Btn size="sm" variant="ghost" onClick={() => { setOpenConsult(c); setCStatus(c.status); setCNotes(c.notes); }}>Manage</Btn> },
  ];

  const srows = (subs ?? []).filter((s) => !term || `${s.email ?? ""} ${s.phone ?? ""}`.toLowerCase().includes(term));
  const scols: Col<Subscriber>[] = [
    { key: "email", label: "Email", sort: (s) => s.email ?? "", csv: (s) => s.email ?? "", render: (s) => s.email ?? s.phone ?? "" },
    { key: "source", label: "Source", hideOnMobile: true, sort: (s) => s.source, csv: (s) => s.source, render: (s) => s.source },
    { key: "consent", label: "Marketing", sort: (s) => Number(!s.unsubscribed), csv: (s) => (s.unsubscribed ? "unsubscribed" : "subscribed"), render: (s) => (s.unsubscribed ? <Badge>Unsubscribed</Badge> : <Badge tone="green">Subscribed</Badge>) },
    { key: "date", label: "Joined", sort: (s) => s.created_at, csv: (s) => s.created_at, render: (s) => fmtShort(s.created_at) },
    { key: "act", label: "", render: (s) => !s.unsubscribed && (<Btn size="sm" variant="ghost" onClick={async () => { const r = await unsubscribe(s.id); if (!r.ok) return toast(r.error.message, "err"); setSubs((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, unsubscribed: true } : x))); toast("Unsubscribed", "ok"); }}>Unsubscribe</Btn>) },
  ];

  return (
    <>
      <PageHeader title="Inbox" sub="Contact messages, bridal consultation bookings and newsletter subscribers saved in the database." />
      <Tabs
        tabs={[
          { id: "messages", label: "Messages", count: (messages ?? []).filter((m) => m.status === "new").length },
          { id: "consultations", label: "Consultations", count: (consults ?? []).filter((c) => c.status === "pending").length },
          ...(canSeeSubs ? [{ id: "subscribers" as const, label: "Subscribers", count: subs?.length }] : []),
        ]}
        value={tab}
        onChange={setTab}
      />
      {error && <p className="adm-err" role="alert">{error}</p>}
      <Toolbar placeholder={tab === "messages" ? "Search name, email or message" : tab === "consultations" ? "Search customer, contact or occasion" : "Search email"} />
      {tab === "messages" ? (
        <DataTable rows={rows} cols={mcols} rowKey={(m) => m.id} exportName="messages" defaultSort={{ key: "date", dir: "desc" }} emptyTitle="No messages yet" emptyText="When someone uses the Contact us form, it shows up here." />
      ) : tab === "consultations" ? (
        <DataTable rows={crows} cols={ccols} rowKey={(c) => c.id} exportName="consultations" defaultSort={{ key: "slot", dir: "desc" }} emptyTitle="No consultation bookings yet" emptyText="Bookings from the Bridal Consultation page appear here." />
      ) : (
        <DataTable rows={srows} cols={scols} rowKey={(s) => s.id} exportName="subscribers" defaultSort={{ key: "date", dir: "desc" }} emptyTitle="No subscribers yet" />
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Message from ${open.name}` : ""} footer={open && (<><Btn variant="ghost" onClick={() => setStatus(open, "closed")}>Close</Btn><Btn onClick={() => setStatus(open, "replied")}>Mark replied</Btn></>)}>
        {open && (
          <div className="adm-stack">
            <p><a className="adm-link" href={`mailto:${open.email}?subject=${encodeURIComponent("Re: your message to RUPAARI")}`}>{open.email}</a>{open.phone ? ` · ${open.phone}` : ""} · {fmtShort(open.created_at)}</p>
            <p style={{ whiteSpace: "pre-wrap" }}>{open.message}</p>
            <Field label="Internal notes (customers never see these)">
              <textarea className={inputCls} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
      <Modal open={!!openConsult} onClose={() => setOpenConsult(null)} title={openConsult ? `Consultation: ${openConsult.customer_name}` : ""} footer={openConsult && (<><Btn variant="ghost" onClick={() => setOpenConsult(null)}>Cancel</Btn><Btn onClick={() => void saveConsult()}>Save update</Btn></>)}>
        {openConsult && (
          <div className="adm-stack">
            <p><strong>Contact:</strong> {openConsult.contact} · <strong>Mode:</strong> {CHANNEL_LABEL[openConsult.channel] ?? openConsult.channel}</p>
            <p><strong>Occasion:</strong> {openConsult.occasion} · <strong>Slot:</strong> {openConsult.preferred_slot ? fmtTime(openConsult.preferred_slot) : "Flexible"} {openConsult.slot_label ? `(${openConsult.slot_label})` : ""}</p>
            <Field label="Status">
              <select className={inputCls} value={cStatus} onChange={(e) => setCStatus(e.target.value as AdminConsultation["status"])}>
                <option value="pending">Pending confirmation</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </Field>
            <Field label="Stylist notes">
              <textarea className={inputCls} rows={3} value={cNotes} onChange={(e) => setCNotes(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}
