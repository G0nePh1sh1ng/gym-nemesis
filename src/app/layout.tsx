import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Gym Nemesis | Funniest",
    template: "%s | Gym Nemesis",
  },
  description: "An opt-in rival matched only among users of this app, based on progress against each person own baseline.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

