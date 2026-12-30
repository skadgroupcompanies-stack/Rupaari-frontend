"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { API_LIVE, api, mediaUrl } from "@/lib/api";
import type { Tone } from "@/lib/content";
import { images } from "@/lib/images";
import Media from "./Media";

export interface Crumb {
  label: string;
  href?: string;
}

/** Editorial banner at the top of every collection page: breadcrumb, title, line, burgundy readability overlay. */
export default function CollectionBanner({
  crumbs,
  title,
  line,
  tone = "wine",
  collectionSlug,
}: {
  crumbs: Crumb[];
  title: string;
  line: string;
  tone?: Tone;
  collectionSlug?: string;
}) {
  const [live, setLive] = useState<{ title?: string; story?: string; hero?: string }>({});

  useEffect(() => {
    if (!API_LIVE || !collectionSlug) return;
    let off = false;
    void api<{ title?: string; story?: string; hero_media?: string | null }>(`/collections/${encodeURIComponent(collectionSlug)}`).then(
      (r) => {
        if (off || !r.ok) return;
        setLive({
          title: r.data.title || undefined,
          story: r.data.story || undefined,
          hero: mediaUrl(r.data.hero_media),
        });
      },
    );
    return () => {
      off = true;
    };
  }, [collectionSlug]);

  const slot = live.hero ? { image: live.hero, alt: live.title || title } : images.collectionBanner;

  return (
    <section className="cb">
      <div className="cb-media" aria-hidden="true">
        <Media tone={tone} className="h-full w-full" priority {...slot} />
      </div>
      <div className="cb-overlay" aria-hidden="true" />
      <div className="cb-in">
        <nav aria-label="Breadcrumb" className="cb-crumbs">
          <ol>
            {crumbs.map((c, i) => (
              <li key={c.label}>
                {i > 0 && <span aria-hidden="true"> / </span>}
                {c.href ? <Link href={c.href}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="cb-title">{live.title || title}</h1>
        <p className="cb-line">{live.story || line}</p>
      </div>
    </section>
  );
}
