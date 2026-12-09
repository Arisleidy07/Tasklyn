import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/providers/AuthProvider";
import ServiceWorkerRegistration from "@/components/providers/ServiceWorkerRegistration";
import StartupIntro from "@/components/providers/StartupIntro";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://tasklyn.com.do").replace(/\/$/, "");
const SITE_DESCRIPTION =
  "Tasklyn es la plataforma de gestión de tareas para equipos: listas compartidas, asignaciones, recordatorios, calendario y reportes técnicos en tiempo real.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Tasklyn — Gestión de tareas para equipos",
    template: "%s · Tasklyn",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Tasklyn",
  keywords: [
    "gestión de tareas",
    "lista de tareas",
    "trabajo en equipo",
    "productividad",
    "tareas compartidas",
    "reportes técnicos",
    "República Dominicana",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_DO",
    url: "/",
    siteName: "Tasklyn",
    title: "Tasklyn — Gestión de tareas para equipos",
    description: SITE_DESCRIPTION,
    images: [{ url: "/icons/icon-1024.png", width: 1024, height: 1024, alt: "Tasklyn" }],
  },
  twitter: {
    card: "summary",
    title: "Tasklyn — Gestión de tareas para equipos",
    description: SITE_DESCRIPTION,
    images: ["/icons/icon-1024.png"],
  },
  robots: { index: true, follow: true },
  manifest: "/manifest.json?v=3",
  appleWebApp: {
    capable: true,
    // Content (with its own safe-area strip) shows behind the iOS status
    // bar, so it is never a white bar in dark mode.
    statusBarStyle: "black-translucent",
    title: "Tasklyn",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-48.png?v=3", sizes: "48x48", type: "image/png" },
      { url: "/icons/favicon-32.png?v=3", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png?v=3", sizes: "16x16", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png?v=3",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    shortcut: ["/icons/favicon-32.png?v=3"],
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
  },
};

// App-like on phones: no pinch/auto zoom. The status bar colour follows the
// APP theme (not the phone's), see the theme-color meta below.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <meta name="theme-color" content="#ffffff" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = JSON.parse(localStorage.getItem('ui-storage') || '{}');
                  var theme = stored.state && stored.state.theme ? stored.state.theme : 'light';
                  document.documentElement.setAttribute('data-theme', theme);
                  document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
                    m.setAttribute('content', theme === 'dark' ? '#0f172a' : '#ffffff');
                  });
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch(e) {
                  document.documentElement.setAttribute('data-theme', 'light');
                }
                try {
                  var p = location.pathname;
                  if (sessionStorage.getItem('tasklyn-intro-shown') === 'true' || p.indexOf('/invite') === 0) {
                    document.documentElement.classList.add('tl-intro-skip');
                  }
                } catch(e) {}
                // iOS ignores user-scalable=no: block pinch zoom explicitly
                document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
              })();
            `,
          }}
        />
      </head>
      <body
        className="min-h-full font-sans overflow-x-hidden"
        style={{
          backgroundColor: "var(--bg-primary)",
          color: "var(--text-primary)",
        }}
      >
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegistration />
        <StartupIntro />
      </body>
    </html>
  );
}
