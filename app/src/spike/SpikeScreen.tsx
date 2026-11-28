import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { isValidSetNum } from '../catalog/setNum';
import { runCases, subsetCases, type CaseResult, type SubsetTarget } from '../data/contract/cases';
import type { SpikeEngine } from '../data/engines/types';
import type { SetFile } from '../data/types';
import { useTheme } from '../theme/ThemeProvider';
import { runBench, type SetResult, type VariantResult } from './bench';
import { SPIKE_VARIANTS } from './engines';
import { fetchSetFileTimed } from './fetchTimed';

// The in-app storage benchmark (APP-03, APP-04): one page that measures every storage variant the
// same way on any device. Measurement only, nothing here is kept by the real app.

const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';

const DEFAULT_SETS = ['31388-1', 'SYNTH1500-1'];
const DEFAULT_TAPS = 100;
const MAX_TAPS = 1000;
const DEFAULT_WARM = 10;
const MAX_WARM = 100;
const SEED = 20261128;

// T-02-08: the address bar is untrusted. Set numbers must pass isValidSetNum, taps and warm are
// capped, and anything unreadable falls back to the default.
function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseSets(raw: string | undefined): string[] {
  if (raw === undefined) return DEFAULT_SETS;
  const requested = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => isValidSetNum(s));
  const unique = [...new Set(requested)];
  return unique.length > 0 ? unique : DEFAULT_SETS;
}

export function parseCount(raw: string | undefined, fallback: number, max: number): number {
  if (raw === undefined || !/^\d{1,6}$/.test(raw)) return fallback;
  const n = Number(raw);
  return n >= 1 ? Math.min(n, max) : fallback;
}

const ms = (value: number | undefined) => (value === undefined ? '-' : `${value.toFixed(1)} ms`);

type FetchTimes = Record<string, { fetchMs: number; parseMs: number }>;

function ActionButton({
  label,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  testID?: string;
}) {
  const { color, radius, size, space } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={{
        minHeight: size.touch,
        justifyContent: 'center',
        paddingHorizontal: space.xxl,
        borderRadius: radius.button,
        backgroundColor: disabled ? color.surfaceRaised : color.accent,
      }}
    >
      <AppText variant="cardTitle" style={{ color: disabled ? color.disabled : color.onAccent }}>
        {label}
      </AppText>
    </Pressable>
  );
}

function Metric({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.l }}>
      <AppText variant="bodySmall" color="textMuted">
        {label}
      </AppText>
      <AppText variant="bodySmall" testID={testID}>
        {value}
      </AppText>
    </View>
  );
}

function ResultBlock({
  variantId,
  label,
  openMs,
  journalMode,
  set,
  times,
}: {
  variantId: string;
  label: string;
  openMs: number;
  journalMode: string | undefined;
  set: SetResult;
  times: { fetchMs: number; parseMs: number } | undefined;
}) {
  const { color, radius, space } = useTheme();
  const id = (metric: string) => `result-${variantId}-${set.setNum}-${metric}`;
  return (
    <View
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.card,
        padding: space.xxl,
        gap: space.tight,
      }}
    >
      <AppText variant="cardTitle">{label}</AppText>
      <AppText variant="meta" color="textMuted">
        {set.setNum} · {set.rows} rows
        {journalMode ? ` · journal mode applied: ${journalMode}` : ''}
      </AppText>
      {set.error ? (
        <AppText variant="body" color="danger" testID={id('error')}>
          Error: {set.error}
        </AppText>
      ) : null}
      <Metric label="open" value={ms(openMs)} testID={id('open')} />
      <Metric label="fetch" value={ms(times?.fetchMs)} testID={id('fetch')} />
      <Metric label="parse" value={ms(times?.parseMs)} testID={id('parse')} />
      <Metric label="write" value={ms(set.writeMs)} testID={id('write')} />
      <Metric label="load cold" value={ms(set.loadColdMs)} testID={id('loadCold')} />
      <Metric
        label="load warm median"
        value={ms(set.loadWarm?.median)}
        testID={id('loadWarmMedian')}
      />
      <Metric label="load warm p95" value={ms(set.loadWarm?.p95)} testID={id('loadWarmP95')} />
      <Metric label="tap median" value={ms(set.tap?.median)} testID={id('tapMedian')} />
      <Metric label="tap p95" value={ms(set.tap?.p95)} testID={id('tapP95')} />
      <Metric label="tap max" value={ms(set.tap?.max)} testID={id('tapMax')} />
    </View>
  );
}

export default function SpikeScreen() {
  const { color, space } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sets?: string; taps?: string; warm?: string }>();
  const setNums = parseSets(firstParam(params.sets));
  const taps = parseCount(firstParam(params.taps), DEFAULT_TAPS, MAX_TAPS);
  const warm = parseCount(firstParam(params.warm), DEFAULT_WARM, MAX_WARM);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [results, setResults] = useState<VariantResult[]>([]);
  const [times, setTimes] = useState<FetchTimes>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const [contract, setContract] = useState<Record<string, CaseResult[]>>({});

  const runBenchmark = async () => {
    setBusy(true);
    setFinished(false);
    setResults([]);
    setErrors([]);
    try {
      const files: SetFile[] = [];
      const fetched: FetchTimes = {};
      for (const setNum of setNums) {
        setStatus(`Fetching ${setNum}`);
        const { file, fetchMs, parseMs } = await fetchSetFileTimed(setNum);
        files.push(file);
        fetched[setNum] = { fetchMs, parseMs };
      }
      setTimes(fetched);

      const collected: VariantResult[] = [];
      const failures: string[] = [];
      for (const variant of SPIKE_VARIANTS) {
        try {
          collected.push(
            await runBench({
              variant: variant.id,
              makeEngine: variant.bench,
              files,
              taps,
              warm,
              seed: SEED,
              onStatus: setStatus,
            }),
          );
        } catch (e) {
          failures.push(`${variant.id}: ${e instanceof Error ? e.message : String(e)}`);
        }
        setResults([...collected]);
      }
      setErrors(failures);
      setFinished(true);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setStatus('');
      setBusy(false);
    }
  };

  // The shared subset contract on every variant, in a real browser (SQLite cannot run in Jest).
  // Each case gets its own freshly created database, destroyed afterwards.
  const runContract = async () => {
    setBusy(true);
    setContract({});
    try {
      const collected: Record<string, CaseResult[]> = {};
      for (const variant of SPIKE_VARIANTS) {
        setStatus(`Contract checks: ${variant.id}`);
        let counter = 0;
        const make = async (): Promise<SubsetTarget & SpikeEngine> => {
          const engine = variant.contract(`rummage-spike-contract-${variant.id}-${counter++}`);
          await engine.open();
          return engine;
        };
        try {
          collected[variant.id] = await runCases(subsetCases, make, (t) =>
            (t as SpikeEngine).destroy(),
          );
        } catch (e) {
          collected[variant.id] = [
            { name: 'contract run', ok: false, error: e instanceof Error ? e.message : String(e) },
          ];
        }
        setContract({ ...collected });
      }
    } finally {
      setStatus('');
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={{
        paddingHorizontal: space.screenX,
        paddingTop: Math.max(space.screenTop, insets.top + space.l),
        paddingBottom: space.screenTop,
        gap: space.xxl,
      }}
    >
      <AppText variant="screenTitle">Storage spike</AppText>
      <AppText variant="meta" color="textMuted">
        Build {BUILD_ID} · sets {setNums.join(', ')} · {taps} taps · {warm} warm loads
      </AppText>

      <ActionButton
        label="Run benchmark"
        onPress={() => void runBenchmark()}
        disabled={busy}
        testID="run-benchmark"
      />
      {status ? (
        <AppText variant="body" color="textMuted" aria-live="polite">
          {status}
        </AppText>
      ) : null}
      {finished ? (
        <AppText variant="body" color="success" aria-live="polite">
          Benchmark finished
        </AppText>
      ) : null}
      {errors.map((e) => (
        <AppText key={e} variant="body" color="danger">
          Error: {e}
        </AppText>
      ))}

      <ActionButton
        label="Run contract checks"
        onPress={() => void runContract()}
        disabled={busy}
        testID="run-contract"
      />
      {SPIKE_VARIANTS.filter((v) => contract[v.id]).map((variant) => {
        const cases = contract[variant.id];
        const passed = cases.filter((c) => c.ok).length;
        return (
          <View key={variant.id} style={{ gap: space.tight }}>
            <AppText variant="body" testID={`contract-${variant.id}`}>
              {variant.id}: {passed}/{cases.length} passed
            </AppText>
            {cases
              .filter((c) => !c.ok)
              .map((c) => (
                <AppText key={c.name} variant="meta" color="danger">
                  FAIL {c.name}: {c.error}
                </AppText>
              ))}
          </View>
        );
      })}

      {setNums.map((setNum) =>
        results.some((r) => r.sets.some((s) => s.setNum === setNum)) ? (
          <View key={setNum} style={{ gap: space.l }}>
            <AppText variant="section">{setNum}</AppText>
            {SPIKE_VARIANTS.map((variant) => {
              const result = results.find((r) => r.variant === variant.id);
              const set = result?.sets.find((s) => s.setNum === setNum);
              if (!result || !set) return null;
              return (
                <ResultBlock
                  key={variant.id}
                  variantId={variant.id}
                  label={variant.label}
                  openMs={result.openMs}
                  journalMode={result.journalMode}
                  set={set}
                  times={times[setNum]}
                />
              );
            })}
          </View>
        ) : null,
      )}
    </ScrollView>
  );
}
