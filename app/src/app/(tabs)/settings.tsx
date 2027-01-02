import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { setBoxSymbols, useBoxSymbols } from '../../boxes/boxSetting';
import { AppText } from '../../components/AppText';
import { fetchMeta } from '../../catalog/fetchMeta';
import { Icon } from '../../components/Icon';
import { SwitchRow } from '../../components/SwitchRow';
import { SyncCard } from '../../components/SyncCard';
import { useRepositories } from '../../data/RepositoriesProvider';
import { readInstallEnvironment } from '../../offline/installState';
import { readStorageProtection, readStorageUsage } from '../../offline/persistence';
import {
  formatStorageUsed,
  storageRowCopy,
  type StorageProtection,
} from '../../offline/storageStatus';
import { useScreenTopPadding } from '../../theme/screenTop';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';

// Inlined at export time. Shows which build is running, so a new deploy is visible on the
// device (CONTEXT D-07).
const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';

// The storage benchmark page exists only in spike builds and in development.
const SPIKE_ENABLED = process.env.EXPO_PUBLIC_SPIKE === '1' || __DEV__;

// The Storage row (OFFL-04, D-15): whether the browser granted protected storage. It only reads
// the answer (never prompts; the request is made at start-up) and re-reads on every focus, keeping
// the last answer while a new read runs, so "Checking…" shows only before the first answer.
function StorageRow() {
  const { space } = useTheme();
  const [protection, setProtection] = useState<StorageProtection | 'checking'>('checking');
  const [standalone] = useState(() => readInstallEnvironment().standalone);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readStorageProtection().then((answer) => {
        if (!cancelled) setProtection(answer);
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const copy = storageRowCopy(protection, standalone);
  return (
    <View
      accessible
      role="group"
      accessibilityLabel={`Storage, ${copy.value}, ${copy.sub}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: space.l,
        paddingVertical: space.xl,
        minHeight: 44,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: space.tight }}>
        <AppText variant="body">Storage</AppText>
        <AppText variant="meta" color="textMuted" numberOfLines={2}>
          {copy.sub}
        </AppText>
      </View>
      <AppText variant="tileTitle" color={copy.tone} numberOfLines={1} style={{ flexShrink: 0 }}>
        {copy.value}
      </AppText>
    </View>
  );
}

// One label-and-value row of the card (SETT-01, D-20): a single accessible group, the value is text.
function ValueRow({ label, value }: { label: string; value: string }) {
  const { space } = useTheme();
  return (
    <View
      accessible
      role="group"
      accessibilityLabel={`${label}, ${value}`}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: space.l,
        paddingVertical: space.xl,
        minHeight: 44,
      }}
    >
      <AppText variant="body">{label}</AppText>
      <AppText variant="body" color="textMuted" numberOfLines={1} style={{ flexShrink: 0 }}>
        {value}
      </AppText>
    </View>
  );
}

// The Storage used row: the browser's estimate of what the app stores. Re-reads on every focus and
// keeps the last value while the read runs.
function StorageUsedRow() {
  const [bytes, setBytes] = useState<number | null | 'checking'>('checking');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readStorageUsage().then((usage) => {
        if (!cancelled) setBytes(usage);
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  return (
    <ValueRow
      label="Storage used"
      value={bytes === 'checking' ? 'Checking…' : formatStorageUsed(bytes)}
    />
  );
}

// The Data version row: the served meta.json's dataVersion, else the newest version among the
// stored sets (so it still reads offline on a device that never cached meta.json), else Unknown.
function DataVersionRow() {
  const { sets } = useRepositories();
  const [version, setVersion] = useState<string>('Checking…');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const read = async (): Promise<string> => {
        const meta = await fetchMeta();
        if (meta) return meta.dataVersion;
        try {
          const stored = await sets.listSets();
          let newest: string | null = null;
          for (const set of stored) {
            if (newest === null || set.dataVersion > newest) newest = set.dataVersion;
          }
          return newest ?? 'Unknown';
        } catch {
          return 'Unknown';
        }
      };
      void read().then((answer) => {
        if (!cancelled) setVersion(answer);
      });
      return () => {
        cancelled = true;
      };
    }, [sets]),
  );

  return <ValueRow label="Data version" value={version} />;
}

export default function SettingsScreen() {
  const { color, space, radius, size } = useTheme();
  const boxSymbols = useBoxSymbols();
  const topPadding = useScreenTopPadding('tab');
  const rowStyle = {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xl,
  } as const;
  // A ScrollView: the Sync & backup card grows (plan 06-09), so the footnote must stay reachable
  // above the tab bar on a small screen.
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={{
        paddingHorizontal: space.screenX,
        paddingTop: topPadding,
        paddingBottom: 24,
      }}
    >
      {/* On an iPad the content is a centred column; the background still spans the screen. */}
      <View style={{ width: '100%', maxWidth: layout.contentMax, alignSelf: 'center' }}>
        <AppText variant="screenTitle">Settings</AppText>
        <View style={{ marginTop: space.section }}>
          <SyncCard />
        </View>
        <View
          testID="settings-card"
          style={{
            backgroundColor: color.surface,
            borderRadius: radius.card,
            paddingHorizontal: space.xxl,
            marginTop: space.xxl,
          }}
        >
          <SwitchRow
            label="Show box symbols"
            labelVariant="body"
            description="Shows which sorting box each part belongs in. Only on this device."
            value={boxSymbols}
            onChange={setBoxSymbols}
          />
          <View style={{ height: 1, backgroundColor: color.border }} />
          <View style={rowStyle}>
            <AppText variant="body">Build</AppText>
            <AppText variant="body" color="textMuted">
              {BUILD_ID}
            </AppText>
          </View>
          <View style={{ height: 1, backgroundColor: color.border }} />
          <StorageRow />
          <View style={{ height: 1, backgroundColor: color.border }} />
          <StorageUsedRow />
          <View style={{ height: 1, backgroundColor: color.border }} />
          <View style={rowStyle}>
            <AppText variant="body">Set data</AppText>
            <AppText variant="body" color="textMuted">
              Rebrickable
            </AppText>
          </View>
          <View style={{ height: 1, backgroundColor: color.border }} />
          <DataVersionRow />
          {SPIKE_ENABLED ? (
            <>
              <View style={{ height: 1, backgroundColor: color.border }} />
              {/* An installed home-screen app has no address bar, so the spike needs a way in. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Storage spike"
                onPress={() => router.push('/spike')}
                style={[rowStyle, { minHeight: size.touch, alignItems: 'center' }]}
              >
                <AppText variant="body">Storage spike</AppText>
                <Icon name="chevronRight" size={20} color="textMuted" />
              </Pressable>
            </>
          ) : null}
        </View>
        <AppText
          variant="caption"
          color="textMuted"
          style={{ marginTop: space.xl, lineHeight: 18 }}
        >
          Set and part data from Rebrickable. Rummage isn’t affiliated with or endorsed by any brick
          manufacturer.
        </AppText>
      </View>
    </ScrollView>
  );
}
