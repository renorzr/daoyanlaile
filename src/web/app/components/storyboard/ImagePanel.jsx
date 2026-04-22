import { useEffect, useRef, useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";
import { isGenerating } from "../../lib/projectView.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import PromptPreviewModal from "../PromptPreviewModal.jsx";

export default function ImagePanel({ shot, scene, characters, props, onPreviewImage }) {
  const generate = useStoryboardStore((state) => state.generateShotImage);
  const previewPrompt = useStoryboardStore((state) => state.previewImagePrompt);
  const remove = useStoryboardStore((state) => state.removeImageAsset);
  const selectShotImageAsset = useStoryboardStore((state) => state.selectShotImageAsset);

  const referenceImages = shot.images.filter((asset) => asset.shotImageType === "reference");
  const firstFrameImages = shot.images.filter((asset) => asset.shotImageType === "first_frame");
  const lastFrameImages = shot.images.filter((asset) => asset.shotImageType === "last_frame");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewState, setPreviewState] = useState({ prompt: "", error: "" });
  const menuRef = useRef(null);
  const [activePreviewType, setActivePreviewType] = useState("reference");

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

  async function handlePreviewPrompt(shotImageType) {
    setIsLoadingPreview(true);
    setPreviewState({ prompt: "", error: "" });
    setActivePreviewType(shotImageType);
    setIsMenuOpen(false);

    try {
      const result = await previewPrompt(shot.id, shotImageType);
      setPreviewState({ prompt: result.prompt ?? "", error: "" });
    } catch (error) {
      setPreviewState({ prompt: "", error: error instanceof Error ? error.message : "提示词预览失败" });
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
        <div ref={menuRef} className="relative flex items-center gap-2">
          <button className="rounded bg-black px-3 py-2 text-white" disabled title={scene?.desc ?? ""}>
            生成分镜图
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
                className="block w-full px-3 py-2 text-left hover:bg-gray-100 disabled:text-gray-400"
                onClick={() => handlePreviewPrompt("reference")}
                disabled={isLoadingPreview}
              >
                {isLoadingPreview ? "加载中..." : "预览参考图提示词"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="space-y-6">
        <ShotImageSection
          title="参考图"
          description={shot.referenceFrameDescription || shot.description}
          images={referenceImages}
          selectedId={shot.selectedReferenceImageId}
          generating={isGenerating(referenceImages)}
          onGenerate={() => generate(shot.id, "reference")}
          onPreviewPrompt={() => handlePreviewPrompt("reference")}
          onSelect={(assetId) => selectShotImageAsset(shot.id, "reference", assetId)}
          onDelete={(assetId) => remove(shot.id, assetId)}
          onPreviewImage={onPreviewImage}
          subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
          emptyLabel="还没有参考图候选，先生成一张。"
        />
        <ShotImageSection
          title="首帧"
          description={shot.firstFrameDescription}
          images={firstFrameImages}
          selectedId={shot.selectedFirstFrameImageId}
          generating={isGenerating(firstFrameImages)}
          onGenerate={() => generate(shot.id, "first_frame")}
          onPreviewPrompt={() => handlePreviewPrompt("first_frame")}
          onSelect={(assetId) => selectShotImageAsset(shot.id, "first_frame", assetId)}
          onClearSelection={() => selectShotImageAsset(shot.id, "first_frame", undefined)}
          onDelete={(assetId) => remove(shot.id, assetId)}
          onPreviewImage={onPreviewImage}
          subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
          emptyLabel="还没有首帧候选，先生成一张。"
        />
        <ShotImageSection
          title="尾帧"
          description={shot.lastFrameDescription}
          images={lastFrameImages}
          selectedId={shot.selectedLastFrameImageId}
          generating={isGenerating(lastFrameImages)}
          onGenerate={() => generate(shot.id, "last_frame")}
          onPreviewPrompt={() => handlePreviewPrompt("last_frame")}
          onSelect={(assetId) => selectShotImageAsset(shot.id, "last_frame", assetId)}
          onClearSelection={() => selectShotImageAsset(shot.id, "last_frame", undefined)}
          onDelete={(assetId) => remove(shot.id, assetId)}
          onPreviewImage={onPreviewImage}
          subtitle={[...characters.map((character) => character.name), ...props.map((prop) => prop.name)].join(" / ")}
          emptyLabel="还没有尾帧候选，先生成一张。"
        />
      </div>
      <PromptPreviewModal
        title={`${activePreviewType === "reference" ? "参考图" : activePreviewType === "first_frame" ? "首帧" : "尾帧"}提示词预览`}
        prompt={previewState.prompt}
        error={previewState.error}
        onClose={() => setPreviewState({ prompt: "", error: "" })}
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
  onGenerate,
  onPreviewPrompt,
  onSelect,
  onClearSelection,
  onDelete,
  onPreviewImage,
  subtitle,
  emptyLabel,
}) {
  return (
    <section>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h4 className="font-medium">{title}</h4>
          <div className="mt-1 text-sm text-gray-500">{description || "请先生成该类画面。"}</div>
        </div>
        <div className="flex items-center gap-2">
          {onClearSelection ? (
            <button type="button" className="rounded border px-3 py-2 text-sm text-gray-700" onClick={onClearSelection}>
              不应用
            </button>
          ) : null}
          <button type="button" className="rounded border px-3 py-2 text-sm text-gray-700" onClick={onPreviewPrompt}>
            预览提示词
          </button>
          <button
            type="button"
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={onGenerate}
            disabled={generating}
          >
            {generating ? "生成中..." : `生成${title}`}
          </button>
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
