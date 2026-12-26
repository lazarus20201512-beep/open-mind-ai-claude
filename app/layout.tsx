import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "OPEN MIND AI", description: "Open-source AI workspace" };
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
