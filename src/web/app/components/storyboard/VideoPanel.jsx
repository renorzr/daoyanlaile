import { useMemo, useState } from "react";

import { buildReferencePickerGroups } from "../../../lib/assetReferencePicker.js";
import { useStoryboardStore } from "../../../store/storyboardStore.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import ShotVideoGenerateModal from "./ShotVideoGenerateModal.jsx";
import VideoAudioModal from "./VideoAudioModal.jsx";

export default function VideoPanel({ shot, shots, scenes, scene, environment, characters, props, onPreviewImage }) {
  const currentProjectId = useStoryboardStore((state) => state.currentProjectId);
  const generate = useStoryboardStore((state) => state.generateVideo);
  const previewPrompt = useStoryboardStore((state) => state.previewVideoPrompt);
  const refreshTask = useStoryboardStore((state) => state.refreshVideoTask);
  const remove = useStoryboardStore((state) => state.removeVideoAsset);
  const select = useStoryboardStore((state) => state.selectVideoAsset);
  const generateVideoAudio = useStoryboardStore((state) => state.generateVideoAudio);
  const updateVideoOptions = useStoryboardStore((state) => state.updateVideoOptions);
  const commitVideoOptions = useStoryboardStore((state) => state.commitVideoOptions);
  const selectShotFirstFrame = useStoryboardStore((state) => state.selectShotFirstFrame);
  const selectShotLastFrame = useStoryboardStore((state) => state.selectShotLastFrame);
  const [audioTargetAsset, setAudioTargetAsset] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const pickerGroups = useMemo(
    () => buildReferencePickerGroups({ shots, currentShot: shot, scenes, currentScene: scene, characters, props, environment }),
    [shots, shot, scenes, scene, characters, props, environment],
  );

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">视频</h3>
          <div className="text-sm text-gray-500">视频生成与生图一样，先在弹窗中填写描述，再选择首尾帧。</div>
        </div>
        <button type="button" className="rounded bg-black px-3 py-2 text-white" onClick={() => setModalOpen(true)}>
          生成视频
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {shot.videos.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            isSelected={shot.selectedVideoId === asset.id}
            mediaType="video"
            selectLabel="设为应用"
            onSelect={() => asset.status === "done" && select(shot.id, asset.id)}
            onRefreshTask={() => refreshTask(shot.id, asset.id)}
            onDelete={() => remove(shot.id, asset.id)}
            menuActions={[
              {
                label: "音效",
                disabled: asset.status !== "done",
                onClick: () => setAudioTargetAsset(asset),
              },
              {
                label: "下载",
                disabled: asset.status !== "done" || !currentProjectId,
                onClick: () => {
                  if (!currentProjectId) {
                    return;
                  }

                  const link = document.createElement("a");
                  link.href = `/api/assets/${asset.id}/content?projectId=${encodeURIComponent(currentProjectId)}`;
                  link.download = `${scene?.id ?? shot.sceneId}-${shot.order}.mp4`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                },
              },
            ]}
          />
        ))}

        {shot.videos.length === 0 ? <EmptyState label="还没有视频候选，先在弹窗里填写描述并指定首尾帧。" /> : null}
      </div>

      <ShotVideoGenerateModal
        open={modalOpen}
        initialPrompt={shot.videoPrompt ?? ""}
        initialFirstFrameAssetId={shot.selectedFirstFrameImageId}
        initialLastFrameAssetId={shot.selectedLastFrameImageId}
        initialVideoMode={shot.videoMode ?? "std"}
        initialVideoDuration={shot.videoDuration ?? "5"}
        initialVideoAspectRatio={shot.videoAspectRatio ?? "16:9"}
        initialVideoSound={shot.videoSound ?? "off"}
        groups={pickerGroups}
        onClose={() => setModalOpen(false)}
        onPreviewImage={onPreviewImage}
        onPreview={(config) => previewPrompt(shot.id, config)}
        onGenerate={async (config) => {
          updateVideoOptions(shot.id, {
            videoPrompt: config.videoPrompt,
            videoMode: config.videoMode,
            videoDuration: config.videoDuration,
            videoAspectRatio: config.videoAspectRatio,
            videoSound: config.videoSound,
          });
          commitVideoOptions(shot.id, {
            videoPrompt: config.videoPrompt,
            videoMode: config.videoMode,
            videoDuration: config.videoDuration,
            videoAspectRatio: config.videoAspectRatio,
            videoSound: config.videoSound,
          });
          if (config.firstFrameAssetId) {
            selectShotFirstFrame(shot.id, config.firstFrameAssetId);
          }
          if (config.lastFrameAssetId) {
            selectShotLastFrame(shot.id, config.lastFrameAssetId);
          }
          await generate(shot.id, config);
        }}
      />

      <VideoAudioModal
        open={Boolean(audioTargetAsset)}
        asset={audioTargetAsset}
        onClose={() => setAudioTargetAsset(null)}
        onSubmit={(soundEffectPrompt) => generateVideoAudio(shot.id, audioTargetAsset.id, soundEffectPrompt)}
      />
    </section>
  );
}

function flattenGroups(group) {
  if (group.items?.length) {
    return group.items;
  }

  return (group.children ?? []).flatMap(flattenGroups);
}
