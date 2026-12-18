"use client";

import { useCallback, useEffect, useState } from "react";
import DataTable, { Toolbar, type Col } from "@/components/admin/DataTable";
import { Badge, Btn, Empty, Field, Modal, PageHeader, Tabs, inputCls, useQ } from "@/components/admin/ui";
import { useAdmin } from "@/components/admin/AdminShell";
import { API_LIVE } from "@/lib/api";
import { loadMessages, loadSubscribers, unsubscribe, updateMessage, type InboxMessage, type MessageStatus, type Subscriber } from "@/lib/inboxApi";
import { fmtShort } from "@/lib/orders";

const TONE: Record<MessageStatus, "amber" | "green" | "grey"> = { new: "amber", replied: "green", closed: "grey" };
const LABEL: Record<MessageStatus, string> = { new: "New", replied: "Replied", closed: "Closed" };

export default function Inbox() {
  const { role, toast } = useAdmin();
  const q = useQ();
  const term = q.get("q").toLowerCase();
  const [tab, setTab] = useState<"messages" | "subscribers">("messages");
  const [messages, setMessages] = useState<InboxMessage[] | null>(null);
  const [subs, setSubs] = useState<Subscriber[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<InboxMessage | null>(null);
  const [notes, setNotes] = useState("");
  const canSeeSubs = role === "owner" || role === "manager" || role === "marketing";

  const reload = useCallback(async () => {
    const m = await loadMessages();
    if (m.ok) setMessages(m.data);
    else setError(m.error.message);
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
        <PageHeader title="Inbox" sub="Contact form messages and newsletter sign-ups." />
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

  const rows = (messages ?? []).filter((m) => (!q.get("status") || m.status === q.get("status")) && (!term || `${m.name} ${m.email} ${m.message}`.toLowerCase().includes(term)));
  const mcols: Col<InboxMessage>[] = [
    { key: "from", label: "From", sort: (m) => m.name, csv: (m) => `${m.name} <${m.email}>`, render: (m) => (<div><strong>{m.name}</strong><small>{m.email}</small></div>) },
    { key: "msg", label: "Message", csv: (m) => m.message, render: (m) => <span>{m.message.length > 90 ? m.message.slice(0, 90) + "…" : m.message}</span> },
    { key: "status", label: "Status", sort: (m) => m.status, csv: (m) => m.status, render: (m) => <Badge tone={TONE[m.status]}>{LABEL[m.status]}</Badge> },
    { key: "date", label: "Received", sort: (m) => m.created_at, csv: (m) => m.created_at, hideOnMobile: true, render: (m) => fmtShort(m.created_at) },
    { key: "open", label: "", render: (m) => <Btn size="sm" variant="ghost" onClick={() => { setOpen(m); setNotes(m.staff_notes); }}>Open</Btn> },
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
      <PageHeader title="Inbox" sub="Messages from the Contact us page and sign-ups from the newsletter box. Everything here is saved in the database." />
      <Tabs tabs={[{ id: "messages", label: "Messages", count: (messages ?? []).filter((m) => m.status === "new").length }, ...(canSeeSubs ? [{ id: "subscribers" as const, label: "Subscribers", count: subs?.length }] : [])]} value={tab} onChange={setTab} />
      {error && <p className="adm-err" role="alert">{error}</p>}
      <Toolbar placeholder={tab === "messages" ? "Search name, email or message" : "Search email"} />
      {tab === "messages" ? (
        <DataTable rows={rows} cols={mcols} rowKey={(m) => m.id} exportName="messages" defaultSort={{ key: "date", dir: "desc" }} emptyTitle="No messages yet" emptyText="When someone uses the Contact us form, it shows up here." />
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
    </>
  );
}
