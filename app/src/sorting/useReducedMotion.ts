import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Whether the platform asks for reduced motion (UI-SPEC "Cross-cutting interaction rules"): the
 * current setting plus a listener for changes. False until the platform has answered; both calls
 * exist in react-native-web 0.21 and on native.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => {
        if (active) setReduced(on);
      },
      () => {
        // Unknown: keep the motion, which is short and ends at once.
      },
    );
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}
