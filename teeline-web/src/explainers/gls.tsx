// teeline-web/src/explainers/gls.tsx
import { useState, useEffect, useMemo, useCallback, useRef } from 'preact/hooks'
import { MathText, Tex } from './math-text'
import {
  CITIES,
  S0,
  N,
  EPOCHS,
  DEFAULT_ALPHA,
  ALPHA_MIN,
  ALPHA_MAX,
  ALPHA_STEP,
  tourEdges,
  edgeKey,
  penaltyOf,
  penalizedPairs,
  computeUtilities,
  buildFrames,
  fmtSigned,
  fmtDelta1,
  fmtDeltaH,
  fmtPercent,
  moveArithmetic,
  OPTIMUM,
  STRIP_VERDICT_LABEL,
  type CityPair,
  type Frame,
  type StripRow,
  type UtilityRow,
} from './gls-algo'

const STAGES = [
  { id: 1, name: 'Local Optimum' },
  { id: 2, name: 'Edge Utilities' },
  { id: 3, name: 'Penalty Field' },
  { id: 4, name: 'Escape Move' },
  { id: 5, name: 'Cascade and Best Tracking' },
  { id: 6, name: 'Final Unpenalized Polish' },
] as const

const STAGE_NAMES = Object.fromEntries(
  STAGES.map((s) => [s.id, s.name]),
) as Record<number, string>

const VERDICT_SUMMARY: Record<string, string> = {
  improved: 'New best.',
  equal: 'Equals best.',
  'not-below': 'Best unchanged.',
}

const VIEW_W = 300
const VIEW_H = 260

function fmt1(x: number): string {
  return x.toFixed(1)
}

function fmt2(x: number): string {
  return x.toFixed(2)
}

/** The refund column value: 0 when a swap touches no penalized edge. */
function fmtRefund(lambda: number, deltaP: number): string {
  if (deltaP === 0) return '0'
  return fmtSigned(lambda * deltaP, 2)
}

function edgeLabel(e: CityPair): string {
  return `(${e[0]},${e[1]})`
}

/** Whether the device reports a real hover capability (not touch). */
function canHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(hover: hover)').matches === true
  )
}

function mid(
  a: CityPair,
  cities: [number, number][],
): { x: number; y: number } {
  const p = cities[a[0]]
  const q = cities[a[1]]
  return { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }
}

// ── Map ───────────────────────────────────────────────────────────────────────

interface TourMapProps {
  frame: Frame
  preview: StripRow | null
}

function TourMap({ frame, preview }: TourMapProps) {
  const tourKeys = new Set(
    tourEdges(frame.tour).map((e) => edgeKey(e[0], e[1])),
  )
  const moveRemoved = frame.move ? frame.move.removed : []
  const moveAdded = frame.move ? frame.move.added : []
  const moveRemovedKeys = new Set(moveRemoved.map((e) => edgeKey(e[0], e[1])))

  const penalizedEntries = penalizedPairs(frame.penalty)

  const penalizedOnTour = penalizedEntries.filter((e) =>
    tourKeys.has(edgeKey(e[0], e[1])),
  )
  const penalizedOffTour = penalizedEntries.filter(
    (e) =>
      !tourKeys.has(edgeKey(e[0], e[1])) &&
      !moveRemovedKeys.has(edgeKey(e[0], e[1])),
  )

  const previewRemoved = preview ? preview.removed : []
  const previewAdded = preview ? preview.added : []
  const previewRemovedKeys = new Set(
    previewRemoved.map((e) => edgeKey(e[0], e[1])),
  )
  const previewAddedKeys = new Set(previewAdded.map((e) => edgeKey(e[0], e[1])))

  // Remove preview edges from the normal tour draw so the overlay reads clearly.
  const tourDraw = tourEdges(frame.tour).filter((e) => {
    const k = edgeKey(e[0], e[1])
    return !previewRemovedKeys.has(k) && !previewAddedKeys.has(k)
  })

  const showLengths = frame.kind === 'baseline'

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="gls-map"
      aria-hidden="true"
      focusable="false"
    >
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="gls-map-bg" />

      {/* Tour edges. */}
      {tourDraw.map((e) => {
        const p = CITIES[e[0]]
        const q = CITIES[e[1]]
        const penalized = penaltyOf(frame.penalty, e[0], e[1]) > 0
        return (
          <line
            key={`t-${edgeKey(e[0], e[1])}`}
            x1={p[0]}
            y1={p[1]}
            x2={q[0]}
            y2={q[1]}
            className={
              penalized
                ? 'gls-edge gls-edge-penalized'
                : 'gls-edge gls-edge-tour'
            }
          />
        )
      })}

      {/* Off-tour penalized edges (dotted). */}
      {penalizedOffTour.map((e) => {
        const p = CITIES[e[0]]
        const q = CITIES[e[1]]
        const m = mid(e, CITIES)
        return (
          <g key={`off-${edgeKey(e[0], e[1])}`}>
            <line
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className="gls-edge gls-edge-offtour"
            />
            <text x={m.x} y={m.y - 6} className="gls-badge gls-badge-offtour">
              p={frame.penalty[edgeKey(e[0], e[1])]} off tour
            </text>
          </g>
        )
      })}

      {/* On-tour penalized badges. */}
      {penalizedOnTour.map((e) => {
        const m = mid(e, CITIES)
        return (
          <text
            key={`pb-${edgeKey(e[0], e[1])}`}
            x={m.x}
            y={m.y - 6}
            className="gls-badge gls-badge-ontour"
          >
            p={frame.penalty[edgeKey(e[0], e[1])]}
          </text>
        )
      })}

      {/* Removed edges (the applied move). */}
      {moveRemoved.map((e) => {
        const p = CITIES[e[0]]
        const q = CITIES[e[1]]
        const m = mid(e, CITIES)
        const penalized = penaltyOf(frame.penalty, e[0], e[1]) > 0
        return (
          <g key={`rm-${edgeKey(e[0], e[1])}`}>
            <line
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className="gls-edge gls-edge-removed"
            />
            <text x={m.x} y={m.y + 14} className="gls-tag gls-tag-removed">
              removed
            </text>
            {penalized && (
              <text x={m.x} y={m.y - 6} className="gls-badge gls-badge-removed">
                p={frame.penalty[edgeKey(e[0], e[1])]} off tour
              </text>
            )}
          </g>
        )
      })}

      {/* Added edges (the applied move). */}
      {moveAdded.map((e) => {
        const p = CITIES[e[0]]
        const q = CITIES[e[1]]
        const m = mid(e, CITIES)
        return (
          <g key={`ad-${edgeKey(e[0], e[1])}`}>
            <line
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className="gls-edge gls-edge-added"
            />
            <PlusMark x={m.x} y={m.y} cls="gls-plus" />
            <text x={m.x} y={m.y + 14} className="gls-tag gls-tag-added">
              added
            </text>
          </g>
        )
      })}

      {/* Preview overlay for an inspected swap. */}
      {preview && (
        <g className="gls-preview">
          {previewRemoved.map((e) => {
            const p = CITIES[e[0]]
            const q = CITIES[e[1]]
            return (
              <line
                key={`pv-${edgeKey(e[0], e[1])}`}
                x1={p[0]}
                y1={p[1]}
                x2={q[0]}
                y2={q[1]}
                className="gls-edge gls-edge-preview"
              />
            )
          })}
          {previewAdded.map((e) => {
            const p = CITIES[e[0]]
            const q = CITIES[e[1]]
            const m = mid(e, CITIES)
            return (
              <g key={`pa-${edgeKey(e[0], e[1])}`}>
                <line
                  x1={p[0]}
                  y1={p[1]}
                  x2={q[0]}
                  y2={q[1]}
                  className="gls-edge gls-edge-preview-add"
                />
                <PlusMark x={m.x} y={m.y} cls="gls-plus" />
              </g>
            )
          })}
          <text
            x={VIEW_W - 12}
            y={18}
            className="gls-tag gls-tag-preview"
            textAnchor="end"
          >
            preview
          </text>
        </g>
      )}

      {/* Edge length labels on the baseline frame. */}
      {showLengths &&
        tourDraw.map((e) => {
          const m = mid(e, CITIES)
          const d = Math.hypot(
            CITIES[e[0]][0] - CITIES[e[1]][0],
            CITIES[e[0]][1] - CITIES[e[1]][1],
          )
          return (
            <text
              key={`len-${edgeKey(e[0], e[1])}`}
              x={m.x}
              y={m.y - 4}
              className="gls-len"
            >
              {d.toFixed(1)}
            </text>
          )
        })}

      {/* City dots and labels. */}
      {CITIES.map(([cx, cy], i) => (
        <g key={`c${i}`}>
          <circle cx={cx} cy={cy} r={5} className="gls-city" />
          <text x={cx + 7} y={cy - 7} className="gls-city-label">
            {i}
          </text>
        </g>
      ))}
    </svg>
  )
}

function PlusMark({ x, y, cls }: { x: number; y: number; cls: string }) {
  const s = 4
  return (
    <g className={cls} strokeWidth={1.8} strokeLinecap="round">
      <line x1={x - s} y1={y} x2={x + s} y2={y} />
      <line x1={x} y1={y - s} x2={x} y2={y + s} />
    </g>
  )
}

function BestInset({ frame }: { frame: Frame }) {
  return (
    <figure className="gls-best">
      <figcaption className="gls-best-title">best (true cost)</figcaption>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="gls-best-map"
        aria-hidden="true"
        focusable="false"
      >
        {tourEdges(frame.bestTour).map((e) => {
          const p = CITIES[e[0]]
          const q = CITIES[e[1]]
          return (
            <line
              key={`b-${edgeKey(e[0], e[1])}`}
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className="gls-best-edge"
            />
          )
        })}
        {CITIES.map(([cx, cy], i) => (
          <circle
            key={`bc${i}`}
            cx={cx}
            cy={cy}
            r={3}
            className="gls-best-city"
          />
        ))}
      </svg>
      <div className="gls-best-cost gls-mono">{fmt1(frame.bestG)}</div>
    </figure>
  )
}

// ── S0 candidate preview (Stage 4) ────────────────────────────────────────────

function S0PreviewMap({
  row,
  penalty,
}: {
  row: StripRow | null
  penalty: Record<string, number>
}) {
  const removedKeys = new Set(
    (row?.removed ?? []).map((e) => edgeKey(e[0], e[1])),
  )
  const tourDraw = tourEdges(S0).filter(
    (e) => !removedKeys.has(edgeKey(e[0], e[1])),
  )
  return (
    <figure className="gls-s0-preview">
      <figcaption className="gls-s0-preview-title">
        candidate preview on s0
      </figcaption>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="gls-s0-preview-map"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          x={0}
          y={0}
          width={VIEW_W}
          height={VIEW_H}
          className="gls-map-bg"
        />
        {tourDraw.map((e) => {
          const p = CITIES[e[0]]
          const q = CITIES[e[1]]
          const penalized = (penalty[edgeKey(e[0], e[1])] ?? 0) > 0
          return (
            <line
              key={`t-${edgeKey(e[0], e[1])}`}
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className={
                penalized
                  ? 'gls-edge gls-edge-penalized'
                  : 'gls-edge gls-edge-tour'
              }
            />
          )
        })}
        {row?.removed.map((e) => {
          const p = CITIES[e[0]]
          const q = CITIES[e[1]]
          return (
            <line
              key={`rm-${edgeKey(e[0], e[1])}`}
              x1={p[0]}
              y1={p[1]}
              x2={q[0]}
              y2={q[1]}
              className="gls-edge gls-edge-removed"
            />
          )
        })}
        {row?.added.map((e) => {
          const p = CITIES[e[0]]
          const q = CITIES[e[1]]
          const m = mid(e, CITIES)
          return (
            <g key={`ad-${edgeKey(e[0], e[1])}`}>
              <line
                x1={p[0]}
                y1={p[1]}
                x2={q[0]}
                y2={q[1]}
                className="gls-edge gls-edge-added"
              />
              <PlusMark x={m.x} y={m.y} cls="gls-plus" />
            </g>
          )
        })}
        {CITIES.map(([cx, cy], i) => (
          <g key={`c${i}`}>
            <circle cx={cx} cy={cy} r={5} className="gls-city" />
            <text x={cx + 7} y={cy - 7} className="gls-city-label">
              {i}
            </text>
          </g>
        ))}
        {!row && (
          <text x={VIEW_W / 2} y={VIEW_H / 2} className="gls-s0-preview-hint">
            hover or select a candidate
          </text>
        )}
      </svg>
    </figure>
  )
}

// ── h gauge ───────────────────────────────────────────────────────────────────

function HGauge({ frame }: { frame: Frame }) {
  const g = frame.g
  const slice = frame.lambda * frame.onTourSum
  const h = frame.h
  const total = Math.max(h, g, 1)
  const gPct = (g / total) * 100
  const slicePct = (slice / total) * 100
  return (
    <div className="gls-gauge" role="group" aria-label="Augmented cost h">
      <div className="gls-gauge-bar">
        <div className="gls-gauge-g" style={{ width: `${gPct}%` }} />
        <div className="gls-gauge-slice" style={{ width: `${slicePct}%` }} />
      </div>
      <div className="gls-gauge-legend gls-mono">
        <span>g {fmt1(g)}</span>
        <span>
          <Tex tex="\lambda \sum p" /> {fmt1(slice)}
        </span>
        <span>h {fmt1(h)}</span>
      </div>
    </div>
  )
}

// ── Chart ─────────────────────────────────────────────────────────────────────

function Chart({
  frame,
  full,
  payoff,
}: {
  frame: Frame
  full: Frame
  payoff: { polishedG: number; deltaG: number; pct: number }
}) {
  const W = 360
  const H = 150
  const padL = 26
  const padR = 128
  const padT = 10
  const padB = 18

  const last = frame.chart[frame.chart.length - 1]
  if (!last) return null
  const usePolished = frame.kind === 'summary' || frame.kind === 'polish'
  const bestValue = usePolished ? payoff.polishedG : last.best

  let min = Infinity
  let max = -Infinity
  for (const p of full.chart) {
    min = Math.min(min, p.g, p.h, p.best)
    max = Math.max(max, p.g, p.h, p.best)
  }
  // The best label reports the polished cost on the polish/summary frames, which
  // can sit outside the pre-polish best series; include it so the label matches.
  min = Math.min(min, bestValue)
  max = Math.max(max, bestValue)
  const span = max - min || 1

  const x = (epoch: number) => padL + (epoch / EPOCHS) * (W - padL - padR)
  const y = (v: number) => padT + (1 - (v - min) / span) * (H - padT - padB)

  const line = (key: 'g' | 'h' | 'best') =>
    frame.chart.map((p) => `${x(p.epoch)},${y(p[key])}`).join(' ')

  const bestLabel = usePolished
    ? `best ${fmt1(bestValue)} (${fmtDelta1(payoff.deltaG)}, ${fmtPercent(payoff.pct)})`
    : `best ${fmt1(bestValue)}`

  const labelX = x(last.epoch) + 4

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="gls-chart"
      aria-hidden="true"
      focusable="false"
    >
      {[0, 1, 2, 3, 4, 5, 6].map((epoch) => (
        <line
          key={`grid-${epoch}`}
          x1={x(epoch)}
          y1={padT}
          x2={x(epoch)}
          y2={H - padB}
          className="gls-chart-grid"
        />
      ))}
      {frame.chart.length > 1 && (
        <g>
          <polyline points={line('g')} className="gls-chart-g" />
          <polyline points={line('h')} className="gls-chart-h" />
          <polyline points={line('best')} className="gls-chart-best" />
        </g>
      )}
      {frame.chart.map((p) => (
        <g key={`pt-${p.epoch}`}>
          <circle
            cx={x(p.epoch)}
            cy={y(p.g)}
            r={3}
            className="gls-chart-g-mark"
          />
          <path
            d={trianglePath(x(p.epoch), y(p.h))}
            className="gls-chart-h-mark"
          />
          <rect
            x={x(p.epoch) - 3}
            y={y(p.best) - 3}
            width={6}
            height={6}
            className="gls-chart-best-mark"
          />
        </g>
      ))}
      {/* End labels stacked in the reserved right margin so coincident series
          never overlap; each is tied to its line by colour and series name. */}
      <g className="gls-chart-labels">
        <text x={labelX} y={18} className="gls-chart-label gls-chart-g-label">
          g {fmt1(last.g)}
        </text>
        <text x={labelX} y={34} className="gls-chart-label gls-chart-h-label">
          h {fmt1(last.h)}
        </text>
        <text
          x={labelX}
          y={50}
          className="gls-chart-label gls-chart-best-label"
        >
          {bestLabel}
        </text>
      </g>
      {/* Vertical rule on the current epoch. */}
      <line
        x1={x(Math.min(frame.epoch, EPOCHS))}
        y1={padT}
        x2={x(Math.min(frame.epoch, EPOCHS))}
        y2={H - padB}
        className="gls-chart-rule"
      />
      {[0, 1, 2, 3, 4, 5, 6].map((epoch) => (
        <text
          key={`ax-${epoch}`}
          x={x(epoch)}
          y={H - 5}
          className="gls-chart-axis"
          textAnchor="middle"
        >
          {epoch}
        </text>
      ))}
    </svg>
  )
}

function trianglePath(cx: number, cy: number): string {
  return `M ${cx} ${cy - 4} L ${cx + 4} ${cy + 3} L ${cx - 4} ${cy + 3} Z`
}

// ── Swap strip ────────────────────────────────────────────────────────────────

function SwapStrip({
  frame,
  inspectedKey,
  onInspect,
  onHover,
}: {
  frame: Frame
  inspectedKey: string | null
  onInspect: (row: StripRow) => void
  onHover: (row: StripRow | null) => void
}) {
  if (!frame.strip) return null
  return (
    <div className="gls-strip" role="group" aria-label="Candidate swaps">
      <div className="gls-strip-head">
        <span>Swap</span>
        <span>
          <Tex tex="\Delta g" />
        </span>
        <span>
          <Tex tex="\lambda \cdot \Delta p" />
        </span>
        <span>
          <Tex tex="\Delta h" />
        </span>
        <span>verdict</span>
      </div>
      {frame.strip.map((row, i) => {
        const key = String(i)
        return (
          <button
            key={key}
            type="button"
            className={`gls-strip-row${inspectedKey === key ? ' gls-strip-row-active' : ''}`}
            aria-pressed={inspectedKey === key}
            aria-label={`Swap ${edgeLabel(row.removed[0])},${edgeLabel(row.removed[1])} to ${edgeLabel(row.added[0])},${edgeLabel(row.added[1])}: Delta g ${fmtDelta1(row.deltaG)}, Delta h ${fmtDeltaH(row.deltaH)}, ${STRIP_VERDICT_LABEL[row.verdict]}`}
            onMouseEnter={() => {
              if (canHover()) onHover(row)
            }}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(row)}
            onBlur={() => onHover(null)}
            onClick={() => onInspect(row)}
          >
            <span className="gls-mono gls-strip-swap">
              {edgeLabel(row.removed[0])},{edgeLabel(row.removed[1])} →{' '}
              {edgeLabel(row.added[0])},{edgeLabel(row.added[1])}
            </span>
            <span className="gls-mono gls-strip-metric">
              <span className="gls-strip-cell-label">
                <Tex tex="\Delta g" />
              </span>
              {fmtDelta1(row.deltaG)}
            </span>
            <span className="gls-mono gls-strip-metric">
              <span className="gls-strip-cell-label">
                <Tex tex="\lambda \cdot \Delta p" />
              </span>
              {fmtRefund(frame.lambda, row.deltaP)}
            </span>
            <span
              className={`gls-mono gls-strip-metric${row.deltaH < 0 ? ' gls-neg' : ''}`}
            >
              <span className="gls-strip-cell-label">
                <Tex tex="\Delta h" />
              </span>
              {fmtDeltaH(row.deltaH)}
            </span>
            <span className={`gls-verdict gls-verdict-${row.verdict}`}>
              {STRIP_VERDICT_LABEL[row.verdict]}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ── Utility table ─────────────────────────────────────────────────────────────

function UtilityTable({ frame }: { frame: Frame }) {
  if (frame.kind === 'summary') {
    // Post-run table: on-tour penalized edges and off-tour penalties.
    const tourKeys = new Set(
      tourEdges(frame.tour).map((e) => edgeKey(e[0], e[1])),
    )
    const onTour = computeUtilities(frame.tour, frame.penalty).filter(
      (u) => u.penalty > 0,
    )
    const offTour = penalizedPairs(frame.penalty).filter(
      (e) => !tourKeys.has(edgeKey(e[0], e[1])),
    )
    return (
      <div className="gls-utility">
        <div className="gls-utility-title">Post-run utilities (p retained)</div>
        <table className="gls-utility-table">
          <thead>
            <tr>
              <th scope="col">Edge</th>
              <th scope="col">Cost</th>
              <th scope="col">p</th>
              <th scope="col">Utility</th>
            </tr>
          </thead>
          <tbody>
            {onTour.map((u) => (
              <tr key={`u-${edgeKey(u.edge[0], u.edge[1])}`}>
                <td className="gls-mono">{edgeLabel(u.edge)}</td>
                <td className="gls-mono">{fmt1(u.length)}</td>
                <td className="gls-mono">{u.penalty}</td>
                <td className="gls-mono">{fmt1(u.utility)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="gls-utility-off">
          Off-tour penalties:{' '}
          {offTour.length > 0
            ? offTour.map((e) => edgeLabel(e)).join(', ')
            : 'none'}
        </div>
      </div>
    )
  }

  if (!frame.utilities) return null
  const max = Math.max(...frame.utilities.map((u) => u.utility))
  const sorted = [...frame.utilities].sort((a, b) => b.utility - a.utility)
  const title =
    frame.kind === 'penalize'
      ? 'Ranking before this penalty ($u = c / (1 + p)$)'
      : 'Edge utilities $u = c / (1 + p)$'
  return (
    <div className="gls-utility">
      <div className="gls-utility-title">
        <MathText text={title} />
      </div>
      <table className="gls-utility-table">
        <thead>
          <tr>
            <th scope="col">Edge</th>
            <th scope="col">Length</th>
            <th scope="col">p</th>
            <th scope="col">Utility</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((u) => (
            <tr key={`u-${edgeKey(u.edge[0], u.edge[1])}`}>
              <td
                className={`gls-mono${u.utility === max ? ' gls-utility-max' : ''}`}
              >
                {edgeLabel(u.edge)}
              </td>
              <td className="gls-mono">{fmt2(u.length)}</td>
              <td className="gls-mono">{u.penalty}</td>
              <td
                className={`gls-mono${u.utility === max ? ' gls-utility-max' : ''}`}
              >
                {fmt2(u.utility)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Statistics ────────────────────────────────────────────────────────────────

function StatsPanel({
  frame,
  payoff,
}: {
  frame: Frame
  payoff: { polishedG: number; deltaG: number; pct: number }
}) {
  const isSummary = frame.kind === 'summary'
  const g = isSummary ? payoff.polishedG : frame.g
  const best = isSummary ? payoff.polishedG : frame.bestG
  const cells: Array<{ label: string; value: string }> = [
    { label: 'g', value: fmt1(g) },
    { label: 'h', value: fmt1(frame.h) },
    { label: 'best', value: fmt1(best) },
    { label: 'lambda', value: fmt2(frame.lambda) },
    { label: 'on-tour p sum', value: String(frame.onTourSum) },
    { label: 'on-tour p count', value: String(frame.onTourCount) },
    { label: 'total p', value: String(frame.totalCount) },
    {
      label: 'epoch',
      value: frame.epoch === 0 ? 'start' : `${frame.epoch} of ${EPOCHS}`,
    },
    { label: 'stage', value: `${frame.stage} of 6` },
  ]
  if (isSummary) {
    cells.push({
      label: 'change',
      value: `${fmtDelta1(payoff.deltaG)}, ${fmtPercent(payoff.pct)}`,
    })
  }
  return (
    <div className="gls-statgrid">
      {cells.map((c) => (
        <div key={c.label} className="gls-statcell">
          <div className="gls-statlabel">{c.label}</div>
          <div className="gls-mono gls-statvalue">{c.value}</div>
        </div>
      ))}
    </div>
  )
}

// ── Final comparison ──────────────────────────────────────────────────────────

function finalNote(payoff: {
  polishedG: number
  deltaG: number
  pct: number
}): string {
  const improved = Math.abs(payoff.deltaG) > 0.05
  if (!improved) return 'No improvement on s0 was found within 6 epochs.'
  if (Math.abs(payoff.polishedG - OPTIMUM) < 1e-6) {
    return `${fmt1(payoff.polishedG)} is the exact optimum of these ${N} cities.`
  }
  return `${fmt1(payoff.polishedG)} is below the starting local optimum but not verified as the exact optimum.`
}

function FinalComparison({
  payoff,
}: {
  payoff: { polishedG: number; s0G: number; deltaG: number; pct: number }
}) {
  return (
    <div className="gls-compare">
      <span className="gls-mono">
        {fmt1(payoff.polishedG)} vs s0 {fmt1(payoff.s0G)},{' '}
        {fmtDelta1(payoff.deltaG)}, {fmtPercent(payoff.pct)}
      </span>
      <span className="gls-compare-note">{finalNote(payoff)}</span>
    </div>
  )
}

// ── Copy ──────────────────────────────────────────────────────────────────────

function frameCallout(
  frame: Frame,
  alpha: number,
  payoff: { s0G: number; polishedG: number },
): string {
  const arithTex = (line: string) => line.replaceAll(' * ', ' \\cdot ')
  switch (frame.kind) {
    case 'baseline':
      return `s0 is a 2-opt local optimum: every one of its 35 2-opt moves raises g. With no penalties, $\\lambda = 0$ and $h = g = ${fmt1(frame.g)}$. Plain 2-opt is stuck here.`
    case 'rank': {
      const winner = frame.winner?.[0]
      const wu = frame.utilities?.find(
        (u) => u.edge[0] === winner?.[0] && u.edge[1] === winner?.[1],
      )
      return `Every tour edge is scored by its utility $u = c / (1 + p)$. ${winner ? edgeLabel(winner) : ''} is the unique maximum at ${wu ? fmt2(wu.utility) : ''}. Initially every penalty is zero, so the longest edge wins; later penalties let shorter edges win. When several edges tie for the maximum, every one is penalized in the same epoch (the tie-all rule).`
    }
    case 'penalize': {
      const winners = frame.winner ?? []
      const rows = winners
        .map((w) =>
          frame.utilities?.find(
            (u) => u.edge[0] === w[0] && u.edge[1] === w[1],
          ),
        )
        .filter((u): u is UtilityRow => u !== undefined)
      if (frame.stage === 2) {
        const clauses = rows.map(
          (wu) =>
            `$p${edgeLabel(wu.edge)}$ goes $0 \\to 1$, future utility $${fmt2(wu.length)} / (1 + 1) = ${fmt2(wu.length / 2)}$`,
        )
        return `Penalize the winner${winners.length > 1 ? 's' : ''}: ${clauses.join('; ')}. $\\lambda$ is still 0, so $h = g$.`
      }
      // Stage 5: each winner's previous penalty, the new lambda, and h.
      const clauses = rows.map((wu) => {
        const prev = wu.penalty
        return `$p${edgeLabel(wu.edge)}$ goes $${prev} \\to ${prev + 1}$, future utility $${fmt2(wu.length)} / (2 + ${prev}) = ${fmt2(wu.length / (2 + prev))}$`
      })
      return `Penalize the highest-utility edge${winners.length > 1 ? 's' : ''}: ${clauses.join('; ')}. $\\lambda = \\alpha \\cdot g / n = ${fmt2(alpha)} \\cdot ${fmt1(frame.g)} / ${N} = ${fmt2(frame.lambda)}$. $h = g + \\lambda \\sum p = ${fmt1(frame.g)} + ${fmt2(frame.lambda)} \\cdot ${frame.onTourSum} = ${fmt1(frame.h)}$.`
    }
    case 'lambda':
      return `$\\lambda = \\alpha \\cdot g / n = ${fmt2(alpha)} \\cdot ${fmt1(frame.g)} / ${N} = ${fmt2(frame.lambda)}$. $h = g + \\lambda \\sum p = ${fmt1(frame.g)} + ${fmt2(frame.lambda)} \\cdot ${frame.onTourSum} = ${fmt1(frame.h)}$.`
    case 'move': {
      const m = frame.move!
      const prevG = frame.g - m.deltaG
      const prevH = frame.h - m.deltaH
      const eq = `$\\Delta h = \\Delta g + \\lambda \\cdot \\Delta p = ${arithTex(moveArithmetic(m.deltaG, frame.lambda, m.deltaP, m.deltaH))}$`
      const trans = `$h: ${fmt1(prevH)} \\to ${fmt1(frame.h)}$, $g: ${fmt1(prevG)} \\to ${fmt1(frame.g)}$, best ${fmt1(frame.bestG)}.`
      if (frame.stage === 4) {
        const refund =
          m.deltaP < 0 ? ' Removing a penalized edge refunds $\\lambda$.' : ''
        return `${eq}.${refund} The move with the smallest negative $\\Delta h$ is chosen by the deterministic best-improvement rule, not by chance. ${trans}`
      }
      const note = frame.note ? ` ${frame.note}` : ''
      return `${eq}. ${trans}${note}`
    }
    case 'no-move':
      return `No move this epoch: the smallest $\\Delta h$ is ${fmtDelta1(frame.minDeltaH ?? 0)}, so nothing is accepted under $h$. This epoch makes no move.`
    case 'close': {
      if (frame.verdict === 'improved')
        return `New best: ${fmt1(frame.g)} (strictly lower than the previous best).`
      if (frame.verdict === 'equal')
        return `${fmt1(frame.g)} equals best; not strictly lower, so best stays ${fmt1(frame.bestG)}.`
      return `${fmt1(frame.g)} is not below ${fmt1(frame.bestG)}; best unchanged.`
    }
    case 'polish':
      return `Polish runs 2-opt on best with $p = 0$: ${frame.polishMoves ?? 0} moves, smallest $\\Delta g = ${fmtDelta1(frame.polishMinDeltaG ?? 0)}$. A penalty can block a true-cost improvement during the search, so the polish judges the tour by g alone.`
    case 'summary':
      return `The returned tour is ${fmt1(payoff.polishedG)}: GLS tracked the best tour under g (${fmt1(payoff.s0G)} to start) and polished it with $p = 0$.`
    default:
      return ''
  }
}

// ── Live summary ──────────────────────────────────────────────────────────────

function frameSummary(
  frame: Frame,
  inspectedRow: StripRow | null,
  payoff: { polishedG: number; deltaG: number; pct: number },
): string {
  const stage = `Stage ${frame.stage} of 6, ${STAGE_NAMES[frame.stage]}.`
  const epoch = frame.epoch === 0 ? 'Start.' : `Epoch ${frame.epoch}.`
  let detail = ''
  if (frame.kind === 'move' && frame.move) {
    detail = `Move ${edgeLabel(frame.move.removed[0])},${edgeLabel(frame.move.removed[1])} to ${edgeLabel(frame.move.added[0])},${edgeLabel(frame.move.added[1])}: Delta g ${fmtDelta1(frame.move.deltaG)}, Delta p ${frame.move.deltaP}, Delta h ${fmtDeltaH(frame.move.deltaH)}.`
  } else if (
    frame.kind === 'penalize' &&
    frame.winner &&
    frame.winner.length > 0
  ) {
    detail = `Penalized ${frame.winner.map(edgeLabel).join(', ')}.`
  } else if (frame.kind === 'no-move') {
    detail = 'No move this epoch.'
  } else if (frame.kind === 'polish') {
    detail = `${frame.polishMoves ?? 0} polish moves.`
  } else if (frame.kind === 'summary') {
    detail = `Final result ${fmt1(payoff.polishedG)}, change ${fmtDelta1(payoff.deltaG)} (${fmtPercent(payoff.pct)}).`
  } else if (frame.kind === 'close' && frame.verdict) {
    detail = VERDICT_SUMMARY[frame.verdict] ?? ''
  }
  const values = `g ${fmt1(frame.g)}, h ${fmt1(frame.h)}, best ${fmt1(frame.bestG)}, lambda ${fmt2(frame.lambda)}.`
  const inspected = inspectedRow
    ? ` Inspecting swap ${edgeLabel(inspectedRow.removed[0])},${edgeLabel(inspectedRow.removed[1])} to ${edgeLabel(inspectedRow.added[0])},${edgeLabel(inspectedRow.added[1])}: Delta g ${fmtDelta1(inspectedRow.deltaG)}, Delta p ${inspectedRow.deltaP}, Delta h ${fmtDeltaH(inspectedRow.deltaH)}, ${STRIP_VERDICT_LABEL[inspectedRow.verdict]}.`
    : ''
  return `${stage} ${epoch} ${detail} ${values}${inspected}`
}

// ── Playback controls ─────────────────────────────────────────────────────────

function PlaybackControls({
  onBack,
  onStep,
  onRun,
  onReset,
  running,
  canBack,
  canStep,
}: {
  onBack: () => void
  onStep: () => void
  onRun: () => void
  onReset: () => void
  running: boolean
  canBack: boolean
  canStep: boolean
}) {
  return (
    <>
      <button
        type="button"
        className="gls-btn gls-back"
        onClick={onBack}
        disabled={!canBack}
      >
        Back
      </button>
      <button
        type="button"
        className="gls-btn gls-step"
        onClick={onStep}
        disabled={!canStep}
      >
        Step forward
      </button>
      <button
        type="button"
        className={`gls-btn gls-run${running ? ' gls-run-active' : ''}`}
        onClick={onRun}
      >
        {running ? 'Pause' : 'Run'}
      </button>
      <button type="button" className="gls-btn gls-reset" onClick={onReset}>
        Reset
      </button>
    </>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function GlsExplainer() {
  const [alpha, setAlpha] = useState(DEFAULT_ALPHA)
  const [frameIndex, setFrameIndex] = useState(0)
  const [running, setRunning] = useState(false)
  const [inspectedKey, setInspectedKey] = useState<string | null>(null)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const stageRef = useRef<HTMLSpanElement>(null)

  const { frames, payoff } = useMemo(() => buildFrames(alpha), [alpha])
  const safeIndex = Math.min(frameIndex, frames.length - 1)
  const frame = frames[safeIndex]
  const fullChartFrame = frames[frames.length - 1]

  const rowByKey = (key: string | null): StripRow | null => {
    if (key === null || !frame.strip) return null
    return frame.strip[Number(key)] ?? null
  }

  const displayedRow = rowByKey(hoveredKey) ?? rowByKey(inspectedKey)

  const pause = useCallback(() => setRunning(false), [])

  const jumpToStage = useCallback(
    (stageId: number) => {
      const first = frames.findIndex((f) => f.stage === stageId)
      if (first >= 0) setFrameIndex(first)
    },
    [frames],
  )

  const stepForward = useCallback(() => {
    setFrameIndex((i) => Math.min(i + 1, frames.length - 1))
    setRunning(false)
  }, [frames.length])

  const stepBack = useCallback(() => {
    setFrameIndex((i) => Math.max(i - 1, 0))
    setRunning(false)
  }, [])

  const run = useCallback(() => {
    if (running) {
      setRunning(false)
      return
    }
    setFrameIndex((i) => (i >= frames.length - 1 ? 0 : i))
    setRunning(true)
  }, [running, frames.length])

  const reset = useCallback(() => {
    setRunning(false)
    setFrameIndex(0)
    setInspectedKey(null)
    setHoveredKey(null)
  }, [])

  const changeAlpha = useCallback(
    (next: number) => {
      if (next === alpha) return
      setRunning(false)
      setInspectedKey(null)
      setHoveredKey(null)
      // Stages 1 and 2 use lambda = 0 and an alpha-independent winner, so they
      // keep the position. Stages 3 to 6 rebuild and return to the first
      // Penalty Field frame.
      if (frame.stage <= 2) {
        setAlpha(next)
        return
      }
      const firstPenalty = frames.findIndex((f) => f.stage === 3)
      setFrameIndex(firstPenalty >= 0 ? firstPenalty : 0)
      setAlpha(next)
    },
    [alpha, frame.stage, frames],
  )

  // A frame change clears the row-index-keyed hover/inspect state, so a stale
  // preview can never return when the strip renders again.
  useEffect(() => {
    setInspectedKey(null)
    setHoveredKey(null)
  }, [safeIndex])

  useEffect(() => {
    if (!running) return
    if (safeIndex >= frames.length - 1) {
      setRunning(false)
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setFrameIndex(frames.length - 1)
      setRunning(false)
      return
    }
    const id = window.setTimeout(() => setFrameIndex((i) => i + 1), 900)
    return () => window.clearTimeout(id)
  }, [running, safeIndex, frames.length])

  const onInspect = useCallback(
    (row: StripRow) => {
      const idx = frame.strip?.indexOf(row) ?? -1
      setInspectedKey(idx >= 0 ? String(idx) : null)
    },
    [frame.strip],
  )

  const onHover = useCallback(
    (row: StripRow | null) => {
      if (row === null) {
        setHoveredKey(null)
        return
      }
      const idx = frame.strip?.indexOf(row) ?? -1
      setHoveredKey(idx >= 0 ? String(idx) : null)
    },
    [frame.strip],
  )

  const stageName = STAGE_NAMES[frame.stage] ?? ''
  const callout = frameCallout(frame, alpha, payoff)
  const summary = frameSummary(frame, displayedRow, payoff)

  const showStrip = frame.stage === 1 || frame.stage === 3 || frame.stage === 4
  const showArithmetic =
    frame.stage === 5 && frame.kind === 'move' && frame.move
  const showUtility = frame.stage === 2 || frame.stage === 6
  const showGauge = frame.stage === 3
  const showCompare = frame.stage === 6 && frame.kind === 'summary'

  // Read the Epoch 1 lambda from the simulated trace rather than recomputing it,
  // so the slider readout can never drift from the frames.
  const epoch1Lambda = frames.find((f) => f.stage === 3)?.lambda ?? 0

  return (
    <div className="gls-root">
      <style>{CSS}</style>

      <header className="gls-header">
        <h2 className="gls-title">
          Guided Local Search: the tilted cost landscape
        </h2>
        <p className="gls-sub">
          GLS escapes a 2-opt local optimum without any random choice. It
          penalizes the maximum-utility edge in the tour (initially the longest,
          when all penalties are zero), then accepts a true-cost-worsening move
          because removing that edge refunds a slice of the augmented cost.
        </p>
      </header>

      <nav className="gls-stages" aria-label="Storyboard stages">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`gls-stage-btn${frame.stage === s.id ? ' gls-stage-active' : ''}`}
            aria-pressed={frame.stage === s.id}
            onClick={() => {
              pause()
              jumpToStage(s.id)
              stageRef.current?.focus()
            }}
          >
            {s.id}. {s.name}
          </button>
        ))}
      </nav>

      <div className="gls-stage-line">
        <span ref={stageRef} className="gls-stage-label" tabIndex={-1}>
          Stage {frame.stage}: {stageName}
        </span>
        <span className="gls-hint">
          frame {safeIndex + 1}/{frames.length}
        </span>
      </div>

      <div className="gls-callout">
        <MathText text={callout} />
      </div>

      <div className="gls-controls gls-controls-top">
        <PlaybackControls
          onBack={stepBack}
          onStep={stepForward}
          onRun={run}
          onReset={reset}
          running={running}
          canBack={safeIndex > 0}
          canStep={safeIndex < frames.length - 1}
        />
      </div>

      <div className="gls-slider-row">
        <label className="gls-slider-label" htmlFor="gls-alpha">
          <Tex tex="\alpha" />
        </label>
        <input
          id="gls-alpha"
          type="range"
          min={ALPHA_MIN}
          max={ALPHA_MAX}
          step={ALPHA_STEP}
          value={alpha}
          onInput={(e) =>
            changeAlpha(Number((e.target as HTMLInputElement).value))
          }
        />
        <output className="gls-mono gls-slider-value" htmlFor="gls-alpha">
          {fmt2(alpha)}
        </output>
        <span className="gls-mono gls-slider-lambda">
          Epoch 1 <Tex tex={`\\lambda = ${fmt2(epoch1Lambda)}`} />
        </span>
      </div>

      <div className="gls-viz-row">
        <div className="gls-map-col">
          <TourMap
            frame={frame}
            preview={frame.kind === 'move' ? null : displayedRow}
          />
          {frame.stage === 4 && frame.kind === 'move' && frame.strip && (
            <S0PreviewMap row={displayedRow} penalty={frame.penalty} />
          )}
          <BestInset frame={frame} />
        </div>
        <div className="gls-side-col">
          {showGauge && <HGauge frame={frame} />}
          {showStrip && (
            <SwapStrip
              frame={frame}
              inspectedKey={inspectedKey}
              onInspect={onInspect}
              onHover={onHover}
            />
          )}
          {showArithmetic && frame.move && (
            <div className="gls-arith gls-mono">
              <Tex
                tex={`\\Delta h = \\Delta g + \\lambda \\cdot \\Delta p = ${moveArithmetic(
                  frame.move.deltaG,
                  frame.lambda,
                  frame.move.deltaP,
                  frame.move.deltaH,
                ).replaceAll(' * ', ' \\cdot ')}`}
              />
            </div>
          )}
          {showUtility && <UtilityTable frame={frame} />}
        </div>
      </div>

      <div className="gls-chart-caption">
        Completed epochs (before polish): history, not current metrics
      </div>
      <Chart frame={frame} full={fullChartFrame} payoff={payoff} />

      <StatsPanel frame={frame} payoff={payoff} />

      {showCompare && <FinalComparison payoff={payoff} />}

      <div className="gls-controls gls-controls-bottom">
        <PlaybackControls
          onBack={stepBack}
          onStep={stepForward}
          onRun={run}
          onReset={reset}
          running={running}
          canBack={safeIndex > 0}
          canStep={safeIndex < frames.length - 1}
        />
      </div>

      <p className="gls-summary" role="status" aria-live="polite">
        {summary}
      </p>

      <footer className="gls-footer">
        <span className="gls-mono">cities: {N}</span>
        <span className="gls-mono">epochs: {EPOCHS}</span>
        <span>
          Simplified for teaching: pinned s0, 6 epochs, full-scan polish.
        </span>
      </footer>
    </div>
  )
}

const CSS = `
.gls-root {
  --gls-ink: var(--plate-ink);
  --gls-muted: var(--plate-muted);
  --gls-rule: var(--plate-rule);
  --gls-accent: var(--plate-accent);
  --gls-positive: var(--plate-positive);
  --gls-negative: var(--plate-negative);
  --gls-bg: var(--plate-bg);
  font-family: var(--font-sans);
  color: var(--plate-ink);
  max-width: 860px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.gls-root * { box-sizing: border-box; }
.gls-mono { font-family: var(--font-mono); font-size: 0.85em; }

.gls-header { margin-bottom: 2px; }
.gls-title { font-size: 1.25rem; font-weight: 650; margin: 0 0 6px; line-height: 1.3; }
.gls-sub { margin: 0; color: var(--gls-muted); font-size: 0.9rem; line-height: 1.5; }

.gls-stages { display: flex; flex-wrap: wrap; gap: 6px; }
.gls-stage-btn {
  background: var(--gls-bg); color: var(--gls-ink); border: 1px solid var(--gls-rule);
  border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; cursor: pointer; font-family: inherit;
  min-height: 44px;
}
.gls-stage-btn:hover { border-color: var(--gls-accent); }
.gls-stage-active, .gls-stage-btn[aria-pressed="true"] { border-color: var(--gls-accent); color: var(--gls-accent); font-weight: 600; }

.gls-stage-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.gls-stage-label { font-weight: 650; font-size: 1rem; }
.gls-stage-label:focus { outline: 2px solid var(--gls-accent); outline-offset: 2px; border-radius: 4px; }
.gls-hint { color: var(--gls-muted); font-size: 0.75rem; }

.gls-callout { font-size: 0.85rem; color: var(--gls-ink); background: var(--gls-bg); border: 1px solid var(--gls-rule); border-radius: 6px; padding: 8px 10px; line-height: 1.5; }

.gls-slider-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.gls-slider-label { font-size: 0.82rem; font-weight: 600; }
.gls-slider-row input[type="range"] { min-height: 44px; min-width: 160px; flex: 1; }
.gls-slider-value { min-width: 44px; text-align: center; }
.gls-slider-lambda { color: var(--gls-muted); font-size: 0.8rem; }

.gls-viz-row { display: flex; gap: 12px; align-items: flex-start; }
.gls-map-col { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.gls-map { width: 100%; max-width: 320px; border-radius: 8px; border: 1px solid var(--gls-rule); display: block; }
.gls-map-bg { fill: var(--gls-bg); }
.gls-side-col { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8px; }

.gls-edge { fill: none; stroke-linecap: round; }
.gls-edge-tour { stroke: var(--gls-muted); stroke-width: 1.6; }
.gls-edge-penalized { stroke: var(--gls-accent); stroke-width: 2.8; }
.gls-edge-offtour { stroke: var(--gls-accent); stroke-width: 1.4; stroke-dasharray: 2 4; }
.gls-edge-removed { stroke: var(--gls-negative); stroke-width: 2.4; stroke-dasharray: 5 4; }
.gls-edge-added { stroke: var(--gls-positive); stroke-width: 2.8; }
.gls-edge-preview { stroke: var(--gls-accent); stroke-width: 1.6; stroke-dasharray: 4 3; opacity: 0.7; }
.gls-edge-preview-add { stroke: var(--gls-positive); stroke-width: 2; opacity: 0.7; }

.gls-city { fill: var(--gls-accent); stroke: var(--gls-bg); stroke-width: 1.4; }
.gls-city-label { font-family: var(--font-mono); font-size: 8px; fill: var(--gls-ink); }

.gls-len { font-family: var(--font-mono); font-size: 8px; fill: var(--gls-muted); paint-order: stroke; stroke: var(--gls-bg); stroke-width: 2.5; }

.gls-badge { font-family: var(--font-mono); font-size: 8px; text-anchor: middle; }
.gls-badge-ontour { fill: var(--gls-accent); }
.gls-badge-offtour, .gls-badge-removed { fill: var(--gls-muted); }
.gls-tag { font-family: var(--font-mono); font-size: 8px; text-anchor: middle; }
.gls-tag-removed { fill: var(--gls-negative); }
.gls-tag-added { fill: var(--gls-positive); }
.gls-tag-preview { fill: var(--gls-accent); }
.gls-plus { stroke: var(--gls-positive); fill: none; }

.gls-best { margin: 0; border: 1px solid var(--gls-rule); border-radius: 6px; padding: 6px; }
.gls-best-title { font-size: 0.72rem; color: var(--gls-muted); margin: 0 0 4px; }
.gls-best-map { width: 100%; max-width: 160px; display: block; }
.gls-best-edge { stroke: var(--gls-positive); stroke-width: 1.2; opacity: 0.9; fill: none; }
.gls-best-city { fill: var(--gls-positive); }
.gls-best-cost { margin-top: 4px; }

.gls-s0-preview { margin: 0; border: 1px solid var(--gls-rule); border-radius: 6px; padding: 6px; }
.gls-s0-preview-title { font-size: 0.72rem; color: var(--gls-muted); margin: 0 0 4px; }
.gls-s0-preview-map { width: 100%; max-width: 220px; display: block; border-radius: 6px; }
.gls-s0-preview-hint {
  font-family: var(--font-sans); font-size: 9px; fill: var(--gls-muted);
  text-anchor: middle; dominant-baseline: middle; paint-order: stroke;
  stroke: var(--gls-bg); stroke-width: 3;
}

.gls-gauge { border: 1px solid var(--gls-rule); border-radius: 6px; padding: 8px; }
.gls-gauge-bar { display: flex; height: 18px; border-radius: 4px; overflow: hidden; }
.gls-gauge-g { background: var(--gls-ink); }
.gls-gauge-slice { background: var(--gls-accent); }
.gls-gauge-legend { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 6px; font-size: 0.75rem; color: var(--gls-muted); }

.gls-strip { display: flex; flex-direction: column; gap: 4px; }
.gls-strip-head { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1.2fr; gap: 6px; font-size: 0.68rem; color: var(--gls-muted); padding: 0 8px; }
.gls-strip-row {
  display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1.2fr; gap: 6px; align-items: center;
  background: var(--gls-bg); color: var(--gls-ink); border: 1px solid var(--gls-rule);
  border-radius: 6px; padding: 8px; font-size: 0.78rem; cursor: pointer; font-family: inherit; text-align: left;
  min-height: 44px;
}
.gls-strip-row:hover, .gls-strip-row:focus-visible { border-color: var(--gls-accent); }
.gls-strip-row-active, .gls-strip-row[aria-pressed="true"] { border-color: var(--gls-accent); font-weight: 600; }
.gls-strip-swap { font-size: 0.72rem; }
.gls-strip-cell-label { display: none; }

.gls-verdict { font-weight: 600; }
.gls-verdict-selected { color: var(--gls-positive); }
.gls-verdict-rejected { color: var(--gls-muted); }
.gls-verdict-improves-h { color: var(--gls-accent); }
.gls-neg { color: var(--gls-positive); }

.gls-arith { border: 1px solid var(--gls-rule); border-radius: 6px; padding: 8px 10px; font-size: 0.82rem; }

.gls-utility { border: 1px solid var(--gls-rule); border-radius: 6px; padding: 8px; }
.gls-utility-title { font-size: 0.78rem; font-weight: 600; margin-bottom: 6px; }
.gls-utility-table { border-collapse: collapse; width: 100%; font-size: 0.72rem; color: var(--gls-muted); }
.gls-utility-table th { text-align: left; font-weight: 600; padding: 2px 8px 2px 0; border-bottom: 1px solid var(--gls-rule); }
.gls-utility-table td { padding: 2px 8px 2px 0; }
.gls-utility-max { color: var(--gls-accent); font-weight: 600; }
.gls-utility-off { margin-top: 6px; font-size: 0.72rem; color: var(--gls-muted); }

.gls-chart-caption { font-size: 0.72rem; color: var(--gls-muted); margin-bottom: 2px; }
.gls-chart { width: 100%; max-width: 420px; border: 1px solid var(--gls-rule); border-radius: 8px; display: block; background: var(--gls-bg); }
.gls-chart-grid { stroke: var(--gls-rule); stroke-width: 0.7; }
.gls-chart-g { fill: none; stroke: var(--gls-ink); stroke-width: 1.8; }
.gls-chart-h { fill: none; stroke: var(--gls-accent); stroke-width: 1.8; stroke-dasharray: 5 4; }
.gls-chart-best { fill: none; stroke: var(--gls-positive); stroke-width: 1.8; }
.gls-chart-g-mark { fill: var(--gls-ink); }
.gls-chart-h-mark { fill: var(--gls-accent); }
.gls-chart-best-mark { fill: var(--gls-positive); }
.gls-chart-label { font-family: var(--font-mono); font-size: 8px; fill: var(--gls-muted); }
.gls-chart-g-label { fill: var(--gls-ink); }
.gls-chart-h-label { fill: var(--gls-accent); }
.gls-chart-best-label { fill: var(--gls-positive); }
.gls-chart-rule { stroke: var(--gls-ink); stroke-width: 1.2; stroke-dasharray: 3 3; opacity: 0.6; }
.gls-chart-axis { font-family: var(--font-mono); font-size: 8px; fill: var(--gls-muted); }

.gls-statgrid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.gls-statcell { border: 1px solid var(--gls-rule); border-radius: 6px; padding: 6px 8px; }
.gls-statlabel { font-size: 0.68rem; color: var(--gls-muted); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2px; }
.gls-statvalue { font-size: 0.88rem; }

.gls-compare { display: flex; flex-wrap: wrap; gap: 12px; align-items: baseline; border: 1px solid var(--gls-rule); border-radius: 6px; padding: 8px 10px; }
.gls-compare-note { font-size: 0.8rem; color: var(--gls-muted); flex-basis: 100%; }

.gls-controls { display: flex; flex-wrap: wrap; gap: 8px; }
.gls-controls-top { display: none; }
.gls-btn {
  background: var(--gls-bg); color: var(--gls-ink); border: 1px solid var(--gls-rule);
  border-radius: 6px; padding: 8px 14px; font-size: 0.85rem; cursor: pointer; font-family: inherit;
  min-height: 44px;
}
.gls-btn:hover:not(:disabled) { border-color: var(--gls-accent); }
.gls-btn:disabled { opacity: 0.45; cursor: default; }
.gls-run-active { border-color: var(--gls-accent); color: var(--gls-accent); }

.gls-summary {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.gls-footer { display: flex; flex-wrap: wrap; gap: 14px; padding-top: 8px; border-top: 1px solid var(--gls-rule); color: var(--gls-muted); font-size: 0.8rem; }

@media (max-width: 720px) {
  .gls-viz-row { flex-direction: column; }
  .gls-statgrid { grid-template-columns: repeat(2, 1fr); }
  .gls-strip-head { display: none; }
  .gls-strip-row { grid-template-columns: 1fr 1fr; row-gap: 4px; }
  .gls-strip-swap { grid-column: 1 / -1; }
  .gls-strip-cell-label { display: inline; margin-right: 4px; color: var(--gls-muted); font-size: 0.68rem; }
  /* Keep the explanation and the advancing action together on narrow screens. */
  .gls-controls-top { display: flex; }
  .gls-controls-bottom { display: none; }
}
`
