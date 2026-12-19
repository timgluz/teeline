// Shared inline math rendering for explainer components.
import type { ComponentChildren } from 'preact'
import { renderTemml } from '../lib/temml-render.mjs'

/** Render one TeX formula as static MathML through Temml (cached). */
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
      dangerouslySetInnerHTML={{ __html: renderTemml(tex, display) }}
    />
  )
}

/** Convert even simple inline MathText segments to readable plain text. */
export function plainMath(text: string): string {
  return text
    .replace(/\$([^$\n]+)\$/g, (_match, body: string) => body)
    .replaceAll('\\cdot', '·')
    .replaceAll('\\times', '×')
    .replace(/\^\{([^}]+)\}/g, '^$1')
}

/**
 * Render prose containing inline `$...$` or display `$$...$$` TeX segments.
 * Plain text passes through unchanged; escaped `\$` is preserved as a dollar.
 */
export function MathText({ text }: { text: string }) {
  const parts = text.split(
    /((?<!\\)\$\$(?:(?!\$\$).)+\$\$|(?<!\\)\$(?!\s)[^$\n]*?[^\s$]\$)/g,
  )
  return (
    <>
      {parts.map((part, i): ComponentChildren => {
        if (part.length > 4 && part.startsWith('$$') && part.endsWith('$$')) {
          return <Tex key={i} tex={part.slice(2, -2)} display />
        }
        if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
          return <Tex key={i} tex={part.slice(1, -1)} />
        }
        return part.replaceAll('\\$', '$')
      })}
    </>
  )
}
