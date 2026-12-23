/** Tracks only visual synchronization, never discards authoritative combat
 * events. Sequential revisions animate; missed/hidden/offline frames snap to
 * the next authoritative state and leave the complete log accessible. */
export class OnlinePresentationCursor {
  private version: number | null = null;
  private needsSync = false;
  private epoch = 0;

  suspend() { this.needsSync = true; }

  accept(version: number, hidden = false): { apply: boolean; epoch: number } {
    if (this.version !== null && version < this.version) return { apply: false, epoch: this.epoch };
    if (hidden && version === this.version) {
      this.needsSync = true;
      return { apply: false, epoch: this.epoch };
    }
    const reset = this.version !== null && (
      this.needsSync || hidden || version > this.version + 1
    );
    const apply = this.version !== version || reset;
    if (reset) this.epoch++;
    this.version = version;
    this.needsSync = hidden;
    return { apply, epoch: this.epoch };
  }
}
