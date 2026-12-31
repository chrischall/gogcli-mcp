/**
 * A failed gog call that also wrote results to stdout (`includeStdoutOnError`).
 * They stay out of `message` because `diagnose()` pattern-matches that to pick a
 * hint, and results are the user's data: a cell holding 512 or "Unauthorized"
 * would read as an outage or a sign-in failure (#514).
 */
export class PartialOutputError extends Error {
  constructor(message: string, readonly partialOutput: string) {
    super(message);
  }
}
