export function mostRecentTimestamp(timestamps: (string | null | undefined)[]): string | null {
  const valid = timestamps.filter((t): t is string => Boolean(t))
  if (valid.length === 0) return null
  return valid.reduce((latest, t) => (t > latest ? t : latest))
}
