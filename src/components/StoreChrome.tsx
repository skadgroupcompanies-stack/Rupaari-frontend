"use client";

import { usePathname } from "next/navigation";
import Analytics from "@/components/Analytics";
import CookieBanner from "@/components/CookieBanner";
import BagDrawer from "@/components/BagDrawer";
import Header from "@/components/Header";
import MobileNav from "@/components/MobileNav";
import PageTransition from "@/components/PageTransition";
import Preloader from "@/components/Preloader";
import SiteFooter from "@/components/SiteFooter";
import SmoothScroll from "@/components/SmoothScroll";
import WhatsAppButton from "@/components/WhatsAppButton";
/** The storefront chrome (intro, curtain, header, footer, bag). The /admin back office renders bare, with its own shell. */
export default function StoreChrome({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "";
  if (path === "/admin" || path.startsWith("/admin/")) return <main id="main">{children}</main>;
  return (
    <>
      <Preloader />
      <PageTransition />
      <SmoothScroll />
      <Header />
      <main id="main">{children}</main>
      <SiteFooter />
      <MobileNav />
      <WhatsAppButton />
      <CookieBanner />
      <Analytics />
      <BagDrawer />
    </>
  );
}
