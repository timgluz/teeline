import temml from 'temml'

const cache = new Map()

export function renderTemml(tex, displayMode = false) {
  const key = `${displayMode ? 'block' : 'inline'}:${tex}`
  let html = cache.get(key)
  if (html === undefined) {
    html = temml.renderToString(tex, { displayMode, throwOnError: false })
    cache.set(key, html)
  }
  return html
}

export function mathHtml(tex, displayMode = false) {
  const cls = displayMode ? 'math-temml math-temml-display' : 'math-temml'
  return `<span class="${cls}">${renderTemml(tex, displayMode)}</span>`
}
