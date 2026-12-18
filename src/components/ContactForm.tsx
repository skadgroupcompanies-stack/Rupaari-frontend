"use client";

import { useRef, useState, type FormEvent } from "react";
import { Icon } from "./Icon";
import { hasWhatsApp, waLink } from "@/lib/whatsapp";
import { API_LIVE } from "@/lib/api";
import { sendContactMessage } from "@/lib/inboxApi";

type Field = "name" | "email" | "message";
type Errors = Partial<Record<Field, string>>;

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <div id={id} aria-live="polite">
      {message && (
        <p className="field-error">
          <Icon name="warning" />
          <span>{message}</span>
        </p>
      )}
    </div>
  );
}

export default function ContactForm() {
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState(""); // holds the WhatsApp link after submit
  const [thanks, setThanks] = useState(""); // set after the message is saved on the server
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const data = new FormData(formEl);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();

    const next: Errors = {};
    if (name.length < 2) next.name = "Enter your name.";
    if (!isEmail(email)) next.email = "Enter a valid email address.";
    if (message.length < 10) next.message = "Write at least 10 characters.";
    setErrors(next);
    setSent("");
    setThanks("");
    setFailed("");

    const firstBad = (["name", "email", "message"] as const).find((k) => next[k]);
    if (firstBad) {
      const el = form.current?.elements.namedItem(firstBad);
      if (el instanceof HTMLElement) el.focus();
      return;
    }

    if (API_LIVE) {
      setBusy(true);
      const r = await sendContactMessage({ name, email, message });
      setBusy(false);
      if (!r.ok) {
        if (r.fields) setErrors({ name: r.fields.name, email: r.fields.email, message: r.fields.message });
        return setFailed(r.message);
      }
      setThanks(r.message);
      return formEl.reset();
    }

    if (!hasWhatsApp) return;
    const link = waLink(`Hi RUPAARI,\n\n${message}\n\nName: ${name}\nEmail: ${email}`);
    window.open(link, "_blank", "noopener");
    setSent(link);
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid max-w-[620px] gap-6">
      <div>
        <label htmlFor="name" className="field-label">Name</label>
        <input id="name" name="name" type="text" autoComplete="name" className="input" aria-invalid={errors.name ? true : undefined} aria-describedby="e-name" />
        <FieldError id="e-name" message={errors.name} />
      </div>
      <div>
        <label htmlFor="email" className="field-label">Email address</label>
        <input id="email" name="email" type="email" placeholder="you@example.com" autoComplete="email" className="input" aria-invalid={errors.email ? true : undefined} aria-describedby="e-email" />
        <FieldError id="e-email" message={errors.email} />
      </div>
      <div>
        <label htmlFor="message" className="field-label">Message</label>
        <textarea id="message" name="message" rows={5} className="input" aria-invalid={errors.message ? true : undefined} aria-describedby="e-message" />
        <FieldError id="e-message" message={errors.message} />
      </div>
      <button type="submit" className="btn justify-self-start" disabled={busy}>{busy ? "Sending…" : "Send message"} <Icon name="arrow-right" /></button>
      {thanks && (
        <p className="note" role="status">
          <Icon name="check" />
          <span>{thanks}</span>
        </p>
      )}
      {failed && (
        <p className="field-error" role="alert">
          <Icon name="warning" />
          <span>{failed}</span>
        </p>
      )}
      {sent && (
        <p className="note" role="status">
          <Icon name="check" />
          <span>
            Press send in WhatsApp to deliver your message.{" "}
            <a href={sent} target="_blank" rel="noopener noreferrer" className="underline">WhatsApp didn’t open?</a>
          </span>
        </p>
      )}
    </form>
  );
}
