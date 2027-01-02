"use client";

import Image from "next/image";
import { useState } from "react";
import type { Tone } from "@/lib/content";
import { useSlot } from "@/lib/siteContent";

interface Props {
  /** woven-art colour tone, used when no image/video is supplied (or the file is missing) */
  tone?: Tone;
  /** path in /public, e.g. "/images/hero.jpg" */
  image?: string;
  /** path in /public, e.g. "/videos/hero.mp4": muted, looping, autoplay */
  video?: string;
  poster?: string;
  alt?: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  /** "contain" shows the whole photo; "cover" fills the box and trims the edges. Left empty: tall photos are contained, others cover. */
  fit?: "cover" | "contain";
  /** Render image at its natural aspect ratio (w-full h-auto) with no side bars or cropping. */
  natural?: boolean;
}

/**
 * Media slot. Shows a video, else a photo, else animated woven art.
 * If a video or photo file is missing or fails to load, it falls back automatically
 * (video, then poster photo, then woven art) so a missing file never shows a broken image.
 */
export default function Media({ tone = "wine", image: imageProp, video: videoProp, poster: posterProp, alt: altProp, sizes = "100vw", priority = false, className = "", fit, natural = false }: Props) {
  // Picks up replacements made in the admin (Site content); otherwise the built-in files are used.
  const { image, video, poster, alt = "" } = useSlot({ image: imageProp, video: videoProp, poster: posterProp, alt: altProp });
  const [failedVideo, setFailedVideo] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [tallSrc, setTallSrc] = useState<string | null>(null);

  const hasPos = /\b(relative|absolute|fixed|sticky)\b/.test(className);
  const boxClass = `${hasPos ? "" : "relative "}overflow-hidden ${className}`.trim();

  if (video && failedVideo !== video) {
    return (
      <div className={boxClass}>
        <video className="absolute inset-0 h-full w-full object-cover" src={video} poster={poster} autoPlay muted loop playsInline preload="auto" aria-hidden="true" onError={() => setFailedVideo(video)} />
      </div>
    );
  }
  const src = image ?? (video ? poster : undefined);
  if (src && failedSrc !== src) {
    if (natural) {
      return (
        <div className={boxClass}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} className="block h-auto w-full" onError={() => setFailedSrc(src)} />
        </div>
      );
    }
    const contain = fit ? fit === "contain" : tallSrc === src;
    return (
      <div className={boxClass}>
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} unoptimized={src.startsWith("http") || src.startsWith("data:")} className={contain ? "object-contain" : "kb object-cover"} onLoad={(e) => { const el = e.currentTarget; if (el.naturalHeight > el.naturalWidth * 1.2) setTallSrc(src); }} onError={() => setFailedSrc(src)} />
      </div>
    );
  }
  return <div className={`weave tone-${tone} ${className}`.trim()} aria-hidden="true" />;
}