import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { ServiceWorkerSetup } from "@/components/alerts/ServiceWorkerSetup";
import { BottomBar } from "@/components/shell/BottomBar";
import { Footer } from "@/components/shell/Footer";
import { Header } from "@/components/shell/Header";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz"],
});

const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  // Next has no metric overrides for this family yet, so use a plain fallback.
  adjustFontFallback: false,
  fallback: ["system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Wapas: campus lost and found",
  description: "Found something on campus? Post it in a minute.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f6f1",
  // The keyboard shrinks the layout, so the sign-in sheet stays above it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${bricolage.variable} ${atkinson.variable} antialiased`}>
      <body className="min-h-dvh">
        <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-paper pb-[calc(var(--spacing-bar)+env(safe-area-inset-bottom))] md:border-x md:border-line print:max-w-none print:min-h-0 print:border-0 print:pb-0">
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
        <BottomBar />
        <ServiceWorkerSetup />
      </body>
    </html>
  );
}
