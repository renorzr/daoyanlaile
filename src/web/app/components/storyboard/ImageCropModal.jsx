import { useEffect, useMemo, useRef, useState } from "react";

import { useStoryboardStore } from "../../../store/storyboardStore.js";

const VIEWPORT_WIDTH = 640;
const VIEWPORT_HEIGHT = 360;
const OUTPUT_WIDTH = 1600;
const OUTPUT_HEIGHT = 900;

export default function ImageCropModal({ open, asset, onClose, onSubmit }) {
  const projectId = useStoryboardStore((state) => state.currentProjectId);
  const imgRef = useRef(null);
  const dragStateRef = useRef(null);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const baseScale = useMemo(() => {
    if (!naturalSize.width || !naturalSize.height) {
      return 1;
    }
    return Math.max(VIEWPORT_WIDTH / naturalSize.width, VIEWPORT_HEIGHT / naturalSize.height);
  }, [naturalSize]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setIsSaving(false);
    setError("");
  }, [open, asset?.id]);

  if (!open || !asset?.url) {
    return null;
  }

  const displayWidth = naturalSize.width * baseScale * zoom;
  const displayHeight = naturalSize.height * baseScale * zoom;
  const imageUrl = projectId ? `/api/assets/${asset.id}/content?projectId=${encodeURIComponent(projectId)}` : asset.url;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-5xl rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-lg font-semibold">裁剪图片</div>
            <div className="text-sm text-gray-500">拖动图片调整取景，滚轮或滑杆缩放，确定后生成一张新的 16:9 图片候选。</div>
          </div>
          <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose} disabled={isSaving}>关闭</button>
        </div>

        <div className="mb-4 flex justify-center">
          <div
            className="relative overflow-hidden rounded border bg-gray-100"
            style={{ width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT }}
            onMouseDown={(event) => {
              dragStateRef.current = { startX: event.clientX, startY: event.clientY, originX: offset.x, originY: offset.y };
            }}
            onMouseMove={(event) => {
              if (!dragStateRef.current || isSaving) {
                return;
              }
              const nextX = dragStateRef.current.originX + (event.clientX - dragStateRef.current.startX);
              const nextY = dragStateRef.current.originY + (event.clientY - dragStateRef.current.startY);
              setOffset(clampOffset(nextX, nextY, displayWidth, displayHeight));
            }}
            onMouseUp={() => {
              dragStateRef.current = null;
            }}
            onMouseLeave={() => {
              dragStateRef.current = null;
            }}
            onWheel={(event) => {
              event.preventDefault();
              if (isSaving) {
                return;
              }
              const nextZoom = Math.max(1, Math.min(4, zoom - event.deltaY * 0.0015));
              setZoom(nextZoom);
              setOffset((current) => clampOffset(current.x, current.y, naturalSize.width * baseScale * nextZoom, naturalSize.height * baseScale * nextZoom));
            }}
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt="crop source"
              draggable={false}
              onLoad={(event) => {
                const nextNaturalSize = {
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                };
                setNaturalSize(nextNaturalSize);
                const nextDisplayWidth = nextNaturalSize.width * Math.max(VIEWPORT_WIDTH / nextNaturalSize.width, VIEWPORT_HEIGHT / nextNaturalSize.height);
                const nextDisplayHeight = nextNaturalSize.height * Math.max(VIEWPORT_WIDTH / nextNaturalSize.width, VIEWPORT_HEIGHT / nextNaturalSize.height);
                setOffset(clampOffset(0, 0, nextDisplayWidth, nextDisplayHeight));
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                width: displayWidth || undefined,
                height: displayHeight || undefined,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
            />
          </div>
        </div>

        <div className="mb-4 flex items-center gap-3">
          <div className="text-sm text-gray-600">缩放</div>
          <input
            type="range"
            min="1"
            max="4"
            step="0.01"
            value={zoom}
            disabled={isSaving}
            onChange={(event) => {
              const nextZoom = Number(event.target.value);
              setZoom(nextZoom);
              setOffset((current) => clampOffset(current.x, current.y, naturalSize.width * baseScale * nextZoom, naturalSize.height * baseScale * nextZoom));
            }}
            className="w-64"
          />
          <div className="text-sm text-gray-500">{zoom.toFixed(2)}x</div>
        </div>

        {error ? <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

        <div className="flex justify-end gap-2">
          <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose} disabled={isSaving}>取消</button>
          <button
            type="button"
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:bg-gray-300"
            disabled={isSaving || !naturalSize.width || !naturalSize.height}
            onClick={async () => {
              setError("");
              setIsSaving(true);
              try {
                const imageBase64 = await exportCrop(imageUrl, naturalSize, baseScale, zoom, offset);
                await onSubmit(imageBase64);
                onClose();
              } catch (submitError) {
                setError(submitError instanceof Error ? submitError.message : "裁剪保存失败");
              } finally {
                setIsSaving(false);
              }
            }}
          >
            {isSaving ? "保存中..." : "确定"}
          </button>
        </div>
      </div>
    </div>
  );
}

function clampOffset(x, y, displayWidth, displayHeight) {
  const maxX = Math.max(0, (displayWidth - VIEWPORT_WIDTH) / 2);
  const maxY = Math.max(0, (displayHeight - VIEWPORT_HEIGHT) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  };
}

async function exportCrop(imageUrl, naturalSize, baseScale, zoom, offset) {
  const image = await loadImage(imageUrl);

  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_WIDTH;
  canvas.height = OUTPUT_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法创建裁剪画布");
  }

  const scale = baseScale * zoom;
  const sx = (displaySpan(naturalSize.width, scale) / 2 - VIEWPORT_WIDTH / 2 - offset.x) / scale;
  const sy = (displaySpan(naturalSize.height, scale) / 2 - VIEWPORT_HEIGHT / 2 - offset.y) / scale;
  const sWidth = VIEWPORT_WIDTH / scale;
  const sHeight = VIEWPORT_HEIGHT / scale;

  context.drawImage(image, sx, sy, sWidth, sHeight, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  return canvas.toDataURL("image/jpeg", 0.92);
}

function displaySpan(size, scale) {
  return size * scale;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法加载原图"));
    image.crossOrigin = "anonymous";
    image.src = url;
  });
}
