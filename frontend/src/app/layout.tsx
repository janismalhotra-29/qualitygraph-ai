import type { Metadata } from "next";
import "./globals.css";
import { FactoryProvider } from "@/context/FactoryContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "QUALITYGRAPH AI — Manufacturing Quality Intelligence",
  description:
    "Industrial defect detection, production lineage reconstruction, root-cause investigation, and affected batch traceability.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <FactoryProvider>
          <AppShell>{children}</AppShell>
        </FactoryProvider>
      </body>
    </html>
  );
}
