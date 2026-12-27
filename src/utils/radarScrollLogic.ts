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

export interface TriAxisScores {
  domain: number;
  direction: number;
  verification: number;
}

export interface TriAxisPoint {
  x: number;
  y: number;
}

export interface TriAxisMetadata {
  id: keyof TriAxisScores;
  label: string;
  score: number;
  averageScore: number;
  delta: number;
  outer: TriAxisPoint;
  vertex: TriAxisPoint;
  labelPos: TriAxisPoint;
  textAnchor: 'start' | 'middle' | 'end';
}

export interface TriAxisRadarGeometry {
  cx: number;
  cy: number;
  radius: number;
  rings: string[];
  axes: TriAxisMetadata[];
  scorePolygonPoints: string;
  averagePolygonPoints: string;
  compositeScore: number;
  cohortComposite: number;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
): TriAxisPoint {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(rad)).toFixed(2)),
    y: Number((cy + radius * Math.sin(rad)).toFixed(2)),
  };
}

function formatPoints(points: readonly TriAxisPoint[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

export function computeCohortAverageScores(
  scoresList: readonly TriAxisScores[]
): TriAxisScores {
  if (scoresList.length === 0) {
    return { domain: 0, direction: 0, verification: 0 };
  }
  const totals = scoresList.reduce(
    (acc, item) => ({
      domain: acc.domain + clampScore(item.domain),
      direction: acc.direction + clampScore(item.direction),
      verification: acc.verification + clampScore(item.verification),
    }),
    { domain: 0, direction: 0, verification: 0 }
  );
  const n = scoresList.length;
  return {
    domain: Math.round(totals.domain / n),
    direction: Math.round(totals.direction / n),
    verification: Math.round(totals.verification / n),
  };
}

export function computeCompositeScore(scores: TriAxisScores): number {
  return Math.round(
    (clampScore(scores.domain) +
      clampScore(scores.direction) +
      clampScore(scores.verification)) /
      3
  );
}

/**
 * Computes deterministic coordinates for a 3-axis SVG evidence chart comparing
 * a builder's real scores against the cohort average baseline.
 */
export function computeTriAxisRadarGeometry(params: {
  scores: TriAxisScores;
  average: TriAxisScores;
  cx?: number;
  cy?: number;
  radius?: number;
}): TriAxisRadarGeometry {
  const cx = params.cx ?? 150;
  const cy = params.cy ?? 116;
  const radius = params.radius ?? 72;

  const axisDefs: Array<{
    id: keyof TriAxisScores;
    label: string;
    angleDeg: number;
    labelOffsetX: number;
    labelOffsetY: number;
    textAnchor: 'start' | 'middle' | 'end';
  }> = [
    {
      id: 'domain',
      label: 'Industry Fit',
      angleDeg: -90,
      labelOffsetX: 0,
      labelOffsetY: -18,
      textAnchor: 'middle',
    },
    {
      id: 'direction',
      label: 'Architecture',
      angleDeg: 30,
      labelOffsetX: 4,
      labelOffsetY: 22,
      textAnchor: 'middle',
    },
    {
      id: 'verification',
      label: 'Verification',
      angleDeg: 150,
      labelOffsetX: -4,
      labelOffsetY: 22,
      textAnchor: 'middle',
    },
  ];

  const rings = [25, 50, 75, 100].map((pct) =>
    formatPoints(
      axisDefs.map((axis) =>
        polarToCartesian(cx, cy, (radius * pct) / 100, axis.angleDeg)
      )
    )
  );

  const axes: TriAxisMetadata[] = axisDefs.map((axis) => {
    const score = clampScore(params.scores[axis.id]);
    const averageScore = clampScore(params.average[axis.id]);
    const outer = polarToCartesian(cx, cy, radius, axis.angleDeg);
    const vertex = polarToCartesian(cx, cy, (radius * score) / 100, axis.angleDeg);
    return {
      id: axis.id,
      label: axis.label,
      score,
      averageScore,
      delta: Math.round(score - averageScore),
      outer,
      vertex,
      labelPos: {
        x: Number((outer.x + axis.labelOffsetX).toFixed(2)),
        y: Number((outer.y + axis.labelOffsetY).toFixed(2)),
      },
      textAnchor: axis.textAnchor,
    };
  });

  const averagePoints = axisDefs.map((axis) =>
    polarToCartesian(
      cx,
      cy,
      (radius * clampScore(params.average[axis.id])) / 100,
      axis.angleDeg
    )
  );

  return {
    cx,
    cy,
    radius,
    rings,
    axes,
    scorePolygonPoints: formatPoints(axes.map((a) => a.vertex)),
    averagePolygonPoints: formatPoints(averagePoints),
    compositeScore: computeCompositeScore(params.scores),
    cohortComposite: computeCompositeScore(params.average),
  };
}

export const RADAR_MIN_RADIUS_RATIO = 0.34;
export const RADAR_MAX_RADIUS_RATIO = 0.86;
export const RADAR_SCORE_MAX = 96;
export const RADAR_SCORE_MIN = 80;

export function normalizeAngleDeg(angleDeg: number): number {
  if (!Number.isFinite(angleDeg)) return 0;
  return ((angleDeg % 360) + 360) % 360;
}

/**
 * Shared score-to-radius mapping so concentric range rings and plotted builder
 * blips stay mathematically locked to the exact same radial scale.
 */
export function computeRadarRadiusRatio(score: number): number {
  const clampedScore = Math.max(RADAR_SCORE_MIN, Math.min(RADAR_SCORE_MAX, score));
  const scoreFactor =
    (RADAR_SCORE_MAX - clampedScore) / (RADAR_SCORE_MAX - RADAR_SCORE_MIN);
  return Number(
    (
      RADAR_MIN_RADIUS_RATIO +
      scoreFactor * (RADAR_MAX_RADIUS_RATIO - RADAR_MIN_RADIUS_RATIO)
    ).toFixed(4)
  );
}

/**
 * Returns [0..1] phosphor illumination intensity for a blip at bearingDeg
 * relative to the current clockwise sweep beam angle (0 = 12 o'clock).
 * Peaks at 1.0 immediately as the beam hits the blip and decays smoothly behind it.
 */
export function computeSweepContactIntensity(
  sweepAngleDeg: number,
  bearingDeg: number,
  decayDeg = 85
): number {
  if (!Number.isFinite(decayDeg) || decayDeg <= 0) return 0;
  const lag = normalizeAngleDeg(sweepAngleDeg - bearingDeg);
  if (lag > decayDeg) return 0;
  const t = 1 - lag / decayDeg;
  return Number((t * t).toFixed(3));
}

/**
 * Detects whether a clockwise sweep advancing from prevAngleDeg to nextAngleDeg
 * crossed targetBearingDeg during the current animation frame.
 */
export function didSweepCrossBearing(
  prevAngleDeg: number,
  nextAngleDeg: number,
  targetBearingDeg: number
): boolean {
  const prev = normalizeAngleDeg(prevAngleDeg);
  const next = normalizeAngleDeg(nextAngleDeg);
  const target = normalizeAngleDeg(targetBearingDeg);

  if (prev === next) return false;
  if (next > prev) {
    return target > prev && target <= next;
  }
  // Wrapped across 360° -> 0°
  return target > prev || target <= next;
}

export interface CircularRadarNodeLayout {
  id: string;
  angleDeg: number;
  bearingDeg: number;
  bearingLabel: string;
  radialDistance: number;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'middle' | 'end';
  compositeScore: number;
}

/**
 * Places builder blips evenly clockwise around a precision circular radar dial
 * where higher composite proof scores lock closer to the inner target ring.
 * Labels are projected radially outward so they never overlap the blip or grid.
 */
export function computeCircularRadarNodes(params: {
  items: ReadonlyArray<{ id: string; scores: TriAxisScores }>;
  cx?: number;
  cy?: number;
  outerRadius?: number;
  startAngleDeg?: number;
}): CircularRadarNodeLayout[] {
  const cx = params.cx ?? 210;
  const cy = params.cy ?? 210;
  const outerRadius = params.outerRadius ?? 156;
  const startAngleDeg = params.startAngleDeg ?? -60;
  const count = params.items.length;
  if (count === 0) return [];

  const stepDeg = 360 / count;

  return params.items.map((item, idx) => {
    const angleDeg = startAngleDeg + idx * stepDeg;
    const bearingDeg = normalizeAngleDeg(angleDeg + 90);
    const compositeScore = computeCompositeScore(item.scores);

    const ratio = computeRadarRadiusRatio(compositeScore);
    const radialDistance = Number((outerRadius * ratio).toFixed(2));

    const pos = polarToCartesian(cx, cy, radialDistance, angleDeg);
    const cos = Math.cos((angleDeg * Math.PI) / 180);
    const sin = Math.sin((angleDeg * Math.PI) / 180);

    const textAnchor: 'start' | 'middle' | 'end' =
      cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
    const labelOffset = 24;
    const labelX = Number((pos.x + cos * labelOffset).toFixed(2));
    const labelY = Number((pos.y + sin * labelOffset).toFixed(2));

    return {
      id: item.id,
      angleDeg,
      bearingDeg,
      bearingLabel: `${String(Math.round(bearingDeg)).padStart(3, '0')}°`,
      radialDistance,
      x: pos.x,
      y: pos.y,
      labelX,
      labelY,
      textAnchor,
      compositeScore,
    };
  });
}



