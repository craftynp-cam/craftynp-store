import Link from "next/link";

import type { NavCategory } from "@/lib/categories";
import {
  CONTACT_LINKS,
  SITE_NAME,
  SITE_TAGLINE,
  SOCIAL_LINKS,
} from "@/lib/site";

import { FacebookLogo, InstagramLogo, TiktokLogo } from "../icons";
import { Container } from "../ui";
import { BrandLockup } from "./logo";

export type FooterContactItem = { label: string; href: string };

export type FooterContact = {
  phone: FooterContactItem | null;
  email: FooterContactItem | null;
  hours: string | null;
};

export type FooterLink = { name: string; href: string };

type FooterProps = {
  categories: readonly NavCategory[];
  contact: FooterContact;
  policies: readonly FooterLink[];
};

const socialIcons = {
  Instagram: InstagramLogo,
  Facebook: FacebookLogo,
  TikTok: TiktokLogo,
} as const;

const linkClassName =
  "text-off-white/80 transition-colors hover:text-off-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-off-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink rounded-sm";

const shopItemClassName = "mb-3 break-inside-avoid";

const headingClassName =
  "font-display text-sm font-bold tracking-widest text-gold uppercase";

export function Footer({ categories, contact, policies }: FooterProps) {
  return (
    <footer className="bg-ink text-off-white">
      <Container className="py-14 lg:py-16">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="md:col-span-2 lg:col-span-4">
            <BrandLockup />
            <p className="mt-4 max-w-sm text-off-white/80">{SITE_TAGLINE}</p>
            <ul className="mt-6 flex items-center gap-3">
              {SOCIAL_LINKS.map((social) => {
                const Icon =
                  socialIcons[social.label as keyof typeof socialIcons];
                return (
                  <li key={social.href}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-off-white/10 text-off-white transition-colors hover:bg-off-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-off-white focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
                    >
                      <Icon aria-hidden="true" size={20} />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>

          <nav aria-label="Shop links" className="lg:col-span-5">
            <h2 className={headingClassName}>Shop</h2>
            <ul className="mt-4 columns-2 gap-x-6 sm:columns-3 md:columns-2 lg:columns-3">
              <li className={shopItemClassName}>
                <Link href="/products" className={linkClassName}>
                  All Products
                </Link>
              </li>
              {categories.map((category) => (
                <li key={category.href} className={shopItemClassName}>
                  <Link href={category.href} className={linkClassName}>
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Get in touch links" className="lg:col-span-3">
            <h2 className={headingClassName}>Get in touch</h2>
            <ul className="mt-4 space-y-3">
              {[contact.phone, contact.email].map(
                (item) =>
                  item && (
                    <li key={item.href}>
                      <a href={item.href} className={linkClassName}>
                        {item.label}
                      </a>
                    </li>
                  ),
              )}
              {contact.hours && (
                <li className="wrap-break-word text-off-white/80">
                  {contact.hours}
                </li>
              )}
              {CONTACT_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={linkClassName}>
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-off-white/20 pt-6 text-sm text-off-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE_NAME}. Made by hand.
          </p>
          {policies.length > 0 && (
            <nav aria-label="Policy links">
              <ul className="flex flex-wrap gap-x-6 gap-y-2">
                {policies.map((policy) => (
                  <li key={policy.href}>
                    <Link href={policy.href} className={linkClassName}>
                      {policy.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <p>Secure checkout · Powered by Stripe</p>
        </div>
      </Container>
    </footer>
  );
}
