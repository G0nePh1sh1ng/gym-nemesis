import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gym Nemesis", template: "%s | Gym Nemesis" },
  description:
    "Get matched with a lifter your size, fight every week on progress, and read the trash talk. A companion for Hevy.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
