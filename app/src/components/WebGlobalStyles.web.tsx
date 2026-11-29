import { useEffect } from 'react';

import { useTheme } from '../theme/ThemeProvider';

// One style element for the whole app (UI-SPEC Cross-cutting rules): a 2 px accent outline with a
// 2 px offset on keyboard focus of every control, and no iOS touch callout on controls that are
// pressed and held (the steppers). :focus-visible keeps the ring off taps and clicks. Text fields
// are left out on purpose: the search field draws its own accent border as its focus indicator.
const CONTROLS = [
  '[role="button"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="link"]',
  'a',
  'button',
];

export function WebGlobalStyles(): null {
  const { color } = useTheme();

  useEffect(() => {
    const style = document.createElement('style');
    style.setAttribute('data-rummage', 'global');
    style.textContent = [
      `${CONTROLS.map((s) => `${s}:focus-visible`).join(', ')} { outline: 2px solid ${color.accent} !important; outline-offset: 2px !important; }`,
      `[role="button"], [role="switch"] { -webkit-touch-callout: none; }`,
    ].join('\n');
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, [color.accent]);

  return null;
}
