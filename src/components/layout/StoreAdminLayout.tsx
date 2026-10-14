import { ReactNode, useState } from 'react';
import { NavLink, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { 
  LayoutDashboard, 
  Globe, 
  ShoppingBag, 
  Settings, 
  LogOut, 
  Menu, 
  X,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Smartphone,
  Eye
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useStoreConfig } from '@/hooks/useStoreConfig';

interface StoreAdminLayoutProps {
  children: ReactNode;
}

const menuItems = [
  { icon: "📈", label: 'Overview', path: '/landing-admin' },
  { icon: "🎨", label: 'Editor Tampilan', path: '/landing-admin/editor' },
  { icon: "🍰", label: 'Data Produk', path: '/landing-admin/products' },
  { icon: "📊", label: 'Laporan Penjualan', path: '/landing-admin/sales' },
  { icon: "⚙️", label: 'Konfigurasi Toko', path: '/landing-admin/config' },
];

export default function StoreAdminLayout({ children }: StoreAdminLayoutProps) {
  const { user, loading, signOut } = useAuth();
  const { data: config } = useStoreConfig();
  const [logoError, setLogoError] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const navigate = useNavigate();

  const logoSrc = logoError ? "/wudkopi-logo.png" : (config?.logo_url || "/wudkopi-logo.png");

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;

  const storeName = config?.store_name || 'WUDkopi';

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden font-sans">
      {/* Sidebar Desktop */}
      <aside 
        className={cn(
          "hidden md:flex flex-col bg-white border-r border-border transition-all duration-300 ease-in-out z-40 shadow-sm",
          collapsed ? "w-20" : "w-72"
        )}
      >
        <div className="h-20 flex items-center px-6 border-b border-border">
          <div className="h-10 w-10 rounded-xl bg-zinc-900 flex items-center justify-center text-white shadow-md shadow-black/10 shrink-0">
            <Globe className="h-6 w-6" />
          </div>
          {!collapsed && (
            <div className="ml-4 overflow-hidden">
              <h1 className="font-black text-foreground uppercase tracking-tighter leading-none text-lg">WEB ADMIN</h1>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mt-1">Bakery Manager</p>
            </div>
          )}
        </div>

        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          {menuItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => cn(
                "flex items-center gap-4 px-4 py-3.5 rounded-2xl text-sm font-black transition-all duration-300 uppercase tracking-tighter group",
                isActive 
                  ? "bg-zinc-900 text-white shadow-lg shadow-black/20 scale-[1.02]" 
                  : "text-foreground/70 hover:bg-muted hover:text-foreground"
              )}
            >
              <span className={cn(
                "text-2xl shrink-0 transition-transform duration-300 drop-shadow-md",
                !collapsed && "group-hover:scale-125 group-hover:rotate-12"
              )}>
                {item.icon}
              </span>
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-border">
          <button 
            onClick={() => signOut()}
            className={cn(
              "flex items-center gap-4 px-4 py-3.5 rounded-2xl text-sm font-black text-rose-500 hover:bg-rose-50 w-full transition-all uppercase tracking-tighter",
              collapsed && "justify-center"
            )}
          >
            <span className="text-xl drop-shadow-md">🚪</span>
            {!collapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="h-20 bg-white/80 backdrop-blur-md border-b border-border px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsMobileOpen(true)}
              className="md:hidden h-10 w-10 flex items-center justify-center rounded-xl bg-muted text-foreground"
            >
              <Menu className="h-6 w-6" />
            </button>
            <button 
              onClick={() => setCollapsed(!collapsed)}
              className="hidden md:flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
            </button>
            <div className="h-6 w-[1px] bg-border hidden md:block mx-2" />
            <div className="hidden sm:flex items-center gap-2 px-4 py-2 bg-muted rounded-full text-[10px] font-black uppercase tracking-widest text-foreground">
              <Eye className="h-3 w-3" />
              Bakery Preview
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Button 
              onClick={() => window.open('/', '_blank')}
              className="rounded-xl bg-zinc-900 hover:bg-black text-white font-bold px-6 h-11 shadow-md shadow-black/10 gap-2"
            >
              <Monitor className="h-4 w-4" />
              <span className="hidden sm:inline">Buka Toko</span>
            </Button>
            <div className="h-10 w-10 rounded-full border border-border overflow-hidden bg-white p-0.5">
               <img 
                 src={logoSrc} 
                 className="h-full w-full object-cover rounded-full" 
                 onError={() => setLogoError(true)}
               />
            </div>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto p-6 md:p-10">
          <div className="max-w-6xl mx-auto animate-fade-in">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 md:hidden"
          onClick={() => setIsMobileOpen(false)}
        >
          <div 
            className="w-72 h-full bg-white flex flex-col p-6 animate-slide-in-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-8">
              <div className="h-10 w-10 rounded-xl bg-zinc-900 flex items-center justify-center text-white shadow-md shadow-black/10">
                <Globe className="h-6 w-6" />
              </div>
              <button onClick={() => setIsMobileOpen(false)} className="h-10 w-10 flex items-center justify-center rounded-xl bg-muted">
                <X className="h-5 w-5 text-foreground" />
              </button>
            </div>
            
            <nav className="flex-1 space-y-2">
              {menuItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsMobileOpen(false)}
                  className={({ isActive }) => cn(
                    "flex items-center gap-4 px-4 py-3.5 rounded-2xl text-sm font-black transition-all uppercase tracking-tighter",
                    isActive ? "bg-zinc-900 text-white shadow-md shadow-black/10" : "text-foreground/70 hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span className="text-2xl drop-shadow-md">{item.icon}</span>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
