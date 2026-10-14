import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Header } from '@/components/pos/Header';
import { ProductGrid } from '@/components/pos/ProductGrid';
import { CartPanel } from '@/components/pos/CartPanel';
import { ShoppingCart, Loader2, ChevronRight } from 'lucide-react';
import { useCart } from '@/hooks/useCart';
import { cn } from '@/lib/utils';

export default function POS() {
  const { user, loading } = useAuth();
  const [showCart, setShowCart] = useState(false);
  const { itemCount, total } = useCart();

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

  return (
    <div className="flex h-screen flex-col bg-background overflow-hidden">
      <Header />

      <div className="flex flex-1 overflow-hidden relative">
        {/* Product Area */}
        <main className="flex-1 overflow-hidden">
          <ProductGrid />
        </main>

        {/* Cart Panel - Desktop */}
        <aside className="hidden lg:block w-[360px] xl:w-[380px]">
          <CartPanel />
        </aside>

        {/* Cart Panel - Mobile Drawer Overlay */}
        <div
          className={cn(
            'fixed inset-0 z-50 lg:hidden transition-all duration-300',
            showCart ? 'visible' : 'invisible'
          )}
        >
          <div
            className={cn(
              'absolute inset-0 bg-background/80 backdrop-blur-sm transition-opacity duration-300',
              showCart ? 'opacity-100' : 'opacity-0'
            )}
            onClick={() => setShowCart(false)}
          />
          <div
            className={cn(
              'absolute right-0 top-0 h-full w-full max-w-md transform transition-transform duration-300 ease-out shadow-2xl',
              showCart ? 'translate-x-0' : 'translate-x-full'
            )}
          >
            <div className="relative h-full bg-card">
              <CartPanel onClose={() => setShowCart(false)} />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Cart Floating Action Bar / Pill */}
      <div className="fixed bottom-5 left-3 right-3 sm:left-auto sm:right-6 z-40 lg:hidden pointer-events-auto">
        <button
          onClick={() => setShowCart(true)}
          className={cn(
            "flex items-center justify-between gap-3 h-14 rounded-2xl gradient-primary text-white shadow-xl pos-shadow active:scale-[0.98] transition-all duration-300 font-bold",
            itemCount > 0 ? "w-full sm:w-auto sm:min-w-[260px] px-5" : "w-14 px-0 justify-center ml-auto"
          )}
          aria-label="Buka Keranjang"
        >
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center">
              <ShoppingCart className="h-6 w-6 text-white" />
              {itemCount > 0 && (
                <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-primary text-[10px] font-black shadow-md">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </div>
            {itemCount > 0 && (
              <span className="text-xs sm:text-sm font-bold uppercase tracking-tight">Keranjang</span>
            )}
          </div>
          {itemCount > 0 && (
            <div className="flex items-center gap-1 font-black text-xs sm:text-sm">
              <span>Rp {total.toLocaleString('id-ID')}</span>
              <ChevronRight className="h-4 w-4" />
            </div>
          )}
        </button>
      </div>
    </div>
  );
}
