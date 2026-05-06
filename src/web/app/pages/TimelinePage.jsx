import { useEffect, useMemo, useRef, useState } from "react";

import { useStoryboardStore } from "../../store/storyboardStore.js";
import { getSelectedAsset } from "../lib/projectView.js";

export default function TimelinePage() {
  const currentProjectId = useStoryboardStore((state) => state.currentProjectId);
  const scenes = useStoryboardStore((state) => state.scenes);
  const shots = useStoryboardStore((state) => state.shots);
  const videoRef = useRef(null);
  const [activeShotId, setActiveShotId] = useState(undefined);
  const sceneNumberById = useMemo(() => new Map(scenes.map((scene, index) => [scene.id, index + 1])), [scenes]);
  const shotNumberById = useMemo(() => {
    const map = new Map();
    scenes.forEach((scene) => {
      shots
        .filter((shot) => shot.sceneId === scene.id)
        .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id))
        .forEach((shot, index) => {
          map.set(shot.id, index + 1);
        });
    });
    return map;
  }, [scenes, shots]);
  const timelineItems = useMemo(
    () =>
      shots.map((shot, index) => ({
        shot,
        index,
        sceneNumber: sceneNumberById.get(shot.sceneId) ?? 0,
        shotNumberInScene: shotNumberById.get(shot.id) ?? index + 1,
        selectedVideo: getSelectedAsset(shot.videos, shot.selectedVideoId),
        selectedImage: getSelectedAsset(shot.images, shot.selectedReferenceImageId),
      })),
    [shots, sceneNumberById, shotNumberById],
  );
  const playableItems = useMemo(
    () => timelineItems.filter((item) => item.selectedVideo?.status === "done"),
    [timelineItems],
  );
  const activeItem = playableItems.find((item) => item.shot.id === activeShotId) ?? playableItems[0] ?? null;
  const previewVideo = activeItem?.selectedVideo ?? null;
  const exportableCount = shots.filter((shot) => getSelectedAsset(shot.videos, shot.selectedVideoId)?.status === "done").length;
  const missingVideoShots = timelineItems
    .filter(({ selectedVideo }) => selectedVideo?.status !== "done");

  useEffect(() => {
    if (!playableItems.length) {
      setActiveShotId(undefined);
      return;
    }

    if (!activeShotId || !playableItems.some((item) => item.shot.id === activeShotId)) {
      setActiveShotId(playableItems[0].shot.id);
    }
  }, [activeShotId, playableItems]);

  useEffect(() => {
    if (!previewVideo?.url || !videoRef.current) {
      return;
    }

    const player = videoRef.current;
    player.load();
    void player.play().catch(() => {});
  }, [previewVideo?.url]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-end border-b bg-white p-3">
        <button
          type="button"
          className="rounded bg-black px-4 py-2 text-sm text-white disabled:bg-gray-300"
          disabled={!currentProjectId || exportableCount === 0}
          onClick={() => {
            if (!currentProjectId || exportableCount === 0) {
              return;
            }

            const link = document.createElement("a");
            link.href = `/api/export/shot-videos.zip?projectId=${encodeURIComponent(currentProjectId)}`;
            link.download = "shot-videos.zip";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }}
        >
          导出全部分镜视频
        </button>
      </div>
      {missingVideoShots.length > 0 ? (
        <div className="border-b bg-amber-50 px-4 py-3 text-sm text-amber-800">
          有 {missingVideoShots.length} 个分镜还没有设置应用视频：
          {missingVideoShots.map(({ sceneNumber, shotNumberInScene }) => `场景 ${sceneNumber} 的分镜 ${shotNumberInScene}`).join("、")}。导出时不会包含这些分镜。
        </div>
      ) : null}
      <div className="flex flex-1 items-center justify-center border-b bg-gray-50 p-4">
        {previewVideo ? (
          <video
            ref={videoRef}
            src={previewVideo.url}
            controls
            className="max-h-full max-w-full rounded"
            onEnded={() => {
              if (!activeItem) {
                return;
              }

              const currentIndex = playableItems.findIndex((item) => item.shot.id === activeItem.shot.id);
              const nextItem = playableItems[currentIndex + 1];
              if (nextItem) {
                setActiveShotId(nextItem.shot.id);
              }
            }}
          />
        ) : (
          <div className="rounded border border-dashed border-gray-300 bg-white p-8 text-sm text-gray-500">还没有可预览的视频</div>
        )}
      </div>
      <div className="flex h-36 gap-2 overflow-x-auto p-3">
        {timelineItems.map(({ shot, index, selectedVideo, selectedImage }) => {
          const missingSelectedVideo = selectedVideo?.status !== "done";
          const isActive = activeItem?.shot.id === shot.id;

          return (
            <button
              key={shot.id}
              type="button"
              className={`w-36 shrink-0 rounded border bg-white p-2 text-left ${isActive ? "ring-2 ring-black" : ""} ${missingSelectedVideo ? "cursor-default" : "cursor-pointer"}`}
              onClick={() => {
                if (!missingSelectedVideo) {
                  setActiveShotId(shot.id);
                }
              }}
            >
              <div className="mb-2 text-xs font-semibold">{sceneNumberById.get(shot.sceneId) ?? 0}-{shotNumberById.get(shot.id) ?? index + 1}</div>
              {selectedVideo?.status === "done" ? (
                <video src={selectedVideo.url} className="h-20 w-full rounded object-cover" />
              ) : selectedImage?.status === "done" ? (
                <img src={selectedImage.url} alt={`shot-${shot.id}`} className="h-20 w-full rounded object-cover" />
                ) : (
                  <div className="flex h-20 items-center justify-center rounded bg-gray-100 text-xs text-gray-400">暂无素材</div>
                )}
              {missingSelectedVideo ? <div className="mt-2 text-[11px] text-amber-700">未设置应用视频</div> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
