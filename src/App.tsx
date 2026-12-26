import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { BuilderTrustTelemetry } from './data/founderOnboardingData';
import {
  BUILDERS,
  PROJECTS,
  type BuilderProfile,
  type ViewId,
  type YardProject,
} from './data/shipyardsData';
import {
  INITIAL_YARDS,
  PEOPLE_DIRECTORY,
  type YardWorkspace as YardWorkspaceModel,
} from './data/yardPipelineData';
import {
  createDemoSession,
  resolvePostLoginView,
  type PlatformSession,
} from './utils/authLogic';
import type { FounderSandboxDeal } from './utils/founderOnboardingLogic';
import type {
  CommandActionEntry,
  FounderBriefInput,
} from './utils/shipyardsLogic';
import { formatHashRoute, parseHashRoute } from './utils/shipyardsLogic';
import {
  inviteCollaboratorToYard,
  promoteSandboxDealToYard,
  resolvePersonForBuilder,
  syncYardTelemetryWithCustomMap,
  type YardRole,
} from './utils/yardPipelineLogic';
import { Navbar } from './components/Navbar';
import { OverviewPage } from './components/OverviewPage';
import { LoginPage } from './components/LoginPage';
import { YardPage, type YardPageMode } from './components/YardPage';
import type { YardExternalCommand } from './components/YardWorkspace';
import { BuildersPage } from './components/BuildersPage';
import { HowItWorksPage } from './components/HowItWorksPage';
import { ForFoundersPage } from './components/ForFoundersPage';
import { Footer } from './components/Footer';
import { CommandPalette } from './components/CommandPalette';
import {
  InspectionModal,
  type InspectionTarget,
} from './components/InspectionModal';

const SESSION_STORAGE_KEY = 'shipyards_platform_session_v1';
const YARDS_STORAGE_KEY = 'shipyards_workspace_yards_v3';
const SHOWCASE_STORAGE_KEY = 'shipyards_graduated_showcase_v1';
const CLAIMED_BUILDERS_STORAGE_KEY = 'shipyards_claimed_builders_v1';

const GATED_VIEWS = new Set<ViewId>(['yard', 'builders', 'how', 'hire']);

interface PendingAuthTarget {
  view: ViewId;
  yardMode?: YardPageMode;
  yardId?: string;
  brief?: { what: string; domain: string; done: string };
  inspectBuilder?: BuilderProfile;
  inspectProject?: YardProject;
}

function loadInitialSession(): PlatformSession | null {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const demo = createDemoSession('founder');
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(demo));
      return demo;
    }
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlatformSession;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.persona === 'string') {
      return parsed;
    }
  } catch {
    // Ignore storage issues
  }
  return null;
}

function loadPersistedYards(): YardWorkspaceModel[] {
  try {
    const raw = window.localStorage.getItem(YARDS_STORAGE_KEY);
    if (!raw) return INITIAL_YARDS;
    const parsed = JSON.parse(raw) as YardWorkspaceModel[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage issues
  }
  return INITIAL_YARDS;
}

function loadGraduatedShowcase(): YardProject[] {
  try {
    const raw = window.localStorage.getItem(SHOWCASE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as YardProject[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Ignore
  }
  return [];
}

function loadClaimedBerths(): {
  builders: BuilderProfile[];
  telemetry: Record<string, BuilderTrustTelemetry>;
} {
  try {
    const raw = window.localStorage.getItem(CLAIMED_BUILDERS_STORAGE_KEY);
    if (!raw) return { builders: [], telemetry: {} };
    const parsed = JSON.parse(raw) as {
      builders?: BuilderProfile[];
      telemetry?: Record<string, BuilderTrustTelemetry>;
    };
    return {
      builders: Array.isArray(parsed.builders) ? parsed.builders : [],
      telemetry:
        parsed.telemetry && typeof parsed.telemetry === 'object'
          ? parsed.telemetry
          : {},
    };
  } catch {
    return { builders: [], telemetry: {} };
  }
}

export default function App() {
  const [session, setSession] = useState<PlatformSession | null>(() =>
    loadInitialSession()
  );
  const [pendingAuthTarget, setPendingAuthTarget] =
    useState<PendingAuthTarget | null>(() => {
      const parsed = parseHashRoute(window.location.hash);
      const initialSession = loadInitialSession();
      if (!initialSession && GATED_VIEWS.has(parsed.view)) {
        return {
          view: parsed.view,
          yardMode: parsed.yardMode,
          yardId: parsed.yardId,
        };
      }
      return null;
    });

  const [activeView, setActiveView] = useState<ViewId>(() => {
    const parsed = parseHashRoute(window.location.hash);
    const hasSession = loadInitialSession() !== null;
    if (!hasSession && GATED_VIEWS.has(parsed.view)) {
      return 'login';
    }
    if (hasSession && parsed.view === 'login') {
      return 'yard';
    }
    return parsed.view;
  });

  const [activeLandingSection, setActiveLandingSection] = useState<ViewId>('home');
  const [inspectionTarget, setInspectionTarget] =
    useState<InspectionTarget | null>(null);
  const [prefilledBrief, setPrefilledBrief] =
    useState<FounderBriefInput | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [yardExternalCommand, setYardExternalCommand] =
    useState<YardExternalCommand>(null);

  const [yards, setYards] = useState<YardWorkspaceModel[]>(() =>
    loadPersistedYards()
  );
  const [activeYardId, setActiveYardId] = useState<string>(() => {
    const parsed = parseHashRoute(window.location.hash);
    const loadedYards = loadPersistedYards();
    if (parsed.yardId && loadedYards.some((y) => y.id === parsed.yardId)) {
      return parsed.yardId;
    }
    return loadedYards[0]?.id ?? INITIAL_YARDS[0].id;
  });
  const [graduatedProjects, setGraduatedProjects] = useState<YardProject[]>(
    () => loadGraduatedShowcase()
  );
  const [yardPageMode, setYardPageMode] = useState<YardPageMode>(() => {
    const parsed = parseHashRoute(window.location.hash);
    return parsed.yardMode === 'showcase' ? 'showcase' : 'workspace';
  });
  const [claimedState, setClaimedState] = useState<{
    builders: BuilderProfile[];
    telemetry: Record<string, BuilderTrustTelemetry>;
  }>(() => loadClaimedBerths());

  const allBuilders = useMemo(
    () => [...claimedState.builders, ...BUILDERS],
    [claimedState.builders]
  );

  const allProjects = useMemo(
    () => [...graduatedProjects, ...PROJECTS],
    [graduatedProjects]
  );

  const syncedTelemetry = useMemo(
    () =>
      syncYardTelemetryWithCustomMap(yards, claimedState.telemetry, allBuilders),
    [yards, claimedState.telemetry, allBuilders]
  );

  const syncUrlHash = useCallback((nextHash: string) => {
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, []);

  useEffect(() => {
    try {
      if (session) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [session]);

  useEffect(() => {
    try {
      window.localStorage.setItem(YARDS_STORAGE_KEY, JSON.stringify(yards));
    } catch {
      // Ignore quota errors
    }
  }, [yards]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SHOWCASE_STORAGE_KEY,
        JSON.stringify(graduatedProjects)
      );
    } catch {
      // Ignore quota errors
    }
  }, [graduatedProjects]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CLAIMED_BUILDERS_STORAGE_KEY,
        JSON.stringify(claimedState)
      );
    } catch {
      // Ignore quota errors
    }
  }, [claimedState]);

  const latestRouteDataRef = useRef({
    allBuilders,
    allProjects,
    yards,
    session,
  });
  latestRouteDataRef.current = { allBuilders, allProjects, yards, session };

  useEffect(() => {
    function applyHashRoute(hashStr: string) {
      const parsed = parseHashRoute(hashStr);
      const {
        allBuilders: currentBuilders,
        allProjects: currentProjects,
        yards: currentYards,
        session: currentSession,
      } = latestRouteDataRef.current;

      if (!currentSession && GATED_VIEWS.has(parsed.view)) {
        setPendingAuthTarget({
          view: parsed.view,
          yardMode: parsed.yardMode,
          yardId: parsed.yardId,
        });
        setActiveView('login');
        return;
      }

      if (currentSession && parsed.view === 'login') {
        setActiveView('yard');
        return;
      }

      setActiveView(parsed.view);
      if (parsed.yardMode) {
        setYardPageMode(parsed.yardMode);
      }
      if (parsed.yardId && currentYards.some((y) => y.id === parsed.yardId)) {
        setActiveYardId(parsed.yardId);
      }
      if (currentSession && parsed.berthNo) {
        const matchedBuilder = currentBuilders.find(
          (b) => b.berth.toLowerCase() === parsed.berthNo?.toLowerCase()
        );
        if (matchedBuilder) {
          setInspectionTarget({ type: 'builder', data: matchedBuilder });
          return;
        }
      }
      if (currentSession && parsed.projectId) {
        const matchedProject = currentProjects.find(
          (p) => p.id.toLowerCase() === parsed.projectId?.toLowerCase()
        );
        if (matchedProject) {
          setInspectionTarget({ type: 'project', data: matchedProject });
          return;
        }
      }
      setInspectionTarget(null);
    }

    applyHashRoute(window.location.hash);

    function handleHashChange() {
      applyHashRoute(window.location.hash);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (!session) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [session]);

  useEffect(() => {
    if (activeView !== 'home') return;
    const sectionOrder: Array<{ id: string; key: ViewId }> = [
      { id: 'section-overview', key: 'home' },
      { id: 'section-yard', key: 'yard' },
      { id: 'section-builders', key: 'builders' },
      { id: 'section-how', key: 'how' },
      { id: 'section-hire', key: 'hire' },
    ];

    function updateActiveSectionOnScroll() {
      const threshold = 180;
      let currentKey: ViewId = 'home';
      for (const item of sectionOrder) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= threshold) {
          currentKey = item.key;
        }
      }
      setActiveLandingSection(currentKey);
    }

    updateActiveSectionOnScroll();
    window.addEventListener('scroll', updateActiveSectionOnScroll, {
      passive: true,
    });
    return () =>
      window.removeEventListener('scroll', updateActiveSectionOnScroll);
  }, [activeView]);

  function openLoginPage(pending?: PendingAuthTarget) {
    setInspectionTarget(null);
    setCommandOpen(false);
    if (pending) {
      setPendingAuthTarget(pending);
    }
    setActiveView('login');
    syncUrlHash(formatHashRoute({ view: 'login' }));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function navigateTo(
    view: ViewId,
    options?: { yardMode?: YardPageMode; yardId?: string }
  ) {
    setInspectionTarget(null);
    setYardExternalCommand(null);

    if (!session && GATED_VIEWS.has(view)) {
      openLoginPage({
        view,
        yardMode: options?.yardMode,
        yardId: options?.yardId,
      });
      return;
    }

    if (view === 'login' && session) {
      view = 'yard';
    }

    setActiveView(view);
    const nextMode =
      options?.yardMode ?? (view === 'yard' ? yardPageMode : undefined);
    const nextYardId = options?.yardId ?? activeYardId;
    if (options?.yardMode) {
      setYardPageMode(options.yardMode);
    }
    if (options?.yardId) {
      setActiveYardId(options.yardId);
    }
    syncUrlHash(
      formatHashRoute({
        view,
        yardMode: view === 'yard' ? nextMode : undefined,
        yardId:
          view === 'yard' && nextMode !== 'showcase' ? nextYardId : undefined,
      })
    );
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleScrollToLandingSection(sectionId: string, navKey: ViewId = 'home') {
    setInspectionTarget(null);
    setActiveLandingSection(navKey);

    if (activeView !== 'home') {
      setActiveView('home');
      syncUrlHash(formatHashRoute({ view: 'home' }));
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const el = document.getElementById(sectionId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }, 40);
      });
      return;
    }

    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleAuthenticated(nextSession: PlatformSession) {
    setSession(nextSession);

    const target = pendingAuthTarget;
    const resolvedView = resolvePostLoginView(target?.view, nextSession.persona);

    if (target?.brief) {
      setPrefilledBrief({
        what: target.brief.what,
        domain: target.brief.domain,
        budget: 'Hourly — around $25–40 / hr',
        done: target.brief.done,
      });
    }

    const nextMode = target?.yardMode ?? 'workspace';
    const nextYardId = target?.yardId ?? activeYardId;

    setPendingAuthTarget(null);
    setActiveView(resolvedView);
    if (resolvedView === 'yard') {
      setYardPageMode(nextMode);
      setActiveYardId(nextYardId);
    }

    syncUrlHash(
      formatHashRoute({
        view: resolvedView,
        yardMode: resolvedView === 'yard' ? nextMode : undefined,
        yardId:
          resolvedView === 'yard' && nextMode !== 'showcase'
            ? nextYardId
            : undefined,
      })
    );

    if (target?.inspectBuilder) {
      setInspectionTarget({ type: 'builder', data: target.inspectBuilder });
    } else if (target?.inspectProject) {
      setInspectionTarget({ type: 'project', data: target.inspectProject });
    } else {
      setInspectionTarget(null);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleSignOut() {
    setSession(null);
    setPendingAuthTarget(null);
    setInspectionTarget(null);
    setCommandOpen(false);
    setActiveLandingSection('home');
    setActiveView('home');
    syncUrlHash(formatHashRoute({ view: 'home' }));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleSelectYardId(yardId: string) {
    setActiveYardId(yardId);
    if (activeView === 'yard' && yardPageMode === 'workspace') {
      syncUrlHash(
        formatHashRoute({ view: 'yard', yardMode: 'workspace', yardId })
      );
    }
  }

  function handleYardModeChange(nextMode: YardPageMode) {
    setYardPageMode(nextMode);
    if (activeView === 'yard') {
      syncUrlHash(
        formatHashRoute({
          view: 'yard',
          yardMode: nextMode,
          yardId: nextMode === 'workspace' ? activeYardId : undefined,
        })
      );
    }
  }

  function handleInspectProject(project: YardProject) {
    if (!session) {
      openLoginPage({ view: 'yard', yardMode: 'showcase', inspectProject: project });
      return;
    }
    setInspectionTarget({ type: 'project', data: project });
    syncUrlHash(
      formatHashRoute({ view: 'yard', projectId: project.id })
    );
  }

  function handleInspectBuilder(builder: BuilderProfile) {
    if (!session) {
      openLoginPage({ view: 'builders', inspectBuilder: builder });
      return;
    }
    setInspectionTarget({ type: 'builder', data: builder });
    syncUrlHash(
      formatHashRoute({ view: 'builders', berthNo: builder.berth })
    );
  }

  function handleCloseInspection() {
    setInspectionTarget(null);
    syncUrlHash(
      formatHashRoute({
        view: activeView,
        yardMode: activeView === 'yard' ? yardPageMode : undefined,
        yardId:
          activeView === 'yard' && yardPageMode === 'workspace'
            ? activeYardId
            : undefined,
      })
    );
  }

  function handleDraftBriefFromModal(prefill: {
    what: string;
    domain: string;
    done: string;
  }) {
    if (!session) {
      openLoginPage({ view: 'hire', brief: prefill });
      return;
    }
    setPrefilledBrief({
      what: prefill.what,
      domain: prefill.domain,
      budget: 'Hourly — around $25–40 / hr',
      done: prefill.done,
    });
    navigateTo('hire');
  }

  function handleSyncSandboxDealToYard(deal: FounderSandboxDeal) {
    const targetYardId =
      yards.find((y) => y.sourceDealId === deal.id)?.id ?? `yard-${deal.id}`;
    setYards((prev) => promoteSandboxDealToYard(prev, deal).yards);
    setActiveYardId(targetYardId);
  }

  function handlePromoteSandboxToYard(deal: FounderSandboxDeal) {
    const targetYardId =
      yards.find((y) => y.sourceDealId === deal.id)?.id ?? `yard-${deal.id}`;
    setYards((prev) => promoteSandboxDealToYard(prev, deal).yards);
    navigateTo('yard', { yardMode: 'workspace', yardId: targetYardId });
  }

  function handleNavigateShowcase() {
    navigateTo('yard', { yardMode: 'showcase' });
  }

  function handleSelectWorkspaceFromCommand(workspace: YardWorkspaceModel) {
    navigateTo('yard', { yardMode: 'workspace', yardId: workspace.id });
  }

  function handleGraduateProject(project: YardProject) {
    setGraduatedProjects((prev) => [
      project,
      ...prev.filter((p) => p.id !== project.id),
    ]);
  }

  function handleClaimBerth(
    builder: BuilderProfile,
    telemetry: BuilderTrustTelemetry
  ) {
    setClaimedState((prev) => ({
      builders: [builder, ...prev.builders.filter((b) => b.id !== builder.id)],
      telemetry: {
        ...prev.telemetry,
        [builder.id]: telemetry,
      },
    }));
  }

  function handleResetClaimedBerths() {
    setClaimedState({ builders: [], telemetry: {} });
    try {
      window.localStorage.removeItem(CLAIMED_BUILDERS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  function handleResetWorkspaceDemo() {
    setYards(INITIAL_YARDS);
    setActiveYardId(INITIAL_YARDS[0].id);
    setGraduatedProjects([]);
    try {
      window.localStorage.removeItem(YARDS_STORAGE_KEY);
      window.localStorage.removeItem(SHOWCASE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  const currentYard = useMemo(
    () => yards.find((y) => y.id === activeYardId) ?? yards[0] ?? INITIAL_YARDS[0],
    [yards, activeYardId]
  );

  const currentYardMemberIds = useMemo(
    () => currentYard.members.map((m) => m.personId),
    [currentYard]
  );

  function handleAddBuilderToYard(builder: BuilderProfile, role: YardRole) {
    const person = resolvePersonForBuilder(builder, PEOPLE_DIRECTORY);
    const actorName = session?.name ?? 'Alex Rivera';
    setYards((prev) =>
      prev.map((y) =>
        y.id === currentYard.id
          ? inviteCollaboratorToYard(y, person, role, actorName)
          : y
      )
    );
  }

  function dispatchYardCommand(
    type: NonNullable<YardExternalCommand>['type']
  ) {
    navigateTo('yard', { yardMode: 'workspace', yardId: currentYard.id });
    setYardExternalCommand({ id: Date.now(), type });
  }

  const commandActions = useMemo<CommandActionEntry[]>(
    () => [
      {
        kind: 'action',
        id: 'action-new-deliverable',
        actionId: 'new-deliverable',
        title: 'Create New Task',
        subtitle: `Add a task inside ${currentYard.name}`,
        meta: 'Tasks',
        keywords: `create scope task feature deliverable ${currentYard.name.toLowerCase()}`,
      },
      {
        kind: 'action',
        id: 'action-open-work-graph',
        actionId: 'tab-work-graph',
        title: 'Open Flowchart View',
        subtitle: `Inspect role snippets, full flowchart, and add branches in ${currentYard.name}`,
        meta: 'Flowchart',
        keywords: `workflow flowchart graph role branch snippet growth remaining ${currentYard.name.toLowerCase()}`,
      },
      {
        kind: 'action',
        id: 'action-open-ai-studio',
        actionId: 'tab-ai-studio',
        title: 'Open AI Studio',
        subtitle: `Run Gemini & embedding models inside ${currentYard.name}`,
        meta: 'AI Models',
        keywords: `ai model gemini studio founder builder compare semantic ${currentYard.name.toLowerCase()}`,
      },
      {
        kind: 'action',
        id: 'action-new-yard',
        actionId: 'new-yard',
        title: 'Create New Project',
        subtitle: 'Start a new project repository and workspace',
        meta: 'Projects',
        keywords: 'create workspace repo new yard project',
      },
      {
        kind: 'action',
        id: 'action-tab-milestones',
        actionId: 'tab-milestones',
        title: 'View Milestones & Escrow',
        subtitle: `Check milestones and payments in ${currentYard.name}`,
        meta: 'Milestones',
        keywords: 'escrow milestone custody tranche release',
      },
      {
        kind: 'action',
        id: 'action-tab-team',
        actionId: 'tab-team',
        title: 'Manage Team & Roles',
        subtitle: `Switch preview role and invite collaborators in ${currentYard.name}`,
        meta: 'Team',
        keywords: 'team member invite rbac collaborator',
      },
      {
        kind: 'action',
        id: 'action-open-builders',
        actionId: 'open-builders',
        title: 'Browse & Compare Engineers',
        subtitle: 'Filter verified profiles and pin finalists side by side',
        meta: 'Builders',
        keywords: 'hire compare engineers directory',
      },
      {
        kind: 'action',
        id: 'action-open-github',
        actionId: 'open-github',
        title: 'Connect GitHub Profile',
        subtitle: 'Run read-only repository verification to publish a profile',
        meta: 'GitHub',
        keywords: 'github verify claim repo',
      },
    ],
    [currentYard.name]
  );

  function handleExecuteCommandAction(actionId: string) {
    setInspectionTarget(null);
    if (actionId === 'new-deliverable') {
      dispatchYardCommand('new-deliverable');
    } else if (actionId === 'tab-work-graph') {
      dispatchYardCommand('tab-work-graph');
    } else if (actionId === 'tab-ai-studio') {
      dispatchYardCommand('tab-ai-studio');
    } else if (actionId === 'new-yard') {
      dispatchYardCommand('new-yard');
    } else if (actionId === 'tab-milestones') {
      dispatchYardCommand('tab-milestones');
    } else if (actionId === 'tab-team') {
      dispatchYardCommand('tab-team');
    } else if (actionId === 'open-builders') {
      navigateTo('builders');
    } else if (actionId === 'open-github') {
      navigateTo('how');
    }
  }

  const isAuthenticated = session !== null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
        <div
          aria-hidden="true"
          data-testid="noise-overlay"
          className="bg-noise-grain pointer-events-none fixed inset-0 z-50"
        />
        <Navbar
          activeView={activeView}
          activeLandingSection={activeLandingSection}
          session={session}
          onNavigate={navigateTo}
          onScrollToSection={handleScrollToLandingSection}
          onOpenLogin={() => openLoginPage()}
          onSignOut={handleSignOut}
          onOpenCommandPalette={() => setCommandOpen(true)}
        />

        <main className="flex-1">
          {activeView === 'login' && !isAuthenticated && (
            <LoginPage
              pendingDestination={pendingAuthTarget?.view}
              onAuthenticated={handleAuthenticated}
              onBackToLanding={() => {
                setPendingAuthTarget(null);
                setActiveView('home');
                syncUrlHash(formatHashRoute({ view: 'home' }));
                window.scrollTo({ top: 0, behavior: 'instant' });
              }}
            />
          )}

          {activeView === 'home' && (
            <OverviewPage
              builders={allBuilders}
              yards={yards}
              projects={allProjects}
              isAuthenticated={isAuthenticated}
              onEnterPlatform={(targetView) => navigateTo(targetView)}
              onScrollToSection={(sectionId) => {
                const map: Record<string, ViewId> = {
                  'section-overview': 'home',
                  'section-yard': 'yard',
                  'section-builders': 'builders',
                  'section-how': 'how',
                  'section-hire': 'hire',
                };
                handleScrollToLandingSection(sectionId, map[sectionId] ?? 'home');
              }}
              onInspectProject={handleInspectProject}
              onInspectBuilder={handleInspectBuilder}
              onSelectStarterBrief={handleDraftBriefFromModal}
            />
          )}

          {isAuthenticated && activeView === 'yard' && (
            <YardPage
              session={session}
              yards={yards}
              onYardsChange={setYards}
              activeYardId={activeYardId}
              onSelectYardId={handleSelectYardId}
              graduatedProjects={graduatedProjects}
              builders={allBuilders}
              customTelemetry={syncedTelemetry}
              mode={yardPageMode}
              externalCommand={yardExternalCommand}
              onModeChange={handleYardModeChange}
              onGraduateProject={handleGraduateProject}
              onInspectProject={handleInspectProject}
              onInspectBuilder={handleInspectBuilder}
              onResetWorkspaceDemo={handleResetWorkspaceDemo}
            />
          )}

          {isAuthenticated && activeView === 'builders' && (
            <BuildersPage
              builders={allBuilders}
              customTelemetry={syncedTelemetry}
              claimedBuilderIds={claimedState.builders.map((b) => b.id)}
              activeYardName={currentYard.name}
              activeYardMemberIds={currentYardMemberIds}
              onInspectBuilder={handleInspectBuilder}
              onAddBuilderToYard={handleAddBuilderToYard}
              onNavigate={navigateTo}
              onResetClaimedBerths={handleResetClaimedBerths}
            />
          )}

          {isAuthenticated && activeView === 'how' && (
            <HowItWorksPage
              onNavigate={navigateTo}
              onClaimBerth={handleClaimBerth}
              onInspectBuilder={handleInspectBuilder}
            />
          )}

          {isAuthenticated && activeView === 'hire' && (
            <ForFoundersPage
              initialBrief={prefilledBrief}
              builders={allBuilders}
              customTelemetry={syncedTelemetry}
              onInspectBuilder={handleInspectBuilder}
              onSyncSandboxDealToYard={handleSyncSandboxDealToYard}
              onPromoteSandboxToYard={handlePromoteSandboxToYard}
            />
          )}
        </main>

        {activeView === 'home' && (
          <Footer
            activeView={activeView}
            yardMode={yardPageMode}
            isAuthenticated={isAuthenticated}
            yards={yards}
            builders={allBuilders}
            customTelemetry={syncedTelemetry}
            graduatedProjects={graduatedProjects}
            baseProjects={PROJECTS}
            onNavigate={navigateTo}
            onScrollToSection={handleScrollToLandingSection}
            onNavigateShowcase={handleNavigateShowcase}
            onOpenCommandPalette={() => setCommandOpen(true)}
            onInspectBuilder={handleInspectBuilder}
            onInspectProject={handleInspectProject}
          />
        )}

        {isAuthenticated && (
          <>
            <InspectionModal
              target={inspectionTarget}
              customTelemetry={syncedTelemetry}
              activeYardName={currentYard.name}
              activeYardMemberIds={currentYardMemberIds}
              onAddBuilderToYard={handleAddBuilderToYard}
              suspendEscape={commandOpen}
              onClose={handleCloseInspection}
              onDraftBrief={handleDraftBriefFromModal}
            />

            <CommandPalette
              isOpen={commandOpen}
              actions={commandActions}
              builders={allBuilders}
              projects={allProjects}
              workspaces={yards}
              onClose={() => setCommandOpen(false)}
              onNavigate={(view) => {
                setInspectionTarget(null);
                navigateTo(view);
              }}
              onSelectWorkspace={handleSelectWorkspaceFromCommand}
              onExecuteAction={handleExecuteCommandAction}
              onInspectBuilder={handleInspectBuilder}
              onInspectProject={handleInspectProject}
            />
          </>
        )}
      </div>
    </MotionConfig>
  );
}
