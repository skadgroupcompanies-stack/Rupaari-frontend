"use client";

import { usePathname } from "next/navigation";
import { isAuthPath } from "@/lib/site";
import { hasWhatsApp, waLink } from "@/lib/whatsapp";
import { BrandIcon } from "./BrandIcon";

export default function WhatsAppButton() {
  const path = usePathname() || "/";
  if (!hasWhatsApp || isAuthPath(path) || path.startsWith("/checkout")) return null;
  return (
   <a className="wa-fab" href={waLink("Hello RUPAARI, I would like to know more about your sarees.")} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp">
      <BrandIcon name="whatsapp" />
    </a>
  );
}