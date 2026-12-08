export type ShowcaseTabId = 'workspace' | 'pipeline' | 'ci' | 'github';

export const SHOWCASE_TOUR_STEPS: readonly ShowcaseTabId[] = [
  'workspace',
  'pipeline',
  'ci',
  'github',
] as const;

export interface ShowcaseScrollState {
  progress: number;
  activeIndex: number;
  activeTab: ShowcaseTabId;
  stepProgress: number;
}

export interface ShowcaseRunwayGeometry {
  runwayTop: number;
  runwayHeight: number;
  cardHeight: number;
  viewportHeight: number;
  stickyTopPx: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function computeShowcaseStepFromProgress(
  rawProgress: number
): ShowcaseScrollState {
  const progress = clamp01(rawProgress);
  const count = SHOWCASE_TOUR_STEPS.length;
  const band = 1 / count;

  let activeIndex = Math.floor(progress / band);
  if (activeIndex >= count) {
    activeIndex = count - 1;
  }

  const bandStart = activeIndex * band;
  const stepProgress = clamp01((progress - bandStart) / band);

  return {
    progress,
    activeIndex,
    activeTab: SHOWCASE_TOUR_STEPS[activeIndex],
    stepProgress,
  };
}

const STICKY_TRAVEL_MIN_PX = 80;

export function computeShowcaseProgressFromGeometry({
  runwayTop,
  runwayHeight,
  cardHeight,
  viewportHeight,
  stickyTopPx,
}: ShowcaseRunwayGeometry): number {
  const stickyTravel = runwayHeight - cardHeight;

  if (stickyTravel > STICKY_TRAVEL_MIN_PX) {
    return clamp01((stickyTopPx - runwayTop) / stickyTravel);
  }

  const startTop = viewportHeight * 0.65;
  const flowTravel = Math.max(280, cardHeight * 0.85 + viewportHeight * 0.25);
  return clamp01((startTop - runwayTop) / flowTravel);
}

export function computeScrollYForShowcaseTab(params: {
  runwayDocumentTop: number;
  runwayHeight: number;
  cardHeight: number;
  viewportHeight: number;
  stickyTopPx: number;
  tabId: ShowcaseTabId;
}): number {
  const index = Math.max(0, SHOWCASE_TOUR_STEPS.indexOf(params.tabId));
  const targetProgress = (index + 0.5) / SHOWCASE_TOUR_STEPS.length;
  const stickyTravel = params.runwayHeight - params.cardHeight;

  if (stickyTravel > STICKY_TRAVEL_MIN_PX) {
    return Math.max(
      0,
      Math.round(
        params.runwayDocumentTop -
          params.stickyTopPx +
          targetProgress * stickyTravel
      )
    );
  }

  const startTop = params.viewportHeight * 0.65;
  const flowTravel = Math.max(
    280,
    params.cardHeight * 0.85 + params.viewportHeight * 0.25
  );
  return Math.max(
    0,
    Math.round(
      params.runwayDocumentTop - startTop + targetProgress * flowTravel
    )
  );
}
