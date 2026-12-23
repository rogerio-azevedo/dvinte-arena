export class GmCampaignError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly currentRevision?: number,
  ) {
    super(message);
    this.name = "GmCampaignError";
  }
}
