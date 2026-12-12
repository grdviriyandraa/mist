import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: "balé My Lab · Build Your Tomorrow",
  description: "Jelajahi kota, tata ruang, dan coba rencana keuangan lewat simulasi balé My Lab.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
