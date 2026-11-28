import { useState, useEffect, useMemo, useCallback, useRef } from 'preact/hooks'
import {
  CITIES,
  N_CITIES,
  R,
  MAX_PASSES,
  PRODUCTION_R,
  buildFrames,
  edgeKey,
  hasSeamCrossing,
  openPathEdges,
  tourEdges,
  type Edge,
  type Frame,
  type ScanMode,
  type Slot,
  type StageId,
  type Verdict,
} from './popmusic-algo'

const STAGES = [
  { id: 1, name: 'Seed Tour' },
  { id: 2, name: 'Pin and Cut' },
  { id: 3, name: 'Offset-0 Scan' },
  { id: 4, name: 'Half-Shift Repair' },
  { id: 5, name: 'Tolerance & Convergence' },
] as const

const STAGE_NAMES = Object.fromEntries(
  STAGES.map((s) => [s.id, s.name]),
) as Record<StageId, string>

const VERDICT_LABEL: Record<Verdict, string> = {
  splice: 'splice',
  unchanged: 'unchanged',
  'within-eps': 'within eps',
}

const VIEW_W = 320
const VIEW_H = 260

const RING_CX = 110
const RING_CY = 110
const RING_CELL_R = 74
const RING_BRACKET_R = 86
const RING_TRACK_INNER = 96
const RING_TRACK_OUTER = 104

function fmt(value: number): string {
  return value.toFixed(3)
}

function fmtDelta(delta: number): string {
  if (Math.abs(delta) < 0.0005) return '0.000'
  return `${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(3)}`
}

function slotKey(slot: { offset: number; start: number }): string {
  return `${slot.offset}:${slot.start}`
}

interface EdgeDraw {
  edge: Edge
  cls: string
}

function buildEdgeDraws(frame: Frame): {
  draws: EdgeDraw[]
  extra: EdgeDraw[]
} {
  const tour = frame.tour
  const all = tourEdges(tour)

  if (frame.kind === 'seed' || frame.kind === 'stop') {
    return {
      draws: all.map((edge) => ({ edge, cls: 'pm-edge pm-edge-seed' })),
      extra: [],
    }
  }

  if (frame.kind === 'seam-summary' || frame.kind === 'half-shift-disabled') {
    return {
      draws: all.map((edge) => ({ edge, cls: 'pm-edge pm-edge-dim' })),
      extra: [],
    }
  }

  // Pin and Cut: highlight the pinned window's open path.
  if (frame.kind === 'pin' && frame.pinned) {
    const active = openPathEdges(
      frame.pinned.u,
      frame.pinned.interior,
      frame.pinned.v,
    )
    const activeKeys = new Set(active.map(edgeKey))
    return {
      draws: all.map((edge) => ({
        edge,
        cls: activeKeys.has(edgeKey(edge))
          ? 'pm-edge pm-edge-active'
          : 'pm-edge pm-edge-dim',
      })),
      extra: [],
    }
  }

  if (frame.kind === 'window' && frame.window) {
    const w = frame.window
    const after = openPathEdges(w.u, w.interiorAfter, w.v)
    const addedKeys = new Set(w.addedEdges.map(edgeKey))
    const sharedKeys = new Set(
      after.filter((e) => !addedKeys.has(edgeKey(e))).map(edgeKey),
    )
    return {
      draws: all.map((edge) => {
        const key = edgeKey(edge)
        if (addedKeys.has(key)) return { edge, cls: 'pm-edge pm-edge-added' }
        if (sharedKeys.has(key)) return { edge, cls: 'pm-edge pm-edge-active' }
        return { edge, cls: 'pm-edge pm-edge-dim' }
      }),
      extra: w.removedEdges.map((edge) => ({
        edge,
        cls: 'pm-edge pm-edge-removed',
      })),
    }
  }

  return {
    draws: all.map((edge) => ({ edge, cls: 'pm-edge pm-edge-dim' })),
    extra: [],
  }
}

function posAngle(pos: number): number {
  return -Math.PI / 2 + (pos / N_CITIES) * 2 * Math.PI
}

function ringPoint(pos: number, radius: number): { x: number; y: number } {
  const a = posAngle(pos)
  return {
    x: RING_CX + radius * Math.cos(a),
    y: RING_CY + radius * Math.sin(a),
  }
}

function arcPath(fromPos: number, toPos: number, radius: number): string {
  const a = ringPoint(fromPos, radius)
  const b = ringPoint(toPos, radius)
  const largeArc = toPos - fromPos > N_CITIES / 2 ? 1 : 0
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${largeArc} 1 ${b.x} ${b.y}`
}

function windowWrap(start: number): boolean {
  return start + R > N_CITIES
}

function seamTickAngle(): number {
  return posAngle(11.5)
}

function seamTick(): { x1: number; y1: number; x2: number; y2: number } {
  const a = seamTickAngle()
  const r1 = RING_CELL_R - 4
  const r2 = RING_TRACK_OUTER + 6
  return {
    x1: RING_CX + r1 * Math.cos(a),
    y1: RING_CY + r1 * Math.sin(a),
    x2: RING_CX + r2 * Math.cos(a),
    y2: RING_CY + r2 * Math.sin(a),
  }
}

function slotVerdictColor(slot: Slot): string {
  if (!slot.eval) return 'var(--pm-dim)'
  if (slot.eval.verdict === 'splice') return 'var(--pm-added)'
  if (slot.eval.verdict === 'within-eps') return 'var(--pm-eps)'
  return 'var(--pm-dim)'
}

function slotDotRadius(isActive: boolean, isInspected: boolean): number {
  if (isActive) return 5
  if (isInspected) return 4.5
  return 3
}

function TourMap({ frame }: { frame: Frame }) {
  const { draws, extra } = useMemo(() => buildEdgeDraws(frame), [frame])
  const w = frame.kind === 'window' ? frame.window : null
  const pin = frame.kind === 'pin' ? frame.pinned : null
  const u = w?.u ?? pin?.u ?? null
  const v = w?.v ?? pin?.v ?? null
  const interior = (w?.interiorAfter ?? w?.interior ?? pin?.interior) || []

  const showSeamMarker = frame.stage >= 3 && hasSeamCrossing(frame.tour)

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="pm-map"
      aria-hidden="true"
      focusable="false"
    >
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="pm-map-bg" />

      {draws.map((d, i) => (
        <line
          key={`e-${i}-${edgeKey(d.edge)}`}
          x1={CITIES[d.edge[0]].x}
          y1={CITIES[d.edge[0]].y}
          x2={CITIES[d.edge[1]].x}
          y2={CITIES[d.edge[1]].y}
          className={d.cls}
        />
      ))}
      {extra.map((d, i) => (
        <line
          key={`x-${i}-${edgeKey(d.edge)}`}
          x1={CITIES[d.edge[0]].x}
          y1={CITIES[d.edge[0]].y}
          x2={CITIES[d.edge[1]].x}
          y2={CITIES[d.edge[1]].y}
          className={d.cls}
        />
      ))}

      {showSeamMarker && (
        <g className="pm-seam-marker">
          <line
            x1={CITIES[10].x}
            y1={CITIES[10].y}
            x2={CITIES[12].x}
            y2={CITIES[12].y}
            className="pm-edge pm-edge-cross"
          />
          <line
            x1={CITIES[11].x}
            y1={CITIES[11].y}
            x2={CITIES[13].x}
            y2={CITIES[13].y}
            className="pm-edge pm-edge-cross"
          />
        </g>
      )}

      {CITIES.map((p, i) => {
        const isU = i === u
        const isV = i === v
        const isInterior = interior.includes(i)
        return (
          <g key={`city-${i}`}>
            {isInterior && (
              <circle cx={p.x} cy={p.y} r={9} className="pm-city-interior" />
            )}
            {isU && (
              <rect
                x={p.x - 6.5}
                y={p.y - 6.5}
                width={13}
                height={13}
                className="pm-city-u"
              />
            )}
            {isV && (
              <g className="pm-city-v">
                <circle cx={p.x} cy={p.y} r={7.5} className="pm-city-v-ring" />
                <circle cx={p.x} cy={p.y} r={4} className="pm-city-v-ring" />
              </g>
            )}
            <circle cx={p.x} cy={p.y} r={4.5} className="pm-city" />
            <text x={p.x + 6} y={p.y - 6} className="pm-city-label">
              {i}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function Ring({
  frame,
  activeSlot,
  inspectedKey,
  onInspect,
}: {
  frame: Frame
  activeSlot: Slot | null
  inspectedKey: string | null
  onInspect: (slot: Slot) => void
}) {
  const w = frame.kind === 'window' ? frame.window : null
  const pin = frame.kind === 'pin' ? frame.pinned : null
  const activeStart = w?.start ?? pin?.start ?? null
  const showSeamTick = frame.stage >= 3 && hasSeamCrossing(frame.tour)

  const slots = frame.slots

  return (
    <svg
      viewBox="0 0 220 220"
      className="pm-ring"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx={RING_CX}
        cy={RING_CY}
        r={RING_TRACK_INNER}
        className="pm-track"
      />
      <circle
        cx={RING_CX}
        cy={RING_CY}
        r={RING_TRACK_OUTER}
        className="pm-track"
      />

      {activeStart !== null && (
        <path
          d={arcPath(activeStart - 0.5, activeStart + R - 0.5, RING_BRACKET_R)}
          className="pm-bracket"
        />
      )}
      {activeStart !== null && windowWrap(activeStart) && (
        <path
          d={arcPath(N_CITIES - 0.5, N_CITIES + 0.5, RING_BRACKET_R + 5)}
          className="pm-wrap"
        />
      )}

      {showSeamTick && (
        <line
          x1={seamTick().x1}
          y1={seamTick().y1}
          x2={seamTick().x2}
          y2={seamTick().y2}
          className="pm-seam-tick"
        />
      )}

      {slots.map((slot) => {
        const p = ringPoint(
          slot.start,
          slot.offset === 0 ? RING_TRACK_INNER : RING_TRACK_OUTER,
        )
        const isActive =
          activeSlot?.start === slot.start && activeSlot?.offset === slot.offset
        const isInspected = inspectedKey === slotKey(slot)
        return (
          <g
            key={`slot-${slot.offset}-${slot.start}`}
            className={`pm-slot-dot${isInspected ? ' pm-slot-dot-inspected' : ''}`}
            onClick={() => onInspect(slot)}
          >
            <circle
              cx={p.x}
              cy={p.y}
              r={slotDotRadius(isActive, isInspected)}
              fill={slotVerdictColor(slot)}
              className={isActive ? 'pm-slot-dot-active' : ''}
            />
          </g>
        )
      })}

      {frame.tour.map((city, pos) => {
        const p = ringPoint(pos, RING_CELL_R)
        return (
          <g key={`cell-${pos}`}>
            <circle cx={p.x} cy={p.y} r={11} className="pm-cell" />
            <text x={p.x} y={p.y + 3} className="pm-cell-label">
              {city}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function SlotButtons({
  slots,
  inspectedKey,
  onInspect,
  onHover,
}: {
  slots: Slot[]
  inspectedKey: string | null
  onInspect: (slot: Slot) => void
  onHover: (slot: Slot | null) => void
}) {
  const offsets = [...new Set(slots.map((s) => s.offset))].sort((a, b) => a - b)
  return (
    <div className="pm-slot-groups">
      {offsets.map((offset) => (
        <div
          key={offset}
          className="pm-slot-group"
          role="group"
          aria-label={`Offset ${offset} windows`}
        >
          <span className="pm-slot-offset-label">offset {offset}</span>
          <div className="pm-slot-row">
            {slots
              .filter((s) => s.offset === offset)
              .map((slot) => {
                const label = slot.eval
                  ? `W${slot.start}: ${VERDICT_LABEL[slot.eval.verdict]}`
                  : `W${slot.start}: not yet evaluated`
                return (
                  <button
                    key={`${slot.offset}-${slot.start}`}
                    type="button"
                    className={`pm-slot-btn${inspectedKey === slotKey(slot) ? ' pm-slot-btn-active' : ''}`}
                    aria-pressed={inspectedKey === slotKey(slot)}
                    onMouseEnter={() => onHover(slot)}
                    onMouseLeave={() => onHover(null)}
                    onFocus={() => onHover(slot)}
                    onBlur={() => onHover(null)}
                    onClick={() => onInspect(slot)}
                  >
                    <span
                      className="pm-slot-dot-sw"
                      style={{ background: slotVerdictColor(slot) }}
                    />
                    {label}
                  </button>
                )
              })}
          </div>
        </div>
      ))}
    </div>
  )
}

function Inspector({ slot }: { slot: Slot | null }) {
  if (!slot) {
    return (
      <div className="pm-inspector pm-inspector-empty">
        Activate a window slot to inspect it.
      </div>
    )
  }
  if (!slot.eval) {
    return (
      <div className="pm-inspector">
        <div className="pm-inspector-title">
          Window W{slot.start} · offset {slot.offset} ·{' '}
          <span className="pm-inspector-pending">not yet evaluated</span>
        </div>
        <div className="pm-mono">
          endpoints ({slot.u}, {slot.v}) · interior{' '}
          {slot.interior.join(', ') || '—'}
        </div>
      </div>
    )
  }
  const e = slot.eval
  return (
    <div className="pm-inspector">
      <div className="pm-inspector-title">
        Window W{slot.start} · offset {slot.offset} ·{' '}
        <span className={`pm-verdict pm-verdict-${e.verdict}`}>
          {VERDICT_LABEL[e.verdict]}
        </span>
      </div>
      <div className="pm-mono">
        endpoints ({e.u}, {e.v}) · interior {e.interior.join(', ')}
      </div>
      <div className="pm-mono">
        current {fmt(e.current)} · candidate {fmt(e.candidate)} · Δ{' '}
        {fmtDelta(e.delta)} · eps {e.eps.toExponential(1)}
      </div>
    </div>
  )
}

function StatsPanel({ frame }: { frame: Frame }) {
  const w = frame.window
  const cells: Array<{ label: string; value: string; cls?: string }> = [
    { label: 'pass', value: frame.pass === null ? '—' : String(frame.pass) },
    {
      label: 'offset',
      value: frame.offset === null ? '—' : String(frame.offset),
    },
    { label: 'active window', value: w ? `W${w.start}` : '—' },
    { label: 'current', value: w ? fmt(w.current) : '—' },
    { label: 'candidate', value: w ? fmt(w.candidate) : '—' },
    {
      label: 'Δ',
      value: w ? fmtDelta(w.delta) : '—',
      cls: w && w.verdict === 'splice' ? 'pm-delta-neg' : undefined,
    },
    { label: 'eps', value: w ? w.eps.toExponential(1) : '—' },
    {
      label: 'verdict',
      value: w ? VERDICT_LABEL[w.verdict] : '—',
      cls: w ? `pm-verdict pm-verdict-${w.verdict}` : undefined,
    },
    { label: 'splices', value: String(frame.splices) },
    { label: 'total length', value: fmt(frame.total) },
  ]
  return (
    <div className="pm-statgrid">
      {cells.map((c) => (
        <div key={c.label}>
          <div className="pm-statlabel">{c.label}</div>
          <div className={`pm-mono pm-statvalue${c.cls ? ` ${c.cls}` : ''}`}>
            {c.value}
          </div>
        </div>
      ))}
      <div className="pm-stat-wide pm-r-note">
        teaching R = {R} ({R - 2} · 2^{R - 2} = {(R - 2) * 2 ** (R - 2)} DP
        states) · production R = {PRODUCTION_R} ({PRODUCTION_R - 2} · 2^
        {PRODUCTION_R - 2} = {(PRODUCTION_R - 2) * 2 ** (PRODUCTION_R - 2)}{' '}
        states)
      </div>
    </div>
  )
}

function VerdictLegend() {
  return (
    <div className="pm-legend" role="group" aria-label="Verdict legend">
      <span>
        <span className="pm-swatch pm-swatch-splice" /> splice — the DP found a
        strictly shorter open path
      </span>
      <span>
        <span className="pm-swatch pm-swatch-unchanged" /> unchanged — the DP
        returned the identity order
      </span>
      <span>
        <span className="pm-swatch pm-swatch-eps" /> within eps — a different
        order that does not beat current − eps
      </span>
    </div>
  )
}

export default function PopmusicExplainer() {
  const [mode, setMode] = useState<ScanMode>('both')
  const [frameIndex, setFrameIndex] = useState(0)
  const [running, setRunning] = useState(false)
  const [inspectedKey, setInspectedKey] = useState<string | null>(null)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const stageRef = useRef<HTMLSpanElement>(null)

  const frames = useMemo(() => buildFrames(mode), [mode])
  const safeIndex = Math.min(frameIndex, frames.length - 1)
  const frame = frames[safeIndex]
  const stage = frame.stage

  const slotByKey = (key: string | null): Slot | null =>
    key === null ? null : (frame.slots.find((s) => slotKey(s) === key) ?? null)

  // The slot shown in the inspector: prefer the hovered preview, else the pinned.
  // A hovered key can outlive its slot when the mode or frame removes it, so
  // fall back to the pinned key.
  const displayedSlot = slotByKey(hoveredKey) ?? slotByKey(inspectedKey)

  const activeWindowSlot =
    frame.kind === 'window' && frame.window
      ? (frame.slots.find(
          (s) =>
            s.start === frame.window!.start &&
            s.offset === frame.window!.offset,
        ) ?? null)
      : null

  const jumpToStage = useCallback(
    (stageId: StageId) => {
      const first = frames.findIndex((f) => f.stage === stageId)
      if (first >= 0) setFrameIndex(first)
    },
    [frames],
  )

  const pause = useCallback(() => setRunning(false), [])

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

  const changeMode = useCallback(
    (next: ScanMode) => {
      if (next === mode) return
      setRunning(false)
      setInspectedKey(null)
      setHoveredKey(null)
      // Stages 1–3 show the same tour, window, and statistics in both modes
      // (only the pending half-shift slots differ), so a position there stays
      // put. Otherwise return to the first Offset-0 Scan frame, whose index is
      // the same in both modes.
      if (stage <= 3) {
        setMode(next)
        return
      }
      const target = frames.findIndex((f) => f.stage === 3)
      setFrameIndex(target >= 0 ? target : 0)
      setMode(next)
    },
    [mode, stage, frames],
  )

  useEffect(() => {
    if (!running) return
    if (frameIndex >= frames.length - 1) {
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
  }, [running, frameIndex, frames.length])

  const onInspect = useCallback((slot: Slot) => {
    setInspectedKey(slotKey(slot))
  }, [])

  const onHover = useCallback((slot: Slot | null) => {
    setHoveredKey(slot ? slotKey(slot) : null)
  }, [])

  const stageName = STAGE_NAMES[stage] ?? ''

  const summary = useMemo(() => {
    const w = frame.window
    const base = w
      ? `Stage ${stage} of 5, ${stageName}. Window W${w.start}, offset ${w.offset}: ${VERDICT_LABEL[w.verdict]}. Current ${fmt(w.current)}, candidate ${fmt(w.candidate)}, delta ${fmtDelta(w.delta)}, total length ${fmt(frame.total)}.`
      : `Stage ${stage} of 5, ${stageName}. ${frame.copy}`
    if (!displayedSlot) return base
    // The inspected slot's details join the one live region, so keyboard users
    // hear them on focus and activation.
    const inspected = displayedSlot.eval
      ? `Inspecting W${displayedSlot.start}, offset ${displayedSlot.offset}: ${VERDICT_LABEL[displayedSlot.eval.verdict]}, current ${fmt(displayedSlot.eval.current)}, candidate ${fmt(displayedSlot.eval.candidate)}, delta ${fmtDelta(displayedSlot.eval.delta)}, eps ${displayedSlot.eval.eps.toExponential(1)}.`
      : `Inspecting W${displayedSlot.start}, offset ${displayedSlot.offset}: not yet evaluated.`
    return `${base} ${inspected}`
  }, [frame, stage, stageName, displayedSlot])

  return (
    <div className="pm-root">
      <style>{CSS}</style>

      <header className="pm-header">
        <div className="pm-eyebrow">teeline · algorithms/popmusic</div>
        <h2 className="pm-title">POPMUSIC — exact windows on a cyclic tour</h2>
        <p className="pm-sub">
          POPMUSIC cuts short contiguous windows out of a cyclic tour and
          re-optimizes each exactly with a fixed-endpoint Held–Karp path DP.
          This storyboard is simplified for teaching: it pins a teaching window{' '}
          <code>R = 6</code>, while production uses <code>R = 14</code>.
        </p>
      </header>

      <nav className="pm-stages" aria-label="Storyboard stages">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`pm-stage-btn${stage === s.id ? ' pm-stage-active' : ''}`}
            aria-pressed={stage === s.id}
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

      <div className="pm-stage-line">
        <span ref={stageRef} className="pm-stage-label" tabIndex={-1}>
          {stageName}
        </span>
        <span className="pm-hint">
          frame {safeIndex + 1}/{frames.length}
        </span>
      </div>

      <div className="pm-callout">{frame.copy}</div>

      <div className="pm-viz-row">
        <TourMap frame={frame} />
        <div className="pm-ring-wrap">
          <Ring
            frame={frame}
            activeSlot={activeWindowSlot}
            inspectedKey={displayedSlot ? slotKey(displayedSlot) : null}
            onInspect={onInspect}
          />
          <SlotButtons
            slots={frame.slots}
            inspectedKey={inspectedKey}
            onInspect={onInspect}
            onHover={onHover}
          />
        </div>
      </div>

      <div className="pm-mode-row">
        <span className="pm-mode-label" id="pm-mode-label">
          Scan mode
        </span>
        <div className="pm-mode" role="group" aria-labelledby="pm-mode-label">
          <button
            type="button"
            className="pm-mode-btn"
            aria-pressed={mode === 'both'}
            onClick={() => changeMode('both')}
          >
            Offset 0 + R/2
          </button>
          <button
            type="button"
            className="pm-mode-btn"
            aria-pressed={mode === 'offset0'}
            onClick={() => changeMode('offset0')}
          >
            Offset 0 only
          </button>
        </div>
      </div>

      <Inspector slot={displayedSlot} />

      <VerdictLegend />

      <StatsPanel frame={frame} />

      <div className="pm-controls">
        <button
          type="button"
          className="pm-back"
          onClick={stepBack}
          disabled={safeIndex === 0}
        >
          ◀ Back
        </button>
        <button
          type="button"
          className="pm-step"
          onClick={stepForward}
          disabled={safeIndex >= frames.length - 1}
        >
          Step ▶
        </button>
        <button
          type="button"
          className={`pm-run${running ? ' pm-run-active' : ''}`}
          onClick={run}
        >
          {running ? '⏸ Pause' : '▶ Run'}
        </button>
        <button type="button" className="pm-reset" onClick={reset}>
          ↺ Reset
        </button>
      </div>

      <p className="pm-summary" role="status" aria-live="polite">
        {summary}
      </p>

      <footer className="pm-footer">
        <span className="pm-mono">cities: {N_CITIES}</span>
        <span className="pm-mono">window: R = {R}</span>
        <span className="pm-mono">max passes: {MAX_PASSES}</span>
        <span className="pm-mono">
          mode: {mode === 'both' ? 'Offset 0 + R/2' : 'Offset 0 only'}
        </span>
      </footer>
    </div>
  )
}

const CSS = `
.pm-root {
  --pm-dim: #8A8A92;
  --pm-accent: #6366F1;
  --pm-removed: #F87171;
  --pm-added: #22D3A5;
  --pm-cross: #ca8a04;
  --pm-eps: #b45309;
  --pm-bg: #ffffff;
  --pm-panel: #f6f8fa;
  --pm-line: #d0d7de;
  --pm-text: #1f2328;
  --pm-muted: #656d76;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  background: var(--pm-bg);
  color: var(--pm-text);
  border: 1px solid var(--pm-line);
  border-radius: 12px;
  padding: 20px;
  max-width: 900px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pm-root * { box-sizing: border-box; }
.pm-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.85em; }

.pm-header { margin-bottom: 2px; }
.pm-eyebrow {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem; letter-spacing: 0.08em; text-transform: uppercase;
  color: var(--pm-accent); margin-bottom: 6px;
}
.pm-title { font-size: 1.25rem; font-weight: 650; margin: 0 0 6px; line-height: 1.3; }
.pm-sub { margin: 0; color: var(--pm-muted); font-size: 0.88rem; line-height: 1.55; }
.pm-sub code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: rgba(99,102,241,0.1); color: #4338ca; padding: 1px 4px; border-radius: 4px; }

.pm-stages { display: flex; flex-wrap: wrap; gap: 6px; }
.pm-stage-btn {
  background: var(--pm-panel); color: var(--pm-text); border: 1px solid var(--pm-line);
  border-radius: 999px; padding: 4px 10px; font-size: 0.78rem; cursor: pointer; font-family: inherit;
}
.pm-stage-btn:hover { border-color: var(--pm-accent); }
.pm-stage-active { border-color: var(--pm-accent); color: #4338ca; font-weight: 600; }
.pm-stage-line { display: flex; justify-content: space-between; align-items: baseline; }
.pm-stage-label { font-weight: 650; font-size: 1rem; }
.pm-stage-label:focus { outline: 2px solid var(--pm-accent); outline-offset: 2px; border-radius: 4px; }
.pm-hint { color: var(--pm-muted); font-size: 0.75rem; }
.pm-callout { font-size: 0.82rem; color: var(--pm-muted); background: var(--pm-panel); border-left: 3px solid var(--pm-accent); border-radius: 4px; padding: 6px 10px; line-height: 1.5; }

.pm-viz-row { display: flex; gap: 12px; align-items: flex-start; }
.pm-map {
  flex: 1; min-width: 0; width: 100%; border-radius: 8px; border: 1px solid var(--pm-line);
  background: var(--pm-panel);
}
.pm-ring-wrap { width: 320px; flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; }
.pm-ring { width: 100%; display: block; background: var(--pm-panel); border: 1px solid var(--pm-line); border-radius: 8px; }

.pm-map-bg { fill: var(--pm-panel); }
.pm-edge { fill: none; stroke: var(--pm-dim); stroke-width: 1.6; stroke-linecap: round; }
.pm-edge-dim { opacity: 0.22; }
.pm-edge-seed { opacity: 0.9; }
.pm-edge-active { stroke: var(--pm-accent); stroke-width: 2.6; }
.pm-edge-removed { stroke: var(--pm-removed); stroke-width: 2.6; stroke-dasharray: 5 4; }
.pm-edge-added { stroke: var(--pm-added); stroke-width: 2.8; }
.pm-edge-cross { stroke: var(--pm-cross); stroke-width: 3; }

.pm-city { fill: #ffffff; stroke: #334155; stroke-width: 1.4; }
.pm-city-interior { fill: rgba(99,102,241,0.18); stroke: var(--pm-accent); stroke-width: 1; }
.pm-city-u { fill: none; stroke: var(--pm-accent); stroke-width: 2; }
.pm-city-v-ring { fill: none; stroke: var(--pm-accent); stroke-width: 1.6; }
.pm-city-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 8px; fill: #374151; stroke: white; stroke-width: 2.5; paint-order: stroke fill;
  pointer-events: none; user-select: none;
}

.pm-track { fill: none; stroke: var(--pm-line); stroke-width: 0.8; }
.pm-bracket { fill: none; stroke: var(--pm-accent); stroke-width: 3; stroke-linecap: round; }
.pm-wrap { fill: none; stroke: var(--pm-accent); stroke-width: 1.5; stroke-dasharray: 4 3; stroke-linecap: round; }
.pm-seam-tick { stroke: var(--pm-cross); stroke-width: 2.4; stroke-linecap: round; }
.pm-cell { fill: #ffffff; stroke: #94a3b8; stroke-width: 1; }
.pm-cell-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9px; fill: #1f2328; text-anchor: middle; pointer-events: none; user-select: none;
}
.pm-slot-dot { cursor: pointer; }
.pm-slot-dot-active { stroke: #ffffff; stroke-width: 1.4; }
.pm-slot-dot-inspected { opacity: 1; }

.pm-slot-groups { display: flex; flex-direction: column; gap: 6px; }
.pm-slot-group { display: flex; flex-direction: column; gap: 3px; }
.pm-slot-offset-label { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--pm-muted); }
.pm-slot-row { display: flex; flex-wrap: wrap; gap: 4px; }
.pm-slot-btn {
  display: inline-flex; align-items: center; gap: 5px;
  background: var(--pm-panel); border: 1px solid var(--pm-line); border-radius: 6px;
  padding: 4px 8px; font-size: 0.74rem; cursor: pointer; font-family: inherit; color: var(--pm-text);
}
.pm-slot-btn:hover, .pm-slot-btn:focus-visible { border-color: var(--pm-accent); }
.pm-slot-btn-active { border-color: var(--pm-accent); font-weight: 600; }
.pm-slot-dot-sw { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }

.pm-mode-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.pm-mode-label { font-size: 0.82rem; }
.pm-mode { display: inline-flex; border: 1px solid var(--pm-line); border-radius: 6px; overflow: hidden; }
.pm-mode-btn {
  background: var(--pm-panel); color: var(--pm-text); border: 0;
  border-right: 1px solid var(--pm-line); padding: 6px 12px;
  font-size: 0.82rem; font-family: inherit; cursor: pointer;
}
.pm-mode-btn:last-child { border-right: 0; }
.pm-mode-btn[aria-pressed="true"] { background: rgba(99,102,241,0.12); color: #4338ca; font-weight: 600; }

.pm-inspector {
  background: var(--pm-panel); border: 1px solid var(--pm-line); border-radius: 8px;
  padding: 8px 12px; font-size: 0.8rem; line-height: 1.6;
}
.pm-inspector-empty { color: var(--pm-muted); }
.pm-inspector-title { font-weight: 650; margin-bottom: 2px; }
.pm-inspector-pending { color: var(--pm-muted); font-style: italic; }

.pm-verdict { font-weight: 600; }
.pm-verdict-splice { color: #0f9d74; }
.pm-verdict-unchanged { color: var(--pm-muted); }
.pm-verdict-within-eps { color: #b45309; }

.pm-legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 0.8rem; color: var(--pm-muted); align-items: center; }
.pm-swatch { width: 18px; height: 4px; border-radius: 2px; display: inline-block; margin-right: 3px; vertical-align: middle; }
.pm-swatch-splice { background: var(--pm-added); }
.pm-swatch-unchanged { background: var(--pm-dim); }
.pm-swatch-eps { background: var(--pm-eps); }

.pm-statgrid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.pm-stat-wide { grid-column: span 5; }
.pm-statlabel { font-size: 0.62rem; color: var(--pm-muted); text-transform: uppercase; letter-spacing: 0.05em; }
.pm-statvalue { font-size: 0.9rem; }
.pm-delta-neg { color: #0f9d74; }
.pm-r-note { font-size: 0.78rem; color: var(--pm-muted); }
@media (max-width: 640px) { .pm-statgrid { grid-template-columns: repeat(2, 1fr); } .pm-stat-wide { grid-column: span 2; } }

.pm-controls { display: flex; flex-wrap: wrap; gap: 8px; }
.pm-controls button {
  background: var(--pm-panel); color: var(--pm-text); border: 1px solid var(--pm-line);
  border-radius: 6px; padding: 6px 14px; font-size: 0.85rem; cursor: pointer; font-family: inherit;
}
.pm-controls button:hover:not(:disabled) { border-color: var(--pm-accent); }
.pm-controls button:disabled { opacity: 0.45; cursor: default; }
.pm-run-active { border-color: var(--pm-accent); color: #4338ca; }

.pm-summary {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.pm-footer { display: flex; flex-wrap: wrap; gap: 14px; padding-top: 8px; border-top: 1px solid var(--pm-line); color: var(--pm-muted); }

@media (max-width: 720px) {
  .pm-viz-row { flex-direction: column; }
  .pm-ring-wrap { width: 100%; }
}
`
