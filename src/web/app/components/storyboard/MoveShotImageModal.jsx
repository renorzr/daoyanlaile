import { useEffect, useMemo, useState } from "react";

export default function MoveShotImageModal({ open, sourceShotId, scenes, shots, onClose, onConfirm }) {
  const sourceShot = shots.find((shot) => shot.id === sourceShotId);
  const sourceSceneId = sourceShot?.sceneId;
  const [openSceneId, setOpenSceneId] = useState(sourceSceneId);

  const orderedScenes = useMemo(() => {
    if (!sourceSceneId) {
      return scenes;
    }

    const currentScene = scenes.find((scene) => scene.id === sourceSceneId);
    return [...(currentScene ? [currentScene] : []), ...scenes.filter((scene) => scene.id !== sourceSceneId)];
  }, [scenes, sourceSceneId]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setOpenSceneId(sourceSceneId);
  }, [open, sourceSceneId]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-3xl rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">移动到其它分镜</h3>
          <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>关闭</button>
        </div>
        <div className="space-y-3">
          {orderedScenes.map((scene) => {
            const sceneShots = shots.filter((shot) => shot.sceneId === scene.id && shot.id !== sourceShotId);
            if (sceneShots.length === 0) {
              return null;
            }

            return (
              <div key={scene.id} className="rounded border bg-gray-50 p-3">
                <button
                  type="button"
                  className="flex w-full items-center justify-between text-left text-sm font-medium"
                  onClick={() => {
                    if (openSceneId !== scene.id) {
                      setOpenSceneId(scene.id);
                    }
                  }}
                >
                  <span>
                    {scene.name ?? `场景${scene.id}`}
                    {scene.id === sourceSceneId ? <span className="ml-2 text-xs font-normal text-gray-500">当前场景</span> : null}
                  </span>
                  <span className="text-xs text-gray-500">{openSceneId === scene.id ? "收起中" : "展开"}</span>
                </button>
                {openSceneId === scene.id ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {sceneShots.map((shot) => (
                      <button
                        key={shot.id}
                        type="button"
                        className="rounded border bg-white px-3 py-3 text-left hover:border-black"
                        onClick={() => onConfirm(shot.id)}
                      >
                        <div className="text-sm font-medium">分镜{shot.order}</div>
                        <div className="mt-1 text-xs text-gray-500 line-clamp-2">{shot.description || "未填写描述"}</div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
