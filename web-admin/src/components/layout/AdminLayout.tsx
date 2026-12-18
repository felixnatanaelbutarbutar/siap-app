import React, { useState, useEffect } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useAuthStore } from "../../store/authStore";
import { ConfirmModal } from "../ConfirmModal";
import {
  LayoutDashboard,
  MapPin,
  FileText,
  ClipboardCheck,
  CalendarClock,
  Users,
  Settings,
  LogOut,
  CalendarDays,
  Moon,
  Sun,
  Megaphone,
  ShieldAlert,
  Menu,
  ChevronDown,
  X,
} from "lucide-react";
import { useNotificationStore } from "../../store/notificationStore";
import { BrandLogo } from "../BrandLogo";
import logoPpj from "../../assets/logo-ppj.jpeg";

export const AdminLayout = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [laporanOpen, setLaporanOpen] = useState(
    pathname.startsWith("/laporan"),
  );
  useEffect(() => {
    if (pathname.startsWith("/laporan")) setLaporanOpen(true);
  }, [pathname]);
  const [absensiOpen, setAbsensiOpen] = useState(
    pathname.startsWith("/absensi"),
  );
  useEffect(() => {
    if (pathname.startsWith("/absensi")) setAbsensiOpen(true);
  }, [pathname]);
  const { user, logout } = useAuthStore();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pendingReports = useNotificationStore((s) => s.pendingReports);
  const activeSosCount = useNotificationStore((s) => s.activeSosCount);

  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem("theme");
    return saved ? saved === "dark" : true; // default dark
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [isDark]);

  const handleLogout = () => {
    logout();
    router.navigate({ to: "/login" });
  };

  const navItems = [
    { label: "Dashboard", icon: LayoutDashboard, to: "/dashboard" },
    {
      label: "SOS Darurat",
      icon: ShieldAlert,
      to: "/sos",
      badge: activeSosCount,
    },
    { label: "Absensi", icon: MapPin, to: "/absensi" },
    { label: "Rekap & Verifikasi", icon: ClipboardCheck, to: "/rekap" },
    { label: "Laporan", icon: FileText, to: "/laporan", badge: pendingReports },
    { label: "Serah Terima", icon: ClipboardCheck, to: "/serah-terima" },
    { label: "Izin & Cuti", icon: CalendarClock, to: "/izin-cuti" },
    { label: "Staff", icon: Users, to: "/staff" },
    { label: "Jadwal Kerja", icon: CalendarDays, to: "/jadwal" },
    { label: "Kalender Shift", icon: CalendarClock, to: "/kalender" },
    { label: "Pengumuman", icon: Megaphone, to: "/pengumuman" },
    { label: "Pengaturan", icon: Settings, to: "/pengaturan" },
  ];

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row w-full max-w-full overflow-x-hidden"
      style={{ background: "var(--bg-base)" }}
    >
      {/* Mobile Header */}
      <header
        className="md:hidden h-14 px-4 flex items-center justify-between sticky top-0 z-20"
        style={{
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <img
            src={logoPpj}
            alt="PT Putera Persada Jaya"
            className="w-8 h-8 rounded-full object-cover bg-white p-0.5 flex-shrink-0"
          />
          <BrandLogo variant="wordmark" className="h-6 w-auto" />
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
            style={{
              background: "rgba(30,215,96,0.14)",
              color: "var(--accent)",
              border: "1px solid var(--accent)30",
            }}
          >
            PPJ
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Buka menu navigasi"
          className="p-2 rounded-lg"
          style={{ color: "var(--text-base)" }}
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <Menu className="w-5 h-5" />
          )}
        </button>
      </header>

      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-20 md:hidden"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`w-60 flex flex-col fixed inset-y-0 left-0 z-30 transform transition-transform duration-200 ${
          mobileMenuOpen
            ? "translate-x-0"
            : "-translate-x-full md:translate-x-0"
        }`}
        style={{
          background: "var(--bg-surface)",
          borderRight: "1px solid var(--border)",
        }}
      >
        {/* Logo */}
        <div
          className="h-16 flex items-center justify-between gap-2 px-4"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 focus:outline-none min-w-0"
          >
            <img
              src={logoPpj}
              alt="PT Putera Persada Jaya"
              className="w-10 h-10 rounded-full object-cover bg-white p-0.5 flex-shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <BrandLogo variant="wordmark" className="h-5 w-auto" />
              <p
                className="text-[10px] font-medium truncate mt-0.5"
                style={{ color: "var(--text-dim)" }}
              >
                Putera Persada Jaya
              </p>
            </div>
          </Link>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
            style={{
              background: "rgba(30,215,96,0.15)",
              color: "var(--accent)",
              border: "1px solid var(--accent)30",
            }}
          >
            Admin
          </span>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          <p
            className="text-[10px] font-bold uppercase tracking-widest px-3 mb-3"
            style={{ color: "var(--text-dim)", letterSpacing: "1.5px" }}
          >
            Menu Utama
          </p>
          {navItems.map((item) =>
            item.to === "/absensi" || item.to === "/laporan" ? (
              <div key={item.to}>
                <button
                  type="button"
                  className="siap-nav-link w-full"
                  aria-expanded={
                    item.to === "/absensi" ? absensiOpen : laporanOpen
                  }
                  aria-controls={`${item.to.slice(1)}-submenu`}
                  onClick={() =>
                    item.to === "/absensi"
                      ? setAbsensiOpen((v) => !v)
                      : setLaporanOpen((v) => !v)
                  }
                  style={{
                    color: pathname.startsWith(item.to)
                      ? "var(--accent)"
                      : undefined,
                  }}
                >
                  <span className="flex items-center gap-3">
                    <item.icon className="siap-nav-icon" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className="text-xs px-2 rounded-full"
                      style={{ background: "var(--error)", color: "white" }}
                    >
                      {item.badge}
                    </span>
                  )}
                  <ChevronDown
                    size={16}
                    className={
                      (item.to === "/absensi" ? absensiOpen : laporanOpen)
                        ? "rotate-180 transition-transform"
                        : "transition-transform"
                    }
                  />
                </button>
                {(item.to === "/absensi" ? absensiOpen : laporanOpen) && (
                  <div
                    id={`${item.to.slice(1)}-submenu`}
                    className="ml-5 pl-3 border-l space-y-1 my-1"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {[
                      { role: "satpam", name: "Satpam" },
                      { role: "cs", name: "Cleaning Service" },
                      { role: "utility", name: "Utility" },
                    ].map((section) => (
                      <Link
                        key={section.role}
                        to={
                          item.to === "/absensi"
                            ? "/absensi/$role"
                            : "/laporan/$role"
                        }
                        params={{ role: section.role }}
                        className="siap-nav-link text-sm"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        {section.name}
                      </Link>
                    ))}
                    {item.to === "/laporan" && (
                      <Link
                        to="/laporan/pengaturan"
                        className="siap-nav-link text-sm mt-2 border-t"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Settings size={16} />
                        Pengaturan Laporan
                      </Link>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className="siap-nav-link"
              >
                <div className="flex items-center gap-3">
                  <item.icon className="siap-nav-icon" />
                  <span>{item.label}</span>
                </div>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                    style={{ background: "var(--error)", color: "#fff" }}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            ),
          )}
        </nav>

        {/* Footer */}
        <div className="p-4" style={{ borderTop: "1px solid var(--border)" }}>
          <div className="flex items-center gap-3 mb-3 px-1">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
              style={{
                background: "var(--accent)20",
                color: "var(--accent)",
                border: "1px solid var(--accent)30",
              }}
            >
              {user?.nama?.charAt(0) || "A"}
            </div>
            <div className="flex-1 min-w-0">
              <p
                className="text-sm font-semibold truncate"
                style={{ color: "var(--text-base)" }}
              >
                {user?.nama || "Admin"}
              </p>
              <p className="text-xs" style={{ color: "var(--text-dim)" }}>
                Administrator
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsDark(!isDark)}
            className="siap-sidebar-action mb-1"
          >
            {isDark ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
            {isDark ? "Mode Terang" : "Mode Gelap"}
          </button>
          <button
            onClick={() => setConfirmLogout(true)}
            className="siap-sidebar-action siap-sidebar-action-danger"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 md:ml-60 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden">
        <div className="flex-1 p-3.5 sm:p-5 md:p-7 xl:p-8 min-w-0 max-w-full">{children}</div>
      </main>

      <ConfirmModal
        isOpen={confirmLogout}
        title="Konfirmasi Keluar"
        message="Apakah Anda yakin ingin keluar dari sesi Admin saat ini?"
        confirmText="Keluar"
        onConfirm={handleLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
};
