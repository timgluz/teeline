// teeline-web/src/explainers/softassign.tsx
import type { ComponentChildren } from 'preact'
import { useState, useEffect, useMemo, useCallback, useRef } from 'preact/hooks'
import {
  CITIES,
  N,
  TAU_STEPS,
  SINKHORN_SWEEPS,
  buildFrames,
  frameCallout,
  frameSummary,
  candidateSummary,
  STAGE_NAMES,
  fmtCell,
  fmtTau,
  fmtCost,
  fmtDelta,
  fmtDelta2,
  fmtPct,
  mergeArithmetic,
  type TieBreakMode,
  type Frame,
  type CandidateRow,
  type MergeCandidate,
  type Edge,
} from './softassign-algo'

const STAGES = [
  { id: 1, name: 'Permutation Matrix' },
  { id: 2, name: 'Sinkhorn Relaxation' },
  { id: 3, name: 'Annealing' },
  { id: 4, name: 'Hungarian Rounding' },
  { id: 5, name: 'Subtour Patching' },
] as const

const VIEW_W = 300
const VIEW_H = 260

function modeLabel(mode: TieBreakMode): string {
  return mode === 'scan' ? 'Solver scan order' : 'Other orientation of C2'
}

/** Whether the device reports a real hover capability (not touch). */
function canHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(hover: hover)').matches === true
  )
}

function edgeKey(e: Edge): string {
  return `${e.from}->${e.to}`
}

const MATH_FUNCTIONS = new Set(['exp', 'logsumexp', 'argmin', 'argmax'])

/**
 * Render the explainer's inline math notation (`tau_0`, `u_i`, `C_ij`,
 * `logsumexp_{j != i}`, `*`, `->`, `!=`) as styled HTML variables, functions,
 * and subscripts. Callout strings stay plain text for summaries and tests.
 */
function renderMath(text: string): ComponentChildren {
  const token =
    /([A-Za-z]+)_(?:\{([^{}]+)\}|([A-Za-z0-9]+))|([A-Za-z]+)\^\{([^{}]+)\}|([A-Za-z]+)\^([A-Za-z0-9]+)|\b(?:exp|logsumexp)\b|\btau\b|!=|->|\*/g
  const nodes: ComponentChildren[] = []
  let last = 0
  let match: RegExpExecArray | null
  let key = 0
  const pushText = (value: string) => {
    if (value) nodes.push(value)
  }
  const mathBase = (base: string) => {
    const label = base === 'tau' ? 'τ' : base
    if (MATH_FUNCTIONS.has(base)) {
      return (
        <span key={key++} className="sa-math-fn">
          {label}
        </span>
      )
    }
    return (
      <var key={key++} className="sa-math-var">
        {label}
      </var>
    )
  }
  while ((match = token.exec(text))) {
    pushText(text.slice(last, match.index))
    const raw = match[0]
    if (raw === '!=') {
      pushText('≠')
    } else if (raw === '->') {
      pushText('→')
    } else if (raw === '*') {
      pushText('·')
    } else if (match[1]) {
      const base = match[1]
      const sub = match[2] ?? match[3] ?? ''
      nodes.push(
        <span key={key++} className="sa-math-expr">
          {mathBase(base)}
          <sub>{renderMath(sub)}</sub>
        </span>,
      )
    } else if (match[4]) {
      nodes.push(
        <span key={key++} className="sa-math-expr">
          {mathBase(match[4])}
          <sup>{renderMath(match[5] ?? '')}</sup>
        </span>,
      )
    } else if (match[6]) {
      nodes.push(
        <span key={key++} className="sa-math-expr">
          {mathBase(match[6])}
          <sup>{renderMath(match[7] ?? '')}</sup>
        </span>,
      )
    } else if (raw === 'tau') {
      nodes.push(mathBase('tau'))
    } else {
      nodes.push(
        <span key={key++} className="sa-math-fn">
          {raw}
        </span>,
      )
    }
    last = token.lastIndex
  }
  pushText(text.slice(last))
  return nodes
}

// ── Map ───────────────────────────────────────────────────────────────────────

function ArrowDefs() {
  return (
    <svg
      width="0"
      height="0"
      className="sa-defs"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <marker
          id="sa-arw-ink"
          viewBox="-12 0 12 10"
          refX="0"
          refY="5"
          markerWidth="12"
          markerHeight="10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -11 1 L -6 5 L -11 9 z" fill="var(--sa-ink)" />
        </marker>
        <marker
          id="sa-arw-accent"
          viewBox="-12 0 12 10"
          refX="0"
          refY="5"
          markerWidth="12"
          markerHeight="10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -11 1 L -6 5 L -11 9 z" fill="var(--sa-accent)" />
        </marker>
        <marker
          id="sa-arw-positive"
          viewBox="-12 0 12 10"
          refX="0"
          refY="5"
          markerWidth="12"
          markerHeight="10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -11 1 L -6 5 L -11 9 z" fill="var(--sa-positive)" />
        </marker>
        <marker
          id="sa-arw-negative"
          viewBox="-12 0 12 10"
          refX="0"
          refY="5"
          markerWidth="12"
          markerHeight="10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M -11 1 L -6 5 L -11 9 z" fill="var(--sa-negative)" />
        </marker>
      </defs>
    </svg>
  )
}

function cycleIndexOf(cycles: number[][], city: number): number {
  for (let c = 0; c < cycles.length; c++) {
    if (cycles[c].includes(city)) return c
  }
  return -1
}

/** Edge style class for a cycle identified by its original cover-cycle ids. */
function cycleStyleFromOrigins(origins: number[]): string {
  if (origins.length === 1) {
    if (origins[0] === 2) return 'sa-edge-accent'
    if (origins[0] === 3) return 'sa-edge-dash'
    return ''
  }
  return ''
}

/** Display label for a cycle (C1, C2, C3, or a combined identity). */
function cycleLabelFromOrigins(origins: number[]): string {
  return origins.map((id) => `C${id}`).join('+')
}

function centroid(cycle: number[]): { x: number; y: number } {
  let x = 0
  let y = 0
  for (const c of cycle) {
    x += CITIES[c][0]
    y += CITIES[c][1]
  }
  return { x: x / cycle.length, y: y / cycle.length }
}

interface MapLabel {
  key: string
  x: number
  y: number
  text: string
  cls: string
  fontSize: number
  anchor: 'middle' | 'start' | 'end'
}

interface LabelBox {
  x: number
  y: number
  w: number
  h: number
}

function labelBox(l: MapLabel): LabelBox {
  const w = l.text.length * 0.62 * l.fontSize + 6
  const h = l.fontSize * 1.3 + 4
  const x =
    l.anchor === 'middle' ? l.x - w / 2 : l.anchor === 'end' ? l.x - w : l.x
  const y = l.y - l.fontSize * 1.05
  return { x, y, w, h }
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return !(
    a.x + a.w <= b.x ||
    b.x + b.w <= a.x ||
    a.y + a.h <= b.y ||
    b.y + b.h <= a.y
  )
}

/**
 * Deterministically nudges the dynamic map labels (cycle labels, removed/added
 * tags, detour) so none overlap the fixed city labels or each other. Later
 * labels give way to earlier ones; the result is identical on every build.
 */
function placeMapLabels(labels: MapLabel[], fixed: LabelBox[]): MapLabel[] {
  const placed = fixed.slice()
  const out: MapLabel[] = []
  const step = 9
  for (const l of labels) {
    let y = l.y
    let settled = false
    for (let attempt = 0; attempt < 40; attempt++) {
      const box = labelBox({ ...l, y })
      if (!placed.some((p) => boxesOverlap(box, p))) {
        placed.push(box)
        out.push({ ...l, y })
        settled = true
        break
      }
      y += step
    }
    if (!settled) out.push(l)
  }
  return out
}

interface MapProps {
  succ: number[] | null
  cycles: number[][] | null
  cycleOrigins: number[][] | null
  removed: Edge[]
  added: Edge[]
  detour: number[] | null
  showCycleLabels: boolean
  className: string
}

function MapView({
  succ,
  cycles,
  cycleOrigins,
  removed,
  added,
  detour,
  showCycleLabels,
  className,
}: MapProps) {
  const removedKeys = new Set(removed.map(edgeKey))
  const addedKeys = new Set(added.map(edgeKey))

  const edges: Array<{
    from: number
    to: number
    cls: string
    marker: string
  }> = []
  if (succ) {
    const single = (cycles?.length ?? 0) <= 1
    for (let i = 0; i < succ.length; i++) {
      const j = succ[i]
      let cls = 'sa-edge'
      let marker = 'sa-arw-ink'
      if (!single) {
        const ci = cycleIndexOf(cycles!, i)
        const origins = cycleOrigins?.[ci] ?? [1]
        const style = cycleStyleFromOrigins(origins)
        if (style) {
          cls += ` ${style}`
          marker = style === 'sa-edge-accent' ? 'sa-arw-accent' : 'sa-arw-ink'
        }
      }
      edges.push({ from: i, to: j, cls, marker })
    }
  }

  const detourPoints = detour ? detour.map((c) => CITIES[c]) : null

  // Fixed city label boxes are obstacles the dynamic labels must avoid.
  const cityLabelBoxes: LabelBox[] = CITIES.map(([cx, cy], i) =>
    labelBox({
      key: `city-${i}`,
      x: cx + 7,
      y: cy - 7,
      text: String(i),
      cls: 'sa-city-label',
      fontSize: 8,
      anchor: 'start',
    }),
  )

  // Dynamic labels: cycle labels first (they name the structure), then the
  // removed/added edge tags, then the detour note.
  const cycleLabels: MapLabel[] = showCycleLabels
    ? (cycles ?? [])
        .filter((c) => c.length > 0)
        .map((c, i) => {
          const p = centroid(c)
          return {
            key: `cl-${i}`,
            x: p.x,
            y: p.y,
            text: cycleLabelFromOrigins(cycleOrigins?.[i] ?? [i + 1]),
            cls: 'sa-cycle-label',
            fontSize: 10,
            anchor: 'middle' as const,
          }
        })
    : []

  const tagLabels: MapLabel[] = [
    ...removed.map((e) => ({
      key: `rm-${edgeKey(e)}`,
      x: (CITIES[e.from][0] + CITIES[e.to][0]) / 2,
      y: (CITIES[e.from][1] + CITIES[e.to][1]) / 2 + 14,
      text: 'removed',
      cls: 'sa-tag sa-tag-removed',
      fontSize: 8,
      anchor: 'middle' as const,
    })),
    ...added.map((e) => ({
      key: `ad-${edgeKey(e)}`,
      x: (CITIES[e.from][0] + CITIES[e.to][0]) / 2,
      y: (CITIES[e.from][1] + CITIES[e.to][1]) / 2 + 14,
      text: 'added',
      cls: 'sa-tag sa-tag-added',
      fontSize: 8,
      anchor: 'middle' as const,
    })),
  ]

  const detourLabel: MapLabel[] = detourPoints
    ? [
        {
          key: 'detour',
          x: 200,
          y: 44,
          text: 'locked detour',
          cls: 'sa-tag sa-tag-detour',
          fontSize: 8,
          anchor: 'middle' as const,
        },
      ]
    : []

  const placedLabels = placeMapLabels(
    [...cycleLabels, ...tagLabels, ...detourLabel],
    cityLabelBoxes,
  )

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="sa-map-bg" />

      {edges
        .filter(
          (e) =>
            !removedKeys.has(`${e.from}->${e.to}`) &&
            !addedKeys.has(`${e.from}->${e.to}`),
        )
        .map((e) => (
          <line
            key={`e-${e.from}-${e.to}`}
            x1={CITIES[e.from][0]}
            y1={CITIES[e.from][1]}
            x2={CITIES[e.to][0]}
            y2={CITIES[e.to][1]}
            className={e.cls}
            marker-end={`url(#${e.marker})`}
          />
        ))}

      {removed.map((e) => (
        <line
          key={`rm-${edgeKey(e)}`}
          x1={CITIES[e.from][0]}
          y1={CITIES[e.from][1]}
          x2={CITIES[e.to][0]}
          y2={CITIES[e.to][1]}
          className="sa-edge sa-edge-removed"
          marker-end="url(#sa-arw-negative)"
        />
      ))}

      {added.map((e) => (
        <line
          key={`ad-${edgeKey(e)}`}
          x1={CITIES[e.from][0]}
          y1={CITIES[e.from][1]}
          x2={CITIES[e.to][0]}
          y2={CITIES[e.to][1]}
          className="sa-edge sa-edge-added"
          marker-end="url(#sa-arw-positive)"
        />
      ))}

      {detourPoints && (
        <path
          d={`M ${detourPoints[0][0]} ${detourPoints[0][1]} L ${detourPoints[1][0]} ${detourPoints[1][1]} L ${detourPoints[2][0]} ${detourPoints[2][1]} L ${detourPoints[3][0]} ${detourPoints[3][1]}`}
          className="sa-detour"
        />
      )}

      {placedLabels.map((l) => (
        <text key={l.key} x={l.x} y={l.y} className={l.cls}>
          {l.text}
        </text>
      ))}

      {CITIES.map(([cx, cy], i) => (
        <g key={`c${i}`}>
          <circle cx={cx} cy={cy} r={5} className="sa-city" />
          <text x={cx + 7} y={cy - 7} className="sa-city-label">
            {i}
          </text>
        </g>
      ))}
    </svg>
  )
}

// ── Matrix table ──────────────────────────────────────────────────────────────

function matrixCaption(frame: Frame): string {
  switch (frame.kind) {
    case 'permutation':
      return 'Permutation matrix P'
    case 'row-pass':
      return `M after the sweep 1 row pass, tau = ${fmtTau(frame.tau!)}`
    case 'col-pass':
      return `M after the sweep 1 column pass, tau = ${fmtTau(frame.tau!)}`
    case 'sweep-end':
      return `M after sweep ${SINKHORN_SWEEPS}, tau = ${fmtTau(frame.tau!)}`
    case 'temp-step':
      return `M at step ${(frame.step ?? 0) + 1} of ${TAU_STEPS}, tau = ${fmtTau(frame.tau!)}`
    case 'tie':
      return `Cold M with the direction tie, tau = ${fmtTau(frame.tau!)}`
    case 'cover':
      return `Cold M with the chosen cells, tau = ${fmtTau(frame.tau!)}`
    default:
      return 'Matrix M'
  }
}

function MatrixTable({ frame }: { frame: Frame }) {
  if (!frame.matrix) return null
  const M = frame.matrix
  const tieSet = new Set(M.tieCells.map(([i, j]) => `${i}-${j}`))
  const succSet = new Set(M.succCells.map(([i, j]) => `${i}-${j}`))

  const balanced = (v: number) => Math.abs(v - 1) < 0.0005

  return (
    <div
      className="sa-matrix-scroll"
      role="region"
      tabIndex={0}
      aria-label={
        frame.kind === 'permutation'
          ? 'Matrix P, scrolls horizontally'
          : 'Matrix M, scrolls horizontally'
      }
    >
      <table className="sa-matrix">
        <caption>{renderMath(matrixCaption(frame))}</caption>
        <thead>
          <tr>
            <th scope="col" className="sa-corner" aria-label="city" />
            {Array.from({ length: N }, (_, j) => (
              <th scope="col" key={j} className="sa-colhead">
                {j}
              </th>
            ))}
            <th scope="col" className="sa-colhead">
              row sum
            </th>
          </tr>
        </thead>
        <tbody>
          {M.values.map((row, i) => (
            <tr key={i}>
              <th scope="row" className="sa-rowhead">
                {i}
              </th>
              {row.map((v, j) => {
                if (i === j) {
                  return (
                    <td
                      key={j}
                      className="sa-cell sa-diag"
                      aria-label="excluded"
                    >
                      x
                    </td>
                  )
                }
                const w = Number(fmtCell(v))
                const light = w <= 0.5
                const p = light ? 80 * w : 64 + 52 * (w - 0.5)
                const bg = `color-mix(in oklab, var(--plate-ink) ${p}%, var(--plate-bg))`
                const color = light ? 'var(--plate-ink)' : 'var(--plate-bg)'
                const tie = tieSet.has(`${i}-${j}`)
                const succ = succSet.has(`${i}-${j}`)
                const cls = ['sa-cell']
                if (tie) cls.push('sa-tie')
                if (succ) cls.push('sa-succ')
                const cellLabel = tie
                  ? `${fmtCell(v)}, tied with the other orientation`
                  : succ
                    ? `${fmtCell(v)}, chosen by rounding`
                    : undefined
                return (
                  <td
                    key={j}
                    className={cls.join(' ')}
                    style={{ background: bg, color }}
                    aria-label={cellLabel}
                  >
                    {fmtCell(v)}
                  </td>
                )
              })}
              <td
                className={`sa-sum${balanced(M.rowSums[i]) ? ' sa-balanced' : ''}`}
              >
                {fmtCell(M.rowSums[i])}
                {balanced(M.rowSums[i]) && (
                  <span className="sa-balanced-word"> balanced</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="sa-rowhead">
              col sum
            </th>
            {M.colSums.map((s, j) => (
              <td
                key={j}
                className={`sa-sum${balanced(s) ? ' sa-balanced' : ''}`}
              >
                {fmtCell(s)}
                {balanced(s) && (
                  <span className="sa-balanced-word"> balanced</span>
                )}
              </td>
            ))}
            <td className="sa-sum" />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ── Cooling curve ─────────────────────────────────────────────────────────────

function CoolingCurve({ frame }: { frame: Frame }) {
  if (!frame.curve) return null
  const { current, schedule } = frame.curve
  const W = 360
  const H = 150
  const padL = 34
  const padR = 12
  const padT = 28
  const padB = 24

  const tau0 = schedule[0]
  const tauMin = schedule[schedule.length - 1]
  const log0 = Math.log(tau0)
  const logMin = Math.log(tauMin)
  const x = (k: number) =>
    padL + (k / (schedule.length - 1)) * (W - padL - padR)
  const y = (tau: number) =>
    padT + (1 - (Math.log(tau) - logMin) / (log0 - logMin)) * (H - padT - padB)

  const points = schedule.map((tau, k) => `${x(k)},${y(tau)}`).join(' ')
  const notYet = current < schedule.length - 1

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="sa-curve"
      aria-hidden="true"
      focusable="false"
    >
      <polyline points={points} className="sa-curve-line" />
      {schedule.map((tau, k) => {
        const cx = x(k)
        const cy = y(tau)
        if (k < current) {
          return (
            <circle
              key={k}
              cx={cx}
              cy={cy}
              r={3}
              className="sa-curve-history"
            />
          )
        }
        if (k === current) {
          return (
            <g key={k}>
              <circle cx={cx} cy={cy} r={5} className="sa-curve-current" />
              <line
                x1={cx}
                y1={cy + 6}
                x2={cx}
                y2={H - padB}
                className="sa-curve-rule"
              />
            </g>
          )
        }
        return (
          <circle key={k} cx={cx} cy={cy} r={3} className="sa-curve-future" />
        )
      })}
      <text x={padL} y={14} className="sa-curve-endpoint sa-curve-endpoint-a">
        τ
        <tspan className="sa-curve-sub" dy="2">
          0
        </tspan>
        <tspan dy="-2"> {fmtTau(tau0)}</tspan>
      </text>
      <text
        x={W - padR}
        y={14}
        className="sa-curve-endpoint sa-curve-current-label"
      >
        current: step {(current ?? 0) + 1}, τ = {fmtTau(schedule[current ?? 0])}
      </text>
      <text
        x={W - padR}
        y={H - 4}
        className="sa-curve-endpoint sa-curve-endpoint-b"
      >
        τ
        <tspan className="sa-curve-sub" dy="2">
          min
        </tspan>
        <tspan dy="-2"> {fmtTau(tauMin)}</tspan>
      </text>
      {notYet && (
        <text x={padL} y={H - 4} className="sa-curve-notyet">
          steps {current + 2} to {schedule.length} not yet run
        </text>
      )}
    </svg>
  )
}

// ── Candidate table and preview ───────────────────────────────────────────────

function CandidateTable({
  frame,
  inspectedKey,
  onInspect,
  onHover,
  onFocusRow,
}: {
  frame: Frame
  inspectedKey: string | null
  onInspect: (row: CandidateRow) => void
  onHover: (row: CandidateRow | null) => void
  onFocusRow: (row: CandidateRow | null) => void
}) {
  if (!frame.candidates) return null
  const { rows, total } = frame.candidates
  return (
    <div className="sa-candidates">
      <table className="sa-cand-table">
        <caption>
          {rows.length} of {total} candidates, cheapest first; the solver
          applies the first strict minimum in scan order
        </caption>
        <thead>
          <tr>
            <th scope="col">Swap</th>
            <th scope="col">Removed</th>
            <th scope="col">Added</th>
            <th scope="col">Delta</th>
            <th scope="col">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const key = String(i)
            const active = inspectedKey === key
            const verdictCls = row.verdict.replace(/\s+/g, '-')
            const removedLabel = row.removed
              .map((e) => `${e.from}->${e.to}`)
              .join(', ')
            const addedLabel = row.added
              .map((e) => `${e.from}->${e.to}`)
              .join(', ')
            const ariaLabel = `swap(${row.a},${row.b}): removed ${removedLabel}, added ${addedLabel}, Delta ${fmtDelta2(row.delta)}, ${row.verdict}`
            return (
              <tr
                key={key}
                className={`sa-cand-row${active ? ' sa-cand-row-active' : ''}`}
                onClick={() => onInspect(row)}
                onMouseEnter={() => {
                  if (canHover()) onHover(row)
                }}
                onMouseLeave={() => onHover(null)}
              >
                <td className="sa-cand-swap-cell">
                  <button
                    type="button"
                    className="sa-cand-btn"
                    aria-pressed={active}
                    aria-label={ariaLabel}
                    onFocus={() => onFocusRow(row)}
                    onBlur={() => onFocusRow(null)}
                    onClick={(e) => {
                      e.stopPropagation()
                      onInspect(row)
                    }}
                  >
                    swap({row.a},{row.b})
                  </button>
                </td>
                <td className="sa-mono">{removedLabel}</td>
                <td className="sa-mono">{addedLabel}</td>
                <td className="sa-mono">{fmtDelta2(row.delta)}</td>
                <td className={`sa-verdict sa-verdict-${verdictCls}`}>
                  {row.verdict}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function PreviewPanel({
  frame,
  swap,
}: {
  frame: Frame
  swap: MergeCandidate | null
}) {
  const caption = `Preview on the cover before merge ${frame.mergeNumber}`
  const removed = swap?.removed ?? []
  const added = swap?.added ?? []
  return (
    <div className="sa-preview">
      <div className="sa-preview-caption">{caption}</div>
      <MapView
        succ={frame.previewSucc}
        cycles={frame.previewCycles}
        cycleOrigins={frame.previewCycleOrigins}
        removed={removed}
        added={added}
        detour={null}
        showCycleLabels={false}
        className="sa-preview-map"
      />
      <div className="sa-preview-arith sa-mono">
        {swap ? (
          <>
            {mergeArithmetic(swap.dA, swap.dB, swap.rA, swap.rB, swap.delta)}
            {swap.note && (
              <span className="sa-rounded-note"> (operands are rounded)</span>
            )}
          </>
        ) : (
          'no candidate'
        )}
      </div>
    </div>
  )
}

// ── Statistics and final comparison ───────────────────────────────────────────

function StatsPanel({
  frame,
  payoff,
}: {
  frame: Frame
  payoff: { gapAbs: number; gapPct: number }
}) {
  const tauCell =
    frame.tau !== null
      ? `${fmtTau(frame.tau)} (step ${(frame.step ?? 0) + 1} of ${TAU_STEPS})`
      : 'not yet'
  const rowRange = frame.matrix
    ? `${fmtCell(Math.min(...frame.matrix.rowSums))} to ${fmtCell(Math.max(...frame.matrix.rowSums))}`
    : 'not yet'
  const colRange = frame.matrix
    ? `${fmtCell(Math.min(...frame.matrix.colSums))} to ${fmtCell(Math.max(...frame.matrix.colSums))}`
    : 'not yet'
  const maxLabel = frame.kind === 'permutation' ? 'max P' : 'max M'
  const cells: Array<{ label: string; value: string }> = [
    { label: 'stage', value: `${frame.stage} of 5` },
    { label: 'tau', value: tauCell },
    {
      label: maxLabel,
      value: frame.matrix ? fmtCell(frame.matrix.max) : 'not yet',
    },
    { label: 'rows', value: rowRange },
    { label: 'cols', value: colRange },
    {
      label: 'cycles',
      value: frame.cycles ? String(frame.cycles.length) : 'not yet',
    },
    {
      label: `cost (${frame.costLabel ?? 'tour'})`,
      value: frame.cost !== null ? fmtCost(frame.cost) : 'not yet',
    },
    { label: 'merges', value: String(frame.merges) },
  ]
  if (frame.payoff) {
    cells.push({
      label: 'gap',
      value: `${fmtDelta(payoff.gapAbs)}, ${fmtPct(payoff.gapPct)}`,
    })
  }
  return (
    <div className="sa-statgrid">
      {cells.map((c) => (
        <div key={c.label} className="sa-statcell" data-label={c.label}>
          <div className="sa-statlabel">{c.label}</div>
          <div className="sa-mono sa-statvalue">{c.value}</div>
        </div>
      ))}
    </div>
  )
}

function ModeComparison({
  mode,
  current,
  other,
}: {
  mode: TieBreakMode
  current: {
    c2: number[]
    coverCost: number
    merges: number
    finalCost: number
    gapAbs: number
    gapPct: number
  }
  other: typeof current
}) {
  const rows = [
    { m: 'scan' as TieBreakMode, p: mode === 'scan' ? current : other },
    { m: 'other' as TieBreakMode, p: mode === 'other' ? current : other },
  ]
  return (
    <table className="sa-mode-table">
      <caption>Both tie-break outcomes</caption>
      <thead>
        <tr>
          <th scope="col">Tie-break</th>
          <th scope="col">C2</th>
          <th scope="col">Cover</th>
          <th scope="col">Merges</th>
          <th scope="col">Final</th>
          <th scope="col">Gap</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.m} className={r.m === mode ? 'sa-current' : ''}>
            <td data-label="Tie-break">
              {modeLabel(r.m)}
              {r.m === mode && (
                <span className="sa-current-word"> current</span>
              )}
            </td>
            <td className="sa-mono" data-label="C2">
              {r.p.c2.join(' -> ')}
            </td>
            <td className="sa-mono" data-label="Cover">
              {fmtCost(r.p.coverCost)}
            </td>
            <td className="sa-mono" data-label="Merges">
              {r.p.merges}
            </td>
            <td className="sa-mono" data-label="Final">
              {fmtCost(r.p.finalCost)}
            </td>
            <td className="sa-mono" data-label="Gap">
              {fmtDelta(r.p.gapAbs)}, {fmtPct(r.p.gapPct)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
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
        className="sa-btn sa-back"
        onClick={onBack}
        disabled={!canBack}
      >
        Back
      </button>
      <button
        type="button"
        className="sa-btn sa-step"
        onClick={onStep}
        disabled={!canStep}
      >
        Step
      </button>
      <button
        type="button"
        className={`sa-btn sa-run${running ? ' sa-run-active' : ''}`}
        onClick={onRun}
      >
        {running ? 'Pause' : 'Run'}
      </button>
      <button type="button" className="sa-btn sa-reset" onClick={onReset}>
        Reset
      </button>
    </>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function SoftassignExplainer() {
  const [mode, setMode] = useState<TieBreakMode>('scan')
  const [frameIndex, setFrameIndex] = useState(0)
  const [running, setRunning] = useState(false)
  const [inspectedKey, setInspectedKey] = useState<string | null>(null)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const stageRef = useRef<HTMLHeadingElement>(null)
  const pendingFocusRef = useRef(false)

  const builds = useMemo(
    () => ({ scan: buildFrames('scan'), other: buildFrames('other') }),
    [],
  )
  const { frames, payoff } = builds[mode]
  const otherMode = mode === 'scan' ? 'other' : 'scan'
  const otherPayoff = builds[otherMode].payoff

  const safeIndex = Math.min(frameIndex, frames.length - 1)
  const frame = frames[safeIndex]

  const rowByKey = useCallback(
    (key: string | null): CandidateRow | null => {
      if (key === null || !frame.candidates) return null
      return frame.candidates.rows[Number(key)] ?? null
    },
    [frame.candidates],
  )

  // Explicit precedence: hover (pointer) > focus (keyboard) > pinned (click) >
  // default. Splitting them means a pointer exit restores a still-focused row
  // before falling back to the pinned row or the default preview.
  const displayedRow =
    rowByKey(hoveredKey) ?? rowByKey(focusedKey) ?? rowByKey(inspectedKey)
  const previewSwap = displayedRow ?? frame.preview

  const pause = useCallback(() => setRunning(false), [])

  const clearSelection = useCallback(() => {
    setInspectedKey(null)
    setHoveredKey(null)
    setFocusedKey(null)
  }, [])

  const jumpToStage = useCallback(
    (stageId: number) => {
      const first = frames.findIndex((f) => f.stage === stageId)
      if (first < 0) return
      // If we are already on that stage's first frame, focus the heading now;
      // otherwise defer focus to the effect that runs after the commit.
      if (first === safeIndex) {
        stageRef.current?.focus()
        return
      }
      clearSelection()
      pendingFocusRef.current = true
      setFrameIndex(first)
    },
    [frames, safeIndex, clearSelection],
  )

  const stepForward = useCallback(() => {
    clearSelection()
    setFrameIndex((i) => Math.min(i + 1, frames.length - 1))
    setRunning(false)
  }, [frames.length, clearSelection])

  const stepBack = useCallback(() => {
    clearSelection()
    setFrameIndex((i) => Math.max(i - 1, 0))
    setRunning(false)
  }, [clearSelection])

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
    clearSelection()
  }, [clearSelection])

  const changeMode = useCallback(
    (next: TieBreakMode) => {
      if (next === mode) return
      setRunning(false)
      clearSelection()
      if (frame.stage <= 3) {
        setMode(next)
        return
      }
      const firstTie = frames.findIndex((f) => f.stage === 4)
      setFrameIndex(firstTie >= 0 ? firstTie : 0)
      setMode(next)
    },
    [mode, frame.stage, frames, clearSelection],
  )

  useEffect(() => {
    setInspectedKey(null)
    setHoveredKey(null)
    setFocusedKey(null)
  }, [safeIndex, mode])

  // Focus the stage heading only after the new stage commits, so a focusin
  // event observes the updated heading text.
  useEffect(() => {
    if (pendingFocusRef.current) {
      pendingFocusRef.current = false
      stageRef.current?.focus()
    }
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
    const id = window.setTimeout(() => {
      clearSelection()
      setFrameIndex((i) => i + 1)
    }, 900)
    return () => window.clearTimeout(id)
  }, [running, safeIndex, frames.length, clearSelection])

  const keyOf = useCallback(
    (row: CandidateRow): string | null => {
      const idx = frame.candidates?.rows.indexOf(row) ?? -1
      return idx >= 0 ? String(idx) : null
    },
    [frame.candidates],
  )

  const onInspect = useCallback(
    (row: CandidateRow) => {
      // An intentional activation (click, Enter, tap) supersedes any stale
      // stationary hover from a previous pointer position.
      setHoveredKey(null)
      setInspectedKey(keyOf(row))
    },
    [keyOf],
  )

  const onHover = useCallback(
    (row: CandidateRow | null) => setHoveredKey(row ? keyOf(row) : null),
    [keyOf],
  )

  const onFocusRow = useCallback(
    (row: CandidateRow | null) => {
      if (row !== null) {
        // Keyboard focus (Tab) supersedes a stale stationary hover.
        setHoveredKey(null)
        setFocusedKey(keyOf(row))
      } else {
        setFocusedKey(null)
      }
    },
    [keyOf],
  )

  const callout = frameCallout(frame, payoff)
  const summary =
    frameSummary(frame, payoff) +
    (displayedRow ? candidateSummary(displayedRow) : '')

  const showDetour = frame.kind === 'final' && (payoff.detour?.length ?? 0) > 0
  const removedEdges = frame.applied?.removed ?? []
  const addedEdges = frame.applied?.added ?? []

  return (
    <div className="softassign-root">
      <style>{CSS}</style>
      <ArrowDefs />

      <header className="sa-header">
        <h2 className="sa-title">Softassign: relax, round, and patch</h2>
        <p className="sa-sub">
          A continuous relaxation of the permutation matrix becomes a cycle
          cover, then a tour. Rounding the relaxation does not produce a tour on
          its own, and the successor-swap patcher cannot reverse a cycle, so a
          direction tie left by the relaxation alone decides between the optimum
          and a worse tour.
        </p>
      </header>

      <nav className="sa-stages" aria-label="Storyboard stages">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`sa-stage-btn${frame.stage === s.id ? ' sa-stage-active' : ''}`}
            aria-pressed={frame.stage === s.id}
            onClick={() => {
              pause()
              jumpToStage(s.id)
            }}
          >
            {s.id}. {s.name}
          </button>
        ))}
      </nav>

      <div className="sa-stage-line">
        <h3 ref={stageRef} className="sa-stage-label" tabIndex={-1}>
          Stage {frame.stage}: {STAGE_NAMES[frame.stage]}
        </h3>
        <span className="sa-hint">
          frame {safeIndex + 1}/{frames.length}
        </span>
      </div>

      <div className="sa-frame-label">{frame.label}</div>

      <div className="sa-callout">{renderMath(callout)}</div>

      <div className="sa-controls">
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

      <fieldset className="sa-mode">
        <legend>Tie-break</legend>
        <label className="sa-mode-option">
          <input
            type="radio"
            name="sa-mode"
            value="scan"
            checked={mode === 'scan'}
            onChange={() => changeMode('scan')}
          />
          Solver scan order
        </label>
        <label className="sa-mode-option">
          <input
            type="radio"
            name="sa-mode"
            value="other"
            checked={mode === 'other'}
            onChange={() => changeMode('other')}
          />
          Other orientation of C2
        </label>
      </fieldset>

      <MapView
        succ={frame.succ}
        cycles={frame.cycles}
        cycleOrigins={frame.cycleOrigins}
        removed={removedEdges}
        added={addedEdges}
        detour={showDetour ? payoff.detour : null}
        showCycleLabels={(frame.cycles?.length ?? 0) >= 2}
        className="sa-map"
      />

      <MatrixTable frame={frame} />

      <CoolingCurve frame={frame} />

      <CandidateTable
        frame={frame}
        inspectedKey={inspectedKey}
        onInspect={onInspect}
        onHover={onHover}
        onFocusRow={onFocusRow}
      />

      {frame.candidates && <PreviewPanel frame={frame} swap={previewSwap} />}

      <StatsPanel frame={frame} payoff={payoff} />

      <div className="sa-legend" role="group" aria-label="Legend">
        <span className="sa-legend-item">
          <span className="sa-swatch sa-swatch-ink" /> tour
        </span>
        <span className="sa-legend-item">
          <span className="sa-swatch sa-swatch-accent" /> C2 cycle
        </span>
        <span className="sa-legend-item">
          <span className="sa-swatch sa-swatch-removed" /> removed
        </span>
        <span className="sa-legend-item">
          <span className="sa-swatch sa-swatch-added" /> added
        </span>
      </div>

      {frame.kind === 'final' && (
        <div className="sa-compare">
          <span className="sa-mono">
            {fmtCost(payoff.finalCost)} vs optimum {fmtCost(payoff.optimum)},{' '}
            {fmtDelta(payoff.gapAbs)}, {fmtPct(payoff.gapPct)}
          </span>
          <ModeComparison mode={mode} current={payoff} other={otherPayoff} />
        </div>
      )}

      <p className="sa-summary" role="status" aria-live="polite">
        {summary}
      </p>

      <footer className="sa-footer">
        <span className="sa-mono">cities: {N}</span>
        <span className="sa-mono">τ steps: {TAU_STEPS}</span>
        <span>
          Simplified for teaching: f64 distances where the solver uses f32, ties
          snapped at 1e-9, and the second mode as a pinned alternative rounding,
          not a solver option.
        </span>
      </footer>
    </div>
  )
}

const CSS = `
.softassign-root {
  --sa-ink: var(--plate-ink);
  --sa-muted: var(--plate-muted);
  --sa-rule: var(--plate-rule);
  --sa-accent: var(--plate-accent);
  --sa-positive: var(--plate-positive);
  --sa-negative: var(--plate-negative);
  --sa-bg: var(--plate-bg);
  font-family: var(--font-sans);
  color: var(--plate-ink);
  max-width: 860px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.softassign-root * { box-sizing: border-box; }
.softassign-root > * { min-width: 0; }
.sa-mono { font-family: var(--font-mono); font-size: 0.85em; }
.sa-defs { position: absolute; width: 0; height: 0; }

.sa-header { margin-bottom: 2px; }
.sa-title { font-size: 1.25rem; font-weight: 650; margin: 0 0 6px; line-height: 1.3; }
.sa-sub { margin: 0; color: var(--sa-muted); font-size: 0.9rem; line-height: 1.5; }

.sa-stages { display: flex; flex-wrap: wrap; gap: 6px; }
.sa-stage-btn {
  background: var(--sa-bg); color: var(--sa-ink); border: 1px solid var(--sa-rule);
  border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; cursor: pointer; font-family: inherit;
  min-height: 44px;
}
.sa-stage-btn:hover { border-color: var(--sa-accent); }
.sa-stage-active, .sa-stage-btn[aria-pressed="true"] { border-color: var(--sa-accent); color: var(--sa-accent); font-weight: 600; }

.sa-stage-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.sa-stage-label { font-weight: 650; font-size: 1rem; margin: 0; }
.sa-stage-label:focus { outline: 2px solid var(--sa-accent); outline-offset: 2px; border-radius: 4px; }
.sa-hint { color: var(--sa-muted); font-size: 0.75rem; }
.sa-frame-label { font-weight: 600; color: var(--sa-accent); font-size: 0.82rem; }

.sa-callout { font-size: 0.85rem; color: var(--sa-ink); background: var(--sa-bg); border: 1px solid var(--sa-rule); border-radius: 6px; padding: 8px 10px; line-height: 1.5; }
.softassign-root sub, .softassign-root sup { font-size: 0.72em; line-height: 0; }
.sa-math-var { font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 1.02em; }
.sa-math-fn { font-family: Georgia, 'Times New Roman', serif; font-style: normal; }
.sa-math-expr { white-space: nowrap; }

.sa-controls { display: flex; flex-wrap: wrap; gap: 8px; }
.sa-btn {
  background: var(--sa-bg); color: var(--sa-ink); border: 1px solid var(--sa-rule);
  border-radius: 6px; padding: 8px 14px; font-size: 0.85rem; cursor: pointer; font-family: inherit;
  min-height: 44px; min-width: 44px;
}
.sa-btn:hover:not(:disabled) { border-color: var(--sa-accent); }
.sa-btn:disabled { opacity: 0.45; cursor: default; }
.sa-run-active { border-color: var(--sa-accent); color: var(--sa-accent); }

.sa-mode { border: 1px solid var(--sa-rule); border-radius: 6px; padding: 8px 10px; }
.sa-mode legend { font-size: 0.78rem; font-weight: 600; padding: 0 6px; }
.sa-mode-option { display: inline-flex; align-items: center; gap: 6px; margin-right: 14px; font-size: 0.85rem; min-height: 44px; min-width: 44px; }
.sa-mode-option input { width: 18px; height: 18px; }

.sa-map { width: 100%; max-width: 320px; border: 1px solid var(--sa-rule); border-radius: 8px; display: block; background: var(--sa-bg); }
.sa-map-bg { fill: var(--sa-bg); }
.sa-edge { stroke: var(--sa-ink); stroke-width: 1.6; fill: none; stroke-linecap: round; }
.sa-edge-accent { stroke: var(--sa-accent); stroke-width: 1.8; }
.sa-edge-dash { stroke: var(--sa-ink); stroke-width: 1.6; stroke-dasharray: 6 4; }
.sa-edge-removed { stroke: var(--sa-negative); stroke-width: 2.4; stroke-dasharray: 5 4; fill: none; }
.sa-edge-added { stroke: var(--sa-positive); stroke-width: 2.6; fill: none; }
.sa-detour { stroke: var(--sa-accent); stroke-width: 2.8; fill: none; stroke-linecap: round; }
.sa-city { fill: var(--sa-accent); stroke: var(--sa-bg); stroke-width: 1.4; }
.sa-city-label { font-family: var(--font-mono); font-size: 8px; fill: var(--sa-ink); }
.sa-cycle-label { font-family: var(--font-mono); font-size: 10px; fill: var(--sa-muted); text-anchor: middle; paint-order: stroke; stroke: var(--sa-bg); stroke-width: 3; }
.sa-tag { font-family: var(--font-mono); font-size: 8px; text-anchor: middle; paint-order: stroke; stroke: var(--sa-bg); stroke-width: 2.5; }
.sa-tag-removed { fill: var(--sa-negative); }
.sa-tag-added { fill: var(--sa-positive); }
.sa-tag-detour { fill: var(--sa-accent); }

.sa-matrix-scroll { overflow-x: auto; max-width: 100%; border: 1px solid var(--sa-rule); border-radius: 6px; }
.sa-matrix { border-collapse: collapse; width: 100%; min-width: 340px; font-size: 0.72rem; }
.sa-matrix caption { caption-side: top; text-align: left; font-size: 0.72rem; color: var(--sa-muted); padding: 6px 8px; }
.sa-matrix th, .sa-matrix td { padding: 2px 3px; text-align: center; font-family: var(--font-mono); }
.sa-colhead, .sa-rowhead { font-weight: 600; color: var(--sa-muted); background: var(--sa-bg); }
.sa-rowhead { position: sticky; left: 0; background: var(--sa-bg); border-right: 1px solid var(--sa-rule); }
.sa-corner { position: sticky; left: 0; background: var(--sa-bg); border-right: 1px solid var(--sa-rule); }
.sa-cell { border: 1px solid var(--sa-rule); min-width: 26px; }
.sa-diag { color: var(--sa-muted); }
.sa-tie { outline: 2px solid var(--sa-accent); outline-offset: -1px; }
.sa-succ {
  outline: 2px solid var(--sa-ink);
  outline-offset: -1px;
  box-shadow: inset 0 0 0 2px var(--plate-bg);
}
.sa-sum { color: var(--sa-accent); font-weight: 600; }
.sa-balanced { color: var(--sa-positive); }
.sa-balanced-word { display: block; font-size: 0.55em; font-weight: 400; }

.sa-curve { width: 100%; max-width: 420px; border: 1px solid var(--sa-rule); border-radius: 8px; display: block; background: var(--sa-bg); }
.sa-curve-line { fill: none; stroke: var(--sa-ink); stroke-width: 1.4; }
.sa-curve-history { fill: var(--sa-ink); }
.sa-curve-current { fill: var(--sa-accent); }
.sa-curve-future { fill: none; stroke: var(--sa-muted); stroke-width: 1.2; }
.sa-curve-rule { stroke: var(--sa-accent); stroke-width: 1.2; stroke-dasharray: 3 3; }
.sa-curve-endpoint { font-family: var(--font-mono); font-size: 9px; fill: var(--sa-muted); }
.sa-curve-sub { font-size: 7px; }
.sa-curve-endpoint-a { fill: var(--sa-ink); text-anchor: start; }
.sa-curve-endpoint-b { fill: var(--sa-ink); text-anchor: end; }
.sa-curve-current-label { fill: var(--sa-accent); text-anchor: end; }
.sa-curve-notyet { font-family: var(--font-mono); font-size: 9px; fill: var(--sa-muted); text-anchor: start; }

.sa-candidates { border: 1px solid var(--sa-rule); border-radius: 6px; overflow-x: auto; max-width: 100%; }
.sa-cand-table { border-collapse: collapse; width: 100%; min-width: 400px; font-size: 0.72rem; }
.sa-cand-table caption { caption-side: top; text-align: left; font-size: 0.72rem; color: var(--sa-muted); padding: 6px 8px; }
.sa-cand-table thead th { text-align: left; font-weight: 600; color: var(--sa-muted); padding: 4px 8px; border-bottom: 1px solid var(--sa-rule); }
.sa-cand-table tbody td { padding: 10px 8px; border-bottom: 1px solid var(--sa-rule); text-align: left; }
.sa-cand-row { cursor: pointer; }
.sa-cand-row:hover td { background: color-mix(in oklab, var(--sa-accent) 6%, var(--sa-bg)); }
.sa-cand-row-active td { background: color-mix(in oklab, var(--sa-accent) 10%, var(--sa-bg)); }
.sa-cand-swap-cell { white-space: nowrap; }
.sa-cand-btn {
  background: none; border: none; padding: 0; color: var(--sa-ink); cursor: pointer;
  font-family: inherit; font-size: inherit; font-weight: 600; text-align: left;
  min-height: 44px; min-width: 44px;
}
.sa-cand-btn:focus-visible { outline: 2px solid var(--sa-accent); outline-offset: 2px; border-radius: 4px; }
.sa-verdict { font-weight: 600; }
.sa-verdict-cheapest { color: var(--sa-positive); }
.sa-verdict-applied { color: var(--sa-accent); }
.sa-verdict-not-cheapest { color: var(--sa-muted); }

.sa-preview { border: 1px solid var(--sa-rule); border-radius: 6px; padding: 6px; }
.sa-preview-caption { font-size: 0.72rem; color: var(--sa-muted); margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sa-preview-map { width: 100%; display: block; border-radius: 6px; }
.sa-preview-arith { line-height: 1.4; min-height: 4.2em; min-height: 3lh; font-size: 0.78rem; }
.sa-rounded-note { color: var(--sa-muted); font-style: italic; }

.sa-statgrid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.sa-statcell { border: 1px solid var(--sa-rule); border-radius: 6px; padding: 6px 8px; }
.sa-statlabel { font-size: 0.68rem; color: var(--sa-muted); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2px; }
.sa-statvalue { font-size: 0.88rem; }

.sa-legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.75rem; color: var(--sa-muted); }
.sa-legend-item { display: inline-flex; align-items: center; gap: 5px; }
.sa-swatch { width: 18px; height: 3px; border-radius: 2px; display: inline-block; }
.sa-swatch-ink { background: var(--sa-ink); }
.sa-swatch-accent { background: var(--sa-accent); }
.sa-swatch-removed { background: var(--sa-negative); }
.sa-swatch-added { background: var(--sa-positive); }

.sa-compare { display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--sa-rule); border-radius: 6px; padding: 8px 10px; }
.sa-mode-table { border-collapse: collapse; width: 100%; font-size: 0.74rem; }
.sa-mode-table caption { caption-side: top; text-align: left; font-size: 0.72rem; color: var(--sa-muted); padding-bottom: 4px; }
.sa-mode-table th, .sa-mode-table td { text-align: left; padding: 3px 8px 3px 0; border-bottom: 1px solid var(--sa-rule); }
.sa-current { color: var(--sa-accent); font-weight: 600; }
.sa-current-word { font-weight: 400; font-size: 0.8em; }

.sa-summary {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.sa-footer { display: flex; flex-wrap: wrap; gap: 14px; padding-top: 8px; border-top: 1px solid var(--sa-rule); color: var(--sa-muted); font-size: 0.8rem; }

@media (max-width: 720px) {
  .sa-statgrid { grid-template-columns: repeat(2, 1fr); }
  .sa-mode-table thead { display: none; }
  .sa-mode-table,
  .sa-mode-table tbody,
  .sa-mode-table tr,
  .sa-mode-table td { display: block; width: 100%; }
  .sa-mode-table tr { border-bottom: 1px solid var(--sa-rule); padding: 6px 0; }
  .sa-mode-table td { padding: 2px 0; text-align: left; }
  .sa-mode-table td::before {
    content: attr(data-label) ': ';
    font-weight: 600;
    color: var(--sa-muted);
  }
}
`
