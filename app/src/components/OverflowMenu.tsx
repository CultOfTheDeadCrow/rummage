import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type Ref,
} from 'react';
import { Modal, Pressable, useWindowDimensions, View, type Role } from 'react-native';

import { fontFamily } from '../theme/fonts';
import { offline } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { focusNode, focusNodeWhenReady } from './focusNode';
import { Icon, type IconName } from './Icon';

/** An action row: an icon, a label and what happens on choosing it. */
export interface OverflowMenuActionItem {
  kind?: 'item';
  key: string;
  label: string;
  icon: IconName;
  /** Draws the icon and label in the danger colour; the words still say what it does. */
  danger?: boolean;
  onSelect: () => void;
}

/** One option of a single-choice group: an 18 px slot holding a check when it is the chosen one. */
export interface OverflowMenuRadioItem {
  kind: 'radio';
  key: string;
  label: string;
  checked: boolean;
  onSelect: () => void;
}

/** A non-interactive label above a group of rows. */
export interface OverflowMenuHeadingItem {
  kind: 'heading';
  key: string;
  label: string;
}

/** A 1 px line between two groups of rows. */
export interface OverflowMenuDividerItem {
  kind: 'divider';
  key: string;
}

export type OverflowMenuItem =
  | OverflowMenuActionItem
  | OverflowMenuRadioItem
  | OverflowMenuHeadingItem
  | OverflowMenuDividerItem;

export interface OverflowMenuProps {
  /** The trigger's accessible name ("More actions"). */
  label: string;
  items: OverflowMenuItem[];
  /** The trigger, so focus can return to it when the menu or a dialog it opened closes. */
  triggerRef?: Ref<ComponentRef<typeof Pressable>>;
}

// React Native's Role type has no menuitemradio; react-native-web writes the value to the DOM as is.
const RADIO_ROLE = 'menuitemradio' as unknown as Role;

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
  const [open, setOpen] = useState(false);
  // Where the trigger is, once the platform has measured it; the panel stays invisible until then.
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  // Focus moves to the first interactive row on open (a heading is not one): the Modal handles
  // Escape only for focus inside it, and a menu opens on its first row.
  const firstInteractive = items.findIndex((i) => i.kind !== 'heading' && i.kind !== 'divider');
  const firstItem = useRef<ComponentRef<typeof Pressable>>(null);
  useEffect(() => {
    if (!open) return;
    return focusNodeWhenReady(() => firstItem.current);
  }, [open]);

  // The same node is handed to the caller, who returns focus to it after a dialog closes.
  useImperativeHandle(triggerRef, () => trigger.current as ComponentRef<typeof Pressable>, []);

  const openMenu = () => {
    setAnchor(null);
    setOpen(true);
    const node = trigger.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
    } | null;
    node?.measureInWindow?.((x, y, w, h) => {
      setAnchor({ right: Math.max(0, windowWidth - (x + w)), bottom: y + h });
    });
  };

  // Closing without a choice returns focus to the trigger, after the Modal has unmounted so the
  // browser does not hand focus back to the page body.
  const close = () => {
    setOpen(false);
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
        {open ? (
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
              testID="overflow-menu"
              role="menu"
              accessibilityRole="menu"
              style={{
                position: 'absolute',
                top: (anchor?.bottom ?? 0) + space.xs,
                right: anchor?.right ?? space.screenX,
                opacity: anchor ? 1 : 0,
                minWidth: offline.menuMinWidth,
                maxWidth: windowWidth - 2 * space.screenX,
                backgroundColor: color.surfaceRaised,
                borderWidth: 1,
                borderColor: color.borderStrong,
                borderRadius: radius.control,
                overflow: 'hidden',
              }}
            >
              {items.map((item, index) => {
                if (item.kind === 'heading') {
                  return (
                    <View
                      key={item.key}
                      role="presentation"
                      accessibilityRole="none"
                      style={{ paddingHorizontal: space.xxl, paddingTop: space.s }}
                    >
                      <AppText variant="meta" color="textMuted">
                        {item.label}
                      </AppText>
                    </View>
                  );
                }
                if (item.kind === 'divider') {
                  return (
                    <View
                      key={item.key}
                      role="separator"
                      style={{ height: 1, backgroundColor: color.border }}
                    />
                  );
                }
                const radio = item.kind === 'radio';
                const textColor = !radio && item.danger ? 'danger' : 'text';
                return (
                  <Pressable
                    key={item.key}
                    ref={index === firstInteractive ? firstItem : undefined}
                    role={radio ? RADIO_ROLE : 'menuitem'}
                    accessibilityRole={radio ? 'radio' : 'menuitem'}
                    aria-checked={radio ? item.checked : undefined}
                    accessibilityState={radio ? { checked: item.checked } : undefined}
                    accessibilityLabel={item.label}
                    onPress={() => {
                      setOpen(false);
                      item.onSelect();
                      // An option of a group changes a setting in place, so focus goes back to the
                      // trigger; an action opens its own dialog, which takes the focus instead.
                      if (item.kind === 'radio') focusNodeWhenReady(() => trigger.current);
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
                    {item.kind === 'radio' ? (
                      <View style={{ width: 18, height: 18 }}>
                        {item.checked ? <Icon name="check" size={18} color="text" /> : null}
                      </View>
                    ) : (
                      <Icon name={item.icon} size={18} color={textColor} />
                    )}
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
