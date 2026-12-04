import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sinf topshirig‘i — USTOZ 360",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TaskLayout({ children }: { children: React.ReactNode }) {
  return children;
}
