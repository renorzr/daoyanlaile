import { useEffect, useRef, useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";
import { isGenerating } from "../../lib/projectView.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import VideoAudioModal from "./VideoAudioModal.jsx";
import VideoGenerationPreviewModal from "../VideoGenerationPreviewModal.jsx";

export default function VideoPanel({ shot, scene, environment, characters, props, onPreviewImage }) {
  const generate = useStoryboardStore((state) => state.generateVideo);
  const previewPrompt = useStoryboardStore((state) => state.previewVideoPrompt);
  const refreshTask = useStoryboardStore((state) => state.refreshVideoTask);
  const remove = useStoryboardStore((state) => state.removeVideoAsset);
  const select = useStoryboardStore((state) => state.selectVideoAsset);
  const generateVideoAudio = useStoryboardStore((state) => state.generateVideoAudio);
  const updateVideoOptions = useStoryboardStore((state) => state.updateVideoOptions);
  const commitVideoOptions = useStoryboardStore((state) => state.commitVideoOptions);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewState, setPreviewState] = useState({ data: null, error: "" });
  const [audioTargetAsset, setAudioTargetAsset] = useState(null);
  const menuRef = useRef(null);
  const [videoPromptDraft, setVideoPromptDraft] = useState(shot.videoPrompt ?? "");
  const videoImageMode = shot.videoImageMode ?? "reference";
  const isReferenceMode = videoImageMode === "reference";

  const disabled = isGenerating(shot.videos);
  const sceneReferenceAssets = (environment?.referenceImages ?? []).filter(
    (asset) => shot.environmentImageIds.includes(asset.id) || (!shot.environmentImageIds.length && asset.id === environment?.selectedReferenceImageId),
  );
  const characterReferenceAssets = characters.flatMap((character) => {
    const selected = (character.referenceImages ?? []).find((asset) => asset.id === character.selectedReferenceImageId);
    return selected ? [selected] : [];
  });
  const propReferenceAssets = props.flatMap((prop) => {
    const selected = (prop.referenceImages ?? []).find((asset) => asset.id === prop.selectedReferenceImageId);
    return selected ? [selected] : [];
  });
  const selectedReferenceImage = shot.images.find((asset) => asset.id === shot.selectedReferenceImageId);
  const selectedFirstFrameImage = shot.images.find((asset) => asset.id === shot.selectedFirstFrameImageId);
  const selectedLastFrameImage = shot.images.find((asset) => asset.id === shot.selectedLastFrameImageId);
  const promptReferenceAssets = isReferenceMode
    ? [...sceneReferenceAssets, ...characterReferenceAssets, ...propReferenceAssets, ...(selectedReferenceImage?.url ? [selectedReferenceImage] : [])]
    : [];
  const generationIssue = isReferenceMode
    ? !selectedReferenceImage?.url
      ? "参考图模式下，生成视频前必须先应用该分镜的参考图。"
      : ""
    : !selectedFirstFrameImage?.url || !selectedLastFrameImage?.url
      ? "首尾帧模式下，生成视频前必须先同时应用首帧和尾帧。"
      : "";

  useEffect(() => {
    setVideoPromptDraft(shot.videoPrompt ?? "");
  }, [shot.id, shot.videoPrompt]);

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

  async function handlePreviewPrompt() {
    setIsLoadingPreview(true);
    setPreviewState({ data: null, error: "" });
    setIsMenuOpen(false);

    try {
      const result = await previewPrompt(shot.id);
      setPreviewState({ data: result, error: "" });
    } catch (error) {
      setPreviewState({ data: null, error: error instanceof Error ? error.message : "生成参数预览失败" });
    } finally {
      setIsLoadingPreview(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">视频</h3>
          <div className="text-sm text-gray-500">
            {`基于 OmniVideo 生成视频，当前场景：${scene?.desc ?? "未设置"}`}
          </div>
          <div className="mt-1 text-xs text-amber-600">
            {isReferenceMode
              ? "参考图模式会带入环境、人物、道具和分镜参考图。提示词中的 <<<image_1>>>、<<<image_2>>> 会按参考图顺序依次对应。"
              : "首尾帧模式只带入首帧和尾帧，不会带入任何环境、人物、道具或分镜参考图。"}
          </div>
        </div>
        <div ref={menuRef} className="relative flex items-center gap-2">
          <button
            className="rounded bg-black px-3 py-2 text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={() => generate(shot.id)}
            disabled={disabled || Boolean(generationIssue)}
          >
            {isGenerating(shot.videos) ? "视频生成中..." : "生成视频"}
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
                onClick={handlePreviewPrompt}
                disabled={isLoadingPreview}
              >
                {isLoadingPreview ? "加载中..." : "预览生成参数"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-1 text-sm font-medium">视频提示词</div>
        <textarea
          className="min-h-28 w-full rounded border p-3 text-sm"
          value={videoPromptDraft}
          onChange={(event) => setVideoPromptDraft(event.target.value)}
          onBlur={() => {
            updateVideoOptions(shot.id, { videoPrompt: videoPromptDraft });
            commitVideoOptions(shot.id, { videoPrompt: videoPromptDraft });
          }}
          placeholder={"留空时自动使用分镜脚本中的描述和运镜；也可手动补充更具体的视频动作提示"}
        />
        {isReferenceMode ? <div className="mt-2 grid gap-2 lg:grid-cols-4">
          {promptReferenceAssets.length > 0 ? (
            promptReferenceAssets.map((asset, index) => (
              <div key={asset.id} className="relative aspect-video overflow-hidden rounded border bg-white">
                <button type="button" className="block h-full w-full bg-gray-50" onClick={() => onPreviewImage(asset)}>
                  <img src={asset.url} alt={`image_${index + 1}`} className="h-full w-full object-contain" />
                </button>
                <div className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                  image_{index + 1}
                </div>
              </div>
            ))
          ) : (
            <div className="text-xs text-gray-400">当前还没有选中会进入 image_list 的参考图</div>
          )}
        </div> : null}
      </div>
      {generationIssue ? <div className="mb-4 rounded bg-amber-50 p-3 text-sm text-amber-700">{generationIssue}</div> : null}

      <div className="mb-4 grid gap-3 lg:grid-cols-4">
        <label className="text-sm">
          <div className="mb-1 font-medium">模式</div>
          <select
            className="w-full rounded border px-2 py-2"
            value={shot.videoMode ?? "std"}
            onChange={(event) => {
              updateVideoOptions(shot.id, { videoMode: event.target.value });
              commitVideoOptions(shot.id, { videoMode: event.target.value });
            }}
          >
            <option value="std">std</option>
            <option value="pro">pro</option>
          </select>
        </label>
        <label className="text-sm">
          <div className="mb-1 font-medium">时长</div>
          <select
            className="w-full rounded border px-2 py-2"
            value={shot.videoDuration ?? "5"}
            onChange={(event) => {
              updateVideoOptions(shot.id, { videoDuration: event.target.value });
              commitVideoOptions(shot.id, { videoDuration: event.target.value });
            }}
          >
            {Array.from({ length: 13 }, (_, index) => String(index + 3)).map((value) => (
              <option key={value} value={value}>
                {value}s
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <div className="mb-1 font-medium">比例</div>
          <select
            className="w-full rounded border px-2 py-2"
            value={shot.videoAspectRatio ?? "16:9"}
            onChange={(event) => {
              updateVideoOptions(shot.id, { videoAspectRatio: event.target.value });
              commitVideoOptions(shot.id, { videoAspectRatio: event.target.value });
            }}
          >
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
          </select>
        </label>
        <label className="text-sm">
          <div className="mb-1 font-medium">声音</div>
          <select
            className="w-full rounded border px-2 py-2"
            value={shot.videoSound ?? "off"}
            onChange={(event) => {
              updateVideoOptions(shot.id, { videoSound: event.target.value });
              commitVideoOptions(shot.id, { videoSound: event.target.value });
            }}
          >
            <option value="off">off</option>
            <option value="on">on</option>
          </select>
        </label>
      </div>

      <div className={`mb-4 grid gap-3 ${isReferenceMode ? "lg:grid-cols-1" : "lg:grid-cols-2"}`}>
        {isReferenceMode ? <SelectedImageCard label="分镜参考图" asset={selectedReferenceImage} onPreviewImage={onPreviewImage} /> : null}
        {!isReferenceMode ? <SelectedImageCard label="首帧" asset={selectedFirstFrameImage} onPreviewImage={onPreviewImage} /> : null}
        {!isReferenceMode ? <SelectedImageCard label="尾帧" asset={selectedLastFrameImage} onPreviewImage={onPreviewImage} /> : null}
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
            ]}
          />
        ))}

        {shot.videos.length === 0 && <EmptyState label="还没有视频候选，配置参数后生成视频。" />}
      </div>
      <VideoGenerationPreviewModal
        data={previewState.data}
        error={previewState.error}
        onClose={() => setPreviewState({ data: null, error: "" })}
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

function SelectedImageCard({ label, asset, onPreviewImage }) {
  return (
    <div className="rounded border p-3">
      <div className="mb-2 text-sm font-medium">{label}</div>
      {asset?.url ? (
        <button type="button" className="block aspect-video w-full overflow-hidden rounded bg-gray-50" onClick={() => onPreviewImage(asset)}>
          <img src={asset.url} alt={label} className="h-full w-full object-contain" />
        </button>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded bg-gray-100 text-xs text-gray-400">未设置</div>
      )}
    </div>
  );
}
