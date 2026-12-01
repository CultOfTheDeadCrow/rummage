import { useImperativeHandle, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Modal, Pressable, useWindowDimensions, View } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { offline } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { focusNode } from './focusNode';
import { Icon, type IconName } from './Icon';

export interface OverflowMenuItem {
  key: string;
  label: string;
  icon: IconName;
  /** Draws the icon and label in the danger colour; the words still say what it does. */
  danger?: boolean;
  onSelect: () => void;
}

export interface OverflowMenuProps {
  /** The trigger's accessible name ("More actions"). */
  label: string;
  items: OverflowMenuItem[];
  /** The trigger, so focus can return to it when the menu or a dialog it opened closes. */
  triggerRef?: Ref<ComponentRef<typeof Pressable>>;
}

interface Anchor {
  /** Distance from the window's right edge to the trigger's right edge. */
  right: number;
  /** Distance from the window's top to the bottom of the trigger. */
  bottom: number;
}

// The "…" menu (D-06): a 44 px trigger and a popover under it, right edges aligned. The popover is
// a transparent Modal with a full-screen transparent Pressable behind it, so an outside tap, the
// Escape key and the back gesture (onRequestClose) all close it without choosing anything.
export function OverflowMenu({ label, items, triggerRef }: OverflowMenuProps) {
  const { color, radius, space, size } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const open = anchor !== null;

  // The same node is handed to the caller, who returns focus to it after a dialog closes.
  useImperativeHandle(triggerRef, () => trigger.current as ComponentRef<typeof Pressable>, []);

  const openMenu = () => {
    const node = trigger.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
    } | null;
    if (!node?.measureInWindow) {
      setAnchor({ right: space.screenX, bottom: 0 });
      return;
    }
    node.measureInWindow((x, y, w, h) => {
      setAnchor({ right: Math.max(0, windowWidth - (x + w)), bottom: y + h });
    });
  };

  // Closing without a choice returns focus to the trigger, after the Modal has unmounted so the
  // browser does not hand focus back to the page body.
  const close = () => {
    setAnchor(null);
    setTimeout(() => focusNode(trigger.current), 0);
  };

  return (
    <>
      <Pressable
        ref={trigger}
        role="button"
        accessibilityRole="button"
        aria-label={label}
        accessibilityLabel={label}
        aria-haspopup="menu"
        aria-expanded={open}
        accessibilityState={{ expanded: open }}
        onPress={openMenu}
        style={{
          width: size.touch,
          height: size.touch,
          flexShrink: 0,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="ellipsis" size={22} />
      </Pressable>

      <Modal transparent animationType="none" visible={open} onRequestClose={close}>
        {anchor ? (
          <View style={{ flex: 1 }}>
            <Pressable
              testID="overflow-menu-scrim"
              accessible={false}
              focusable={false}
              importantForAccessibility="no"
              onPress={close}
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            />
            <View
              role="menu"
              accessibilityRole="menu"
              style={{
                position: 'absolute',
                top: anchor.bottom + space.xs,
                right: anchor.right,
                minWidth: offline.menuMinWidth,
                maxWidth: windowWidth - 2 * space.screenX,
                backgroundColor: color.surfaceRaised,
                borderWidth: 1,
                borderColor: color.borderStrong,
                borderRadius: radius.control,
                overflow: 'hidden',
              }}
            >
              {items.map((item) => {
                const textColor = item.danger ? 'danger' : 'text';
                return (
                  <Pressable
                    key={item.key}
                    role="menuitem"
                    accessibilityRole="menuitem"
                    accessibilityLabel={item.label}
                    onPress={() => {
                      setAnchor(null);
                      item.onSelect();
                    }}
                    style={({ pressed }) => ({
                      height: size.buttonMedium,
                      paddingHorizontal: space.xxl,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.xs,
                      backgroundColor: pressed ? color.border : 'transparent',
                    })}
                  >
                    <Icon name={item.icon} size={18} color={textColor} />
                    <AppText
                      variant="body"
                      color={textColor}
                      style={{ fontFamily: fontFamily('body', 600) }}
                    >
                      {item.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </Modal>
    </>
  );
}
