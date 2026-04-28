import { useEffect, useMemo, useState } from "react";

import AssetReferencePickerModal from "./AssetReferencePickerModal.jsx";
import VideoGenerationPreviewModal from "../VideoGenerationPreviewModal.jsx";

export default function ShotVideoGenerateModal({
  open,
  initialPrompt,
  initialFirstFrameAssetId,
  initialLastFrameAssetId,
  initialVideoMode,
  initialVideoDuration,
  initialVideoAspectRatio,
  initialVideoSound,
  groups,
  onClose,
  onPreviewImage,
  onPreview,
  onGenerate,
}) {
  const [videoPrompt, setVideoPrompt] = useState("");
  const [firstFrameAssetId, setFirstFrameAssetId] = useState(undefined);
  const [lastFrameAssetId, setLastFrameAssetId] = useState(undefined);
  const [videoMode, setVideoMode] = useState("std");
  const [videoDuration, setVideoDuration] = useState("5");
  const [videoAspectRatio, setVideoAspectRatio] = useState("16:9");
  const [videoSound, setVideoSound] = useState("off");
  const [pickerTarget, setPickerTarget] = useState(null);
  const [previewState, setPreviewState] = useState({ data: null, error: "" });
  const [previewConfirmOpen, setPreviewConfirmOpen] = useState(false);
  const [isPreparingPreview, setIsPreparingPreview] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");

  const allItems = useMemo(() => groups.flatMap(flattenGroups), [groups]);
  const firstFrameItem = allItems.find((item) => item.assetId === firstFrameAssetId);
  const lastFrameItem = allItems.find((item) => item.assetId === lastFrameAssetId);
  const generationIssue = !videoPrompt.trim()
    ? "请先填写视频描述。"
    : !firstFrameAssetId || !lastFrameAssetId
      ? "请先同时指定首帧和尾帧。"
      : "";

  useEffect(() => {
    if (!open) {
      return;
    }

    setVideoPrompt(initialPrompt ?? "");
    setFirstFrameAssetId(initialFirstFrameAssetId);
    setLastFrameAssetId(initialLastFrameAssetId);
    setVideoMode(initialVideoMode ?? "std");
    setVideoDuration(initialVideoDuration ?? "5");
    setVideoAspectRatio(initialVideoAspectRatio ?? "16:9");
    setVideoSound(initialVideoSound ?? "off");
    setPickerTarget(null);
    setPreviewState({ data: null, error: "" });
    setPreviewConfirmOpen(false);
    setIsPreparingPreview(false);
    setIsGenerating(false);
    setGenerationError("");
  }, [open, initialPrompt, initialFirstFrameAssetId, initialLastFrameAssetId, initialVideoMode, initialVideoDuration, initialVideoAspectRatio, initialVideoSound]);

  if (!open) {
    return null;
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
        <div className="w-full max-w-4xl rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-lg font-semibold">生成视频</h3>
            <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>关闭</button>
          </div>

          <div className="mb-4">
            <div className="mb-1 text-sm font-medium">视频描述</div>
            <textarea
              className="min-h-32 w-full rounded border p-3 text-sm"
              value={videoPrompt}
              disabled={isPreparingPreview || isGenerating}
              onChange={(event) => setVideoPrompt(event.target.value)}
              placeholder="请输入这次生成视频的描述"
            />
          </div>

          <div className="mb-4 grid gap-3 lg:grid-cols-4">
            <label className="text-sm">
              <div className="mb-1 font-medium">模式</div>
              <select className="w-full rounded border px-2 py-2" value={videoMode} disabled={isPreparingPreview || isGenerating} onChange={(event) => setVideoMode(event.target.value)}>
                <option value="std">std</option>
                <option value="pro">pro</option>
              </select>
            </label>
            <label className="text-sm">
              <div className="mb-1 font-medium">时长</div>
              <select className="w-full rounded border px-2 py-2" value={videoDuration} disabled={isPreparingPreview || isGenerating} onChange={(event) => setVideoDuration(event.target.value)}>
                {Array.from({ length: 13 }, (_, index) => String(index + 3)).map((value) => (
                  <option key={value} value={value}>{value}s</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <div className="mb-1 font-medium">比例</div>
              <select className="w-full rounded border px-2 py-2" value={videoAspectRatio} disabled={isPreparingPreview || isGenerating} onChange={(event) => setVideoAspectRatio(event.target.value)}>
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="1:1">1:1</option>
              </select>
            </label>
            <label className="text-sm">
              <div className="mb-1 font-medium">声音</div>
              <select className="w-full rounded border px-2 py-2" value={videoSound} disabled={isPreparingPreview || isGenerating} onChange={(event) => setVideoSound(event.target.value)}>
                <option value="off">off</option>
                <option value="on">on</option>
              </select>
            </label>
          </div>

          <div className="mb-4 grid gap-3 lg:grid-cols-2">
            <SelectedFrameCard label="首帧" item={firstFrameItem} onPreviewImage={onPreviewImage} onPick={() => setPickerTarget("first")} />
            <SelectedFrameCard label="尾帧" item={lastFrameItem} onPreviewImage={onPreviewImage} onPick={() => setPickerTarget("last")} />
          </div>

          {generationIssue ? <div className="mb-4 rounded bg-amber-50 p-3 text-sm text-amber-700">{generationIssue}</div> : null}
          {generationError ? <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{generationError}</div> : null}
          {isPreparingPreview ? (
            <div className="mb-4 flex items-center gap-3 rounded bg-gray-50 p-3 text-sm text-gray-700">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-200 border-t-gray-700" />
              <div>正在生成参数预览...</div>
            </div>
          ) : null}
          {isGenerating ? (
            <div className="mb-4 flex items-center gap-3 rounded bg-blue-50 p-3 text-sm text-blue-700">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
              <div>正在生成视频...</div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="rounded bg-black px-3 py-2 text-sm text-white disabled:bg-gray-300"
              disabled={Boolean(generationIssue) || isPreparingPreview || isGenerating}
              onClick={async () => {
                  setGenerationError("");
                  setIsPreparingPreview(true);
                  try {
                    const config = { videoPrompt, firstFrameAssetId, lastFrameAssetId, videoMode, videoDuration, videoAspectRatio, videoSound };
                    setPreviewState({
                      data: await onPreview(config),
                      error: "",
                    });
                    setPreviewConfirmOpen(true);
                } catch (error) {
                  setPreviewState({ data: null, error: error instanceof Error ? error.message : "生成参数预览失败" });
                } finally {
                  setIsPreparingPreview(false);
                }
              }}
            >
              生成
            </button>
          </div>
        </div>
      </div>

      <AssetReferencePickerModal
        open={Boolean(pickerTarget)}
        title={pickerTarget === "first" ? "指定首帧" : "指定尾帧"}
        groups={groups}
        mode="single"
        selectedAssetIds={pickerTarget === "first" ? (firstFrameAssetId ? [firstFrameAssetId] : []) : lastFrameAssetId ? [lastFrameAssetId] : []}
        allowItem={(item) => item.sourceType === "shot"}
        onToggle={(assetId) => {
          if (pickerTarget === "first") {
            setFirstFrameAssetId(assetId);
          } else if (pickerTarget === "last") {
            setLastFrameAssetId(assetId);
          }
        }}
        onClose={() => setPickerTarget(null)}
        onConfirm={() => setPickerTarget(null)}
        onPreviewImage={onPreviewImage}
      />

      <VideoGenerationPreviewModal
        data={previewState.data}
        error={previewState.error}
        confirmLabel="确认生成"
        onConfirm={
          previewConfirmOpen
            ? async () => {
                setPreviewConfirmOpen(false);
                setGenerationError("");
                setIsGenerating(true);
                try {
                  await onGenerate({ videoPrompt, firstFrameAssetId, lastFrameAssetId, videoMode, videoDuration, videoAspectRatio, videoSound });
                  setPreviewState({ data: null, error: "" });
                  onClose();
                } catch (error) {
                  setGenerationError(error instanceof Error ? error.message : "生成视频失败");
                } finally {
                  setIsGenerating(false);
                }
              }
            : undefined
        }
        onClose={() => {
          setPreviewConfirmOpen(false);
          setPreviewState({ data: null, error: "" });
        }}
      />
    </>
  );
}

function SelectedFrameCard({ label, item, onPreviewImage, onPick }) {
  return (
    <div className="rounded border p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="text-sm font-medium">{label}</div>
        <button type="button" className="rounded border px-3 py-1 text-xs" onClick={onPick}>选择图片</button>
      </div>
      {item?.asset?.url ? (
        <button type="button" className="block aspect-video w-full overflow-hidden rounded bg-gray-50" onClick={() => onPreviewImage(item.asset)}>
          <img src={item.asset.url} alt={label} className="h-full w-full object-contain" />
        </button>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded bg-gray-100 text-xs text-gray-400">未指定</div>
      )}
      {item ? <div className="mt-2 text-xs text-gray-500">{item.title}</div> : null}
    </div>
  );
}

function flattenGroups(group) {
  if (group.items?.length) {
    return group.items;
  }

  return (group.children ?? []).flatMap(flattenGroups);
}
