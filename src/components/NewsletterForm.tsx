"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "./Icon";
import { API_LIVE } from "@/lib/api";
import { subscribeNewsletter } from "@/lib/inboxApi";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** Saves the address to the store's subscriber list (admin panel > Inbox). Without the backend it is a demo that sends nothing. */
export default function NewsletterForm({ className = "max-w-[26rem]" }: { className?: string }) {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [thanks, setThanks] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = String(new FormData(form).get("email") ?? "").trim();
    if (!isEmail(email)) {
      setError("Enter a valid email address.");
      setDone(false);
      return;
    }
    setError("");
    if (API_LIVE) {
      setBusy(true);
      const r = await subscribeNewsletter(email);
      setBusy(false);
      if (!r.ok) {
        setDone(false);
        return setError(r.message);
      }
      setThanks(r.message);
    }
    setDone(true);
    form.reset();
  }

  return (
    <form onSubmit={onSubmit} noValidate className={className}>
      <label htmlFor="nl-email" className="field-label">Email address</label>
      <input id="nl-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" className="input" aria-invalid={error ? true : undefined} aria-describedby="nl-msg" />
      <button type="submit" className="btn mt-3 w-full" disabled={busy}>{busy ? "Subscribing…" : "Subscribe"}</button>
      <div id="nl-msg" aria-live="polite" className="mt-3 text-[13px]">
        {error && (
          <p className="field-error">
            <Icon name="warning" />
            <span>{error}</span>
          </p>
        )}
        {done && <p className="text-burgundy">{API_LIVE ? thanks : "Thank you. This is a demo form, so nothing was sent."}</p>}
      </div>
    </form>
  );
}
