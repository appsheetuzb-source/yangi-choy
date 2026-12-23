"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { canAccess, birinchiOyna } from "@/lib/auth";
import { oynaNomi } from "@/lib/oynalar";
import Sidebar from "./Sidebar";
import SaveToast from "./SaveToast";
import InstallPromptToast from "./InstallPromptToast";
import YangiVersiya from "./YangiVersiya";
import { useNoStepperScroll } from "@/lib/use-no-stepper-scroll";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, tekshirildi } = useAuth();
  const router   = useRouter();
  const pathname = usePathname();

  const isLoginPage = pathname === "/login";
  // Admin belgilagan oynalar (lib/oynalar.ts): ruxsatsiz sahifa CHIZILMAYDI — ma'lumoti ham yuklanmaydi
  const ruxsat   = !!user && canAccess(user, pathname);
  const boshOyna = birinchiOyna(user);

  // Raqam/sana/vaqt maydonlarida rolik va strelka qiymatni o'zgartirmasligi uchun (butun ilovada)
  useNoStepperScroll();

  useEffect(() => {
    if (loading) return;
    if (!user && !isLoginPage) {
      router.replace("/login");
      return;
    }
    // Ilova "/" dan ochiladi (o'rnatilgan ilova, eski havolalar). Bosh sahifa bu foydalanuvchiga yopiq bo'lsa —
    // birinchi ochiq oynaga. Boshqa yopiq sahifalarda "Bu oyna sizga ochilmagan" ko'rsatiladi (pastda).
    if (user && !isLoginPage && !ruxsat && tekshirildi && pathname === "/" && boshOyna && boshOyna !== "/") {
      router.replace(boshOyna);
    }
  }, [user, loading, pathname, isLoginPage, router, ruxsat, tekshirildi, boshOyna]);

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
      <div className="spinner--page" />
    </div>
  );

  if (isLoginPage) return <>{children}</>;
  if (!user) return null;

  return (
    <>
      <Sidebar />
      <div className="page-wrap">
        {ruxsat ? children : (
          <OynaYopiq
            // Ruxsat serverdan hali yangilanmagan (oyna hozirgina berilgan bo'lishi mumkin) yoki bosh sahifadan
            // birinchi ochiq oynaga o'tilmoqda — kutish belgisi
            kutish={!tekshirildi || (pathname === "/" && !!boshOyna && boshOyna !== "/")}
            boshOyna={boshOyna} />
        )}
      </div>
      <SaveToast />
      {/* Yangi deploy chiqqan, bu oynada esa eski nusxa ochiq — «Dastur yangilandi» */}
      <YangiVersiya />
      {/* "Ilovani o'rnatish" taklifi — tizimga kirgan foydalanuvchiga (o'ng pastda) */}
      <InstallPromptToast key={user.id} userId={user.id} />
    </>
  );
}

// Foydalanuvchiga ochilmagan sahifa (havola, eski xatcho'p yoki Admin oynani hozirgina yopgan)
function OynaYopiq({ kutish, boshOyna }: { kutish: boolean; boshOyna: string | null }) {
  const router = useRouter();
  if (kutish) return (
    <div className="page-content" style={{ display: "flex", justifyContent: "center", paddingTop: 80 }}>
      <div className="spinner--page" />
    </div>
  );
  return (
    <div className="page-content">
      <div className="empty" style={{ paddingTop: 72 }}>
        <div className="empty__icon">🔒</div>
        <p className="empty__title" style={{ marginBottom: 6, fontWeight: 700, color: "var(--text)" }}>
          {boshOyna ? "Bu oyna sizga ochilmagan" : "Sizga hech qaysi oyna ochilmagan"}
        </p>
        <p style={{ fontSize: 13, color: "var(--text-3)", marginBottom: 18, textAlign: "center", lineHeight: 1.5 }}>
          Kerak bo&apos;lsa, administrator bilan bog&apos;laning.
        </p>
        {boshOyna && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
            <button className="btn btn--outline"
              onClick={() => { if (window.history.length > 1) router.back(); else router.replace(boshOyna); }}>
              ← Orqaga
            </button>
            <button className="btn btn--primary" onClick={() => router.replace(boshOyna)}>
              {oynaNomi(boshOyna)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
