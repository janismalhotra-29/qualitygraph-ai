import Link from "next/link";
import { FooterWalkingCrew } from "@/components/FooterWalkingCrew";

const COLUMNS = [
  {
    heading: "Platform",
    links: [
      { label: "Dashboard", href: "/#dashboard" },
      { label: "Inspection", href: "/inspections" },
      { label: "Root cause analysis", href: "/root-cause" },
      { label: "Production graph", href: "/graph" },
    ],
  },
  {
    heading: "Explore",
    links: [
      { label: "Defect intelligence", href: "/intelligence" },
      { label: "Machine health", href: "/machines" },
      { label: "Corrective actions", href: "/actions" },
      { label: "Reports", href: "/reports" },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="no-print qg-on-dark relative mt-16 overflow-hidden bg-steel-950 text-steel-200">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-4 pb-6 pt-12 md:grid-cols-2 lg:px-6">
        <div>
          <Link href="/" className="qg-display text-2xl text-white">
            QualityGraph AI
          </Link>
          <p className="mt-2 max-w-sm text-sm leading-relaxed">
            Inspection, traceability and root-cause analysis for small manufacturers.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8">
          {COLUMNS.map((column) => (
            <div key={column.heading}>
              <h2 className="text-sm font-semibold text-white">{column.heading}</h2>
              <ul className="mt-3 space-y-2">
                {column.links.map((link) => (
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
