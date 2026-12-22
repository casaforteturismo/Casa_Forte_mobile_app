import { Outlet, NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  MapPin,
  Users,
  Plane,
  LogOut,
  Menu,
  X,
  Settings,
  UserRound,
  Columns3,
  CalendarClock,
  FileText,
  Wallet,
  BookOpen,
  Building2,
  Receipt,
  ClipboardList,
  BarChart3,
  Bell,
  Plug,
  MessageCircle,
} from "lucide-react";
import { useState } from "react";
import { useAuth } from "../App";
import { env } from "../config/env";
import { OfficeProvider } from "../features/office/OfficeProvider";
import { useAgency } from "../data/AgencyContext";

const NAV_ITEMS = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  ...(env.authProvider === "local" ? [
    { to: "/admin/opportunities", label: "Relacionamento", icon: Columns3, end: false },
    { to: "/admin/tasks", label: "Tarefas", icon: CalendarClock, end: false },
    { to: "/admin/contacts", label: "Contatos", icon: Users, end: false },
    { to: "/admin/proposals", label: "Propostas", icon: FileText, end: false },
    { to: "/admin/operations", label: "Operação e grupos", icon: ClipboardList, end: false },
    { to: "/admin/sales", label: "Vendas", icon: Receipt, end: false },
    { to: "/admin/finance", label: "Financeiro", icon: Wallet, end: false },
    { to: "/admin/contracts", label: "Contratos", icon: FileText, end: false },
    { to: "/admin/suppliers", label: "Fornecedores", icon: Building2, end: false },
    { to: "/admin/library", label: "Biblioteca", icon: BookOpen, end: false },
    { to: "/admin/postsale", label: "Pós-venda", icon: MessageCircle, end: false },
    { to: "/admin/reports", label: "Relatórios", icon: BarChart3, end: false },
    { to: "/admin/notifications", label: "Notificações", icon: Bell, end: false },
    { to: "/admin/integrations", label: "Integrações", icon: Plug, end: false },
  ] : []),
  { to: "/admin/trips", label: "Viagens", icon: MapPin, end: false },
  { to: "/admin/clients", label: "Clientes", icon: Users, end: false, adminOnly: true },
  { to: "/admin/sellers", label: "Vendedores", icon: UserRound, end: false, adminOnly: true },
];

export default function AdminLayout() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();
  const { agency } = useAgency();
  const [mobileOpen, setMobileOpen] = useState(false);
  const roleLabel = auth?.mode === "admin" ? "Administrador" : "Vendedor";

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const SidebarContent = ({ onClose }: { onClose?: () => void }) => (
    <>
      {/* Logo */}
      <div className="px-6 py-5 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-burgundy flex items-center justify-center">
            {agency.logoUrl ? <img alt={agency.companyName} className="h-7 w-7 object-contain" src={agency.logoUrl} /> : <Plane className="w-4 h-4 text-gold" />}
          </div>
          <div>
            <p className="max-w-[155px] truncate text-xs font-extrabold text-ink leading-none" title={agency.companyName}>{agency.companyName}</p>
            <p className="text-[10px] font-bold text-muted leading-none mt-0.5">Painel</p>
          </div>
        </div>
        {onClose && (
          <button aria-label="Fechar menu" onClick={onClose}>
            <X className="w-5 h-5 text-muted" />
          </button>
        )}
      </div>

      {/* Consultant info */}
      <div className="px-5 py-4 border-b border-line">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-wine flex items-center justify-center flex-shrink-0">
            <span className="text-gold text-sm font-extrabold">
              {auth?.username.charAt(0)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-ink truncate">{auth?.username}</p>
            <p className="text-[10px] font-bold text-muted">{roleLabel}</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-0.5">
        {NAV_ITEMS.filter((item) => !item.adminOnly || auth?.mode === "admin").map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-bold transition-all ${
                isActive
                  ? "bg-wine text-gold shadow-sm"
                  : "text-muted hover:bg-beige hover:text-ink"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-gold" : ""}`} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 py-3 border-t border-line space-y-0.5">
        {auth?.mode === "admin" ? (
          <NavLink
            className={({ isActive }) =>
              `flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-bold transition-all ${
                isActive
                  ? "bg-wine text-gold shadow-sm"
                  : "text-muted hover:bg-beige hover:text-ink"
              }`
            }
            onClick={onClose}
            to="/admin/settings"
          >
            {({ isActive }) => (
              <>
                <Settings className={`w-4 h-4 ${isActive ? "text-gold" : ""}`} />
                Configurações
              </>
            )}
          </NavLink>
        ) : null}
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-bold text-muted hover:bg-beige hover:text-burgundy transition-all"
        >
          <LogOut className="w-4 h-4" />
          Sair
        </button>
      </div>
    </>
  );

  return (
    <OfficeProvider><div className="flex h-screen supports-[height:100dvh]:h-dvh min-h-0 overflow-hidden bg-beige pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Sidebar — desktop */}
      <aside className="hidden lg:flex w-60 flex-col bg-cream border-r border-line shadow-card flex-shrink-0">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute bottom-0 left-0 top-0 flex min-h-0 w-64 flex-col overflow-hidden bg-cream pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-hero">
            <SidebarContent onClose={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex items-center justify-between px-6 py-3.5 bg-cream border-b border-line flex-shrink-0">
          <div className="flex items-center gap-3">
            <button aria-label="Abrir menu" className="lg:hidden" onClick={() => setMobileOpen(true)}>
              <Menu className="w-5 h-5 text-ink" />
            </button>
            <p className="text-sm font-extrabold text-ink hidden lg:block">
              {auth?.mode === "admin" ? "CRM de viagens" : "Painel Operacional"}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-wine/10 rounded-lg px-3 py-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-success" />
              <span className="text-xs font-extrabold text-wine">Online</span>
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Outlet />
        </main>
      </div>
    </div></OfficeProvider>
  );
}
