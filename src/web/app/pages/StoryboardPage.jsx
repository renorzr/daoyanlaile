import { useEffect } from "react";

import { useStoryboardStore } from "../../store/storyboardStore.js";
import CharacterList from "../components/entity/CharacterList.jsx";
import PropList from "../components/entity/PropList.jsx";
import ShotDetail from "../components/storyboard/ShotDetail.jsx";

export default function StoryboardPage({ onPreviewImage, routeSceneId, routeShotId, onNavigate }) {
  const scenes = useStoryboardStore((state) => state.scenes);
  const shots = useStoryboardStore((state) => state.shots);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const generateSceneShots = useStoryboardStore((state) => state.generateSceneShots);
  const isGeneratingSceneShots = useStoryboardStore((state) => state.isGeneratingSceneShots);
  const generatingSceneId = useStoryboardStore((state) => state.generatingSceneId);
  const sceneShotsStep = useStoryboardStore((state) => state.sceneShotsStep);
  const addShot = useStoryboardStore((state) => state.addShot);
  const moveShotUp = useStoryboardStore((state) => state.moveShotUp);
  const moveShotDown = useStoryboardStore((state) => state.moveShotDown);
  const removeShot = useStoryboardStore((state) => state.removeShot);

  const selectedSceneId = Number(routeSceneId);
  const selectedShotId = Number(routeShotId);

  useEffect(() => {
    if (!scenes.length) {
      return;
    }

    const validScene = scenes.find((scene) => scene.id === selectedSceneId) ?? scenes[0];
    if (!validScene) {
      return;
    }

    const sceneShots = shots
      .filter((shot) => shot.sceneId === validScene.id)
      .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id));
    const validShot = sceneShots.find((shot) => shot.id === selectedShotId) ?? sceneShots[0];

    if (validScene.id !== selectedSceneId || (validShot?.id ?? undefined) !== (Number.isFinite(selectedShotId) ? selectedShotId : undefined)) {
      onNavigate(String(validScene.id), validShot ? String(validShot.id) : undefined);
    }
  }, [onNavigate, scenes, selectedSceneId, selectedShotId, shots]);

  const selectedScene = scenes.find((scene) => scene.id === selectedSceneId) ?? scenes[0];
  const sceneShots = shots
    .filter((shot) => shot.sceneId === selectedScene?.id)
    .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id));
  const selectedShot = sceneShots.find((shot) => shot.id === selectedShotId) ?? sceneShots[0];
  const relatedCharacters = characters.filter((item) => selectedScene?.characterIds?.includes(item.id));
  const relatedProps = props.filter((item) => selectedScene?.propIds?.includes(item.id));

  async function handleGenerateSceneShots() {
    if (!selectedScene?.id) {
      return;
    }

    await generateSceneShots(selectedScene.id);
  }

  if (scenes.length === 0) {
    return <div className="p-4">暂无场景数据</div>;
  }

  return (
    <div className="flex h-full min-h-0 max-md:flex-col">
      <div className="w-72 overflow-y-auto border-r p-2 max-md:w-full max-md:border-r-0 max-md:border-b">
        <div className="mb-2 text-sm font-semibold">场景列表</div>
        <div className="space-y-2">
          {scenes.map((scene, index) => {
            const count = shots.filter((shot) => shot.sceneId === scene.id).length;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => {
                  const firstShot = shots
                    .filter((shot) => shot.sceneId === scene.id)
                    .sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id))[0];
                  onNavigate(String(scene.id), firstShot?.id ? String(firstShot.id) : undefined);
                }}
                className={`block w-full rounded p-3 text-left ${selectedScene?.id === scene.id ? "bg-black text-white" : "bg-gray-100"}`}
              >
                <div className="text-sm font-semibold">场景 {index + 1}</div>
                <div className="mt-1 line-clamp-2 text-xs opacity-80">{scene.desc}</div>
                <div className="mt-2 text-[11px] opacity-70">已生成分镜 {count} 条</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {selectedScene ? (
          <div className="space-y-6">
            <section>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{selectedScene.name ?? `场景 ${selectedScene.id}`}</h2>
                  <div className="text-sm text-gray-600">{selectedScene.desc}</div>
                </div>
                <button
                  type="button"
                  className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
                  onClick={handleGenerateSceneShots}
                  disabled={isGeneratingSceneShots && generatingSceneId === selectedScene.id}
                >
                  {isGeneratingSceneShots && generatingSceneId === selectedScene.id
                    ? sceneShotsStep || "生成中..."
                    : sceneShots.length > 0
                      ? "重新生成该场景分镜"
                      : "生成该场景分镜"}
                </button>
                <button
                  type="button"
                  className="rounded border px-3 py-2 text-sm"
                  onClick={() => {
                    const id = addShot(selectedScene.id);
                    onNavigate(String(selectedScene.id), String(id));
                  }}
                >
                  新增分镜
                </button>
              </div>
              <CharacterList characters={relatedCharacters} onPreviewImage={onPreviewImage} />
              <div className="mt-4">
                <PropList props={relatedProps} onPreviewImage={onPreviewImage} />
              </div>
            </section>

            <section>
              <h3 className="mb-2 font-semibold">场景分镜</h3>
              {sceneShots.length > 0 ? (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {sceneShots.map((shot, index) => (
                    <button
                      key={shot.id}
                      type="button"
                      onClick={() => onNavigate(String(selectedScene.id), String(shot.id))}
                      className={`min-w-56 rounded p-3 text-left ${selectedShot?.id === shot.id ? "bg-black text-white" : "bg-gray-100"}`}
                    >
                      <div className="text-sm font-semibold">分镜 {index + 1}</div>
                      <div className="mt-1 line-clamp-2 text-xs opacity-80">{shot.description}</div>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          className="rounded border px-2 py-1 text-[11px]"
                          onClick={(event) => {
                            event.stopPropagation();
                            moveShotUp(shot.id);
                          }}
                        >
                          上移
                        </button>
                        <button
                          type="button"
                          className="rounded border px-2 py-1 text-[11px]"
                          onClick={(event) => {
                            event.stopPropagation();
                            moveShotDown(shot.id);
                          }}
                        >
                          下移
                        </button>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-500">
                  还没有该场景的分镜，先点击“生成该场景分镜”。
                </div>
              )}
            </section>

            {selectedShot ? (
              <ShotDetail
                shot={selectedShot}
                allShots={shots}
                sceneShots={sceneShots}
                onPreviewImage={onPreviewImage}
                onDeleteShot={() => {
                  if (!window.confirm("确认删除这个分镜吗？")) {
                    return;
                  }
                  const currentIndex = sceneShots.findIndex((item) => item.id === selectedShot.id);
                  const fallbackShot = sceneShots[currentIndex + 1] ?? sceneShots[currentIndex - 1];
                  removeShot(selectedShot.id);
                  onNavigate(String(selectedScene.id), fallbackShot?.id ? String(fallbackShot.id) : undefined);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
