import type { Metadata, Viewport } from "next";
import GlobalNav from "@/components/GlobalNav";
import Footer from "@/components/Footer";
import { AppShell } from "@/components/motion/AppShell";
import { AccountRevealShell } from "@/components/nav/AccountRevealShell";
import { Providers } from "@/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Story Home",
    template: "%s · Story Home",
  },
  description:
    "Every home has a story. East Texas real estate marketplace and professional network — built by a realtor, for realtors. Launching across Polk, Trinity, Angelina, Tyler, San Jacinto, Liberty, and Walker counties.",
  appleWebApp: {
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0b1220",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-role="consumer" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=localStorage.getItem("story-home-role");if(r==="professional"||r==="consumer"){document.documentElement.dataset.role=r;}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="antialiased">
        <Providers>
          <AccountRevealShell>
            <GlobalNav />
            <AppShell>{children}</AppShell>
            <Footer />
          </AccountRevealShell>
        </Providers>
      </body>
    </html>
  );
}
