// teeline-web/src/explainers/lk.tsx
import { useState, useCallback, useMemo, useEffect } from 'preact/hooks'
import type { ILSFrame } from './lk'
import { CITIES, DIST, INIT_TOUR, computeILSFrames, lcgRand } from './lk'
import {
  CHAIN_CITIES,
  CHAIN_STAGES,
  chainBrokenEdges,
  chainAddedEdges,
  buildChainFrames,
  fmtSigned,
  type ChainFrame,
  type ChainMode,
} from './lk-chain-algo'

// ── Formatting helpers ───────────────────────────────────────────────────────

function fmt2(x: number): string {
  return x.toFixed(2)
}

// ── Chain canvas ─────────────────────────────────────────────────────────────

function px(city: number): { x: number; y: number } {
  return { x: CHAIN_CITIES[city][0], y: CHAIN_CITIES[city][1] }
}

function mid(a: number, b: number): { x: number; y: number } {
  const p = px(a)
  const q = px(b)
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
}

function CrossMark({ x, y, cls }: { x: number; y: number; cls: string }) {
  const s = 4
  return (
    <g className={cls} strokeWidth={1.6} strokeLinecap="round">
      <line x1={x - s} y1={y - s} x2={x + s} y2={y + s} />
      <line x1={x - s} y1={y + s} x2={x + s} y2={y - s} />
    </g>
  )
}

function PlusMark({ x, y, cls }: { x: number; y: number; cls: string }) {
  const s = 4
  return (
    <g className={cls} strokeWidth={1.6} strokeLinecap="round">
      <line x1={x - s} y1={y} x2={x + s} y2={y} />
      <line x1={x} y1={y - s} x2={x} y2={y + s} />
    </g>
  )
}

function EdgeLine({ a, b, cls }: { a: number; b: number; cls: string }) {
  const p = px(a)
  const q = px(b)
  return <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={cls} />
}

// Decorative SVG: the frame in words lives in the live summary instead.
function ChainSVG({ frame }: { frame: ChainFrame }) {
  const tour = frame.tour
  const n = tour.length
  const chain = frame.chain
  const broken = chainBrokenEdges(chain)
  const addedInterior = chainAddedEdges(chain).slice(0, -1)
  const t1 = chain.length > 0 ? chain[0] : null
  const openEnd = chain.length > 0 ? chain[chain.length - 1] : null

  const tourEdges = Array.from(
    { length: n },
    (_, i) => [tour[i], tour[(i + 1) % n]] as [number, number],
  )

  // Second cycle of a rejected close: the smallest cycle.
  const subtour =
    frame.cycles && frame.cycles.length >= 2 ? frame.cycles[0] : null
  const subtourEdges: [number, number][] = subtour
    ? subtour.map((c, i) => [c, subtour[(i + 1) % subtour.length]])
    : []

  return (
    <svg
      viewBox="0 0 300 300"
      className="lk-chain-canvas"
      aria-hidden="true"
      focusable="false"
    >
      {/* Tour edges: dimmed during a chain, full once applied. */}
      {tourEdges.map(([a, b], i) => {
        const cls = frame.fullTour ? 'lk-tour-edge' : 'lk-tour-edge-dim'
        return <EdgeLine key={`t${i}`} a={a} b={b} cls={cls} />
      })}

      {/* Broken edges with an x mark. */}
      {!frame.fullTour &&
        broken.map(([a, b], i) => {
          const m = mid(a, b)
          return (
            <g key={`b${i}`}>
              <EdgeLine a={a} b={b} cls="lk-broken" />
              <CrossMark x={m.x} y={m.y} cls="lk-broken-mark" />
            </g>
          )
        })}

      {/* Added interior edges with a + mark. */}
      {!frame.fullTour &&
        addedInterior.map(([a, b], i) => {
          const m = mid(a, b)
          return (
            <g key={`a${i}`}>
              <EdgeLine a={a} b={b} cls="lk-added" />
              <PlusMark x={m.x} y={m.y} cls="lk-added-mark" />
            </g>
          )
        })}

      {/* Candidate probe: accent dotted with a rank tag (accepted) or muted with a g <= 0 badge (pruned). */}
      {!frame.fullTour &&
        frame.probeEdge &&
        frame.probeVerdict === 'accept' && (
          <g>
            <EdgeLine
              a={frame.probeEdge[0]}
              b={frame.probeEdge[1]}
              cls="lk-probe"
            />
            {frame.probeRank !== null && (
              <ProbeTag
                a={frame.probeEdge[0]}
                b={frame.probeEdge[1]}
                label={`rank ${frame.probeRank}`}
                cls="lk-probe-tag"
              />
            )}
          </g>
        )}
      {!frame.fullTour && frame.probeEdge && frame.probeVerdict === 'prune' && (
        <g>
          <EdgeLine
            a={frame.probeEdge[0]}
            b={frame.probeEdge[1]}
            cls="lk-pruned"
          />
          <EdgeTag
            a={frame.probeEdge[0]}
            b={frame.probeEdge[1]}
            label="g <= 0"
            cls="lk-prune-tag"
          />
        </g>
      )}

      {/* Skipped probes: muted dotted from the open end, with a reason tag. */}
      {!frame.fullTour &&
        frame.skipped.map((s, i) => (
          <g key={`s${i}`}>
            <EdgeLine a={s.openEnd} b={s.candidate} cls="lk-probe-skip" />
            <ProbeTag
              a={s.openEnd}
              b={s.candidate}
              label={skipReason(s.reason)}
              cls="lk-skip-tag"
            />
          </g>
        ))}

      {/* Closing edge. */}
      {!frame.fullTour && frame.closingEdge && (
        <g>
          <EdgeLine
            a={frame.closingEdge[0]}
            b={frame.closingEdge[1]}
            cls="lk-close"
          />
          <EdgeTag
            a={frame.closingEdge[0]}
            b={frame.closingEdge[1]}
            label="close"
            cls="lk-close-tag"
          />
        </g>
      )}

      {/* Popped edge. */}
      {!frame.fullTour && frame.poppedEdge && (
        <g>
          <EdgeLine
            a={frame.poppedEdge[0]}
            b={frame.poppedEdge[1]}
            cls="lk-popped"
          />
          <EdgeTag
            a={frame.poppedEdge[0]}
            b={frame.poppedEdge[1]}
            label="pop"
            cls="lk-pop-tag"
          />
        </g>
      )}

      {/* Second cycle of a rejected close. */}
      {!frame.fullTour &&
        subtourEdges.map(([a, b], i) => (
          <EdgeLine key={`c${i}`} a={a} b={b} cls="lk-cycle2" />
        ))}
      {!frame.fullTour && subtour && <CycleTag cities={subtour} />}

      {/* t1 ring and open-end marker. */}
      {!frame.fullTour && t1 !== null && (
        <circle
          cx={CHAIN_CITIES[t1][0]}
          cy={CHAIN_CITIES[t1][1]}
          r={8}
          className="lk-t1-ring"
        />
      )}
      {!frame.fullTour && openEnd !== null && (
        <circle
          cx={CHAIN_CITIES[openEnd][0]}
          cy={CHAIN_CITIES[openEnd][1]}
          r={4}
          className="lk-open-marker"
        />
      )}

      {/* City dots and labels. */}
      {CHAIN_CITIES.map(([cx, cy], i) => (
        <g key={`c${i}`}>
          <circle cx={cx} cy={cy} r={5} className="lk-city" />
          <text x={cx + 7} y={cy - 7} className="lk-city-label">
            {i}
          </text>
        </g>
      ))}
    </svg>
  )
}

function ProbeTag({
  a,
  b,
  label,
  cls,
}: {
  a: number
  b: number
  label: string
  cls: string
}) {
  const m = mid(a, b)
  return (
    <text x={m.x} y={m.y - 6} className={cls}>
      {label}
    </text>
  )
}

function EdgeTag({
  a,
  b,
  label,
  cls,
}: {
  a: number
  b: number
  label: string
  cls: string
}) {
  const m = mid(a, b)
  return (
    <text x={m.x} y={m.y - 7} className={cls}>
      {label}
    </text>
  )
}

function CycleTag({ cities }: { cities: number[] }) {
  const cx = cities.reduce((s, c) => s + CHAIN_CITIES[c][0], 0) / cities.length
  const cy = cities.reduce((s, c) => s + CHAIN_CITIES[c][1], 0) / cities.length
  return (
    <text x={cx} y={cy} className="lk-cycle-tag">
      {cities.length} city cycle
    </text>
  )
}

function skipReason(reason: string): string {
  switch (reason) {
    case 'used':
      return 'used'
    case 'tour-edge':
      return 'tour edge'
    case 'break-used':
      return 'break used'
    default:
      return reason
  }
}

// ── ILS tour canvas ──────────────────────────────────────────────────────────

interface TourSVGProps {
  tour: number[]
  swapEdges?: [number, number][] | null
  bestTour?: number[] | null
  bridgePoints?: [number, number, number] | null
  highlight?: 'swap' | 'bridge' | 'best' | null
  overlay?: string | null
}

function TourSVG({
  tour,
  swapEdges = null,
  bestTour = null,
  bridgePoints = null,
  highlight = null,
  overlay = null,
}: TourSVGProps) {
  const cities = CITIES
  const n = tour.length

  const tourEdges = Array.from({ length: n }, (_, i) => {
    const a = tour[i]
    const b = tour[(i + 1) % n]
    return { a, b, key: `${a}-${b}` }
  })
  const bestEdges = bestTour
    ? Array.from({ length: bestTour.length }, (_, i) => ({
        a: bestTour[i],
        b: bestTour[(i + 1) % bestTour.length],
        key: `b${bestTour[i]}-${bestTour[(i + 1) % bestTour.length]}`,
      }))
    : []

  return (
    <svg
      viewBox="0 0 300 300"
      className="lk-canvas"
      role="img"
      aria-label="TSP tour visualisation"
    >
      <rect x="0" y="0" width="300" height="300" className="lk-bg" />

      {bestEdges.map((e) => {
        const p = cities[e.a]
        const q = cities[e.b]
        return (
          <line
            key={e.key}
            x1={p[0]}
            y1={p[1]}
            x2={q[0]}
            y2={q[1]}
            className="lk-best-edge"
          />
        )
      })}

      {tourEdges.map((e) => {
        const p = cities[e.a]
        const q = cities[e.b]
        return (
          <line
            key={e.key}
            x1={p[0]}
            y1={p[1]}
            x2={q[0]}
            y2={q[1]}
            className={
              highlight === 'best'
                ? 'lk-tour-edge lk-tour-edge-best'
                : 'lk-tour-edge'
            }
          />
        )
      })}

      {swapEdges?.map(([a, b], idx) => {
        const p = cities[a]
        const q = cities[b]
        return (
          <line
            key={idx}
            x1={p[0]}
            y1={p[1]}
            x2={q[0]}
            y2={q[1]}
            className="lk-swap-edge"
          />
        )
      })}

      {bridgePoints?.map((cityId, idx) => {
        const p = cities[cityId]
        return (
          <circle
            key={idx}
            cx={p[0]}
            cy={p[1]}
            r="10"
            className="lk-bridge-circle"
          />
        )
      })}

      {cities.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="5" className="lk-city" />
      ))}

      {overlay && (
        <text x="150" y="155" className="lk-overlay">
          {overlay}
        </text>
      )}
    </svg>
  )
}

// ── Styles ───────────────────────────────────────────────────────────────────

const CSS = `
.lk-root {
  --lk-ink: var(--plate-ink);
  --lk-muted: var(--plate-muted);
  --lk-rule: var(--plate-rule);
  --lk-accent: var(--plate-accent);
  --lk-positive: var(--plate-positive);
  --lk-negative: var(--plate-negative);
  --lk-bg: var(--plate-bg);
  font-family: var(--font-sans);
  color: var(--plate-ink);
  max-width: 760px;
  box-sizing: border-box;
}
.lk-root * { box-sizing: border-box; }
.lk-mono { font-family: var(--font-mono); font-size: 0.85em; }

.lk-header { margin-bottom: 14px; }
.lk-title { font-size: 1.25rem; font-weight: 650; margin: 0 0 6px; line-height: 1.3; }
.lk-sub { margin: 0; color: var(--lk-muted); font-size: 0.92rem; line-height: 1.5; }

.lk-tabs { display: flex; gap: 6px; margin-bottom: 14px; border-bottom: 1px solid var(--lk-rule); }
.lk-tabbtn {
  background: transparent; border: none; color: var(--lk-muted);
  font-size: 0.9rem; padding: 8px 12px; cursor: pointer;
  border-bottom: 2px solid transparent; margin-bottom: -1px;
  font-family: inherit;
}
.lk-tabbtn:hover { color: var(--lk-ink); }
.lk-tabbtn-active { color: var(--lk-ink); border-bottom-color: var(--lk-accent); }

.lk-tab { display: flex; flex-direction: column; gap: 14px; }
@media (min-width: 620px) {
  .lk-tab { flex-direction: row; align-items: flex-start; }
  .lk-canvas-col { flex: 0 0 300px; }
  .lk-canvas { width: 300px; }
  .lk-prose { flex: 1 1 auto; min-width: 0; }
}

.lk-canvas { width: 100%; max-width: 300px; border-radius: 8px; border: 1px solid var(--lk-rule); display: block; }
.lk-bg { fill: var(--lk-bg); }
.lk-tour-edge { stroke: var(--lk-ink); stroke-width: 1.8; opacity: 0.55; fill: none; }
.lk-tour-edge-best { stroke: var(--lk-positive); opacity: 1; }
@media (prefers-reduced-motion: no-preference) {
  .lk-tour-edge { transition: stroke 0.25s ease; }
}
.lk-best-edge { stroke: var(--lk-muted); stroke-width: 1; stroke-dasharray: 4 3; opacity: 0.5; }
.lk-swap-edge { stroke: var(--lk-positive); stroke-width: 2.5; opacity: 0.9; }
.lk-bridge-circle { fill: none; stroke: var(--lk-negative); stroke-width: 2; stroke-dasharray: 4 3; opacity: 0.85; }
.lk-city { fill: var(--lk-accent); stroke: var(--lk-bg); stroke-width: 1.5; }
.lk-overlay {
  text-anchor: middle; dominant-baseline: middle;
  font-family: var(--font-sans); font-size: 13px; font-weight: 600;
  fill: var(--lk-ink); paint-order: stroke; stroke: var(--lk-bg); stroke-width: 4;
}

/* Chain canvas */
.lk-chain-canvas { width: 100%; max-width: 300px; border-radius: 8px; border: 1px solid var(--lk-rule); display: block; background: var(--lk-bg); }
.lk-tour-edge-dim { stroke: var(--lk-ink); stroke-width: 1.8; opacity: 0.22; fill: none; }
.lk-broken { stroke: var(--lk-negative); stroke-width: 2; stroke-dasharray: 5 4; fill: none; }
.lk-broken-mark { stroke: var(--lk-negative); fill: none; }
.lk-added { stroke: var(--lk-positive); stroke-width: 3; fill: none; }
.lk-added-mark { stroke: var(--lk-positive); fill: none; }
.lk-probe { stroke: var(--lk-accent); stroke-width: 2; stroke-dasharray: 2 4; fill: none; }
.lk-pruned { stroke: var(--lk-muted); stroke-width: 1.5; stroke-dasharray: 3 3; fill: none; }
.lk-probe-skip { stroke: var(--lk-muted); stroke-width: 1.5; stroke-dasharray: 2 4; fill: none; }
.lk-close { stroke: var(--lk-accent); stroke-width: 3.2; fill: none; }
.lk-popped { stroke: var(--lk-muted); stroke-width: 1.5; stroke-dasharray: 3 3; fill: none; }
.lk-cycle2 { stroke: var(--lk-negative); stroke-width: 1.5; stroke-dasharray: 3 3; fill: none; }
.lk-t1-ring { fill: none; stroke: var(--lk-accent); stroke-width: 2; }
.lk-open-marker { fill: var(--lk-ink); }
.lk-city-label { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-ink); }
.lk-probe-tag { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-accent); text-anchor: middle; }
.lk-prune-tag { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-muted); text-anchor: middle; }
.lk-skip-tag { font-family: var(--font-mono); font-size: 8px; fill: var(--lk-muted); text-anchor: middle; }
.lk-close-tag { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-accent); text-anchor: middle; }
.lk-pop-tag { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-muted); text-anchor: middle; }
.lk-cycle-tag { font-family: var(--font-mono); font-size: 9px; fill: var(--lk-negative); text-anchor: middle; }

.lk-prose p { margin: 0 0 10px; font-size: 0.92rem; line-height: 1.55; }
.lk-note { font-size: 0.85rem; color: var(--lk-muted); border-left: 2px solid var(--lk-rule); padding-left: 10px; }

.lk-controls { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; flex-wrap: wrap; }
.lk-btn {
  background: var(--lk-bg); color: var(--lk-ink); border: 1px solid var(--lk-rule);
  border-radius: 6px; padding: 6px 14px; font-size: 0.85rem; cursor: pointer;
  font-family: inherit;
}
.lk-btn:hover:not(:disabled) { border-color: var(--lk-accent); }
.lk-btn:disabled { opacity: 0.45; cursor: default; }
.lk-btn-primary { color: var(--lk-accent); border-color: var(--lk-accent); }
.lk-btn-active { color: var(--lk-accent); border-color: var(--lk-accent); }

.lk-stages { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.lk-stage-btn {
  background: var(--lk-bg); color: var(--lk-ink); border: 1px solid var(--lk-rule);
  border-radius: 6px; padding: 4px 10px; font-size: 0.78rem; cursor: pointer; font-family: inherit;
}
.lk-stage-btn:hover { border-color: var(--lk-accent); }
.lk-stage-btn[aria-pressed="true"] { border-color: var(--lk-accent); color: var(--lk-accent); font-weight: 600; }

.lk-mode-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.lk-mode-label { font-size: 0.82rem; }
.lk-mode { display: inline-flex; border: 1px solid var(--lk-rule); border-radius: 6px; overflow: hidden; }
.lk-mode-btn {
  background: var(--lk-bg); color: var(--lk-ink); border: 0;
  border-right: 1px solid var(--lk-rule); padding: 6px 12px;
  font-size: 0.82rem; font-family: inherit; cursor: pointer;
}
.lk-mode-btn:last-child { border-right: 0; }
.lk-mode-btn[aria-pressed="true"] { color: var(--lk-accent); font-weight: 600; }

.lk-stage-line { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; }
.lk-stage-label { font-weight: 650; font-size: 1rem; }
.lk-hint { color: var(--lk-muted); font-size: 0.75rem; }

.lk-token-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-bottom: 8px; font-family: var(--font-mono); font-size: 0.82rem; }
.lk-token-city { font-weight: 600; }
.lk-token-broken { color: var(--lk-negative); }
.lk-token-added { color: var(--lk-positive); }

.lk-callout { font-size: 0.82rem; color: var(--lk-ink); background: var(--lk-bg); border: 1px solid var(--lk-rule); border-radius: 6px; padding: 8px 10px; line-height: 1.5; margin-bottom: 8px; }
.lk-validity { font-size: 0.82rem; border-radius: 6px; padding: 8px 10px; line-height: 1.5; margin-bottom: 8px; }
.lk-validity-ok { background: var(--lk-bg); border: 1px solid var(--lk-rule); color: var(--lk-ink); }
.lk-validity-bad { border: 1px solid var(--lk-negative); color: var(--lk-negative); }

.lk-statgrid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 10px; }
.lk-statlabel { font-size: 0.72rem; color: var(--lk-muted); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 2px; }

.lk-compare { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 10px; }
.lk-compare-cell { border: 1px solid var(--lk-rule); border-radius: 6px; padding: 8px 10px; font-size: 0.82rem; }
.lk-compare-cell .lk-compare-title { font-weight: 650; margin-bottom: 4px; }
.lk-compare-cell p { margin: 2px 0; }

.lk-phase {
  display: inline-block; padding: 3px 10px; border-radius: 12px;
  font-size: 0.8rem; font-weight: 600; margin-bottom: 10px;
  background: var(--lk-bg); border: 1px solid var(--lk-rule); color: var(--lk-ink);
}
.lk-phase-bridge { border-color: var(--lk-negative); color: var(--lk-negative); }
.lk-phase-best   { border-color: var(--lk-positive); color: var(--lk-positive); }
.lk-phase-pass   { border-color: var(--lk-accent); color: var(--lk-accent); }

.lk-footer { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 16px; padding-top: 10px; border-top: 1px solid var(--lk-rule); color: var(--lk-muted); }

.lk-canvas-col { display: flex; flex-direction: column; gap: 6px; }
.lk-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; padding: 6px 8px; background: var(--lk-bg); border-radius: 6px; border: 1px solid var(--lk-rule); }
.lk-legend-item { display: flex; align-items: center; gap: 5px; font-size: 0.75rem; color: var(--lk-muted); white-space: nowrap; }
.lk-legend-item svg { margin-right: 2px; }

.lk-status { min-height: 1.5em; margin-bottom: 6px; font-size: 0.82rem; font-style: italic; color: var(--lk-muted); }
.lk-status-swap { color: var(--lk-positive); font-style: normal; font-weight: 500; }
.lk-status-best { color: var(--lk-positive); font-style: normal; font-weight: 600; }
.lk-status-bridge { color: var(--lk-negative); font-style: normal; font-weight: 500; }
.lk-status-done  { color: var(--lk-ink); font-style: normal; font-weight: 500; }

.lk-summary {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

.lk-chain-tab { display: flex; flex-direction: column; gap: 14px; }
.lk-chain-controls-top { display: none; }
@media (min-width: 620px) {
  .lk-chain-tab { flex-direction: row; align-items: flex-start; }
  .lk-chain-panel { flex: 1 1 auto; min-width: 0; }
}
@media (max-width: 619px) {
  .lk-stages { flex-wrap: nowrap; overflow-x: auto; max-width: 100%; }
  .lk-stage-btn { flex: 0 0 auto; white-space: nowrap; }
  .lk-chain-controls-top { display: block; }
  .lk-chain-controls-bottom { display: none; }
}
`

// ── Controls ─────────────────────────────────────────────────────────────────

interface ChainControlsProps {
  done: boolean
  canStepBack: boolean
  running: boolean
  onStepBack: () => void
  onStep: () => void
  onRun: () => void
  onReset: () => void
}

function ChainControls({
  done,
  canStepBack,
  running,
  onStepBack,
  onStep,
  onRun,
  onReset,
}: ChainControlsProps) {
  return (
    <div className="lk-controls">
      <button className="lk-btn" onClick={onStepBack} disabled={!canStepBack}>
        Back
      </button>
      <button
        className="lk-btn lk-btn-primary"
        onClick={onStep}
        disabled={done}
      >
        Step forward
      </button>
      <button
        className={'lk-btn' + (running ? ' lk-btn-active' : '')}
        onClick={onRun}
        disabled={done && !running}
      >
        {running ? 'Pause' : 'Run'}
      </button>
      <button className="lk-btn" onClick={onReset}>
        Reset
      </button>
    </div>
  )
}

interface ILSControlsProps {
  done: boolean
  canStepBack: boolean
  onStepBack: () => void
  onStep: () => void
  onReset: () => void
}

function ILSControls({
  done,
  canStepBack,
  onStepBack,
  onStep,
  onReset,
}: ILSControlsProps) {
  return (
    <div className="lk-controls">
      <button className="lk-btn" onClick={onStepBack} disabled={!canStepBack}>
        Back
      </button>
      <button
        className="lk-btn lk-btn-primary"
        onClick={onStep}
        disabled={done}
      >
        Step forward
      </button>
      <button className="lk-btn" onClick={onReset}>
        Reset
      </button>
    </div>
  )
}

// ── StatsPanel ───────────────────────────────────────────────────────────────

interface StatEntry {
  label: string
  value: string | number
}

function StatsPanel({ stats }: { stats: StatEntry[] }) {
  return (
    <div className="lk-statgrid">
      {stats.map(({ label, value }) => (
        <div key={label}>
          <div className="lk-statlabel">{label}</div>
          <div className="lk-mono">
            {typeof value === 'number'
              ? Number.isInteger(value)
                ? value
                : value.toFixed(1)
              : value}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Phase indicator (ILS) ────────────────────────────────────────────────────

function PhaseIndicator({ phase }: { phase: string }) {
  const cls = phase.includes('bridge')
    ? 'lk-phase-bridge'
    : phase.includes('best') || phase.includes('New')
      ? 'lk-phase-best'
      : phase.includes('LK')
        ? 'lk-phase-pass'
        : ''
  return <div className={`lk-phase ${cls}`}>{phase}</div>
}

// ── Legends ──────────────────────────────────────────────────────────────────

function ChainLegend() {
  return (
    <div className="lk-legend" role="group" aria-label="Chain legend">
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-negative)" dash="5 4" width={2} />
        Broken edge
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-positive)" dash="0" width={3} />
        Added edge
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-accent)" dash="2 4" width={2} />
        Candidate probe
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-accent)" dash="0" width={3} />
        Closing edge
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-muted)" dash="3 3" width={1.5} />
        Pruned / popped
      </span>
    </div>
  )
}

function ILSLegend() {
  return (
    <div className="lk-legend" role="group" aria-label="ILS legend">
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-ink)" dash="0" width={2} />
        Tour
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-positive)" dash="0" width={2.5} />
        Added edges
      </span>
      <span className="lk-legend-item">
        <LegendLine stroke="var(--lk-muted)" dash="4 3" width={1} />
        Best tour
      </span>
      <span className="lk-legend-item">
        <svg width="16" height="16">
          <circle
            cx="8"
            cy="8"
            r="5"
            fill="none"
            stroke="var(--lk-negative)"
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
        </svg>
        Bridge cut
      </span>
    </div>
  )
}

function LegendLine({
  stroke,
  dash,
  width,
}: {
  stroke: string
  dash: string
  width: number
}) {
  return (
    <svg width="22" height="10">
      <line
        x1="1"
        y1="5"
        x2="21"
        y2="5"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash === '0' ? undefined : dash}
      />
    </svg>
  )
}

// ── ILS status line ──────────────────────────────────────────────────────────

function ILSStatusLine({ frame }: { frame: ILSFrame }) {
  const cls = frame.overlay
    ? 'lk-status-done'
    : frame.highlight === 'best'
      ? 'lk-status-best'
      : frame.highlight === 'bridge'
        ? 'lk-status-bridge'
        : frame.highlight === 'swap'
          ? 'lk-status-swap'
          : ''
  const msg =
    frame.overlay ??
    (frame.highlight === 'best'
      ? 'New best tour found: improved'
      : frame.highlight === 'bridge'
        ? 'Double-bridge kick applied: escaping the local optimum'
        : frame.highlight === 'swap'
          ? 'Chain applied: tour improved'
          : frame.phase === 'Plateau'
            ? `Plateau ${frame.plateauCount} of 5: no improvement, will kick again`
            : frame.phase === 'Local optimum'
              ? 'Local optimum reached: comparing to best tour'
              : 'Running the LK chain pass...')
  return <div className={`lk-status ${cls}`}>{msg}</div>
}

// ── Chain tab ────────────────────────────────────────────────────────────────

function ChainTab() {
  const [mode, setMode] = useState<ChainMode>('lk5')
  const frames = useMemo(() => buildChainFrames(mode), [mode])
  const [idx, setIdx] = useState(0)
  const [running, setRunning] = useState(false)

  const lastIndex = Math.max(0, frames.length - 1)
  const safeIndex = Math.min(idx, lastIndex)
  const frame = frames[safeIndex]
  const done = frames.length === 0 || safeIndex >= lastIndex

  const stepForward = useCallback(() => {
    setIdx((i) => Math.min(i + 1, lastIndex))
    setRunning(false)
  }, [lastIndex])

  const stepBack = useCallback(() => {
    setIdx((i) => Math.max(i - 1, 0))
    setRunning(false)
  }, [])

  const run = useCallback(() => {
    setRunning((r) => !r)
  }, [])

  const reset = useCallback(() => {
    setRunning(false)
    setIdx(0)
  }, [])

  const jumpToStage = useCallback(
    (stage: number) => {
      const first = frames.findIndex((f) => f.stage === stage)
      if (first >= 0) setIdx(first)
      setRunning(false)
    },
    [frames],
  )

  const changeMode = useCallback(
    (next: ChainMode) => {
      if (next === mode) return
      setRunning(false)
      setIdx(0)
      setMode(next)
    },
    [mode],
  )

  useEffect(() => {
    if (!running) return
    if (frames.length === 0 || safeIndex >= lastIndex) {
      setRunning(false)
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setIdx(lastIndex)
      setRunning(false)
      return
    }
    const id = window.setTimeout(() => setIdx((i) => i + 1), 700)
    return () => window.clearTimeout(id)
  }, [running, safeIndex, lastIndex, frames.length])

  // The storyboard depends on the pinned fixture; if a future fixture change
  // breaks it, render a short fallback instead of crashing on frames[-1]. The
  // hooks above run unconditionally so hook order never changes between renders.
  if (frames.length === 0) {
    return (
      <div className="lk-chain-tab">
        <p className="lk-note">
          This storyboard could not be built for the pinned fixture.
        </p>
      </div>
    )
  }

  const stats: StatEntry[] = [
    { label: 'Stage', value: `${frame.stageName}` },
    { label: 'Depth', value: String(frame.depth) },
    frame.stage === 6
      ? {
          label: 'Improvement',
          value:
            frame.improvement !== null
              ? fmtSigned(frame.improvement)
              : 'no move',
        }
      : { label: 'Gain', value: fmtSigned(frame.gain) },
    {
      label: 'Chain',
      value: frame.chain.length > 0 ? frame.chain.join(' ') : 'none',
    },
    { label: 'Tour length', value: fmt2(frame.tourLength) },
    { label: 'Prunes', value: String(frame.prunes) },
    { label: 'Backtracks', value: String(frame.backtracks) },
    { label: 'Roots tried', value: String(frame.rootsTried) },
  ]

  const tokens: Array<{ text: string; cls: string }> = []
  for (let i = 0; i < frame.chain.length; i++) {
    tokens.push({ text: String(frame.chain[i]), cls: 'lk-token-city' })
    if (i < frame.chain.length - 1) {
      const broken = i % 2 === 0
      tokens.push({
        text: broken ? '-x-' : '-+-',
        cls: broken ? 'lk-token-broken' : 'lk-token-added',
      })
    }
  }

  const controlsProps: ChainControlsProps = {
    done,
    canStepBack: safeIndex > 0,
    running,
    onStepBack: stepBack,
    onStep: stepForward,
    onRun: run,
    onReset: reset,
  }

  return (
    <div className="lk-chain-tab">
      <div className="lk-canvas-col">
        <ChainSVG frame={frame} />
        <div className="lk-chain-controls-top">
          <ChainControls {...controlsProps} />
        </div>
        <ChainLegend />
      </div>
      <div className="lk-chain-panel">
        <div className="lk-stage-line">
          <span className="lk-stage-label">
            Stage {frame.stage}: {frame.stageName}
          </span>
          <span className="lk-hint">
            frame {safeIndex + 1}/{frames.length}
          </span>
        </div>

        <nav className="lk-stages" aria-label="Storyboard stages">
          {CHAIN_STAGES.map((name, i) => (
            <button
              key={name}
              type="button"
              className="lk-stage-btn"
              aria-pressed={frame.stage === i + 1}
              onClick={() => jumpToStage(i + 1)}
            >
              {i + 1}. {name}
            </button>
          ))}
        </nav>

        <div className="lk-mode-row">
          <span className="lk-mode-label" id="lk-mode-label">
            Depth
          </span>
          <div className="lk-mode" role="group" aria-labelledby="lk-mode-label">
            <button
              type="button"
              className="lk-mode-btn"
              aria-pressed={mode === 'lk5'}
              onClick={() => changeMode('lk5')}
            >
              Depth-5 LK
            </button>
            <button
              type="button"
              className="lk-mode-btn"
              aria-pressed={mode === 'lk1'}
              onClick={() => changeMode('lk1')}
            >
              Depth-1 (2-opt baseline)
            </button>
          </div>
        </div>

        <div className="lk-token-strip">
          {tokens.map((t, i) => (
            <span key={i} className={t.cls}>
              {t.text}
            </span>
          ))}
        </div>

        <div className="lk-callout">{frame.callout}</div>

        {frame.event === 'validate' && (
          <div className="lk-validity lk-validity-ok">
            Valid: a single cycle of {frame.tour.length} cities.
          </div>
        )}
        {frame.event === 'reject' &&
          frame.cycles &&
          frame.cycles.length >= 2 && (
            <div className="lk-validity lk-validity-bad">
              Rejected: the close splits the tour into a{' '}
              {frame.cycles[0].length}
              -city cycle and a {frame.cycles[1].length}-city cycle. Root
              abandoned.
            </div>
          )}

        <div className="lk-chain-controls-bottom">
          <ChainControls {...controlsProps} />
        </div>

        <StatsPanel stats={stats} />

        {frame.stage === 6 && frame.compare && (
          <ComparisonTable frame={frame} />
        )}

        <p className="lk-summary" role="status" aria-live="polite">
          {frame.summary}
        </p>
      </div>
    </div>
  )
}

function ComparisonTable({ frame }: { frame: ChainFrame }) {
  const c = frame.compare
  if (!c) return null
  const depth1Label = c.depth1.found
    ? 'found a move'
    : `${c.depth1.roots} roots, no move`
  const depth5 = c.depth5
  const depth5Label = depth5.found
    ? `improved by ${fmtSigned(depth5.improvement ?? 0)}`
    : 'no move'
  const rescanLabel = c.depth5Rescan.found
    ? 'rescan of the new tour: found a further move'
    : 'rescan of the new tour: no further move'
  return (
    <div className="lk-compare">
      <div className="lk-compare-cell">
        <div className="lk-compare-title">Depth-1 (2-opt baseline)</div>
        <p>Same tour: {depth1Label}</p>
        <p>Length stays {fmt2(c.depth1.length)}</p>
      </div>
      <div className="lk-compare-cell">
        <div className="lk-compare-title">Depth-5 LK</div>
        <p>{depth5Label}</p>
        {depth5.newLength !== null && (
          <p>New length {fmt2(depth5.newLength)}</p>
        )}
        <p>{rescanLabel}</p>
      </div>
    </div>
  )
}

// ── ILS tab ──────────────────────────────────────────────────────────────────

const ILS_RAND_SEED = 2026

function ILSTab() {
  const frames = useMemo(
    () => computeILSFrames(INIT_TOUR, DIST, 30, 5, lcgRand(ILS_RAND_SEED)),
    [],
  )
  const [idx, setIdx] = useState(0)

  const frame: ILSFrame = frames[Math.min(idx, frames.length - 1)]
  const done = idx >= frames.length - 1

  const handleStep = useCallback(() => {
    setIdx((i) => Math.min(i + 1, frames.length - 1))
  }, [frames])
  const handleStepBack = useCallback(
    () => setIdx((i) => Math.max(0, i - 1)),
    [],
  )
  const handleReset = useCallback(() => setIdx(0), [])

  return (
    <div className="lk-tab">
      <div className="lk-canvas-col">
        <TourSVG
          tour={frame.tour}
          bestTour={frame.bestTour}
          swapEdges={frame.swapEdges}
          bridgePoints={frame.bridgePoints}
          highlight={frame.highlight}
          overlay={frame.overlay}
        />
        <ILSLegend />
      </div>
      <div className="lk-prose">
        <PhaseIndicator phase={frame.phase} />
        <ILSControls
          done={done}
          canStepBack={idx > 0}
          onStepBack={handleStepBack}
          onStep={handleStep}
          onReset={handleReset}
        />
        <ILSStatusLine frame={frame} />
        <StatsPanel
          stats={[
            { label: 'Current dist', value: frame.currentDist },
            { label: 'Best dist', value: frame.bestDist },
            { label: 'Epoch', value: frame.restarts },
            { label: `Plateau (limit ${5})`, value: frame.plateauCount },
            { label: 'Step', value: `${idx + 1} / ${frames.length}` },
          ]}
        />
        <p className="lk-note">
          Highlighted tour = best found so far. Dashed circles mark the
          double-bridge cut points.
        </p>
      </div>
    </div>
  )
}

// ── LKExplainer root ─────────────────────────────────────────────────────────

type TabId = 'chain' | 'ils'

const TABS: { id: TabId; label: string }[] = [
  { id: 'chain', label: 'LK Chain' },
  { id: 'ils', label: 'Double-Bridge ILS' },
]

function handleTabKeyDown(
  e: { key: string; preventDefault: () => void },
  id: TabId,
  setTab: (id: TabId) => void,
) {
  const idx = TABS.findIndex((t) => t.id === id)
  let next: TabId | null = null
  if (e.key === 'ArrowRight') next = TABS[(idx + 1) % TABS.length].id
  else if (e.key === 'ArrowLeft')
    next = TABS[(idx - 1 + TABS.length) % TABS.length].id
  else if (e.key === 'Home') next = TABS[0].id
  else if (e.key === 'End') next = TABS[TABS.length - 1].id
  if (next !== null) {
    e.preventDefault()
    setTab(next)
    const el = document.getElementById(`lk-tab-${next}`)
    if (el) el.focus()
  }
}

export default function LKExplainer() {
  const [tab, setTab] = useState<TabId>('chain')

  return (
    <div className="lk-root">
      <style>{CSS}</style>
      <header className="lk-header">
        <h2 className="lk-title">Lin-Kernighan ILS: interactive explainer</h2>
        <p className="lk-sub">
          LK Chain steps through one sequential chain search on a pinned tour.
          Double-Bridge ILS adds double-bridge kicks to escape local optima.
        </p>
      </header>

      <div className="lk-tabs" role="tablist" aria-label="Explainer tabs">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            id={`lk-tab-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls={`lk-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={'lk-tabbtn' + (tab === id ? ' lk-tabbtn-active' : '')}
            onClick={() => setTab(id)}
            onKeyDown={(e) => handleTabKeyDown(e, id, setTab)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Keep both tabs mounted so per-tab playback state is preserved. */}
      <div
        id="lk-panel-chain"
        role="tabpanel"
        aria-labelledby="lk-tab-chain"
        hidden={tab !== 'chain'}
      >
        <ChainTab />
      </div>
      <div
        id="lk-panel-ils"
        role="tabpanel"
        aria-labelledby="lk-tab-ils"
        hidden={tab !== 'ils'}
      >
        <ILSTab />
      </div>

      <footer className="lk-footer">
        <span className="lk-mono">
          cities: {tab === 'chain' ? CHAIN_CITIES.length : CITIES.length}
        </span>
        <span className="lk-mono">
          algorithm: sequential LK chain + double-bridge ILS
        </span>
      </footer>
    </div>
  )
}
