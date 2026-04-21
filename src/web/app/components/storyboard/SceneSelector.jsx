import { useStoryboardStore } from "../../../store/storyboardStore.js";

export default function SceneSelector({ shot, scene, scenes }) {
  const updateShotScene = useStoryboardStore((state) => state.updateShotScene);

  return (
    <div className="flex flex-col gap-2">
      <div className="text-sm text-gray-600">{scene?.desc}</div>
      <select
        className="rounded border px-2 py-1 text-sm"
        value={shot.sceneId}
        onChange={(event) => updateShotScene(shot.id, Number(event.target.value))}
      >
        {scenes.map((item) => (
          <option key={item.id} value={item.id}>
            {item.desc}
          </option>
        ))}
      </select>
    </div>
  );
}
