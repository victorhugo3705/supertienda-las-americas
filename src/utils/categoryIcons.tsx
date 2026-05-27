import {
  ShoppingBasket,
  Refrigerator,
  Apple,
  Croissant,
  Cookie,
  Candy,
  Coffee,
  Wine,
  Sparkles,
  Trash2,
  Footprints,
  FileText,
  Gamepad2,
  Wrench,
  Shapes,
  Package
} from 'lucide-react';

export const getCategoryIcon = (categoryName: string) => {
  const name = categoryName.toLowerCase();

  if (name.includes('primera necesidad')) return ShoppingBasket;
  if (name.includes('fríos') || name.includes('frios')) return Refrigerator;
  if (name.includes('frutas') || name.includes('verduras')) return Apple;
  if (name.includes('panadería') || name.includes('panaderia')) return Croissant;
  if (name.includes('snacks')) return Cookie;
  if (name.includes('confitería') || name.includes('confiteria')) return Candy;
  if (name.includes('bebidas alcohólicas') || name.includes('bebidas alcoholicas')) return Wine;
  if (name.includes('bebidas')) return Coffee;
  if (name.includes('higiene')) return Sparkles;
  if (name.includes('limpieza')) return Trash2;
  if (name.includes('calzado')) return Footprints;
  if (name.includes('papelería') || name.includes('papeleria')) return FileText;
  if (name.includes('juguetería') || name.includes('jugueteria')) return Gamepad2;
  if (name.includes('ferretería') || name.includes('ferreteria')) return Wrench;
  if (name.includes('plásticos') || name.includes('plasticos')) return Shapes;

  return Package;
};

export const getCategoryColor = (categoryName: string): string => {
  const name = categoryName.toLowerCase();

  if (name.includes('primera necesidad')) return 'blue';
  if (name.includes('fríos') || name.includes('frios')) return 'cyan';
  if (name.includes('frutas') || name.includes('verduras')) return 'green';
  if (name.includes('panadería') || name.includes('panaderia')) return 'amber';
  if (name.includes('snacks')) return 'yellow';
  if (name.includes('confitería') || name.includes('confiteria')) return 'pink';
  if (name.includes('bebidas alcohólicas') || name.includes('bebidas alcoholicas')) return 'purple';
  if (name.includes('bebidas')) return 'teal';
  if (name.includes('higiene')) return 'indigo';
  if (name.includes('limpieza')) return 'emerald';
  if (name.includes('calzado')) return 'slate';
  if (name.includes('papelería') || name.includes('papeleria')) return 'orange';
  if (name.includes('juguetería') || name.includes('jugueteria')) return 'rose';
  if (name.includes('ferretería') || name.includes('ferreteria')) return 'gray';
  if (name.includes('plásticos') || name.includes('plasticos')) return 'lime';

  return 'gray';
};
