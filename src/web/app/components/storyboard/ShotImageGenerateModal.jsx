import { useEffect, useMemo, useState } from "react";

import { buildReferencePickerGroups } from "../../../lib/assetReferencePicker.js";
import AssetReferencePickerModal from "./AssetReferencePickerModal.jsx";
import PromptPreviewModal from "../PromptPreviewModal.jsx";

export default function ShotImageGenerateModal({ open, shot, shots, scenes, scene, characters, props, environment, initialDescription = "", initialReferenceAssetIds = [], onClose, onGenerate, onPreviewPrompt, onPreviewImage }) {
  const [description, setDescription] = useState("");
  const [referenceAssetIds, setReferenceAssetIds] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewState, setPreviewState] = useState({ prompt: "", error: "", referenceImages: [] });
  const [previewConfirmOpen, setPreviewConfirmOpen] = useState(false);
  const [isPreparingPreview, setIsPreparingPreview] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [submitSucceeded, setSubmitSucceeded] = useState(false);
  const [generationError, setGenerationError] = useState("");

  const groups = useMemo(
    () => buildReferencePickerGroups({ shots, currentShot: shot, scenes, currentScene: scene, characters, props, environment }),
    [shots, shot, scenes, scene, characters, props, environment],
  );

  const selectedItems = groups.flatMap(flattenGroups).filter((item) => referenceAssetIds.includes(item.assetId));

  useEffect(() => {
    if (!open) {
      return;
    }

    setDescription(initialDescription);
    setReferenceAssetIds(initialReferenceAssetIds);
    setPickerOpen(false);
    setPreviewState({ prompt: "", error: "", referenceImages: [] });
    setPreviewConfirmOpen(false);
    setIsPreparingPreview(false);
    setIsGenerating(false);
    setSubmitSucceeded(false);
    setGenerationError("");
  }, [open, shot.id, initialDescription, initialReferenceAssetIds]);

  if (!open) {
    return null;
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
        <div className="w-full max-w-4xl rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-lg font-semibold">生成图片</h3>
            <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>关闭</button>
          </div>
          <div className="mb-4">
            <div className="mb-1 text-sm font-medium">画面描述</div>
            <textarea
              className="min-h-32 w-full rounded border p-3 text-sm"
              value={description}
              disabled={isGenerating || submitSucceeded}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="请输入这次生图的画面描述"
            />
          </div>
          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="text-sm font-medium">参考图</div>
              <button type="button" className="rounded border px-3 py-2 text-sm disabled:bg-gray-100 disabled:text-gray-400" onClick={() => setPickerOpen(true)} disabled={isGenerating || submitSucceeded || isPreparingPreview}>添加参考图</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {selectedItems.map((item) => (
                <div key={item.id} className="overflow-hidden rounded border bg-white">
                  <button type="button" className="aspect-video w-full bg-gray-50" onClick={() => onPreviewImage(item.asset)}>
                    <img src={item.asset.url} alt={item.title} className="h-full w-full object-contain" />
                  </button>
                  <div className="flex items-start justify-between gap-3 p-3 text-sm">
                    <div>
                      <div className="font-medium">{item.title}</div>
                      <div className="text-xs text-gray-500">{item.subtitle}</div>
                    </div>
                    <button
                      type="button"
                      className="text-xs text-red-600"
                      disabled={isGenerating || submitSucceeded || isPreparingPreview}
                      onClick={() => setReferenceAssetIds((current) => current.filter((assetId) => assetId !== item.assetId))}
                    >
                      移除
                    </button>
                  </div>
                </div>
              ))}
              {selectedItems.length === 0 ? <div className="rounded border border-dashed p-4 text-sm text-gray-500">还没有添加参考图</div> : null}
            </div>
          </div>
          {generationError ? <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{generationError}</div> : null}
          {isGenerating ? (
            <div className="mb-4 flex items-center gap-3 rounded bg-blue-50 p-3 text-sm text-blue-700">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
              <div>正在生成图片...</div>
            </div>
          ) : null}
          {isPreparingPreview ? (
            <div className="mb-4 flex items-center gap-3 rounded bg-gray-50 p-3 text-sm text-gray-700">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-200 border-t-gray-700" />
              <div>正在生成提示词预览...</div>
            </div>
          ) : null}
          {submitSucceeded ? (
            <div className="mb-4 rounded bg-emerald-50 p-3 text-sm text-emerald-700">已开始生成，可在分镜图候选区查看进度。</div>
          ) : null}
          <div className="flex justify-end gap-2">
            {!isGenerating && !submitSucceeded ? (
              <button
                type="button"
                className="rounded bg-black px-3 py-2 text-sm text-white disabled:bg-gray-300"
                disabled={isPreparingPreview}
                onClick={async () => {
                  setGenerationError("");
                  setIsPreparingPreview(true);
                  try {
                    const result = await onPreviewPrompt(description, referenceAssetIds);
                    setPreviewState({ prompt: result.prompt ?? "", error: "", referenceImages: result.referenceImages ?? [] });
                    setPreviewConfirmOpen(true);
                  } catch (error) {
                    setGenerationError(error instanceof Error ? error.message : "提示词预览失败");
                  } finally {
                    setIsPreparingPreview(false);
                  }
                }}
              >
                生成
              </button>
            ) : null}
            {submitSucceeded ? <button type="button" className="rounded bg-black px-3 py-2 text-sm text-white" onClick={onClose}>关闭</button> : null}
          </div>
        </div>
      </div>
      <AssetReferencePickerModal
        open={pickerOpen}
        title="选择参考图"
        groups={groups}
        selectedAssetIds={referenceAssetIds}
        onToggle={(assetId) =>
          setReferenceAssetIds((current) => (current.includes(assetId) ? current.filter((item) => item !== assetId) : [...current, assetId]))
        }
        onClose={() => setPickerOpen(false)}
        onConfirm={() => setPickerOpen(false)}
        onPreviewImage={onPreviewImage}
      />
      <PromptPreviewModal
        title="图片提示词预览"
        prompt={previewState.prompt}
        error={previewState.error}
        referenceImages={previewState.referenceImages}
        confirmLabel="确认生成"
        onConfirm={
          previewConfirmOpen
            ? async () => {
                setPreviewConfirmOpen(false);
                setGenerationError("");
                setIsGenerating(true);
                try {
                  await onGenerate(description, referenceAssetIds);
                  setPreviewState({ prompt: "", error: "", referenceImages: [] });
                  onClose();
                } catch (error) {
                  setGenerationError(error instanceof Error ? error.message : "生成图片失败");
                } finally {
                  setIsGenerating(false);
                }
              }
            : undefined
        }
        onClose={() => {
          setPreviewConfirmOpen(false);
          setPreviewState({ prompt: "", error: "", referenceImages: [] });
        }}
      />
    </>
  );
}

function flattenGroups(group) {
  if (group.items?.length) {
    return group.items;
  }

  return (group.children ?? []).flatMap(flattenGroups);
}
