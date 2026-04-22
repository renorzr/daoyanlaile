import { useStoryboardStore } from "../../../store/storyboardStore.js";
import CharacterList from "../entity/CharacterList.jsx";
import PropList from "../entity/PropList.jsx";
import LabeledTextarea from "../LabeledTextarea.jsx";
import ImagePanel from "./ImagePanel.jsx";
import SceneSelector from "./SceneSelector.jsx";
import VideoPanel from "./VideoPanel.jsx";

export default function ShotDetail({ shot, shots, onPreviewImage, onDeleteShot }) {
  const scenes = useStoryboardStore((state) => state.scenes);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const updateShotScript = useStoryboardStore((state) => state.updateShotScript);
  const commitShotScript = useStoryboardStore((state) => state.commitShotScript);
  const updateShotCharacters = useStoryboardStore((state) => state.updateShotCharacters);
  const updateShotProps = useStoryboardStore((state) => state.updateShotProps);
  const shotIndex = shots.findIndex((item) => item.id === shot.id);

  const scene = scenes.find((item) => item.id === shot.sceneId);
  const sceneCharacters = characters.filter((item) => scene?.characterIds?.includes(item.id));
  const sceneProps = props.filter((item) => scene?.propIds?.includes(item.id));
  const relatedCharacters = characters.filter((item) => shot.characterIds.includes(item.id));
  const relatedProps = props.filter((item) => shot.propIds.includes(item.id));
  const selectedSceneAsset = scene?.referenceImages?.find((asset) => asset.id === scene.selectedReferenceImageId);

  function toggleSelection(currentIds, id, onChange) {
    const next = currentIds.includes(id) ? currentIds.filter((item) => item !== id) : [...currentIds, id];
    onChange(next);
  }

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
        <h3 className="mb-2 font-semibold">分镜画面描述</h3>
        <div className="grid gap-3 lg:grid-cols-3">
          <LabeledTextarea
            label="参考图描述"
            value={shot.referenceFrameDescription}
            onCommit={(value) => {
              updateShotScript(shot.id, "referenceFrameDescription", value);
              commitShotScript(shot.id, "referenceFrameDescription");
            }}
          />
          <LabeledTextarea
            label="首帧描述"
            value={shot.firstFrameDescription}
            onCommit={(value) => {
              updateShotScript(shot.id, "firstFrameDescription", value);
              commitShotScript(shot.id, "firstFrameDescription");
            }}
          />
          <LabeledTextarea
            label="尾帧描述"
            value={shot.lastFrameDescription}
            onCommit={(value) => {
              updateShotScript(shot.id, "lastFrameDescription", value);
              commitShotScript(shot.id, "lastFrameDescription");
            }}
          />
        </div>
      </section>

      <section>
        <h3 className="mb-2 font-semibold">场景环境</h3>
        <div className="flex items-start gap-3 max-md:flex-col">
          <button
            type="button"
            className="flex h-24 w-40 items-center justify-center overflow-hidden rounded border bg-gray-50"
            onClick={() => selectedSceneAsset && onPreviewImage(selectedSceneAsset)}
            disabled={!selectedSceneAsset}
          >
            {selectedSceneAsset ? (
              <img src={selectedSceneAsset.url} alt={scene?.environmentDesc ?? scene?.desc ?? "scene"} className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400">暂无环境图</span>
            )}
          </button>
          <SceneSelector shot={shot} scene={scene} scenes={scenes} />
        </div>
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
                  onClick={() => toggleSelection(shot.characterIds, character.id, (next) => updateShotCharacters(shot.id, next))}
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
                  onClick={() => toggleSelection(shot.propIds, prop.id, (next) => updateShotProps(shot.id, next))}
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

      <ImagePanel shot={shot} scene={scene} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
      <VideoPanel shot={shot} scene={scene} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
    </div>
  );
}
