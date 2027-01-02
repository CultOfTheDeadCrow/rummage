import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { BOX_NAMES, boxFor } from '../boxes/boxFor';
import { useBoxSymbols } from '../boxes/boxSetting';
import type { SortingActions } from '../sorting/createSorting';
import type { CatalogLookup } from '../sorting/catalogLookup';
import { closePartDetail, usePartDetailKey } from '../sorting/partDetail';
import type { SortingStore } from '../sorting/store';
import { useReducedMotion } from '../sorting/useReducedMotion';
import type { WriteQueue } from '../sorting/writeQueue';
import { swatchColor } from '../theme/swatch';
import { boxes, sync } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Banner } from './Banner';
import { BoxSymbol } from './BoxSymbol';
import { focusNodeWhenReady } from './focusNode';
import { Icon } from './Icon';
import { PartImage } from './PartImage';
import { Stepper } from './Stepper';

export interface PartDetailModalProps {
  store: SortingStore;
  actions: SortingActions;
  queue: WriteQueue;
  lookup: CatalogLookup;
}

const TITLE_ID = 'part-detail-title';

// The grid's save-failure banner is hidden behind the scrim, so the same banner shows at the top of
// the modal while a write has failed (D-02, UI-SPEC Y11 Failure).
function FailureBanner({ queue }: { queue: WriteQueue }) {
  const { space } = useTheme();
  const failures = useSyncExternalStore(queue.subscribeFailures, queue.failures);
  if (failures.length === 0) return null;
  return (
    <View style={{ marginBottom: space.s }}>
      <Banner
        tone="danger"
        title="Couldn't save. Tap to retry."
        onPress={() => void queue.retry()}
      />
    </View>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s }}>
      <AppText variant="meta" color="textMuted" style={{ flexShrink: 0 }}>
        {label}
      </AppText>
      <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>{children}</View>
    </View>
  );
}

function DetailBody({
  partKey,
  store,
  actions,
  queue,
  lookup,
}: PartDetailModalProps & { partKey: string }) {
  const { color, radius, space, size } = useTheme();
  const { width, height } = useWindowDimensions();
  const part = store.part(partKey);
  const box = useBoxSymbols() ? boxFor(part) : null;
  const categoryName = lookup.categoryName(part.categoryId);

  // The count follows the store, so a tap here and a tap on the tile behind show the same number in
  // the same frame, and the Stepper writes through the same actions as the tile's.
  const subscribe = useCallback(
    (cb: () => void) => store.subscribeKey(partKey, cb),
    [store, partKey],
  );
  const found = useSyncExternalStore(subscribe, () => store.getFound(partKey));
  const onMinus = useCallback(() => actions.step(partKey, -1), [actions, partKey]);
  const onPlus = useCallback(() => actions.step(partKey, 1), [actions, partKey]);
  const onFill = useCallback(() => actions.fill(partKey), [actions, partKey]);

  // Focus moves to the part name on open. On the web the Modal's content is hidden for its first
  // commit, so the focus is retried until it holds.
  const nameRef = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => focusNodeWhenReady(() => nameRef.current), []);

  const panelWidth = Math.min(width - 2 * space.screenX, sync.detailMaxWidth);
  const imageHeight = Math.max(
    sync.detailImageMinHeight,
    Math.min(sync.detailImageHeight, 0.3 * height),
  );

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {/* The scrim is the bg colour at 70%, a momentary overlay; it is not a control, so it stays
            out of the tab order and the accessibility tree (Close is the labelled way out). */}
      <Pressable
        testID="part-detail-scrim"
        accessible={false}
        focusable={false}
        importantForAccessibility="no"
        onPress={closePartDetail}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: color.bg,
          opacity: 0.7,
        }}
      />
      <View
        testID="part-detail"
        role="dialog"
        aria-modal
        aria-labelledby={TITLE_ID}
        style={{
          width: panelWidth,
          maxHeight: height * 0.8,
          backgroundColor: color.surface,
          borderRadius: radius.card,
          padding: space.xxl,
        }}
      >
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
          <View style={{ gap: space.l }}>
            <FailureBanner queue={queue} />

            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s }}>
              <AppText
                ref={nameRef}
                nativeID={TITLE_ID}
                tabIndex={-1}
                variant="section"
                role="heading"
                aria-level={2}
                numberOfLines={3}
                style={{ flex: 1 }}
              >
                {part.name}
              </AppText>
              <Pressable
                role="button"
                accessibilityRole="button"
                aria-label="Close part details"
                accessibilityLabel="Close part details"
                onPress={closePartDetail}
                style={{
                  width: size.touch,
                  height: size.touch,
                  marginTop: -space.s,
                  marginRight: -space.m,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="close" size={20} />
              </Pressable>
            </View>

            <View testID="part-detail-picture">
              <PartImage
                large
                height={imageHeight}
                partNum={part.partNum}
                colorHex={part.colorHex}
                imgUrl={part.imgUrl}
              />
            </View>

            {box ? (
              <View
                testID="part-detail-box"
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.l }}
              >
                <BoxSymbol box={box} size={boxes.detailSymbol} />
                <View style={{ flex: 1, minWidth: 0, gap: space.tight }}>
                  <AppText variant="meta" color="textMuted">
                    Box
                  </AppText>
                  <AppText variant="section">{BOX_NAMES[box]}</AppText>
                </View>
              </View>
            ) : null}

            <View style={{ gap: space.s }}>
              <DetailRow label="Part number">
                <AppText variant="body" color="textSoft" style={{ textAlign: 'right' }}>
                  {part.partNum}
                </AppText>
              </DetailRow>
              <DetailRow label="Colour">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                  <View
                    aria-hidden
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: radius.pill,
                      flexShrink: 0,
                      backgroundColor: swatchColor(part.colorHex),
                      borderWidth: 1,
                      borderColor: color.borderStrong,
                    }}
                  />
                  <AppText
                    variant="body"
                    color="textSoft"
                    style={{ flexShrink: 1, textAlign: 'right' }}
                  >
                    {part.colorName}
                  </AppText>
                </View>
              </DetailRow>
              {categoryName === null ? null : (
                <DetailRow label="Category">
                  <AppText variant="body" color="textSoft" style={{ textAlign: 'right' }}>
                    {categoryName}
                  </AppText>
                </DetailRow>
              )}
            </View>

            <Stepper
              found={found}
              required={part.required}
              partName={part.name}
              colorName={part.colorName}
              onMinus={onMinus}
              onPlus={onPlus}
              onFill={onFill}
            />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

// The part detail (D-19, UI-SPEC Y11): a large picture, the part's facts in text and the same Stepper
// as the tile, in a centred dialog (the ConfirmDialog technique). The open key lives in a module
// store, so opening or closing it re-renders no tile. It exists only while a part is open, so every
// opening starts focused on the name with no stale state. It never closes itself: a part that
// completes keeps the grid's pending-move rule behind it.
export function PartDetailModal(props: PartDetailModalProps) {
  const key = usePartDetailKey();
  const reducedMotion = useReducedMotion();
  return (
    <Modal
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      visible={key !== null}
      onRequestClose={closePartDetail}
    >
      {key === null ? null : <DetailBody {...props} partKey={key} />}
    </Modal>
  );
}
