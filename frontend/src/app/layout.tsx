import type { Metadata } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";
import { FactoryProvider } from "@/context/FactoryContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "QualityGraph AI | Manufacturing quality intelligence",
  description:
    "Finds why parts go bad, and stops them before they ship. Made for small factories.",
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
