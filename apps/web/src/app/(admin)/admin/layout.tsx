import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./admin.css";
import { AdminPathsProvider } from "../../../components/admin/paths";
import { adminAddresses } from "../../../lib/server/admin/paths";
// Administration uses the approved Manrope family. It is loaded as its own
// instance and never preloaded: this is a post-login, non-indexed surface.
const adminFont = localFont({
  src: "../../fonts/market-green/Manrope.woff2",
  weight: "400 700",
  display: "swap",
  preload: false,
});
const metadata: Metadata = {
  appleWebApp: {capable:true,title:"Al Mina Operations",statusBarStyle:"default"},
  title: { default: "Administration", template: "%s | Al Mina Admin" },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};
// The admin address installs its own app, which starts at /orders and covers the whole host.
export async function generateMetadata(): Promise<Metadata> {
  return { ...metadata, manifest: (await adminAddresses()).short ? "/admin/manifest-host.webmanifest" : "/admin/manifest.webmanifest" };
}
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const addresses = await adminAddresses();
  return <AdminPathsProvider {...addresses}><div className={`admin-app ${adminFont.className} min-h-dvh bg-canvas text-sm leading-5 text-ink antialiased`}>{children}</div></AdminPathsProvider>;
}
