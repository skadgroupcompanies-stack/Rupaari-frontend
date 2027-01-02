import Link from "next/link";
import NewsletterForm from "./NewsletterForm";
import Reveal from "./Reveal";
import SocialLinks from "./SocialLinks";

const cols = [
  { title: "Shop", links: [["All Sarees", "/collections/sarees"], ["All Kurtis", "/collections/kurtis"], ["New Arrivals", "/collections/sarees?sort=new"], ["Bridal Edit", "/collections/sarees?occasion=wedding"], ["Gifting", "/collections/gift-craft"], ["Gift Cards", "/gift-cards"], ["Shop by Weave", "/collections"]] },
  { title: "RUPAARI", links: [["Our Story", "/about"], ["Our Craft", "/craft"], ["Journal", "/journal"], ["Authenticity Promise", "/authenticity"], ["Visit Us", "/stores"]] },
  { title: "Help", links: [["Contact Us", "/contact"], ["Book a Consultation", "/consultation"], ["Track Order", "/account/track"], ["Returns & Refunds", "/account/returns"], ["Size & Drape Guide", "/size-drape-guide"], ["Saree & Kurti Care", "/care"], ["FAQs", "/faq"]] },
];

/** Footer used on the collection pages, per the approved design. */
export default function CollectionsFooter() {
  return (
    <footer className="cf">
      <Reveal className="cf-top">
        <div className="cf-news">
          <p className="cf-h">A new chapter, in silk.</p>
          <p className="cf-p">Notes on new sarees, enduring craft and the world of RUPAARI.</p>
          <NewsletterForm className="w-full" />
          <p className="cf-small">By subscribing, you agree to our Privacy Policy. Unsubscribe at any time.</p>
          <div className="cf-follow">
            <p className="cf-eyebrow">Follow us</p>
            <SocialLinks />
          </div>
        </div>
        <div className="cf-cols">
          {cols.map((c) => (
            <nav key={c.title} aria-label={c.title} className="cf-col">
              <p className="cf-eyebrow">{c.title}</p>
              {c.links.map(([label, href]) => (
                <Link key={label} href={href}>{label}</Link>
              ))}
            </nav>
          ))}
        </div>
      </Reveal>
      <div className="cf-rule" />
      <Reveal className="cf-legal" delay={120}>
        <p>© 2026 RUPAARI. All rights reserved.</p>
        <p className="cf-pol">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </p>
        <p className="cf-cur">India · INR ₹</p>
      </Reveal>
    </footer>
  );
}
