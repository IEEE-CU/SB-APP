import { useState, useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useSocietyStore } from "@/store/societyStore";
import Header from "./Header";
import Sidebar from "./Sidebar";
import { usePresence } from "@/hooks/usePresence";

export default function Layout() {
  usePresence();
  const location = useLocation();
  const activeSocietyId = useSocietyStore((s) => s.activeSocietyId);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setSidebarOpen(false);
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  return (
    <div className="h-screen w-full flex overflow-hidden bg-canvas text-ink font-sans">
      {/* Mobile drawer backdrop */}
      {sidebarOpen && (
        <div
          role="presentation"
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex flex-1 flex-col min-w-0 overflow-hidden bg-canvas">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6"
        >
          <Outlet key={activeSocietyId ?? "all"} />
        </main>
      </div>
    </div>
  );
}
