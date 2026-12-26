export interface RoutePoint {
  x: number;
  y: number;
}

export interface RouteRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SectionSeamInput {
  id: string;
  label: string;
  y: number;
}

export interface SectionNodeGeometry {
  id: string;
  label: string;
  x: number;
  y: number;
  spurPathD: string;
  spurEnd: RoutePoint;
}

export interface ComputedPageRoute {
  compactMode: boolean;
  railX: number;
  heroPathD: string;
  spinePathD: string;
  spineStartY: number;
  spineEndY: number;
  heroStart: RoutePoint;
  heroCardEntry: RoutePoint;
  closingEnd: RoutePoint;
  heroMidNode: RoutePoint;
  sectionNodes: SectionNodeGeometry[];
}

export interface RouteGeometryInput {
  containerWidth: number;
  contentLeft: number;
  contentPaddingLeft?: number;
  heroWordRight: RoutePoint;
  heroCardRect: RouteRect;
  sectionSeams: SectionSeamInput[];
  closingHeadingLeft: RoutePoint;
}

/**
 * Computes rounded-elbow orthogonal circuit SVG paths connecting the Hero headline
 * keyword, Hero Berth Inspector card, every landing section divider seam (with
 * gutter branch spurs), and the closing CTA heading.
 */
export function computePageRouteGeometry(
  input: RouteGeometryInput
): ComputedPageRoute {
  const r = 8;
  const {
    containerWidth,
    contentLeft,
    contentPaddingLeft = containerWidth < 640 ? 20 : 32,
    heroWordRight,
    heroCardRect,
    sectionSeams,
    closingHeadingLeft,
  } = input;

  const compactMode = containerWidth < 1024;
  const textLeft = contentLeft + contentPaddingLeft;

  // Keep vertical spine inside outer margin when wide, or tucked safely in left gutter
  const railX = compactMode
    ? 8
    : Math.round(
        contentLeft >= 64 ? contentLeft - 36 : Math.max(12, contentLeft - 14)
      );

  const heroStart: RoutePoint = {
    x: Math.round(heroWordRight.x + 10),
    y: Math.round(heroWordRight.y),
  };

  if (compactMode) {
    const spineStartY = Math.round(heroCardRect.bottom + 14);
    const closingEnd: RoutePoint = {
      x: Math.max(railX + 12, Math.round(textLeft - 8)),
      y: Math.round(closingHeadingLeft.y),
    };
    const spinePathD = [
      `M ${railX} ${spineStartY}`,
      `L ${railX} ${closingEnd.y - 6}`,
      `A 6 6 0 0 0 ${railX + 6} ${closingEnd.y}`,
      `L ${closingEnd.x} ${closingEnd.y}`,
    ].join(' ');

    const sectionNodes: SectionNodeGeometry[] = sectionSeams
      .filter((seam) => seam.y > spineStartY + 12 && seam.y < closingEnd.y - 12)
      .map((seam) => {
        const sy = Math.round(seam.y);
        const spurEndX = Math.max(railX + 8, Math.round(textLeft - 6));
        return {
          id: seam.id,
          label: seam.label,
          x: railX,
          y: sy,
          spurPathD: `M ${railX} ${sy} L ${spurEndX} ${sy}`,
          spurEnd: { x: spurEndX, y: sy },
        };
      });

    return {
      compactMode: true,
      railX,
      heroPathD: '',
      spinePathD,
      spineStartY,
      spineEndY: closingEnd.y,
      heroStart: { x: railX, y: spineStartY },
      heroCardEntry: { x: railX, y: spineStartY },
      closingEnd,
      heroMidNode: { x: railX, y: spineStartY },
      sectionNodes,
    };
  }

  // Midpoint channel between hero left column text and hero card right column
  const rawChannelX = Math.round(heroCardRect.left - 24);
  const channelX = Math.max(heroStart.x + 28, rawChannelX);

  const cardEntryY = Math.round(
    Math.min(
      heroCardRect.bottom - 48,
      Math.max(
        heroStart.y + 80,
        heroCardRect.top + (heroCardRect.bottom - heroCardRect.top) * 0.72
      )
    )
  );

  const heroCardEntry: RoutePoint = {
    x: Math.round(heroCardRect.left),
    y: cardEntryY,
  };

  // Trace from emerald dot -> right to channelX -> turn down -> turn right into Hero card left border
  const heroPathD = [
    `M ${heroStart.x} ${heroStart.y}`,
    `L ${channelX - r} ${heroStart.y}`,
    `A ${r} ${r} 0 0 1 ${channelX} ${heroStart.y + r}`,
    `L ${channelX} ${cardEntryY - r}`,
    `A ${r} ${r} 0 0 0 ${channelX + r} ${cardEntryY}`,
    `L ${heroCardEntry.x} ${heroCardEntry.y}`,
  ].join(' ');

  const heroMidNode: RoutePoint = {
    x: channelX,
    y: Math.round(heroStart.y + (cardEntryY - heroStart.y) * 0.62),
  };

  // Continuous spine drops down from channelX below hero card, turns left to railX,
  // travels down across every section boundary, and turns right into closing CTA heading.
  const belowHeroY = Math.round(heroCardRect.bottom + 24);
  const closingEnd: RoutePoint = {
    x: Math.max(railX + 24, Math.round(closingHeadingLeft.x - 16)),
    y: Math.round(closingHeadingLeft.y),
  };

  const spineStartY = Math.max(heroStart.y + r * 2, cardEntryY - 24);
  const spinePathD = [
    `M ${channelX} ${spineStartY}`,
    `L ${channelX} ${belowHeroY - r}`,
    `A ${r} ${r} 0 0 1 ${channelX - r} ${belowHeroY}`,
    `L ${railX + r} ${belowHeroY}`,
    `A ${r} ${r} 0 0 0 ${railX} ${belowHeroY + r}`,
    `L ${railX} ${closingEnd.y - r}`,
    `A ${r} ${r} 0 0 0 ${railX + r} ${closingEnd.y}`,
    `L ${closingEnd.x} ${closingEnd.y}`,
  ].join(' ');

  // Horizontal gutter spur reaching cleanly toward each section's header top without entering text
  const maxSpurReach = Math.round(textLeft - 14);
  const spurEndX = Math.max(railX + 10, Math.min(railX + 28, maxSpurReach));
  const spurDrop = 22;
  const spurRadius = Math.min(6, Math.max(3, Math.floor((spurEndX - railX) / 2)));

  const sectionNodes: SectionNodeGeometry[] = sectionSeams
    .filter((seam) => seam.y > belowHeroY + 12 && seam.y < closingEnd.y - 12)
    .map((seam) => {
      const sy = Math.round(seam.y);
      const spurPathD = [
        `M ${railX} ${sy}`,
        `L ${railX} ${sy + spurDrop - spurRadius}`,
        `A ${spurRadius} ${spurRadius} 0 0 0 ${railX + spurRadius} ${sy + spurDrop}`,
        `L ${spurEndX} ${sy + spurDrop}`,
      ].join(' ');
      return {
        id: seam.id,
        label: seam.label,
        x: railX,
        y: sy,
        spurPathD,
        spurEnd: { x: spurEndX, y: sy + spurDrop },
      };
    });

  return {
    compactMode: false,
    railX,
    heroPathD,
    spinePathD,
    spineStartY,
    spineEndY: closingEnd.y,
    heroStart,
    heroCardEntry,
    closingEnd,
    heroMidNode,
    sectionNodes,
  };
}

export interface StepFlowGeometry {
  horizontalBridges: Array<{ pathD: string; midX: number; midY: number }>;
  dropConnectorD: string;
  dropStart: RoutePoint;
  dropEndLeft: RoutePoint;
  dropEndRight: RoutePoint;
}

/**
 * Computes SVG connector bridges between sequential 3-step cards and the lower
 * two-column panels on HowItWorksPage.
 */
export function computeStepFlowGeometry(params: {
  cards: RouteRect[];
  leftPanelTop: RoutePoint;
  rightPanelTop: RoutePoint;
}): StepFlowGeometry | null {
  const { cards, leftPanelTop, rightPanelTop } = params;
  if (cards.length < 3) return null;

  const horizontalBridges = [0, 1].map((i) => {
    const a = cards[i];
    const b = cards[i + 1];
    const y = Math.round((a.top + a.bottom) / 2);
    const x1 = Math.round(a.right);
    const x2 = Math.round(b.left);
    return {
      pathD: `M ${x1} ${y} L ${x2} ${y}`,
      midX: Math.round((x1 + x2) / 2),
      midY: y,
    };
  });

  const centerCard = cards[1];
  const dropStart: RoutePoint = {
    x: Math.round((centerCard.left + centerCard.right) / 2),
    y: Math.round(centerCard.bottom),
  };
  const dropEndLeft: RoutePoint = {
    x: Math.round(leftPanelTop.x),
    y: Math.round(leftPanelTop.y),
  };
  const dropEndRight: RoutePoint = {
    x: Math.round(rightPanelTop.x),
    y: Math.round(rightPanelTop.y),
  };

  const midY = Math.round(
    dropStart.y + Math.max(8, (Math.min(dropEndLeft.y, dropEndRight.y) - dropStart.y) * 0.5)
  );
  const r = 6;

  const dropConnectorD = [
    `M ${dropStart.x} ${dropStart.y}`,
    `L ${dropStart.x} ${midY}`,
    // Left branch
    `M ${dropStart.x} ${midY}`,
    `L ${dropEndLeft.x + r} ${midY}`,
    `A ${r} ${r} 0 0 0 ${dropEndLeft.x} ${midY + r}`,
    `L ${dropEndLeft.x} ${dropEndLeft.y}`,
    // Right branch
    `M ${dropStart.x} ${midY}`,
    `L ${dropEndRight.x - r} ${midY}`,
    `A ${r} ${r} 0 0 1 ${dropEndRight.x} ${midY + r}`,
    `L ${dropEndRight.x} ${dropEndRight.y}`,
  ].join(' ');

  return {
    horizontalBridges,
    dropConnectorD,
    dropStart,
    dropEndLeft,
    dropEndRight,
  };
}

