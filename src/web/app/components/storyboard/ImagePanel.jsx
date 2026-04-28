import { useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import ImageCropModal from "./ImageCropModal.jsx";
import MoveShotImageModal from "./MoveShotImageModal.jsx";
import ShotImageGenerateModal from "./ShotImageGenerateModal.jsx";

export default function ImagePanel({ shot, shots, scenes, scene, environment, characters, props, onPreviewImage }) {
  const generate = useStoryboardStore((state) => state.generateShotImage);
  const getRegenerateConfig = useStoryboardStore((state) => state.getShotImageRegenerateConfig);
  const moveShotImage = useStoryboardStore((state) => state.moveShotImage);
  const retryShotImage = useStoryboardStore((state) => state.retryShotImage);
  const previewPrompt = useStoryboardStore((state) => state.previewImagePrompt);
  const remove = useStoryboardStore((state) => state.removeImageAsset);
  const cropShotImage = useStoryboardStore((state) => state.cropShotImage);
  const selectShotFirstFrame = useStoryboardStore((state) => state.selectShotFirstFrame);
  const selectShotLastFrame = useStoryboardStore((state) => state.selectShotLastFrame);
  const [modalOpen, setModalOpen] = useState(false);
  const [cropAsset, setCropAsset] = useState(null);
  const [moveAsset, setMoveAsset] = useState(null);
  const [modalSeed, setModalSeed] = useState({ description: "", referenceAssetIds: [] });

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">分镜图</h3>
          <div className="text-sm text-gray-500">所有分镜图都统一作为参考图候选。生成时再临时指定画面描述和引用图。</div>
        </div>
        <button
          type="button"
          className="rounded bg-black px-3 py-2 text-sm text-white"
          onClick={() => {
            setModalSeed({ description: "", referenceAssetIds: [] });
            setModalOpen(true);
          }}
        >
          生成图片
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {shot.images.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            isSelected={false}
            mediaType="image"
            selectable={false}
            extraBadges={[
              ...(shot.selectedFirstFrameImageId === asset.id ? [{ label: "首帧", className: "bg-violet-600 text-white" }] : []),
              ...(shot.selectedLastFrameImageId === asset.id ? [{ label: "尾帧", className: "bg-orange-500 text-white" }] : []),
            ]}
            menuActions={[
              {
                label: shot.selectedFirstFrameImageId === asset.id ? "已设为首帧" : "设为首帧",
                disabled: shot.selectedFirstFrameImageId === asset.id || asset.status !== "done",
                onClick: () => selectShotFirstFrame(shot.id, asset.id),
              },
              {
                label: shot.selectedLastFrameImageId === asset.id ? "已设为尾帧" : "设为尾帧",
                disabled: shot.selectedLastFrameImageId === asset.id || asset.status !== "done",
                onClick: () => selectShotLastFrame(shot.id, asset.id),
              },
              {
                label: "裁剪",
                disabled: asset.status !== "done",
                onClick: () => setCropAsset(asset),
              },
              {
                label: "移动到...",
                disabled: false,
                onClick: () => setMoveAsset(asset),
              },
              ...(asset.status === "done"
                ? [
                    {
                      label: "重新生成",
                      disabled: !asset.taskId,
                      onClick: async () => {
                        try {
                          const config = await getRegenerateConfig(shot.id, asset.id);
                          setModalSeed({
                            description: config.description ?? "",
                            referenceAssetIds: config.referenceAssetIds ?? [],
                          });
                          setModalOpen(true);
                        } catch (error) {
                          window.alert(error instanceof Error ? error.message : "找不到这张图的原始生成参数");
                        }
                      },
                    },
                  ]
                : []),
              ...(asset.status === "failed"
                ? [
                    {
                      label: "重试生成",
                      disabled: !asset.taskId,
                      onClick: async () => {
                        try {
                          await retryShotImage(shot.id, asset.id);
                        } catch (error) {
                          window.alert(error instanceof Error ? error.message : "重试生成失败");
                        }
                      },
                    },
                  ]
                : []),
            ]}
            onSelect={() => {}}
            onDelete={() => remove(shot.id, asset.id)}
            onPreview={() => asset.url && onPreviewImage(asset)}
            subtitle="分镜图候选"
          />
        ))}
        {shot.images.length === 0 ? <EmptyState label="还没有分镜图候选，先生成一张。" /> : null}
      </div>

      <ShotImageGenerateModal
        open={modalOpen}
        shot={shot}
        shots={shots}
        scenes={scenes}
        scene={scene}
        characters={characters}
        props={props}
        environment={environment}
        initialDescription={modalSeed.description}
        initialReferenceAssetIds={modalSeed.referenceAssetIds}
        onClose={() => setModalOpen(false)}
        onGenerate={(description, referenceAssetIds) => generate(shot.id, description, referenceAssetIds)}
        onPreviewPrompt={(description, referenceAssetIds) => previewPrompt(shot.id, description, referenceAssetIds)}
        onPreviewImage={onPreviewImage}
      />
      <ImageCropModal
        open={Boolean(cropAsset)}
        asset={cropAsset}
        onClose={() => setCropAsset(null)}
        onSubmit={(imageBase64) => cropShotImage(shot.id, cropAsset.id, imageBase64)}
      />
      <MoveShotImageModal
        open={Boolean(moveAsset)}
        sourceShotId={shot.id}
        scenes={scenes}
        shots={shots}
        onClose={() => setMoveAsset(null)}
        onConfirm={async (targetShotId) => {
          try {
            await moveShotImage(shot.id, moveAsset.id, targetShotId);
            setMoveAsset(null);
          } catch (error) {
            window.alert(error instanceof Error ? error.message : "移动图片失败");
          }
        }}
      />
    </section>
  );
}
