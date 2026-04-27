import { useTaskProgressStore } from "../../store/taskProgressStore.js";

export default function LoadingCard({ asset, mediaType }) {
  const taskProgress = useTaskProgressStore((state) => (asset.taskId ? state.tasks[asset.taskId] : undefined));
  const effectiveStatus = taskProgress?.status ?? asset.status;
  const effectiveProgress = typeof taskProgress?.progress === "number" ? taskProgress.progress : asset.progress ?? 0;
  const statusMessage = taskProgress?.message;
  const errorMessage = taskProgress?.error;
  const isFailed = effectiveStatus === "failed";
  const isAudioVideo = mediaType === "video" && asset.hasAudio;
  const mediaLabel = mediaType === "image" ? "图片" : isAudioVideo ? "音效" : "视频";

  return (
    <div
      className={`flex w-full flex-col items-center justify-center gap-3 bg-gray-100 px-4 text-center text-sm text-gray-600 ${
        mediaType === "video" ? "aspect-video" : "h-40"
      }`}
    >
      <div
        className={`h-8 w-8 rounded-full border-4 border-gray-300 ${
          isFailed ? "border-t-red-500" : "animate-spin border-t-black"
        }`}
      />
      <div>{isFailed ? `${mediaLabel}生成失败` : `正在生成${mediaLabel}`}</div>
      <div className="w-full rounded-full bg-gray-200">
        <div
          className={`h-2 rounded-full ${isFailed ? "bg-red-500" : "bg-black"}`}
          style={{ width: `${Math.max(8, Math.round(effectiveProgress * 100))}%` }}
        />
      </div>
      <div className="text-xs text-gray-500">进度 {Math.round(effectiveProgress * 100)}%</div>
      {!isFailed && statusMessage ? <div className="line-clamp-2 text-xs text-gray-500">{statusMessage}</div> : null}
      {isFailed && errorMessage ? <div className="line-clamp-2 text-xs text-red-600">{errorMessage}</div> : null}
    </div>
  );
}
