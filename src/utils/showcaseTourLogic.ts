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
  releaseHoldPx?: number;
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
  releaseHoldPx = 0,
}: ShowcaseRunwayGeometry): number {
  const safeHold = Math.max(0, releaseHoldPx);
  const stickyTravel = runwayHeight - cardHeight;
  const activeTravel = Math.max(0, stickyTravel - safeHold);

  if (activeTravel > STICKY_TRAVEL_MIN_PX) {
    return clamp01((stickyTopPx - runwayTop) / activeTravel);
  }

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
  releaseHoldPx?: number;
  tabId: ShowcaseTabId;
}): number {
  const index = Math.max(0, SHOWCASE_TOUR_STEPS.indexOf(params.tabId));
  const targetProgress = (index + 0.5) / SHOWCASE_TOUR_STEPS.length;
  const safeHold = Math.max(0, params.releaseHoldPx ?? 0);
  const stickyTravel = params.runwayHeight - params.cardHeight;
  const activeTravel =
    stickyTravel - safeHold > STICKY_TRAVEL_MIN_PX
      ? stickyTravel - safeHold
      : stickyTravel;

  if (activeTravel > STICKY_TRAVEL_MIN_PX) {
    return Math.max(
      0,
      Math.round(
        params.runwayDocumentTop -
          params.stickyTopPx +
          targetProgress * activeTravel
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

/**
 * Returns the continuous [0..1] fill value for any tab segment given global
 * showcase progress so passed tabs stay filled, the active tab scrubs smoothly,
 * and upcoming tabs remain empty without flicker or reset jumps.
 */
export function computeContinuousStepFill(
  rawProgress: number,
  stepIndex: number
): number {
  const progress = clamp01(rawProgress);
  const count = SHOWCASE_TOUR_STEPS.length;
  if (stepIndex < 0 || stepIndex >= count) return 0;

  const band = 1 / count;
  const start = stepIndex * band;
  const end = start + band;

  if (progress <= start) return 0;
  if (progress >= end) return 1;
  return clamp01((progress - start) / band);
}

/**
 * Returns 1 when advancing forward through steps, -1 when scrubbing backward.
 */
export function computeShowcaseDirection(
  prevIndex: number,
  nextIndex: number
): 1 | -1 {
  return nextIndex >= prevIndex ? 1 : -1;
}

/**
 * Resolves the active stage with a small boundary deadband so 1px trackpad
 * bounce near a 25%/50%/75% edge never flickers between adjacent tabs.
 * Multi-stage flicks jump straight to the raw target stage with zero lag.
 */
export function computeShowcaseStepWithHysteresis(
  rawProgress: number,
  currentIndex: number,
  deadband = 0.025
): number {
  const progress = clamp01(rawProgress);
  const count = SHOWCASE_TOUR_STEPS.length;
  const band = 1 / count;
  const safeCurrent = Math.max(0, Math.min(count - 1, currentIndex));

  const rawIndex = computeShowcaseStepFromProgress(progress).activeIndex;
  if (rawIndex === safeCurrent) return safeCurrent;
  if (Math.abs(rawIndex - safeCurrent) > 1) return rawIndex;

  if (rawIndex > safeCurrent) {
    const boundary = (safeCurrent + 1) * band;
    return progress >= boundary + deadband ? rawIndex : safeCurrent;
  }

  const boundary = safeCurrent * band;
  return progress <= boundary - deadband ? rawIndex : safeCurrent;
}

export interface AdaptiveRunwayGeometry {
  stickyEnabled: boolean;
  stickyTopPx: number;
  travelPx: number;
  releaseHoldPx: number;
  runwayMinHeightPx: number;
}

const DEFAULT_STAGE_SCROLL_PX = 280;
const DEFAULT_RELEASE_HOLD_PX = 160;

/**
 * Computes viewport-safe sticky centering below the actual header height,
 * uniform pixel-based scroll travel across all 4 stages, and an end dwell
 * buffer (`releaseHoldPx`) so Stage 04 stays cleanly pinned before the card
 * scrolls off to reveal the next section.
 */
export function computeAdaptiveRunwayGeometry(params: {
  cardHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  headerClearancePx?: number;
  stageScrollPx?: number;
  releaseHoldPx?: number;
}): AdaptiveRunwayGeometry {
  const headerClearance = params.headerClearancePx ?? 76;
  const stageScrollPx = params.stageScrollPx ?? DEFAULT_STAGE_SCROLL_PX;
  const releaseHoldPx = Math.max(
    0,
    params.releaseHoldPx ?? DEFAULT_RELEASE_HOLD_PX
  );
  const isDesktop = params.viewportWidth >= 1024;
  const fitsViewport =
    params.cardHeight > 0 &&
    params.viewportHeight >= params.cardHeight + headerClearance + 24;

  if (!isDesktop || !fitsViewport) {
    return {
      stickyEnabled: false,
      stickyTopPx: headerClearance,
      travelPx: 0,
      releaseHoldPx: 0,
      runwayMinHeightPx: 0,
    };
  }

  const availableBelowHeader = params.viewportHeight - headerClearance;
  const centeredBelowHeader = Math.round(
    headerClearance + (availableBelowHeader - params.cardHeight) / 2
  );
  const stickyTopPx = Math.max(
    headerClearance,
    Math.min(headerClearance + 96, centeredBelowHeader)
  );
  const travelPx = stageScrollPx * SHOWCASE_TOUR_STEPS.length;

  return {
    stickyEnabled: true,
    stickyTopPx,
    travelPx,
    releaseHoldPx,
    runwayMinHeightPx: params.cardHeight + travelPx + releaseHoldPx,
  };
}

/**
 * Scales the click-to-scroll lock window to the actual travel distance so
 * jumping across the entire page never unlocks mid-flight and flickers tabs,
 * while reduced-motion jumps release immediately.
 */
export function computeClickLockDurationMs(
  distancePx: number,
  prefersReducedMotion: boolean
): number {
  if (prefersReducedMotion) return 120;
  const safeDistance = Number.isFinite(distancePx) ? Math.abs(distancePx) : 0;
  return Math.min(1800, Math.max(650, Math.round(safeDistance * 0.7 + 300)));
}

/**
 * Maps WAI-ARIA tablist navigation keys to the next stage index.
 */
export function computeKeyboardTabIndex(
  key: string,
  currentIndex: number
): number | null {
  const count = SHOWCASE_TOUR_STEPS.length;
  const safeCurrent = Math.max(0, Math.min(count - 1, currentIndex));

  if (key === 'ArrowRight') return (safeCurrent + 1) % count;
  if (key === 'ArrowLeft') return (safeCurrent - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
