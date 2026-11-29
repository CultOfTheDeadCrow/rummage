// The one place that imports lucide icons, each by deep path: Metro does not tree-shake, and the
// barrel import adds 2.3 MB to the bundle (RESEARCH Pitfall 3).
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Check from 'lucide-react-native/icons/check';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import History from 'lucide-react-native/icons/history';
import Minus from 'lucide-react-native/icons/minus';
import Plus from 'lucide-react-native/icons/plus';
import Search from 'lucide-react-native/icons/search';
import Settings from 'lucide-react-native/icons/settings';
import ShoppingCart from 'lucide-react-native/icons/shopping-cart';
import ToyBrick from 'lucide-react-native/icons/toy-brick';
import X from 'lucide-react-native/icons/x';

import { useTheme } from '../theme/ThemeProvider';
import type { Palette } from '../theme/tokens';

const ICONS = {
  sets: ToyBrick,
  shopping: ShoppingCart,
  settings: Settings,
  plus: Plus,
  minus: Minus,
  arrowRight: ArrowRight,
  history: History,
  close: X,
  check: Check,
  back: ChevronLeft,
  chevronRight: ChevronRight,
  search: Search,
} as const;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: keyof Palette;
}

// Decorative: hidden from assistive tech, the visible label carries the meaning.
export function Icon({ name, size = 24, strokeWidth = 2, color = 'text' }: IconProps) {
  const theme = useTheme();
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      strokeWidth={strokeWidth}
      color={theme.color[color]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    />
  );
}
