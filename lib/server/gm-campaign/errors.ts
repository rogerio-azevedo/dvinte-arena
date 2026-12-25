export class GmCampaignError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly currentRevision?: number,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "GmCampaignError";
  }
}
