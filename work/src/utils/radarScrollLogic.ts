export interface RadarScrollState {
  progress: number;
  activeIndex: number;
  activeId: string;
  stepProgress: number;
}

export interface RadarRunwayGeometry {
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

export function createRandomRadarOrder(
  nodeIds: readonly string[],
  rng: () => number = Math.random
): string[] {
  const uniqueIds = Array.from(new Set(nodeIds));
  if (uniqueIds.length <= 1) return uniqueIds;

  const shuffled = [...uniqueIds];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(clamp01(rng()) * (i + 1));
    const safeJ = Math.min(i, Math.max(0, j));
    [shuffled[i], shuffled[safeJ]] = [shuffled[safeJ], shuffled[i]];
  }

  // Guarantee non-sequential order whenever 3+ nodes are present
  const isSequential =
    shuffled.length > 2 &&
    shuffled.every((id, idx) => id === uniqueIds[idx]);
  if (isSequential) {
    [shuffled[0], shuffled[shuffled.length - 1]] = [
      shuffled[shuffled.length - 1],
      shuffled[0],
    ];
  }

  return shuffled;
}

export function computeRadarStepFromProgress(
  rawProgress: number,
  order: readonly string[]
): RadarScrollState {
  const count = order.length;
  if (count === 0) {
    return {
      progress: 0,
      activeIndex: 0,
      activeId: '',
      stepProgress: 0,
    };
  }

  const progress = clamp01(rawProgress);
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
    activeId: order[activeIndex],
    stepProgress,
  };
}

const STICKY_TRAVEL_MIN_PX = 80;

export function computeRadarProgressFromGeometry({
  runwayTop,
  runwayHeight,
  cardHeight,
  viewportHeight,
  stickyTopPx,
}: RadarRunwayGeometry): number {
  const stickyTravel = runwayHeight - cardHeight;

  if (stickyTravel > STICKY_TRAVEL_MIN_PX) {
    return clamp01((stickyTopPx - runwayTop) / stickyTravel);
  }

  const startTop = viewportHeight * 0.7;
  const flowTravel = Math.max(260, cardHeight * 0.9 + viewportHeight * 0.35);
  return clamp01((startTop - runwayTop) / flowTravel);
}

export function computeScrollYForRadarNode(params: {
  runwayDocumentTop: number;
  runwayHeight: number;
  cardHeight: number;
  viewportHeight: number;
  stickyTopPx: number;
  order: readonly string[];
  nodeId: string;
}): number {
  if (params.order.length === 0) return Math.max(0, Math.round(params.runwayDocumentTop));

  const index = Math.max(0, params.order.indexOf(params.nodeId));
  const targetProgress = (index + 0.5) / params.order.length;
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

  const startTop = params.viewportHeight * 0.7;
  const flowTravel = Math.max(
    260,
    params.cardHeight * 0.9 + params.viewportHeight * 0.35
  );
  return Math.max(
    0,
    Math.round(
      params.runwayDocumentTop - startTop + targetProgress * flowTravel
    )
  );
}
