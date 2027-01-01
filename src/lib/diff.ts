export interface DiffToken {
  kind: 'same' | 'add' | 'remove'
  text: string
}

function tokenize(text: string): string[] {
  return text.match(/\S+|\s+/g) ?? []
}

/**
 * Word-preserving LCS diff between the agent's original copy and the user's rewrite.
 * Keeps whitespace tokens intact so paragraphs render cleanly in the side-by-side desk.
 */
export function computeWordDiff(original: string, edited: string): DiffToken[] {
  const a = tokenize(original)
  const b = tokenize(edited)

  // Guard against extreme token counts on long notes
  if (a.length * b.length > 250_000) {
    return [
      { kind: 'remove', text: original },
      { kind: 'add', text: edited },
    ]
  }

  const m = a.length
  const n = b.length
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
  }

  const raw: DiffToken[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ kind: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ kind: 'remove', text: a[i] })
      i++
    } else {
      raw.push({ kind: 'add', text: b[j] })
      j++
    }
  }
  while (i < m) {
    raw.push({ kind: 'remove', text: a[i++] })
  }
  while (j < n) {
    raw.push({ kind: 'add', text: b[j++] })
  }

  // Merge adjacent tokens of the same kind for clean DOM output
  const merged: DiffToken[] = []
  for (const token of raw) {
    const prev = merged[merged.length - 1]
    if (prev && prev.kind === token.kind) {
      prev.text += token.text
    } else {
      merged.push({ ...token })
    }
  }
  return merged
}

export function countXCharacters(text: string): {
  chars: number
  words: number
  tier: 'standard' | 'long'
} {
  const trimmed = text.trim()
  const chars = trimmed.length
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  return {
    chars,
    words,
    tier: chars <= 280 ? 'standard' : 'long',
  }
}
