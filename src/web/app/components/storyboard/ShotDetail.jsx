import { useStoryboardStore } from "../../../store/storyboardStore.js";
import AssetCard from "../AssetCard.jsx";
import CharacterList from "../entity/CharacterList.jsx";
import PropList from "../entity/PropList.jsx";
import LabeledTextarea from "../LabeledTextarea.jsx";
import ImagePanel from "./ImagePanel.jsx";
import SceneSelector from "./SceneSelector.jsx";
import VideoPanel from "./VideoPanel.jsx";

export default function ShotDetail({ shot, allShots, sceneShots, onPreviewImage, onDeleteShot }) {
  const scenes = useStoryboardStore((state) => state.scenes);
  const environments = useStoryboardStore((state) => state.environments);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const updateShotScript = useStoryboardStore((state) => state.updateShotScript);
  const commitShotScript = useStoryboardStore((state) => state.commitShotScript);
  const updateShotCharacters = useStoryboardStore((state) => state.updateShotCharacters);
  const updateShotProps = useStoryboardStore((state) => state.updateShotProps);
  const updateShotEnvironmentImages = useStoryboardStore((state) => state.updateShotEnvironmentImages);
  const copyEnvironmentImageToShot = useStoryboardStore((state) => state.copyEnvironmentImageToShot);
  const shotIndex = sceneShots.findIndex((item) => item.id === shot.id);

  const scene = scenes.find((item) => item.id === shot.sceneId);
  const sceneCharacters = characters.filter((item) => scene?.characterIds?.includes(item.id));
  const sceneProps = props.filter((item) => scene?.propIds?.includes(item.id));
  const relatedCharacters = characters.filter((item) => shot.characterIds.includes(item.id));
  const relatedProps = props.filter((item) => shot.propIds.includes(item.id));
  const environment = environments.find((item) => item.id === scene?.environmentId);
  const selectedSceneAsset = environment?.referenceImages?.find((asset) => asset.id === environment.selectedReferenceImageId);
  const appliedEnvironmentAssetId = shot.environmentImageIds[0];

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-auto p-4">
      <section className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">分镜 {shotIndex + 1}</h2>
        <button type="button" className="rounded border border-red-300 px-3 py-2 text-sm text-red-600" onClick={onDeleteShot}>
          删除分镜
        </button>
      </section>
      <section>
        <h3 className="mb-2 font-semibold">分镜脚本</h3>
        <div className="grid gap-3 lg:grid-cols-3">
          <LabeledTextarea
            label="描述"
            value={shot.description}
            onCommit={(value) => {
              updateShotScript(shot.id, "description", value);
              commitShotScript(shot.id, "description");
            }}
          />
          <LabeledTextarea
            label="台词"
            value={shot.dialogue}
            onCommit={(value) => {
              updateShotScript(shot.id, "dialogue", value);
              commitShotScript(shot.id, "dialogue");
            }}
          />
          <LabeledTextarea
            label="运镜"
            value={shot.camera}
            onCommit={(value) => {
              updateShotScript(shot.id, "camera", value);
              commitShotScript(shot.id, "camera");
            }}
          />
        </div>
      </section>

      <section>
        <h3 className="mb-2 font-semibold">场景背景</h3>
        <div className="flex items-start gap-3 max-md:flex-col">
          <button
            type="button"
            className="flex h-24 w-40 items-center justify-center overflow-hidden rounded border bg-gray-50"
            onClick={() => selectedSceneAsset && onPreviewImage(selectedSceneAsset)}
            disabled={!selectedSceneAsset}
          >
            {selectedSceneAsset ? (
              <img src={selectedSceneAsset.url} alt={environment?.name ?? scene?.name ?? "environment"} className="h-full w-full object-contain" />
            ) : (
               <span className="text-xs text-gray-400">暂无默认背景图</span>
            )}
          </button>
          <SceneSelector shot={shot} scene={scene} scenes={scenes} />
        </div>
        {environment ? (
          <div className="mt-3">
            <div className="mb-2 text-sm font-medium">当前分镜使用的背景图</div>
            <div className="grid gap-3 lg:grid-cols-3">
              {(environment.referenceImages ?? []).map((asset) => {
                const isApplied = appliedEnvironmentAssetId === asset.id;
                const isDefault = !appliedEnvironmentAssetId && environment.selectedReferenceImageId === asset.id;
                return (
                  <AssetCard
                    key={asset.id}
                    asset={asset}
                    isSelected={isApplied}
                    mediaType="image"
                    selectLabel="设为应用"
                    onSelect={() => updateShotEnvironmentImages(shot.id, [asset.id])}
                    onDelete={() => {}}
                    onPreview={() => asset.url && onPreviewImage(asset)}
                    subtitle={environment.name}
                    extraBadges={isDefault ? [{ label: "默认背景图", className: "bg-sky-500 text-white" }] : []}
                    deletable={false}
                    menuActions={[
                      {
                        label: "复制为分镜图",
                        disabled: asset.status !== "done",
                        onClick: async () => {
                          try {
                            await copyEnvironmentImageToShot(shot.id, asset.id);
                          } catch (error) {
                            window.alert(error instanceof Error ? error.message : "复制为分镜图失败");
                          }
                        },
                      },
                      ...(isApplied
                        ? [
                            {
                              label: "改用默认背景图",
                              onClick: () => updateShotEnvironmentImages(shot.id, []),
                            },
                          ]
                        : []),
                    ]}
                  />
                );
              })}
            </div>
            {!appliedEnvironmentAssetId ? <div className="mt-2 text-xs text-gray-500">未单独选择时，会默认使用环境默认背景图。</div> : null}
          </div>
        ) : (
          <div className="mt-2 text-xs text-gray-500">当前场景未关联环境。</div>
        )}
      </section>

      <CharacterList characters={relatedCharacters} onPreviewImage={onPreviewImage} />
      <PropList props={relatedProps} onPreviewImage={onPreviewImage} />

      <section>
        <h3 className="mb-2 font-semibold">分镜人物</h3>
        <div className="flex flex-wrap gap-2">
          {sceneCharacters.length > 0 ? (
            sceneCharacters.map((character) => {
              const selected = shot.characterIds.includes(character.id);
              return (
                <button
                  key={character.id}
                  type="button"
                  className={`rounded border px-3 py-2 text-sm ${selected ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-700"}`}
                    onClick={() => {
                      const next = shot.characterIds.includes(character.id)
                        ? shot.characterIds.filter((item) => item !== character.id)
                        : [...shot.characterIds, character.id];
                      updateShotCharacters(shot.id, next);
                    }}
                >
                  {character.name}
                </button>
              );
            })
          ) : (
            <div className="text-sm text-gray-500">当前场景没有可选人物</div>
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-2 font-semibold">分镜道具</h3>
        <div className="flex flex-wrap gap-2">
          {sceneProps.length > 0 ? (
            sceneProps.map((prop) => {
              const selected = shot.propIds.includes(prop.id);
              return (
                <button
                  key={prop.id}
                  type="button"
                  className={`rounded border px-3 py-2 text-sm ${selected ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-700"}`}
                    onClick={() => {
                      const next = shot.propIds.includes(prop.id)
                        ? shot.propIds.filter((item) => item !== prop.id)
                        : [...shot.propIds, prop.id];
                      updateShotProps(shot.id, next);
                    }}
                >
                  {prop.name}
                </button>
              );
            })
          ) : (
            <div className="text-sm text-gray-500">当前场景没有可选道具</div>
          )}
        </div>
      </section>

      <ImagePanel shot={shot} shots={allShots} scenes={scenes} scene={scene} environment={environment} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
      <VideoPanel shot={shot} shots={allShots} scenes={scenes} scene={scene} environment={environment} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
    </div>
  );
}
