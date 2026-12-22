import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Roast Agent | Playful set roasts",
    template: "%s | Roast Agent",
  },
  description:
    "An opt-in AI roast concept for Hevy sets, with approval before workout-description writes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
