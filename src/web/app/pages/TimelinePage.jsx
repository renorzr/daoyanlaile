import { useStoryboardStore } from "../../store/storyboardStore.js";
import { getSelectedAsset } from "../lib/projectView.js";

export default function TimelinePage() {
  const shots = useStoryboardStore((state) => state.shots);
  const previewVideo = shots.map((shot) => getSelectedAsset(shot.videos, shot.selectedVideoId)).find((asset) => asset?.status === "done") ?? null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 items-center justify-center border-b bg-gray-50 p-4">
        {previewVideo ? (
          <video src={previewVideo.url} controls className="max-h-full max-w-full rounded" />
        ) : (
          <div className="rounded border border-dashed border-gray-300 bg-white p-8 text-sm text-gray-500">还没有可预览的视频</div>
        )}
      </div>
      <div className="flex h-36 gap-2 overflow-x-auto p-3">
        {shots.map((shot, index) => {
          const selectedVideo = getSelectedAsset(shot.videos, shot.selectedVideoId);
          const selectedImage = getSelectedAsset(shot.images, shot.selectedReferenceImageId);

          return (
            <div key={shot.id} className="w-36 shrink-0 rounded border bg-white p-2">
              <div className="mb-2 text-xs font-semibold">分镜 {index + 1}</div>
              {selectedVideo?.status === "done" ? (
                <video src={selectedVideo.url} className="h-20 w-full rounded object-cover" />
              ) : selectedImage?.status === "done" ? (
                <img src={selectedImage.url} alt={`shot-${shot.id}`} className="h-20 w-full rounded object-cover" />
              ) : (
                <div className="flex h-20 items-center justify-center rounded bg-gray-100 text-xs text-gray-400">暂无素材</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
