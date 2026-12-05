"use client";

import { useEffect, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { ProtectedRoute } from "../auth/ProtectedRoute";
import { usePathname } from "next/navigation";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { DASHBOARD_DESKTOP_QUERY, useDashboardDesktop } from "@/hooks/use-dashboard-desktop";

const ADMIN_ROLES = ["Admin"];
const REPORT_ROLES = ["Admin", "Semi-Admin"];

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const desktop = useDashboardDesktop();
  const pathname = usePathname();
  const allowedRoles = ["/reports", "/reports-to-menro"].includes(pathname) ? REPORT_ROLES : ADMIN_ROLES;

  useEffect(() => {
    const viewport = window.matchMedia(DASHBOARD_DESKTOP_QUERY);
    const closeOnDesktop = (event: MediaQueryListEvent) => { if (event.matches) setMobileOpen(false); };
    viewport.addEventListener("change", closeOnDesktop);
    return () => viewport.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!desktop) scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname, desktop]);

  return (
    <ProtectedRoute allowedRoles={allowedRoles}>
      <div className="tt-admin-stage">
       <a href="#workspace-content" className="tt-skip-link">Skip to content</a>
       <div className="tt-workspace-frame">
        {desktop && <div className="hidden min-h-0 md:flex"><Sidebar collapsed={collapsed} /></div>}
        <Sheet open={!desktop && mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="tt-mobile-navigation data-[side=left]:w-[280px] max-w-[90vw] gap-0 p-0">
            <SheetTitle className="sr-only">Admin navigation</SheetTitle>
            <SheetDescription className="sr-only">Choose a TrashTrack feature.</SheetDescription>
            <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
          <div ref={scrollRef} className="tt-main-scroll">
            <Header collapsed={collapsed} toggleSidebar={() => setCollapsed(value => !value)} />
            <main id="workspace-content" tabIndex={-1} className="tt-content" aria-labelledby="workspace-heading">
              <div className="tt-page-content">{children}</div>
            </main>
          </div>
        </Sheet>
       </div>
      </div>
    </ProtectedRoute>
  );
}
