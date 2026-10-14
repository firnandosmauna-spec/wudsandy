import { NavLink, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  ShoppingCart, 
  Receipt, 
  Clock, 
  Menu 
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface BottomNavProps {
  onOpenMenu: () => void;
}

export function BottomNav({ onOpenMenu }: BottomNavProps) {
  const location = useLocation();

  const navItems = [
    {
      label: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      label: 'Kasir',
      path: '/pos',
      icon: ShoppingCart,
    },
    {
      label: 'Transaksi',
      path: '/transactions',
      icon: Receipt,
    },
    {
      label: 'Shift',
      path: '/shift',
      icon: Clock,
    },
  ];

  return (
    <nav 
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-border shadow-lg pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 h-16 items-center px-1 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => cn(
                "flex flex-col items-center justify-center h-full py-1 text-[10px] transition-all duration-200 select-none",
                isActive 
                  ? "text-primary" 
                  : "text-muted-foreground hover:text-foreground active:scale-95"
              )}
            >
              {({ isActive }) => (
                <>
                  <div className={cn(
                    "flex items-center justify-center w-10 h-7 rounded-xl transition-all duration-200 mb-0.5",
                    isActive ? "bg-primary/15 text-primary scale-105" : "text-muted-foreground"
                  )}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className={cn(
                    "tracking-tight truncate max-w-[56px]",
                    isActive ? "font-black text-primary" : "font-semibold"
                  )}>
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}

        {/* Menu / More button */}
        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center h-full py-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground active:scale-95 transition-all select-none"
          aria-label="Buka Menu Lainnya"
        >
          <div className="flex items-center justify-center w-10 h-7 rounded-xl mb-0.5 text-muted-foreground hover:bg-accent">
            <Menu className="h-4 w-4" />
          </div>
          <span className="tracking-tight truncate max-w-[56px]">Menu</span>
        </button>
      </div>
    </nav>
  );
}
