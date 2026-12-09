const DEFAULT_RETAIN_MS = 48 * 60 * 60 * 1000;

/**
 * Wall-clock spans in which this runtime counted foreground time, kept in memory so a study step can be measured
 * with the same activity rule as the foreground-time statistics. Time before this process started is unknown.
 */
export class ForegroundActivityLog {
  private spans: { start: number; end: number }[] = [];
  private since: number | null = null;

  constructor(private readonly retainMs = DEFAULT_RETAIN_MS) {}

  setActive(active: boolean, wallMs: number) {
    if (active) {
      if (this.since !== null) return;
      // A clock moved backwards leaves spans that would otherwise count twice.
      this.spans = this.spans.filter(span => span.end <= wallMs);
      this.since = wallMs;
      return;
    }
    if (this.since === null) return;
    if (wallMs > this.since) this.spans.push({ start: this.since, end: wallMs });
    this.since = null;
    this.spans = this.spans.filter(span => span.end > wallMs - this.retainMs);
  }

  activeMsBetween(fromMs: number, toMs: number, nowMs: number) {
    let total = 0;
    const spans = this.since === null ? this.spans : [...this.spans, { start: this.since, end: Math.max(this.since, nowMs) }];
    for (const span of spans) total += Math.max(0, Math.min(span.end, toMs) - Math.max(span.start, fromMs));
    return total;
  }
}
