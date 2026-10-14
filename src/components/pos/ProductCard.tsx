import { memo } from 'react';
import { Product } from '@/types/pos';
import { useCartActions } from '@/hooks/useCart';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ProductCardProps {
  product: Product;
}

export const ProductCard = memo(function ProductCard({ product }: ProductCardProps) {
  const { addItem } = useCartActions();

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(price);
  };

  return (
    <button
      onClick={() => addItem(product)}
      className="group relative flex flex-col overflow-hidden rounded-2xl bg-card border border-border p-2.5 sm:p-3 text-left transition-all duration-200 card-hover cursor-pointer active:scale-95 touch-manipulation select-none"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-secondary mb-2 sm:mb-3">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <span className="text-2xl sm:text-3xl">🍽️</span>
          </div>
        )}
        
        <div className="absolute inset-0 bg-gradient-to-t from-background/60 to-transparent opacity-0 transition-opacity group-hover:opacity-100 hidden sm:block" />
        <div className="absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full gradient-primary opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:scale-75 sm:group-hover:scale-100 scale-100 shadow-md transition-all duration-200">
          <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary-foreground" />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 sm:gap-1">
        <h3 className="font-semibold text-xs sm:text-sm text-foreground line-clamp-2 leading-snug">
          {product.name}
        </h3>
        <p className="mt-auto font-black text-primary text-xs sm:text-base">
          {formatPrice(product.price)}
        </p>
      </div>
    </button>
  );
});

