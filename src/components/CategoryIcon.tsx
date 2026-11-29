import {
  Car,
  Clapperboard,
  HeartPulse,
  Home,
  ShoppingBag,
  Utensils,
} from 'lucide-react';
import { CATEGORIES, type CategoryId } from '../utils/budget';

interface CategoryIconProps {
  category: CategoryId;
  size?: 'sm' | 'md';
}

export function CategoryIcon({ category, size = 'md' }: CategoryIconProps) {
  const meta = CATEGORIES[category];
  const boxClass = size === 'sm' ? 'h-8 w-8 rounded-full' : 'h-10 w-10 rounded-full';
  const iconClass = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]';

  const renderIcon = () => {
    switch (category) {
      case 'alimentacion':
        return <Utensils className={iconClass} aria-hidden="true" />;
      case 'transporte':
        return <Car className={iconClass} aria-hidden="true" />;
      case 'hogar':
        return <Home className={iconClass} aria-hidden="true" />;
      case 'ocio':
        return <Clapperboard className={iconClass} aria-hidden="true" />;
      case 'salud':
        return <HeartPulse className={iconClass} aria-hidden="true" />;
      case 'compras':
        return <ShoppingBag className={iconClass} aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border ${boxClass} ${meta.iconBoxClass}`}
    >
      {renderIcon()}
    </span>
  );
}
