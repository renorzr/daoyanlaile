import { useEffect, useRef, useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";
import { isGenerating } from "../../lib/projectView.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import LabeledTextarea from "../LabeledTextarea.jsx";
import PromptPreviewModal from "../PromptPreviewModal.jsx";

export default function ImagePanel({ shot, scene, characters, props, onPreviewImage }) {
  const generate = useStoryboardStore((state) => state.generateShotImage);
  const previewPrompt = useStoryboardStore((state) => state.previewImagePrompt);
  const remove = useStoryboardStore((state) => state.removeImageAsset);
  const selectShotImageAsset = useStoryboardStore((state) => state.selectShotImageAsset);
  const updateShotScript = useStoryboardStore((state) => state.updateShotScript);
  const commitShotScript = useStoryboardStore((state) => state.commitShotScript);
  const updateVideoOptions = useStoryboardStore((state) => state.updateVideoOptions);
  const commitVideoOptions = useStoryboardStore((state) => state.commitVideoOptions);

  const referenceImages = shot.images.filter((asset) => asset.shotImageType === "reference");
  const firstFrameImages = shot.images.filter((asset) => asset.shotImageType === "first_frame");
  const lastFrameImages = shot.images.filter((asset) => asset.shotImageType === "last_frame");
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewState, setPreviewState] = useState({ prompt: "", error: "", referenceImages: [] });
  const [activePreviewType, setActivePreviewType] = useState("reference");
  const isReferenceMode = (shot.videoImageMode ?? "reference") === "reference";

  async function handlePreviewPrompt(shotImageType) {
    setIsLoadingPreview(true);
    setPreviewState({ prompt: "", error: "", referenceImages: [] });
    setActivePreviewType(shotImageType);

    try {
      const result = await previewPrompt(shot.id, shotImageType);
      setPreviewState({ prompt: result.prompt ?? "", error: "", referenceImages: result.referenceImages ?? [] });
    } catch (error) {
      setPreviewState({ prompt: "", error: error instanceof Error ? error.message : "提示词预览失败", referenceImages: [] });
    } finally {
      setIsLoadingPreview(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">图像</h3>
          <div className="text-sm text-gray-500">基于当前分镜、场景、人物和道具生成图片候选</div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className={`rounded px-3 py-2 text-sm ${isReferenceMode ? "bg-black text-white" : "bg-gray-100 text-gray-700"}`}
            onClick={() => {
              updateVideoOptions(shot.id, { videoImageMode: "reference" });
              commitVideoOptions(shot.id, { videoImageMode: "reference" });
            }}
          >
            参考图模式
          </button>
          <button
            type="button"
            className={`rounded px-3 py-2 text-sm ${!isReferenceMode ? "bg-black text-white" : "bg-gray-100 text-gray-700"}`}
            onClick={() => {
              updateVideoOptions(shot.id, { videoImageMode: "frame_pair" });
              commitVideoOptions(shot.id, { videoImageMode: "frame_pair" });
            }}
          >
            首尾帧模式
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {isReferenceMode ? (
          <ShotImageSection
            title="参考图"
            description={shot.referenceFrameDescription}
            images={referenceImages}
            selectedId={shot.selectedReferenceImageId}
            generating={isGenerating(referenceImages)}
            descriptionLabel="参考图描述"
            onGenerate={() => generate(shot.id, "reference")}
            onPreviewPrompt={() => handlePreviewPrompt("reference")}
            onSelect={(assetId) => selectShotImageAsset(shot.id, "reference", assetId)}
            onCommitDescription={(value) => {
              updateShotScript(shot.id, "referenceFrameDescription", value);
              commitShotScript(shot.id, "referenceFrameDescription");
            }}
            onDelete={(assetId) => remove(shot.id, assetId)}
            onPreviewImage={onPreviewImage}
            subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
            emptyLabel="还没有参考图候选，先生成一张。"
            descriptionHint="留空时自动使用分镜脚本中的描述和运镜。"
            menuActionsForAsset={(asset) => [
              {
                label: shot.selectedFirstFrameImageId === asset.id ? "已设为首帧" : "设为首帧",
                disabled: shot.selectedFirstFrameImageId === asset.id || asset.status !== "done",
                onClick: () => selectShotImageAsset(shot.id, "first_frame", asset.id),
              },
              {
                label: shot.selectedLastFrameImageId === asset.id ? "已设为尾帧" : "设为尾帧",
                disabled: shot.selectedLastFrameImageId === asset.id || asset.status !== "done",
                onClick: () => selectShotImageAsset(shot.id, "last_frame", asset.id),
              },
            ]}
          />
        ) : (
          <>
            <ShotImageSection
              title="首帧"
              description={shot.firstFrameDescription}
              images={firstFrameImages}
              selectedId={shot.selectedFirstFrameImageId}
              generating={isGenerating(firstFrameImages)}
              descriptionLabel="首帧描述"
              onGenerate={() => generate(shot.id, "first_frame")}
              onPreviewPrompt={() => handlePreviewPrompt("first_frame")}
              onSelect={(assetId) => selectShotImageAsset(shot.id, "first_frame", assetId)}
              onCommitDescription={(value) => {
                updateShotScript(shot.id, "firstFrameDescription", value);
                commitShotScript(shot.id, "firstFrameDescription");
              }}
              extraControl={
                <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
                  <input
                    type="checkbox"
                    checked={Boolean(shot.useLastFrameAsFirstFrameReference)}
                    onChange={(event) => {
                      updateShotScript(shot.id, "useLastFrameAsFirstFrameReference", event.target.checked);
                      commitShotScript(shot.id, "useLastFrameAsFirstFrameReference");
                    }}
                  />
                  参考尾帧
                </label>
              }
              onDelete={(assetId) => remove(shot.id, assetId)}
              onPreviewImage={onPreviewImage}
              subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
              emptyLabel="还没有首帧候选，先生成一张。"
              descriptionHint="留空不会自动补。"
              menuActionsForAsset={(asset) => [
                {
                  label: shot.selectedReferenceImageId === asset.id ? "已设为参考图" : "设为参考图",
                  disabled: shot.selectedReferenceImageId === asset.id || asset.status !== "done",
                  onClick: () => selectShotImageAsset(shot.id, "reference", asset.id),
                },
                {
                  label: shot.selectedLastFrameImageId === asset.id ? "已设为尾帧" : "设为尾帧",
                  disabled: shot.selectedLastFrameImageId === asset.id || asset.status !== "done",
                  onClick: () => selectShotImageAsset(shot.id, "last_frame", asset.id),
                },
              ]}
            />
            <ShotImageSection
              title="尾帧"
              description={shot.lastFrameDescription}
              images={lastFrameImages}
              selectedId={shot.selectedLastFrameImageId}
              generating={isGenerating(lastFrameImages)}
              descriptionLabel="尾帧描述"
              onGenerate={() => generate(shot.id, "last_frame")}
              onPreviewPrompt={() => handlePreviewPrompt("last_frame")}
              onSelect={(assetId) => selectShotImageAsset(shot.id, "last_frame", assetId)}
              onCommitDescription={(value) => {
                updateShotScript(shot.id, "lastFrameDescription", value);
                commitShotScript(shot.id, "lastFrameDescription");
              }}
              extraControl={
                <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
                  <input
                    type="checkbox"
                    checked={Boolean(shot.useFirstFrameAsLastFrameReference)}
                    onChange={(event) => {
                      updateShotScript(shot.id, "useFirstFrameAsLastFrameReference", event.target.checked);
                      commitShotScript(shot.id, "useFirstFrameAsLastFrameReference");
                    }}
                  />
                  参考首帧
                </label>
              }
              onDelete={(assetId) => remove(shot.id, assetId)}
              onPreviewImage={onPreviewImage}
              subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
              emptyLabel="还没有尾帧候选，先生成一张。"
              descriptionHint="留空不会自动补。"
              menuActionsForAsset={(asset) => [
                {
                  label: shot.selectedReferenceImageId === asset.id ? "已设为参考图" : "设为参考图",
                  disabled: shot.selectedReferenceImageId === asset.id || asset.status !== "done",
                  onClick: () => selectShotImageAsset(shot.id, "reference", asset.id),
                },
                {
                  label: shot.selectedFirstFrameImageId === asset.id ? "已设为首帧" : "设为首帧",
                  disabled: shot.selectedFirstFrameImageId === asset.id || asset.status !== "done",
                  onClick: () => selectShotImageAsset(shot.id, "first_frame", asset.id),
                },
              ]}
            />
          </>
        )}
      </div>
      <PromptPreviewModal
        title={`${activePreviewType === "reference" ? "参考图" : activePreviewType === "first_frame" ? "首帧" : "尾帧"}提示词预览`}
        prompt={previewState.prompt}
        error={previewState.error}
        referenceImages={previewState.referenceImages}
        onClose={() => setPreviewState({ prompt: "", error: "", referenceImages: [] })}
      />
    </section>
  );
}

function ShotImageSection({
  title,
  description,
  images,
  selectedId,
  generating,
  descriptionLabel,
  onGenerate,
  onPreviewPrompt,
  onSelect,
  onCommitDescription,
  onDelete,
  onPreviewImage,
  subtitle,
  emptyLabel,
  descriptionHint,
  extraControl,
  menuActionsForAsset,
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!isMenuOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [isMenuOpen]);

  return (
    <section>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex-1">
          <h4 className="font-medium">{title}</h4>
          <div className="mt-2">
            <LabeledTextarea label={descriptionLabel} value={description} onCommit={onCommitDescription} />
          </div>
          {extraControl}
          {descriptionHint ? <div className="mt-2 text-sm text-gray-500">{descriptionHint}</div> : null}
        </div>
        <div ref={menuRef} className="relative flex items-center gap-2">
          <button
            type="button"
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={onGenerate}
            disabled={generating}
          >
            {generating ? "生成中..." : `生成${title}`}
          </button>
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm text-gray-700"
            onClick={() => setIsMenuOpen((value) => !value)}
            aria-label="更多操作"
          >
            v
          </button>
          {isMenuOpen ? (
            <div className="absolute right-0 top-11 z-10 min-w-36 rounded border bg-white py-1 text-sm shadow-lg">
              <button
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-gray-100"
                onClick={() => {
                  setIsMenuOpen(false);
                  onPreviewPrompt();
                }}
              >
                预览提示词
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {images.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            isSelected={selectedId === asset.id}
            mediaType="image"
            selectLabel="设为应用"
            onSelect={() => asset.status === "done" && onSelect(asset.id)}
            menuActions={menuActionsForAsset ? menuActionsForAsset(asset) : []}
            onDelete={() => onDelete(asset.id)}
            onPreview={() => asset.url && onPreviewImage(asset)}
            subtitle={subtitle}
          />
        ))}
        {images.length === 0 ? <EmptyState label={emptyLabel} /> : null}
      </div>
    </section>
  );
}
