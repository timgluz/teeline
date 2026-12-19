// Shared inline math rendering for explainer components.
import type { ComponentChildren } from 'preact'
import temml from 'temml'

function renderTex(tex: string, displayMode = false): string {
  return temml.renderToString(tex, { displayMode, throwOnError: false })
}

/** Render one TeX formula as static MathML through Temml. */
export function Tex({
  tex,
  display = false,
}: {
  tex: string
  display?: boolean
}) {
  return (
    <span
      className={display ? 'math-temml math-temml-display' : 'math-temml'}
      dangerouslySetInnerHTML={{ __html: renderTex(tex, display) }}
    />
  )
}

/**
 * Render prose containing inline `$...$` or display `$$...$$` TeX segments.
 * Plain text passes through unchanged.
 */
export function MathText({ text }: { text: string }) {
  const parts = text.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g)
  return (
    <>
      {parts.map((part, i): ComponentChildren => {
        if (part.length > 4 && part.startsWith('$$') && part.endsWith('$$')) {
          return <Tex key={i} tex={part.slice(2, -2)} display />
        }
        if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
          return <Tex key={i} tex={part.slice(1, -1)} />
        }
        return part
      })}
    </>
  )
}
