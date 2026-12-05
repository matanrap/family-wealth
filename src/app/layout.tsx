import type { Metadata, Viewport } from "next";
import "@fontsource-variable/heebo";
import "./globals.css";
import { Toaster } from "sonner";
import { MotionProvider, ThemeProvider } from "@/components/providers/motion";

export const metadata: Metadata = {
  title: "FAMILY WEALTH · ניהול הון משפחתי",
  description: "מערכת פרטית לניהול ההון המשפחתי",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0B1120", width: "device-width", initialScale: 1 };

const themeInit = `try{var t=localStorage.getItem("fw_theme");if(t==="light")document.documentElement.classList.remove("dark");var m=localStorage.getItem("fw_motion");if(m==="on")document.documentElement.classList.add("reduce-motion")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body>
        <MotionProvider>
          <ThemeProvider>
            {children}
            <Toaster dir="rtl" position="bottom-left" richColors closeButton theme="system" toastOptions={{ className: "font-sans" }} />
          </ThemeProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
