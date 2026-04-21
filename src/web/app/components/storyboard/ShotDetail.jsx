import { useStoryboardStore } from "../../../store/storyboardStore.js";
import CharacterList from "../entity/CharacterList.jsx";
import PropList from "../entity/PropList.jsx";
import LabeledTextarea from "../LabeledTextarea.jsx";
import ImagePanel from "./ImagePanel.jsx";
import SceneSelector from "./SceneSelector.jsx";
import VideoPanel from "./VideoPanel.jsx";

export default function ShotDetail({ shot, shots, onPreviewImage }) {
  const scenes = useStoryboardStore((state) => state.scenes);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const updateShotScript = useStoryboardStore((state) => state.updateShotScript);
  const shotIndex = shots.findIndex((item) => item.id === shot.id);

  const scene = scenes.find((item) => item.id === shot.sceneId);
  const relatedCharacters = characters.filter((item) => shot.characterIds.includes(item.id));
  const relatedProps = props.filter((item) => shot.propIds.includes(item.id));
  const selectedSceneAsset = scene?.referenceImages?.find((asset) => asset.id === scene.selectedReferenceImageId);

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-auto p-4">
      <section>
        <h2 className="text-lg font-semibold">分镜 {shotIndex + 1}</h2>
      </section>
      <section>
        <h3 className="mb-2 font-semibold">分镜脚本</h3>
        <div className="grid gap-3 lg:grid-cols-3">
          <LabeledTextarea label="描述" value={shot.description} onChange={(value) => updateShotScript(shot.id, "description", value)} />
          <LabeledTextarea label="台词" value={shot.dialogue} onChange={(value) => updateShotScript(shot.id, "dialogue", value)} />
          <LabeledTextarea label="运镜" value={shot.camera} onChange={(value) => updateShotScript(shot.id, "camera", value)} />
        </div>
      </section>

      <section>
        <h3 className="mb-2 font-semibold">场景</h3>
        <div className="flex items-start gap-3 max-md:flex-col">
          <button
            type="button"
            className="flex h-24 w-40 items-center justify-center overflow-hidden rounded border bg-gray-50"
            onClick={() => selectedSceneAsset && onPreviewImage(selectedSceneAsset)}
            disabled={!selectedSceneAsset}
          >
            {selectedSceneAsset ? (
              <img src={selectedSceneAsset.url} alt={scene?.desc ?? "scene"} className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-gray-400">暂无场景图</span>
            )}
          </button>
          <SceneSelector shot={shot} scene={scene} scenes={scenes} />
        </div>
      </section>

      <CharacterList characters={relatedCharacters} onPreviewImage={onPreviewImage} />
      <PropList props={relatedProps} onPreviewImage={onPreviewImage} />
      <ImagePanel shot={shot} scene={scene} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
      <VideoPanel shot={shot} scene={scene} characters={relatedCharacters} props={relatedProps} onPreviewImage={onPreviewImage} />
    </div>
  );
}
