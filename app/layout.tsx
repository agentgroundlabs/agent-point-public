import type { Metadata } from "next";
import "@fontsource-variable/noto-sans-kr";
import "./globals.css";
import { ActivityTracker } from "@/components/activity-tracker";

export const metadata: Metadata = {
  title: "POINT",
  description: "공간에 연결된 AI Agent",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}<ActivityTracker /></body>
    </html>
  );
}
