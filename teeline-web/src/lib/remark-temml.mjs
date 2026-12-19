import { mathHtml } from './temml-render.mjs'

function walk(parent) {
  if (!parent.children) return
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i]
    if (child.type === 'inlineMath' || child.type === 'math') {
      parent.children[i] = {
        type: 'html',
        value: mathHtml(child.value, child.type === 'math'),
      }
      continue
    }
    walk(child)
  }
}

/** Remark plugin: convert remark-math nodes into static MathML via Temml. */
export default function remarkTemml() {
  return (tree) => walk(tree)
}
