import temml from 'temml'

function walk(parent) {
  if (!parent.children) return
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i]
    if (child.type === 'inlineMath' || child.type === 'math') {
      parent.children[i] = {
        type: 'html',
        value: temml.renderToString(child.value, {
          displayMode: child.type === 'math',
          throwOnError: false,
        }),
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
