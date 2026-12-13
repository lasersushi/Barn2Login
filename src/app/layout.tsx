import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// One family for everything. The width axis lets titles run a little
// extended, like the logo's wordmark, without a second font.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "Barn 2 Sign-In",
  description: "Attendance and hours for FRC Team 751.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
