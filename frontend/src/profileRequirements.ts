export const MIN_SUMMARY_LENGTH = 50
export const MIN_SKILLS = 6

export function summaryLength(summary: string) {
  return [...summary.trim()].length
}
