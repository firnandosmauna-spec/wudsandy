import { useAuth } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { LogOut, User, Store, LayoutDashboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';

export function Header() {
  const { user, signOut } = useAuth();
  const { data: config } = useStoreConfig();

  const storeName = config?.store_name || 'WUDkopi';

  return (
    <header className="flex items-center justify-between border-b border-border bg-card px-3 sm:px-4 lg:px-6 py-2.5 sm:py-3 sticky top-0 z-30">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-card border border-border overflow-hidden pos-shadow shrink-0">
          {config?.logo_url ? (
            <img src={config.logo_url} alt={storeName} className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full w-full items-center justify-center gradient-primary">
              <Store className="h-4 w-4 sm:h-5 sm:w-5 text-primary-foreground" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <h1 className="font-bold text-sm sm:text-lg text-foreground truncate max-w-[120px] sm:max-w-[200px] md:max-w-none leading-tight">{storeName}</h1>
          <p className="text-[10px] sm:text-xs text-muted-foreground truncate leading-tight">Point of Sale Modern</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        <Link
          to="/dashboard"
          className="flex items-center justify-center gap-1.5 border border-pink-400 bg-[#ec4899] text-white rounded-xl h-9 sm:h-10 font-black px-3 sm:px-5 shadow-sm no-underline text-xs uppercase tracking-wider hover:bg-[#db2777] active:scale-95 transition-all"
        >
          <LayoutDashboard className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">Dashboard</span>
        </Link>
        <div className="hidden sm:flex items-center gap-2 rounded-full bg-secondary px-3 py-1.5 min-h-9">
          <User className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs sm:text-sm text-foreground truncate max-w-[120px] lg:max-w-[150px]">
            {user?.email}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={signOut}
          className="rounded-xl hover:bg-destructive/10 hover:text-destructive h-9 w-9 sm:h-10 sm:w-10"
          aria-label="Keluar"
        >
          <LogOut className="h-4 w-4 sm:h-5 sm:w-5" />
        </Button>
      </div>
    </header>
  );
}

