import Link from "next/link";
import { NAV_GROUPS } from "./navigation";
import { FooterWalkingCrew } from "@/components/FooterWalkingCrew";

const GROUPS = NAV_GROUPS.filter((group) => group.items.length > 0);

export function SiteFooter() {
  return (
    <footer className="no-print qg-on-dark relative mt-16 overflow-hidden bg-steel-950 text-steel-200">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-4 pb-6 pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:px-6">
        <div>
          <Link href="/" className="qg-display text-2xl text-white">
            QualityGraph AI
          </Link>
          <p className="mt-2 max-w-sm text-sm leading-relaxed">
            Finds why parts go bad, and stops them before they ship. Made for small factories.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          {GROUPS.map((group) => (
            <div key={group.id}>
              <h2 className="text-sm font-semibold text-white">{group.label}</h2>
              <ul className="mt-3 space-y-2">
                {group.items.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="inline-block py-0.5 text-sm hover:text-white hover:underline">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <FooterWalkingCrew />
      <p className="mx-auto max-w-[1440px] px-4 py-6 text-xs lg:px-6">© 2026 QualityGraph AI</p>
    </footer>
  );
}
