import { useStoryboardStore } from "../../../store/storyboardStore.js";

export default function ShotList({ shots, selectedShotId }) {
  const selectShot = useStoryboardStore((state) => state.selectShot);

  return (
    <div className="w-1/4 min-w-56 overflow-y-auto border-r p-2 max-md:w-full max-md:border-r-0 max-md:border-b max-md:overflow-x-auto max-md:overflow-y-visible">
      <div className="space-y-2 max-md:flex max-md:gap-2 max-md:space-y-0">
        {shots.map((shot, index) => (
          <button
            key={shot.id}
            onClick={() => selectShot(shot.id)}
            className={`block w-full rounded p-3 text-left max-md:min-w-56 ${
              selectedShotId === shot.id ? "bg-black text-white" : "bg-gray-100"
            }`}
          >
            <div className="text-sm font-semibold">分镜 {index + 1}</div>
            <div className="mt-1 line-clamp-2 text-xs opacity-80">{shot.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
