import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppFooter } from '../components/layout/AppFooter';
import { AppHeader } from '../components/layout/AppHeader';
import { ComparePanel } from '../features/offline/ComparePanel';
import { LiveAnalysis } from '../features/offline/LiveAnalysis';
import { LogLibrary } from '../features/offline/LogLibrary';
import { OUTCOME_CAPABILITY } from '../features/offline/libraryModel';
import { SaveBar } from '../features/offline/SettingsPanel';
import { useSettingsDraft } from '../features/offline/settingsModel';
import { TrackersPanel } from '../features/offline/TrackersPanel';
import { PvpHistory } from '../features/pvp/PvpHistory';
import { usePvpHistory } from '../hooks/usePvpHistory';
import { runPvpAction } from '../services/pvp';
import type { PvpActionName } from '../types/pvp';
import { UpdateIndicator } from '../features/updates/UpdateIndicator';
import { UPDATES_SECTION_ID } from '../features/updates/UpdatesPanel';
import { SETUP_SECTION_ID } from '../features/setup/model';
import {
  categoryOfSection,
  SETTINGS_SECTION_IDS,
  useSettingsCategory,
} from '../features/settings/categories';
import { Notice } from '../components/ui/Feedback';
import { Section } from '../components/ui/Panel';
import { TabList, TabPanel, Tabs } from '../components/ui/Tabs';
import { RecordingToolbar } from '../features/recordings/RecordingToolbar';
import { DamageSummary } from '../features/replay/DamageSummary';
import { PositionReplay } from '../features/replay/PositionReplay';
import { ReplayControls } from '../features/replay/ReplayControls';
import { ReplayProgress } from '../features/replay/ReplayProgress';
import { AlertsPanel } from '../features/alerts/AlertsPanel';
import type { GuideFacts } from '../features/onboarding/GuideDialog';
import { useGuide } from '../hooks/useGuide';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { HomeTab } from './HomeTab';
import { SettingsTab } from './SettingsTab';
import { ExploreTab } from './ExploreTab';
import { PetsTab } from './PetsTab';
import { useAlerts } from '../hooks/useAlerts';
import { useActivityWindow } from '../hooks/useActivityWindow';
import { useAppBuildInfo } from '../hooks/useAppBuildInfo';
import { useFinderPreferences } from '../hooks/useFinderPreferences';
import { useBackups } from '../hooks/useBackups';
import { useDiagnosticsReport } from '../hooks/useDiagnosticsReport';
import { useCompanion } from '../hooks/useCompanion';
import { useLiveCapture } from '../hooks/useLiveCapture';
import { useLogLibrary } from '../hooks/useLogLibrary';
import { useNativeEvent } from '../hooks/useNativeEvent';
import { useOffline } from '../hooks/useOffline';
import { useOverlayControls } from '../hooks/useOverlay';
import { useOpenProfile } from '../hooks/useProfileWindow';
import { usePageVisible } from '../hooks/usePageVisible';
import { useSetup } from '../hooks/useSetup';
import { useUpdateAccess } from '../hooks/useUpdateAccess';
import { useUpdates } from '../hooks/useUpdates';
import { LiveMeter } from '../features/live/LiveMeter';
import { captureState } from '../lib/capture';
import { cn } from '../lib/cn';
import { copyText } from '../lib/clipboard';
import { DEFAULT_HOTKEYS } from '../lib/offlineNormalize';
import { dpsRequested, trackersShown } from '../lib/overlayState';
import { importCatalogue, readLog, readSummary } from '../services/offline';
import type { LogId } from '../types/offline';
import { onWorkspaceTab } from '../services/alerts';
import { useTranslation } from '../i18n/provider';
import { isFinderLayer, type FinderFocus, type FinderLayer } from '../features/finder/layers';

// The guide and its sample fight load only once the guide first opens.
const GuideHost = lazy(() => import('./GuideHost').then((m) => ({ default: m.GuideHost })));

/** Copies a native summary of a saved log, or of the live fight when `id` is null. */
const copySummary = (id: string | null) => async (multiline: boolean) =>
  copyText(await readSummary(id, multiline));

const WORKSPACE_TABS = [
  'home',
  'live',
  'logs',
  'compare',
  'pvp',
  'trackers',
  'alerts',
  'pets',
  'explore',
  'settings',
  'replay',
] as const;
type WorkspaceTab = (typeof WORKSPACE_TABS)[number];
const isWorkspaceTab = (value: string): value is WorkspaceTab =>
  (WORKSPACE_TABS as readonly string[]).includes(value);
/**
 * Explore was named Maps, and the finders that were tabs of their own (`cubes`,
 * `gathering`) are its layers now: their old names, in links and from other windows, open
 * Explore (with that layer shown).
 */
const finderOfTab = (value: string): FinderLayer | null => (isFinderLayer(value) ? value : null);
const EXPLORE_ALIASES: readonly string[] = ['maps', 'finder'];
const askedTab = () => new URLSearchParams(window.location.search).get('tab') ?? '';
/** `?tab=` opens the workspace on that tab (previews and links); Home otherwise. */
const initialTab = (): WorkspaceTab => {
  const asked = askedTab();
  if (isWorkspaceTab(asked)) return asked;
  return finderOfTab(asked) || EXPLORE_ALIASES.includes(asked) ? 'explore' : 'home';
};
/** `?tab=pvp&pvp=<id>` (previews and links) opens that saved PvP event. */
const initialPvpEvent = () => new URLSearchParams(window.location.search).get('pvp');
/** Another window asks for one saved PvP event as `pvp:<id>`. */
const PVP_ROUTE = 'pvp:';
const initialFocus = (): FinderFocus | null => {
  const layer = finderOfTab(askedTab());
  return layer ? { layer, request: 0 } : null;
};

export default function App() {
  const { t } = useTranslation('workspace');
  const companion = useCompanion();
  const buildInfo = useAppBuildInfo(companion.native);
  // Everything polled here only feeds the screen: a minimised workspace reads nothing, and
  // reads again at once when it shows. Native keeps capturing, alerting and updating.
  const visible = usePageVisible();
  const paused = !visible;
  const capture = useLiveCapture(companion.native, { paused });
  const dps = useOverlayControls({ onError: companion.setStatus, paused });
  const timers = useActivityWindow('timers', { intervalMs: 2000, paused });
  const exploreWindow = useActivityWindow('explore', { intervalMs: 2000, paused });
  // Held here, so the saved Explore choices outlive the tab and follow the in-game window.
  const explorePrefs = useFinderPreferences(companion.native);
  const shownFocus = useRef<number | null>(null);
  const activityToggle = (win: typeof timers) => ({
    requested: win.status.requested,
    visible: win.status.visible,
    known: win.known,
    busy: win.busy,
    onToggle: () => void win.toggle(),
  });
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [exploreFocus, setExploreFocus] = useState<FinderFocus | null>(initialFocus);
  /** A workspace tab by name, or Explore by an earlier name (with a finder's layer shown). */
  const navigate = (next: string) => {
    if (next.startsWith(PVP_ROUTE)) {
      setTab('pvp');
      pvpHistory.open(next.slice(PVP_ROUTE.length));
      return;
    }
    if (isWorkspaceTab(next)) return setTab(next);
    const layer = finderOfTab(next);
    if (!layer && !EXPLORE_ALIASES.includes(next)) return;
    if (layer) setExploreFocus((last) => ({ layer, request: (last?.request ?? 0) + 1 }));
    setTab('explore');
  };
  // A finder asked for by an earlier name is shown, once, as soon as the saved choices are
  // known; the tab mounting again later does not ask again.
  const focusLayer = exploreFocus?.layer;
  const focusRequest = exploreFocus?.request;
  const focusShown = focusLayer ? explorePrefs.prefs?.visibility[focusLayer] : undefined;
  const { update: updateExplore } = explorePrefs;
  useEffect(() => {
    if (!focusLayer || focusShown === undefined || shownFocus.current === focusRequest) return;
    shownFocus.current = focusRequest ?? null;
    if (!focusShown) updateExplore({ visibility: { [focusLayer]: true } });
  }, [focusLayer, focusRequest, focusShown, updateExplore]);
  // Only the Live tab draws the live report's events, buffs and HP; every other tab (and a
  // hidden window, which reads nothing) keeps to the compact summary.
  const offline = useOffline(companion.native, { paused, detail: tab === 'live' });
  const settings = offline.status?.settings ?? null;
  // Saved fights are read in the same target scope as the live report.
  const bossOnly = settings?.target_mode === 'boss';
  // Logs is unmounted on other tabs, so its report view starts afresh there anyway; a
  // minimised window keeps it drawn as it was.
  const library = useLogLibrary(companion.native, offline.status?.library_count ?? null, {
    shown: tab === 'logs',
    bossOnly,
  });
  const loadLog = useCallback((id: string) => readLog(id, bossOnly), [bossOnly]);
  // PvP history reads while its tab shows, and again when the session adds an event.
  const pvpStatus = offline.status?.pvp ?? null;
  const pvpHistory = usePvpHistory(companion.native, {
    shown: tab === 'pvp' && visible,
    revision: `${pvpStatus?.recent[0]?.id ?? ''}:${pvpStatus ? pvpStatus.kills + pvpStatus.deaths + pvpStatus.assists : ''}`,
  });
  const [pvpError, setPvpError] = useState('');
  const pvpAction = (action: PvpActionName) =>
    void runPvpAction(action).then(
      () => setPvpError(''),
      (cause: unknown) => setPvpError(String(cause)),
    );
  // A link or preview naming one saved event opens it once.
  const askedPvp = useRef(initialPvpEvent());
  const { open: openPvp } = pvpHistory;
  useEffect(() => {
    const id = askedPvp.current;
    if (!id) return;
    askedPvp.current = null;
    openPvp(id);
  }, [openPvp]);
  // Going back to the list keeps the fight open; held here so it outlives the Logs tab. An
  // opened fight takes a wider page than the workspace column, for its skills and buffs.
  const [browsingLogs, setBrowsingLogs] = useState(false);
  const readingLog = tab === 'logs' && library.activeId !== null && !browsingLogs;
  const draft = useSettingsDraft(settings, offline.configure);
  // The getting-started guide: opens by itself only on a first run, then from the header's
  // Guide button or Home. Its steps set the app up in place, through the same state.
  const guide = useGuide({ savedFights: offline.status?.library_count ?? null });
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [guideMounted, setGuideMounted] = useState(false);
  if (guide.open && !guideMounted) setGuideMounted(true);
  // Settings shows one category at a time; the last one chosen is remembered.
  const [settingsCategory, setSettingsCategory] = useSettingsCategory();
  const onSettingsPage = (category: string) => tab === 'settings' && settingsCategory === category;
  // Profile entry points name a character, so hidden names offer none; native opens the
  // in-game profile window on the character.
  const hideNames = settings?.hide_names ?? false;
  const profileWindow = useOpenProfile();
  const openProfile = hideNames ? undefined : profileWindow.open;
  const profileError = profileWindow.error;
  // Native delivers alert sounds and popups; this window only shows and edits them.
  // Home shows what is ringing, so it reads a little more often than the other tabs.
  const alerts = useAlerts(companion.native, {
    intervalMs: tab === 'alerts' || guide.open ? 1000 : tab === 'home' ? 2000 : 5000,
    paused,
  });
  // Native checks GitHub once at startup and owns every update step; this only reads its
  // status while the workspace is visible, for the header's update pill on every tab, and
  // more often on Settings' Updates, where the steps are taken.
  const updates = useUpdates(companion.native, {
    active: visible,
    idleMs: onSettingsPage('updates') ? 5000 : 30_000,
  });
  // What this PC has for live capture: probed when the workspace shows and on Check again,
  // never on a timer. Capture retries by itself; once it waits for the game or connects, the
  // driver evidently works, so a stale problem is probed again rather than left on screen.
  const setup = useSetup(companion.native, { active: visible });
  // How releases are read: the updater's own answer outranks the setup probe, which may have
  // run before the first update check found the releases public.
  const distribution = updates.status?.distribution ?? setup.status?.distribution;
  // GitHub access for private release updates: only a stable build known to read the private
  // repository has it, and only App updates on screen reads it. Development never probes.
  const privateUpdates = distribution === 'private' && updates.status?.channel === 'stable';
  const updateAccess = useUpdateAccess(companion.native, {
    active: visible && onSettingsPage('updates') && privateUpdates,
  });
  const captureNow = captureState(capture.live);
  const driverWorks = captureNow === 'capturing' || captureNow === 'waiting';
  const npcapReady = setup.status?.npcap.state === 'ready';
  const { recheck: recheckSetup } = setup;
  useEffect(() => {
    if (driverWorks && !npcapReady) void recheckSetup();
  }, [driverWorks, npcapReady, recheckSetup]);
  // Home names a known problem in place of capture's error. Each retry repeats the same error;
  // a different one means something changed since the probe, so it is probed again, not masked.
  const failure = captureNow === 'error' ? (capture.live?.message ?? '') : '';
  const lastFailure = useRef('');
  useEffect(() => {
    if (!failure) return;
    const changed = lastFailure.current !== '' && lastFailure.current !== failure;
    lastFailure.current = failure;
    if (changed && !npcapReady) void recheckSetup();
  }, [failure, npcapReady, recheckSetup]);
  // The header's update pill opens Settings at App updates, Home's setup band at Setup and
  // Settings search at any section, showing the category that holds it first; each click
  // asks again.
  const [section, setSection] = useState<{ id: string; asked: number } | null>(null);
  const openSection = useCallback(
    (id: string) => {
      setTab('settings');
      const category = categoryOfSection(id);
      if (category) setSettingsCategory(category);
      setSection((last) => ({ id, asked: (last?.asked ?? 0) + 1 }));
    },
    [setSettingsCategory],
  );
  const openUpdates = useCallback(() => openSection(UPDATES_SECTION_ID), [openSection]);
  useEffect(() => {
    if (!section) return;
    const target = document.getElementById(section.id);
    target?.scrollIntoView?.({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [section]);

  // Held here so an export keeps its result while another tab is shown.
  const diagnostics = useDiagnosticsReport();
  // Held here too, so a backup result or a checked restore file survives a tab change.
  const backups = useBackups(companion.native, { active: visible && onSettingsPage('data') });
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const { recording, snapshot } = companion;
  const disabled = !companion.native || companion.loading;
  const { open: openLog } = library;
  /** A fight from Home opens its report in Logs. */
  const onOpenLog = useCallback(
    (id: LogId) => {
      setTab('logs');
      setBrowsingLogs(false);
      void openLog(id);
    },
    [openLog],
  );
  const update = updates.status;

  const guideFacts: Omit<GuideFacts, 'pets'> = {
    native: companion.native,
    capture: captureNow,
    captureError: capture.error || (captureNow === 'error' ? (capture.live?.message ?? '') : ''),
    adapters: capture.live?.stats.adapters ?? null,
    setup,
    settings,
    savedFights: offline.status?.library_count ?? null,
    saveSettings: offline.patch,
    settingsError: offline.error,
    meter: {
      known: dps.known,
      busy: dps.busy,
      visible: dpsRequested(dps.overlay),
      suspended: dps.overlay.focus_suppressed ?? false,
      setVisible: (on) => (on ? dps.show() : dps.hide()),
    },
    alerts,
    explore: {
      prefs: explorePrefs,
      window: {
        requested: exploreWindow.status.requested,
        visible: exploreWindow.status.visible,
        known: exploreWindow.known,
        busy: exploreWindow.busy,
        error: exploreWindow.error,
        setRequested: (on) => (on ? exploreWindow.show() : exploreWindow.hide()),
      },
    },
    updates: {
      status: updates.status,
      error: updates.error,
      busy: updates.busy,
      check: updates.check,
    },
  };

  // Other windows (the top menu bell) can open a workspace section.
  useNativeEvent(onWorkspaceTab, navigate, { enabled: companion.native });

  const tabs = [
    { id: 'home' as const, label: t(($) => $.tabs.home) },
    { id: 'live' as const, label: t(($) => $.tabs.live) },
    {
      id: 'logs' as const,
      label: t(($) => $.tabs.logs),
      badge: library.fresh.length ? library.fresh.length : undefined,
    },
    { id: 'compare' as const, label: t(($) => $.tabs.compare) },
    {
      id: 'pvp' as const,
      label: t(($) => $.tabs.pvp),
      badge: pvpStatus?.active ? '•' : undefined,
    },
    { id: 'trackers' as const, label: t(($) => $.tabs.trackers) },
    {
      id: 'alerts' as const,
      label: t(($) => $.tabs.alerts),
      badge: alerts.dashboard?.active.length ? alerts.dashboard.active.length : undefined,
    },
    { id: 'pets' as const, label: t(($) => $.tabs.pets) },
    { id: 'explore' as const, label: t(($) => $.tabs.explore) },
    {
      id: 'settings' as const,
      label: t(($) => $.tabs.settings),
      badge: draft.dirty ? '•' : undefined,
    },
    { id: 'replay' as const, label: t(($) => $.tabs.replay) },
  ];

  return (
    <>
      <AppHeader
        native={companion.native}
        buildInfo={buildInfo}
        dps={{
          visible: dpsRequested(dps.overlay),
          known: dps.known,
          locked: dps.overlay.locked,
        }}
        onQuit={() => void dps.quit()}
        onGuide={() => guide.show()}
        {...(settings ? { hotkeys: settings.hotkeys } : {})}
        update={<UpdateIndicator status={updates.status} onOpen={openUpdates} />}
      />
      <Tabs value={tab} onValueChange={setTab}>
        <nav
          className="sticky top-header z-10 border-b border-line-soft bg-veil backdrop-blur-md"
          aria-label={t(($) => $.nav.label)}
        >
          <div className="mx-auto max-w-workspace px-4 max-[720px]:px-1">
            <TabList label={t(($) => $.nav.sections)} items={tabs} />
          </div>
        </nav>
        <main
          className={cn(
            'mx-auto px-7 pt-6 pb-2 max-[720px]:px-4',
            readingLog ? 'max-w-report' : 'max-w-workspace',
          )}
        >
          {dps.error && tab !== 'replay' && <Notice tone="error">{dps.error}</Notice>}
          {profileError && <Notice tone="error">{profileError}</Notice>}
          {(timers.error || exploreWindow.error) && (
            <Notice tone="error">{timers.error || exploreWindow.error}</Notice>
          )}
          <TabPanel value="home">
            <HomeTab
              native={companion.native}
              live={capture.live}
              captureError={capture.error}
              liveTarget={
                offline.status?.report?.targets.find((t) => t.boss) ??
                offline.status?.report?.targets[0] ??
                null
              }
              windows={{
                known: dps.known,
                busy: dps.busy,
                dps: dpsRequested(dps.overlay),
                suspended: dps.overlay.focus_suppressed ?? false,
                locked: dps.overlay.locked,
                trackers: trackersShown(dps.overlay),
                timers: activityToggle(timers),
                explore: activityToggle(exploreWindow),
                onToggleDps: () => void dps.toggle(),
                onLock: (locked) => void dps.lock(locked),
                onToggleTrackers: () => void dps.toggleTrackers(),
              }}
              hotkeys={settings?.hotkeys ?? DEFAULT_HOTKEYS}
              autoSave={settings?.auto_save ?? null}
              libraryCount={offline.status?.library_count ?? null}
              alerts={alerts}
              setup={setup}
              update={
                update && (update.phase === 'available' || update.phase === 'ready')
                  ? {
                      version: update.latest_version,
                      ready: update.phase === 'ready',
                    }
                  : null
              }
              onNavigate={(to) => (to === 'setup' ? openSection(SETUP_SECTION_ID) : setTab(to))}
              guide={{
                progress: guide.progress,
                onOpen: () => guide.show(),
                onQuiet: guide.quiet,
              }}
              onOpenLog={onOpenLog}
            />
          </TabPanel>
          <TabPanel value="live" keepMounted>
            <LiveMeter
              status={capture.live}
              native={companion.native}
              busy={capture.busy || companion.loading}
              error={capture.error}
              onReset={() => void capture.reset()}
              onReplay={(id) =>
                void companion.load(id === undefined ? { kind: 'live' } : { kind: 'live', id })
              }
              onConfigure={(autoEnd, partyOnly) => void capture.configure(autoEnd, partyOnly)}
              onComparison={() => void capture.saveComparison()}
              comparisonPath={capture.comparisonPath}
              onOpenProfile={openProfile}
              lastDeath={hideNames ? null : offline.status?.last_death}
              hideNames={hideNames}
            />
            <LiveAnalysis
              status={offline.status}
              error={offline.error}
              native={companion.native}
              active={tab === 'live'}
              onCopySummary={copySummary(null)}
              onOpenProfile={openProfile}
            />
          </TabPanel>
          <TabPanel value="logs">
            <LogLibrary
              library={library}
              settings={settings}
              native={companion.native}
              libraryCount={offline.status?.library_count ?? null}
              outcomeFilter={offline.status?.capabilities[OUTCOME_CAPABILITY] === true}
              browsing={browsingLogs}
              onBrowsingChange={setBrowsingLogs}
              onCopySummary={copySummary}
              onOpenProfile={openProfile}
              onCompare={(ids) => {
                setCompareIds(ids);
                setTab('compare');
              }}
            />
          </TabPanel>
          <TabPanel value="compare">
            <ComparePanel
              key={compareIds.join('|')}
              loadLog={loadLog}
              live={offline.status?.report ?? null}
              logs={library.logs}
              settings={settings}
              native={companion.native}
              initial={compareIds}
            />
          </TabPanel>
          <TabPanel value="pvp">
            {pvpError && <Notice tone="error">{pvpError}</Notice>}
            <PvpHistory
              native={companion.native}
              status={pvpStatus}
              enabled={settings ? settings.pvp_enabled : null}
              hideNames={hideNames}
              history={pvpHistory}
              onAction={pvpAction}
              onOpenSettings={() => openSection(SETTINGS_SECTION_IDS.pvp)}
              onOpenProfile={openProfile}
            />
          </TabPanel>
          <TabPanel value="trackers">
            <TrackersPanel
              status={offline.status}
              draft={draft}
              native={companion.native}
              onOpenAlerts={() => setTab('alerts')}
              surface={{
                known: dps.known,
                requested: trackersShown(dps.overlay),
                held: dps.overlay.focus_suppressed ?? false,
                editing: dps.overlay.trackers_editing ?? false,
                busy: dps.busy,
                onToggle: () => void dps.toggleTrackers(),
                onArrange: (editing) => void dps.arrangeTrackers(editing),
              }}
            />
          </TabPanel>
          <TabPanel value="alerts">
            <AlertsPanel
              alerts={alerts}
              active={tab === 'alerts'}
              development={companion.native && buildInfo?.channel === 'development'}
            />
          </TabPanel>
          <TabPanel value="pets" keepMounted>
            <PetsTab native={companion.native} active={tab === 'pets'} />
          </TabPanel>
          <TabPanel value="explore">
            <ExploreTab
              native={companion.native}
              prefs={explorePrefs}
              overlay={activityToggle(exploreWindow)}
              focus={exploreFocus}
            />
          </TabPanel>
          <TabPanel value="settings">
            <SettingsTab
              category={settingsCategory}
              onCategoryChange={setSettingsCategory}
              onOpenSection={openSection}
              native={companion.native}
              status={offline.status}
              saved={settings}
              draft={draft}
              busy={offline.busy}
              onAction={offline.action}
              onImportCatalogue={importCatalogue}
              onCopySummary={copySummary(null)}
              setup={setup}
              distribution={distribution}
              backups={backups}
              updates={updates}
              updateAccess={privateUpdates ? updateAccess : undefined}
              diagnostics={diagnostics}
              {...(companion.native ? { onPvpAction: pvpAction } : {})}
            />
          </TabPanel>
          <TabPanel value="replay" keepMounted>
            <Section
              title={t(($) => $.replay.title)}
              className="mb-16"
              actions={
                <RecordingToolbar
                  disabled={disabled}
                  canSave={recording !== null}
                  onDemo={() => void companion.load({ kind: 'demo' })}
                  onImport={(file) => void companion.importFile(file)}
                  onSave={() => void companion.save()}
                />
              }
            >
              <output
                className="mb-4 block min-h-5 text-left text-sm text-ink-2"
                aria-label={t(($) => $.replay.status)}
              >
                {companion.status}
              </output>
              <ReplayControls
                source={recording?.source ?? t(($) => $.replay.none)}
                durationMs={recording?.duration_ms ?? 0}
                atMs={companion.atMs}
                snapshotMs={snapshot.at_ms}
                disabled={disabled || !recording}
                playing={companion.playing}
                onToggle={companion.togglePlayback}
                onSeek={companion.scrub}
              />
              <div className="grid items-start gap-4 min-[860px]:grid-cols-2">
                <DamageSummary players={snapshot.players} />
                <PositionReplay recording={recording} positions={snapshot.positions} />
              </div>
              <ReplayProgress
                counters={snapshot.counters}
                pets={snapshot.pets}
                gaps={snapshot.gaps}
              />
            </Section>
          </TabPanel>
        </main>
      </Tabs>
      <SaveBar
        draft={draft}
        error={tab === 'settings' || tab === 'trackers' ? offline.error : ''}
      />
      <AppFooter />
      {guideMounted && guide.progress && (
        <Suspense fallback={null}>
          <GuideHost
            open={guide.open}
            chapter={guide.progress.chapter}
            seen={guide.progress.seen}
            decisions={guide.progress.decisions}
            facts={guideFacts}
            demo={guide.demo}
            reducedMotion={reducedMotion}
            pageVisible={visible}
            onChapter={guide.goTo}
            onDecide={guide.decide}
            onClose={guide.close}
            onFinish={guide.done}
          />
        </Suspense>
      )}
    </>
  );
}
