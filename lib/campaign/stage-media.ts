import type { CampaignStage } from "./types";

/** Media never advances or changes gameplay; conditional scenes reflect recorded events. */
export function getCampaignStageMedia(stage: CampaignStage, events: readonly string[] = []) {
  const videoUrl = !stage.videoRequiresEvent || events.includes(stage.videoRequiresEvent)
    ? stage.videoUrl
    : undefined;
  return { videoUrl, posterUrl: videoUrl ? stage.videoPosterUrl ?? stage.posterUrl : stage.posterUrl };
}
