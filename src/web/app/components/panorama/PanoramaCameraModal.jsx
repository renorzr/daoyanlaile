import { useRef, useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";
import PanoramaViewer from "./PanoramaViewer.jsx";

export default function PanoramaCameraModal({ asset, open, environmentName, onClose, onCapture }) {
  const viewerRef = useRef(null);
  const projectId = useStoryboardStore((state) => state.currentProjectId);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [viewState, setViewState] = useState({ yaw: 0, pitch: 0, fov: 75 });

  if (!open || !asset?.url) {
    return null;
  }

  const imageUrl = projectId ? `/api/assets/${asset.id}/content?projectId=${encodeURIComponent(projectId)}` : asset.url;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-6xl rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-lg font-semibold">全景相机</div>
            <div className="text-sm text-gray-600">{environmentName}。拖拽调整方向，滚轮缩放，按当前视角拍摄 16:9 背景图。</div>
          </div>
          <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs text-gray-600">
          <div className="rounded border bg-gray-50 px-3 py-2">朝向 {viewState.yaw}°</div>
          <div className="rounded border bg-gray-50 px-3 py-2">俯仰 {viewState.pitch}°</div>
          <div className="rounded border bg-gray-50 px-3 py-2">FOV {viewState.fov}°</div>
        </div>
        <PanoramaViewer ref={viewerRef} imageUrl={imageUrl} onViewChange={setViewState} />
        <div className="mt-3 flex items-center justify-between gap-3 max-md:flex-col max-md:items-start">
          <div className="text-xs text-gray-500">拍摄结果会自动保存到当前环境的背景图库，可继续作为分镜环境参考图使用。</div>
          <button
            type="button"
            className="rounded bg-black px-4 py-2 text-sm text-white disabled:bg-gray-300"
            disabled={isSaving}
            onClick={async () => {
              const imageBase64 = viewerRef.current?.captureDataUrl();
              if (!imageBase64) {
                setError("当前全景图尚未准备好");
                return;
              }
              setIsSaving(true);
              setError("");
              try {
                await onCapture(imageBase64);
              } catch (captureError) {
                setError(captureError instanceof Error ? captureError.message : "拍摄背景图失败");
                return;
              } finally {
                setIsSaving(false);
              }
            }}
          >
            {isSaving ? "保存中..." : "拍摄背景图"}
          </button>
        </div>
        {error ? <div className="mt-2 text-sm text-red-600">{error}</div> : null}
      </div>
    </div>
  );
}
