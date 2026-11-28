import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { runCases, subsetCases, type CaseResult, type SubsetTarget } from '../data/contract/cases';
import type { SpikeEngine } from '../data/engines/types';
import type { SetFile } from '../data/types';
import { fontFamily } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import { runBench, type SetResult, type VariantResult } from './bench';
import { copyText, getDeviceContext, requestPersist } from './browser';
import type { DeviceContext } from './deviceContext';
import { destroyAllSpikeData, SPIKE_VARIANTS, type SpikeVariant } from './engines';
import { fetchSetFileTimed } from './fetchTimed';
import type { Fingerprint } from './fingerprint';
import {
  DEFAULT_TAPS,
  DEFAULT_WARM,
  firstParam,
  MAX_TAPS,
  MAX_WARM,
  parseCount,
  parseSets,
} from './params';
import { toMarkdown } from './report';
import { BUDGETS, scoreVariant, type LaunchLoad } from './scorecard';
import {
  offlineCheck,
  readFingerprint,
  recordTaps,
  sinceLaunch,
  type OfflineResult,
} from './survival';

// The in-app storage benchmark (APP-03, APP-04, D-07, D-08): one page that measures every storage
// variant the same way on any device, checks their correctness, records the survival evidence and
// exports everything as Markdown. Measurement only: nothing here is kept by the real app.

const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';
const SEED = 20261128;
const CONFIRM_MS = 5000;

const ms = (value: number | undefined) => (value === undefined ? '-' : `${value.toFixed(1)} ms`);
const yesNo = (value: boolean | null) => (value === null ? 'unknown' : value ? 'yes' : 'no');
const mb = (bytes: number | null) =>
  bytes === null ? 'unknown' : `${(bytes / 1048576).toFixed(1)} MB`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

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

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const { color, radius, space } = useTheme();
  return (
    <View
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.card,
        padding: space.xxl,
        gap: space.s,
      }}
    >
      <AppText variant="section">{title}</AppText>
      {children}
    </View>
  );
}

function Metric({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.l }}>
      <AppText variant="bodySmall" color="textMuted">
        {label}
      </AppText>
      <AppText variant="bodySmall" testID={testID} style={{ flexShrink: 1, textAlign: 'right' }}>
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
  const consistent = set.burstConsistent === undefined ? '-' : set.burstConsistent ? 'yes' : 'NO';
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
      <Metric label="burst of 20 taps" value={ms(set.burstMs)} testID={id('burst')} />
      <Metric label="burst consistent" value={consistent} testID={id('consistent')} />
    </View>
  );
}

export default function SpikeScreen() {
  const { color, space, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sets?: string; taps?: string; warm?: string }>();
  const setNums = parseSets(firstParam(params.sets));
  const setKey = setNums.join(',');
  const taps = parseCount(firstParam(params.taps), DEFAULT_TAPS, MAX_TAPS);
  const warm = parseCount(firstParam(params.warm), DEFAULT_WARM, MAX_WARM);

  // One flag for every action: while anything runs, every action button is disabled.
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [status, setStatus] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  const [results, setResults] = useState<VariantResult[]>([]);
  const [times, setTimes] = useState<FetchTimes>({});
  const [finished, setFinished] = useState(false);
  const [contract, setContract] = useState<Record<string, CaseResult[]>>({});
  const contractCount = useRef(0);

  const [deviceLabel, setDeviceLabel] = useState('');
  const [context, setContext] = useState<DeviceContext | null>(null);
  const [launch, setLaunch] = useState<Record<string, LaunchLoad[]>>({});
  const [survival, setSurvival] = useState<Record<string, Fingerprint>>({});
  const [offline, setOffline] = useState<Record<string, OfflineResult>>({});
  const [persistResult, setPersistResult] = useState('');

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [markdown, setMarkdown] = useState('');

  const [confirmClear, setConfirmClear] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [clearedNote, setClearedNote] = useState('');

  const survivalVariants = SPIKE_VARIANTS.filter((v) => v.survival !== null);

  // Runs one action at a time; a second call while one is running does nothing.
  async function run(label: string, action: () => Promise<void>): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStatus(label);
    try {
      await action();
    } catch (e) {
      setErrors((previous) => [...previous, message(e)]);
    } finally {
      busyRef.current = false;
      setBusy(false);
      setStatus('');
    }
  }

  async function withSurvival<T>(
    variant: SpikeVariant,
    action: (engine: SpikeEngine) => Promise<T>,
  ): Promise<T> {
    const engine = variant.survival!();
    await engine.open();
    try {
      return await action(engine);
    } finally {
      await engine.close();
    }
  }

  async function refreshSurvival(nums: string[]): Promise<void> {
    const next: Record<string, Fingerprint> = {};
    for (const variant of survivalVariants) {
      next[variant.id] = await withSurvival(variant, (engine) => readFingerprint(engine, nums));
    }
    setSurvival(next);
  }

  // On mount: the device context, then the since-launch load of every stored spike set (open plus
  // the first loadParts, what a cold app start costs) and the survival fingerprints.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const nums = setKey.split(',');
    void getDeviceContext().then(setContext);
    void run('Measuring loads since launch', async () => {
      const loads: Record<string, LaunchLoad[]> = {};
      const fingerprints: Record<string, Fingerprint> = {};
      for (const variant of survivalVariants) {
        const engine = variant.survival!();
        try {
          loads[variant.id] = (await sinceLaunch(engine, nums)).loads;
          fingerprints[variant.id] = await readFingerprint(engine, nums);
        } finally {
          await engine.close();
        }
      }
      setLaunch(loads);
      setSurvival(fingerprints);
    });
    // Runs once; the page reads its URL parameters at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    },
    [],
  );

  const runBenchmark = () =>
    run('Fetching', async () => {
      setFinished(false);
      setResults([]);
      setErrors([]);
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
          setErrors((previous) => [...previous, `${variant.id}: ${message(e)}`]);
        }
        setResults([...collected]);
      }
      setFinished(true);
    });

  // The shared subset contract on every variant, in a real browser (SQLite cannot run in Jest).
  // Each case gets its own freshly created database, destroyed afterwards.
  const runContract = () =>
    run('Contract checks', async () => {
      setContract({});
      const collected: Record<string, CaseResult[]> = {};
      for (const variant of SPIKE_VARIANTS) {
        setStatus(`Contract checks: ${variant.id}`);
        let counter = 0;
        const make = async (): Promise<SubsetTarget> => {
          const engine = variant.contract(`rummage-spike-contract-${variant.id}-${counter++}`);
          contractCount.current = Math.max(contractCount.current, counter);
          await engine.open();
          return engine;
        };
        try {
          collected[variant.id] = await runCases(subsetCases, make, (target) =>
            (target as SpikeEngine).destroy(),
          );
        } catch (e) {
          collected[variant.id] = [{ name: 'contract run', ok: false, error: message(e) }];
        }
        setContract({ ...collected });
      }
    });

  // Adds any missing spike set (the first time this needs the network) and raises found on the
  // first 10 incomplete parts of each set, in both survival engines.
  const doRecordTaps = () =>
    run('Recording taps', async () => {
      const cache = new Map<string, SetFile>();
      const getFile = async (setNum: string): Promise<SetFile> => {
        const cached = cache.get(setNum);
        if (cached) return cached;
        const { file } = await fetchSetFileTimed(setNum);
        cache.set(setNum, file);
        return file;
      };
      for (const variant of survivalVariants) {
        setStatus(`Recording taps: ${variant.id}`);
        await withSurvival(variant, (engine) => recordTaps(engine, setNums, getFile));
      }
      await refreshSurvival(setNums);
    });

  // Writes and restores 20 taps per survival engine without any fetch.
  const doOfflineCheck = () =>
    run('Offline check', async () => {
      const next: Record<string, OfflineResult> = {};
      for (const variant of survivalVariants) {
        setStatus(`Offline check: ${variant.id}`);
        next[variant.id] = await withSurvival(variant, (engine) => offlineCheck(engine, setNums));
      }
      setOffline(next);
      await refreshSurvival(setNums);
    });

  const doPersist = () =>
    run('Requesting persistent storage', async () => {
      const granted = await requestPersist();
      setPersistResult(`persist() returned ${granted ? 'true' : 'false'}`);
      setContext(await getDeviceContext());
    });

  const scores = Object.fromEntries(
    results.map((r) => [r.variant, scoreVariant(r, launch[r.variant])]),
  );

  const doCopy = () =>
    run('Copying', async () => {
      const text = toMarkdown({
        context,
        deviceLabel,
        buildId: BUILD_ID,
        date: new Date().toISOString(),
        sets: setNums,
        times,
        results,
        scores,
        launch,
        survival,
        contract,
      });
      setMarkdown(text);
      setCopyState((await copyText(text)) ? 'copied' : 'failed');
    });

  // D-14: the first tap arms the button for 5 seconds, the second deletes every spike database.
  const doClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirmClear(false), CONFIRM_MS);
      return;
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirmClear(false);
    void run('Deleting all spike data', async () => {
      await destroyAllSpikeData(contractCount.current);
      setResults([]);
      setFinished(false);
      setContract({});
      setLaunch({});
      setOffline({});
      setClearedNote('All spike data deleted');
      await refreshSurvival(setNums);
    });
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={{
        paddingHorizontal: space.screenX,
        paddingTop: Math.max(space.screenTop, insets.top + space.l),
        paddingBottom: space.screenTop,
        alignItems: 'center',
      }}
    >
      <View style={{ width: '100%', maxWidth: 640, gap: space.xxl }}>
        <AppText variant="screenTitle">Storage spike</AppText>
        <AppText variant="meta" color="textMuted">
          Build {BUILD_ID} · sets {setNums.join(', ')} · {taps} taps · {warm} warm loads
        </AppText>
        <AppText variant="body" color="textSoft">
          This page measures storage on this device. Its data is for measurement only and never
          moves to the real app; do not keep real sorting progress here.
        </AppText>

        <Panel title="Device">
          <AppText variant="meta" color="textMuted">
            Device (model and OS)
          </AppText>
          <TextInput
            accessibilityLabel="Device (model and OS)"
            value={deviceLabel}
            onChangeText={setDeviceLabel}
            placeholder="iPhone 15, iOS 26.1"
            placeholderTextColor={color.textMuted}
            style={{
              minHeight: 44,
              borderRadius: radius.control,
              borderWidth: 1,
              borderColor: color.borderStrong,
              backgroundColor: color.bg,
              color: color.text,
              paddingHorizontal: space.l,
              fontSize: type.input.size,
              fontFamily: fontFamily(type.input.family, type.input.weight),
            }}
          />
          {context ? (
            <>
              <Metric label="User agent" value={context.userAgent} testID="ctx-user-agent" />
              <Metric label="Home-screen app (standalone)" value={yesNo(context.standalone)} />
              <Metric
                label="display-mode standalone"
                value={yesNo(context.displayModeStandalone)}
              />
              <Metric
                label="crossOriginIsolated"
                value={yesNo(context.crossOriginIsolated)}
                testID="ctx-isolated"
              />
              <Metric label="SharedArrayBuffer" value={yesNo(context.sharedArrayBuffer)} />
              <Metric label="Persistent storage" value={yesNo(context.persisted)} />
              <Metric
                label="Storage estimate"
                value={`${mb(context.usageBytes)} of ${mb(context.quotaBytes)}`}
              />
            </>
          ) : null}
          <ActionButton
            label="Request persistent storage"
            onPress={() => void doPersist()}
            disabled={busy}
          />
          {persistResult ? (
            <AppText variant="body" testID="persist-result">
              {persistResult}
            </AppText>
          ) : null}
        </Panel>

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
        {errors.map((e, i) => (
          <AppText key={`${i}-${e}`} variant="body" color="danger">
            Error: {e}
          </AppText>
        ))}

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

        {results.length > 0 ? (
          <Panel title="Scorecard">
            {SPIKE_VARIANTS.filter((v) => scores[v.id]).map((variant) => {
              const score = scores[variant.id];
              return (
                <View key={variant.id} style={{ gap: space.tight }}>
                  <AppText variant="cardTitle">{variant.label}</AppText>
                  <AppText
                    variant="body"
                    color={score.tap === 'PASS' ? 'success' : 'danger'}
                    testID={`scorecard-${variant.id}-tap`}
                  >
                    Tap under {BUDGETS.tapP95Ms} ms at p95: {score.tap}
                  </AppText>
                  <AppText
                    variant="body"
                    color={score.load === 'PASS' ? 'success' : 'danger'}
                    testID={`scorecard-${variant.id}-load`}
                  >
                    Load under {BUDGETS.loadMs} ms: {score.load}
                  </AppText>
                  {score.reasons.map((reason) => (
                    <AppText key={reason} variant="meta" color="textMuted">
                      {reason}
                    </AppText>
                  ))}
                </View>
              );
            })}
          </Panel>
        ) : null}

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

        <Panel title="Since launch">
          <AppText variant="meta" color="textMuted">
            Open plus the first load of each stored spike set, measured when this page opened.
          </AppText>
          {survivalVariants.map((variant) => {
            const loads = launch[variant.id] ?? [];
            if (loads.length === 0) {
              return <Metric key={variant.id} label={variant.id} value="no stored set yet" />;
            }
            return loads.map((l) => (
              <Metric
                key={`${variant.id}-${l.setNum}`}
                label={`${variant.id} ${l.setNum}`}
                value={ms(l.ms)}
                testID={`launch-${variant.id}-${l.setNum}`}
              />
            ));
          })}
        </Panel>

        <Panel title="Survival">
          <AppText variant="meta" color="textMuted">
            What the stored spike data holds. Record taps, close the app, reopen it and compare.
          </AppText>
          {survivalVariants.map((variant) => {
            const fp = survival[variant.id];
            return (
              <View key={variant.id} style={{ gap: space.tight }}>
                <AppText variant="cardTitle">{variant.label}</AppText>
                <Metric
                  label="sets stored"
                  value={fp ? String(fp.sets) : '-'}
                  testID={`survival-${variant.id}-sets`}
                />
                <Metric
                  label="total found"
                  value={fp ? String(fp.found) : '-'}
                  testID={`survival-${variant.id}-found`}
                />
                <Metric
                  label="checksum"
                  value={fp ? fp.checksum : '-'}
                  testID={`survival-${variant.id}-checksum`}
                />
                {offline[variant.id] ? (
                  <AppText
                    variant="body"
                    color={offline[variant.id].ok ? 'success' : 'danger'}
                    testID={`offline-${variant.id}`}
                  >
                    Offline check: {offline[variant.id].ok ? 'PASS' : 'FAIL'} (
                    {offline[variant.id].detail})
                  </AppText>
                ) : null}
              </View>
            );
          })}
          <ActionButton
            label="Record taps"
            onPress={() => void doRecordTaps()}
            disabled={busy}
            testID="record-taps"
          />
          <ActionButton
            label="Offline check"
            onPress={() => void doOfflineCheck()}
            disabled={busy}
            testID="offline-check"
          />
        </Panel>

        <ActionButton
          label="Copy as Markdown"
          onPress={() => void doCopy()}
          disabled={busy}
          testID="copy-markdown"
        />
        {copyState === 'copied' ? (
          <AppText variant="body" color="success" aria-live="polite">
            Copied
          </AppText>
        ) : null}
        {copyState === 'failed' ? (
          <View style={{ gap: space.s }}>
            <AppText variant="body" color="danger" aria-live="polite">
              Copy failed; select the text below
            </AppText>
            <AppText variant="meta" selectable testID="report-markdown">
              {markdown}
            </AppText>
          </View>
        ) : null}

        <ActionButton
          label={confirmClear ? 'Tap again to delete all spike data' : 'Clear all data'}
          onPress={doClear}
          disabled={busy}
          testID="clear-all"
        />
        {clearedNote ? (
          <AppText variant="body" color="textMuted" aria-live="polite">
            {clearedNote}
          </AppText>
        ) : null}

        <View style={{ gap: space.tight, paddingTop: space.xxl }}>
          <AppText variant="meta" color="textMuted">
            Data: Rebrickable
          </AppText>
          <AppText variant="meta" color="textMuted">
            Measurement only: data on this page is not kept and never moves to the real app.
          </AppText>
        </View>
      </View>
    </ScrollView>
  );
}
