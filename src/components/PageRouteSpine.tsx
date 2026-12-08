import { useCallback, useEffect, useState, type RefObject } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  computePageRouteGeometry,
  type ComputedPageRoute,
  type SectionNodeGeometry,
} from '../utils/pageRouteGeometry';

interface PageRouteSpineProps {
  containerRef: RefObject<HTMLDivElement | null>;
}

export function PageRouteSpine({ containerRef }: PageRouteSpineProps) {
  const prefersReducedMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [route, setRoute] = useState<ComputedPageRoute | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const cRect = container.getBoundingClientRect();
    if (cRect.width < 320) {
      setRoute(null);
      return;
    }

    const wordEl = container.querySelector<HTMLElement>(
      '[data-route-anchor="hero-word"]'
    );
    const cardEl = container.querySelector<HTMLElement>(
      '[data-route-anchor="hero-card"]'
    );
    const contentEl = container.querySelector<HTMLElement>(
      '[data-route-anchor="hero-content"]'
    );
    const closingEl = container.querySelector<HTMLElement>(
      '[data-route-anchor="closing-title"]'
    );

    if (!wordEl || !cardEl || !contentEl || !closingEl) return;

    const wordRect = wordEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const contentRect = contentEl.getBoundingClientRect();
    const closingRect = closingEl.getBoundingClientRect();
    const contentPaddingLeft =
      parseFloat(window.getComputedStyle(contentEl).paddingLeft) ||
      (cRect.width < 640 ? 20 : 32);

    const sectionEls = Array.from(
      container.querySelectorAll<HTMLElement>('[data-route-section]')
    );
    const seams = sectionEls.map((el, index) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.id || `section-${index}`,
        label: el.dataset.routeSection || `Section ${index + 1}`,
        y: r.top - cRect.top,
      };
    });

    const computed = computePageRouteGeometry({
      containerWidth: cRect.width,
      contentLeft: contentRect.left - cRect.left,
      contentPaddingLeft,
      heroWordRight: {
        x: wordRect.right - cRect.left,
        y: wordRect.top - cRect.top + wordRect.height * 0.54,
      },
      heroCardRect: {
        left: cardRect.left - cRect.left,
        top: cardRect.top - cRect.top,
        right: cardRect.right - cRect.left,
        bottom: cardRect.bottom - cRect.top,
      },
      sectionSeams: seams,
      closingHeadingLeft: {
        x: closingRect.left - cRect.left,
        y: closingRect.top - cRect.top + Math.min(26, closingRect.height * 0.35),
      },
    });

    setSize({
      width: Math.round(cRect.width),
      height: Math.round(container.scrollHeight),
    });
    setRoute(computed);
  }, [containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let rafId = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const timer = window.setTimeout(scheduleMeasure, 240);

    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    window.addEventListener('resize', scheduleMeasure);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [containerRef, measure]);

  function handleJumpToSection(sectionId: string) {
    const target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  if (!route || size.width < 320) return null;

  return (
    <div
      aria-hidden="false"
      data-testid="page-route-spine"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      <svg
        width={size.width}
        height={size.height}
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none block overflow-visible"
      >
        {/* Continuous monochrome hairline spine linking all sections */}
        <path
          d={route.spinePathD}
          fill="none"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth="1.25"
          strokeLinecap="square"
          vectorEffect="non-scaling-stroke"
        />

        {/* Hero-to-inspector orthogonal circuit with rounded 8px corners */}
        {!route.compactMode ? (
          <>
            <motion.path
              d={route.heroPathD}
              fill="none"
              stroke="rgba(255, 255, 255, 0.24)"
              strokeWidth="1.25"
              strokeLinecap="square"
              vectorEffect="non-scaling-stroke"
              initial={prefersReducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.85, ease: [0.4, 0, 0.2, 1] }}
            />

            {/* Mid-channel square junction node */}
            <rect
              x={route.heroMidNode.x - 3.5}
              y={route.heroMidNode.y - 3.5}
              width={7}
              height={7}
              fill="#09090B"
              stroke="rgba(255, 255, 255, 0.28)"
              strokeWidth="1.25"
            />

            {/* Hero Berth Inspector entry junction pin */}
            <rect
              x={route.heroCardEntry.x - 3.5}
              y={route.heroCardEntry.y - 3.5}
              width={7}
              height={7}
              fill="#09090B"
              stroke="rgba(255, 255, 255, 0.36)"
              strokeWidth="1.25"
            />

            {/* Hero emerald start anchor dot beside "Builders do." */}
            <circle
              cx={route.heroStart.x}
              cy={route.heroStart.y}
              r={4}
              fill="hsl(var(--emerald-400))"
              stroke="#09090B"
              strokeWidth="1.5"
            />
          </>
        ) : (
          route.heroPathD && (
            <path
              d={route.heroPathD}
              fill="none"
              stroke="rgba(255, 255, 255, 0.14)"
              strokeWidth="1.25"
              strokeLinecap="square"
            />
          )
        )}

        {/* Crisp static hairline section divider pins and subtle gutter spurs */}
        {route.sectionNodes.map((node: SectionNodeGeometry) => {
          const nodeHalf = route.compactMode ? 2.5 : 3.5;

          return (
            <g key={`seam-${node.id}`}>
              {!route.compactMode && (
                <>
                  <path
                    d={node.spurPathD}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.12)"
                    strokeWidth="1.25"
                    strokeLinecap="square"
                  />
                  <rect
                    x={node.spurEnd.x - 2}
                    y={node.spurEnd.y - 2}
                    width={4}
                    height={4}
                    fill="#09090B"
                    stroke="rgba(255, 255, 255, 0.22)"
                    strokeWidth="1.25"
                  />
                </>
              )}

              <rect
                x={node.x - nodeHalf}
                y={node.y - nodeHalf}
                width={nodeHalf * 2}
                height={nodeHalf * 2}
                fill="#09090B"
                stroke="rgba(255, 255, 255, 0.28)"
                strokeWidth="1.25"
              />
            </g>
          );
        })}

        {/* Quiet monochrome terminal anchor dot beside closing CTA heading */}
        <circle
          cx={route.closingEnd.x}
          cy={route.closingEnd.y}
          r={route.compactMode ? 3 : 4}
          fill="#FAFAFA"
          stroke="#09090B"
          strokeWidth="1.5"
        />
      </svg>

      {/* Accessible section jump waypoints along left rail (hover/focus only, no scroll flicker) */}
      {!route.compactMode &&
        route.sectionNodes.map((node) => (
          <button
            key={`nav-${node.id}`}
            type="button"
            onClick={() => handleJumpToSection(node.id)}
            aria-label={`Jump to ${node.label}`}
            style={{
              left: `${node.x - 10}px`,
              top: `${node.y - 10}px`,
            }}
            className="group pointer-events-auto absolute hidden h-5 w-5 items-center justify-center focus-visible:outline-2 focus-visible:outline-white/70 lg:flex"
          >
            <span className="h-2 w-2 border border-white/30 bg-[#09090B] transition-colors duration-150 group-hover:border-[#FAFAFA] group-hover:bg-[#FAFAFA] group-focus-visible:border-[#FAFAFA] group-focus-visible:bg-[#FAFAFA]" />
            <span className="font-mono-tabular pointer-events-none absolute top-2.5 left-6 whitespace-nowrap border border-white/[0.14] bg-[#0D0D10]/95 px-2 py-0.5 text-[11px] font-medium text-[#FAFAFA] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
              {node.label}
            </span>
          </button>
        ))}
    </div>
  );
}


