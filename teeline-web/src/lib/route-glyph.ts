import { berlin52, type HeroCity } from './hero-cities'

export interface RoutePoint {
  x: number
  y: number
}

/**
 * A deterministic nearest-neighbour tour over the real berlin52 coordinates.
 *
 * The wordmark and route rules use this instead of an invented logo path: the
 * geometry is a valid tour of the fixture cities, and the same input always
 * produces the same shape.
 */
export function nearestNeighborTour(cities: HeroCity[]): number[] {
  if (cities.length === 0) return []
  const remaining = new Set(cities.map((_, index) => index))
  const order: number[] = [0]
  remaining.delete(0)
  while (remaining.size > 0) {
    const current = cities[order[order.length - 1]]
    let best = -1
    let bestDistance = Number.POSITIVE_INFINITY
    for (const candidate of remaining) {
      const city = cities[candidate]
      const dx = city.x - current.x
      const dy = city.y - current.y
      const distance = dx * dx + dy * dy
      if (distance < bestDistance) {
        bestDistance = distance
        best = candidate
      }
    }
    order.push(best)
    remaining.delete(best)
  }
  return order
}

/** The berlin52 NEAREST-neighbour tour is fixed; build it once, not per render. */
const BERLIN_TOUR = nearestNeighborTour(berlin52)

/** A sparse sample of the tour with exactly `count` points, for small geometry. */
export function sampledBerlinTour(count = 16): number[] {
  const n = Math.max(2, Math.min(BERLIN_TOUR.length, Math.floor(count)))
  return Array.from(
    { length: n },
    (_, index) =>
      BERLIN_TOUR[Math.round((index * (BERLIN_TOUR.length - 1)) / (n - 1))],
  )
}

/** Fit the sampled tour into a viewBox while preserving its aspect ratio. */
export function scaledRoute(
  viewBoxWidth: number,
  viewBoxHeight: number,
  padding = 2,
  count = 16,
): RoutePoint[] {
  const ids = sampledBerlinTour(count)
  const cities = ids.map((id) => berlin52[id])
  if (cities.length === 0) return []
  const minX = Math.min(...cities.map((city) => city.x))
  const maxX = Math.max(...cities.map((city) => city.x))
  const minY = Math.min(...cities.map((city) => city.y))
  const maxY = Math.max(...cities.map((city) => city.y))
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  const scale = Math.min(
    (viewBoxWidth - padding * 2) / spanX,
    (viewBoxHeight - padding * 2) / spanY,
  )
  const offsetX = (viewBoxWidth - spanX * scale) / 2
  const offsetY = (viewBoxHeight - spanY * scale) / 2
  return cities.map((city) => ({
    x: (city.x - minX) * scale + offsetX,
    y: (city.y - minY) * scale + offsetY,
  }))
}

/** Fill a wide strip edge to edge, for section rules rather than an icon. */
export function stretchedRoute(
  viewBoxWidth: number,
  viewBoxHeight: number,
  padding = 2,
  count = 18,
): RoutePoint[] {
  const ids = sampledBerlinTour(count)
  const cities = ids.map((id) => berlin52[id])
  if (cities.length === 0) return []
  const minX = Math.min(...cities.map((city) => city.x))
  const maxX = Math.max(...cities.map((city) => city.x))
  const minY = Math.min(...cities.map((city) => city.y))
  const maxY = Math.max(...cities.map((city) => city.y))
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  return cities.map((city) => ({
    x: padding + ((city.x - minX) / spanX) * (viewBoxWidth - padding * 2),
    y: padding + ((city.y - minY) / spanY) * (viewBoxHeight - padding * 2),
  }))
}

export function routePath(points: RoutePoint[], closed = false): string {
  if (points.length === 0) return ''
  return (
    points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
      )
      .join(' ') + (closed ? ' Z' : '')
  )
}
