// Fun default display names for passkey accounts.
//
// New accounts derive a stable nickname from their random WebAuthn userHandle,
// so the registration prompt and the stored name agree without extra state.
// Legacy rows with a null display_name render the same deterministic fallback
// until the account owner changes it on the profile page.

const ADJECTIVES = [
  'Breezy',
  'Brisk',
  'Cheerful',
  'Clever',
  'Cosmic',
  'Dapper',
  'Eager',
  'Feisty',
  'Fuzzy',
  'Giddy',
  'Jolly',
  'Keen',
  'Lucky',
  'Mellow',
  'Mighty',
  'Nimble',
  'Plucky',
  'Quirky',
  'Rusty',
  'Sassy',
  'Snappy',
  'Spicy',
  'Sunny',
  'Swift',
  'Tidy',
  'Witty',
  'Zesty',
]

const NOUNS = [
  'Badger',
  'Comet',
  'Dumpling',
  'Falcon',
  'Gizmo',
  'Hedgehog',
  'Kettle',
  'Llama',
  'Muffin',
  'Narwhal',
  'Otter',
  'Panda',
  'Pickle',
  'Quokka',
  'Raccoon',
  'Sprocket',
  'Taco',
  'Walrus',
  'Wombat',
  'Yeti',
]

function hashString(input: string): number {
  // FNV-1a 32-bit, kept unsigned for stable index selection across runtimes.
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function nicknameForId(userId: string): string {
  const hash = hashString(userId)
  const adjective = ADJECTIVES[hash % ADJECTIVES.length]
  const noun = NOUNS[Math.floor(hash / ADJECTIVES.length) % NOUNS.length]
  return `${adjective} ${noun}`
}

export function effectiveDisplayName(user: {
  id: string
  display_name: string | null
}): string {
  const stored = user.display_name?.trim()
  return stored ? stored : nicknameForId(user.id)
}
