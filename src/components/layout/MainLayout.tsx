import { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { useAuth, getDefaultRouteForRole } from '@/hooks/useAuth';
import { Navigate } from 'react-router-dom';
import { Loader2, Menu } from 'lucide-react';
import { useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from '@/components/ui/button';
import { useStoreConfig } from '@/hooks/useStoreConfig';

interface MainLayoutProps {
  children: ReactNode;
}

export default function MainLayout({ children }: MainLayoutProps) {
  const { user, profile, loading } = useAuth();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isDesktopOpen, setIsDesktopOpen] = useState(true);
  const { data: config } = useStoreConfig();
  const [logoError, setLogoError] = useState(false);
  const storeName = config?.store_name || 'WUDkopi';
  
  const logoSrc = logoError ? "/wudkopi-logo.png" : (config?.logo_url || "/wudkopi-logo.png");

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const resolvedRole = profile?.role || user.user_metadata?.role;
  if (resolvedRole && getDefaultRouteForRole(resolvedRole) === '/portal') {
    return <Navigate to="/portal" replace />;
  }

  return (
    <div className="flex min-h-[100dvh] md:h-[100dvh] w-full md:overflow-hidden bg-background">
      {/* Sidebar - Desktop */}
      <div
        className={`hidden md:flex transition-all duration-300 ease-in-out overflow-hidden ${
          isDesktopOpen ? 'w-64 opacity-100' : 'w-0 opacity-0'
        }`}
      >
        <Sidebar />
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 min-w-0 md:min-h-0 flex-col md:overflow-hidden relative">
        {/* Header */}
        <header className="flex h-16 items-center justify-between border-b border-border bg-card/80 px-3 sm:px-4 md:px-8 backdrop-blur-md sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Desktop Burger Menu Trigger */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsDesktopOpen((prev) => !prev)}
              className="hidden md:inline-flex h-9 w-9 rounded-xl hover:bg-accent transition-colors shrink-0"
              aria-label="Toggle Menu Sidebar"
            >
              <Menu className="h-5 w-5 text-foreground" />
            </Button>

            {/* Mobile Menu Trigger */}
            <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden h-9 w-9 sm:h-10 sm:w-10 rounded-xl hover:bg-accent transition-colors shrink-0" aria-label="Buka Menu">
                  <Menu className="h-5 w-5 sm:h-6 sm:w-6 text-foreground" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-72 max-w-[85vw] bg-card border-r border-border">
                <Sidebar onClose={() => setIsMobileOpen(false)} isMobile />
              </SheetContent>
            </Sheet>

            <h2 className="text-base sm:text-lg md:text-2xl font-black text-foreground uppercase tracking-tight truncate max-w-[140px] sm:max-w-xs md:max-w-none">
              {storeName}
            </h2>
          </div>
          
          <div className="flex items-center gap-2.5 sm:gap-3 md:gap-4 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-xs md:text-sm font-black text-foreground truncate max-w-[120px] md:max-w-none">{user.email?.split('@')[0]}</p>
              <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest leading-none">Petugas</p>
            </div>
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-card border border-border overflow-hidden pos-shadow shrink-0">
              <img 
                src={logoSrc} 
                alt={storeName} 
                className="h-full w-full object-cover" 
                onError={() => setLogoError(true)}
              />
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 md:min-h-0 md:overflow-y-auto overscroll-y-contain p-3 sm:p-4 md:p-6 lg:p-10 pb-24 md:pb-6 lg:pb-10 bg-background/50">
          <div className="mx-auto max-w-[1600px]">
            {children}
          </div>
        </main>

        {/* Mobile Bottom Navigation */}
        <BottomNav onOpenMenu={() => setIsMobileOpen(true)} />
      </div>
    </div>
  );
}

