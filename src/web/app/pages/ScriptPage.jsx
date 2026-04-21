import { useStoryboardStore } from "../../store/storyboardStore.js";

export default function ScriptPage() {
  const scriptText = useStoryboardStore((state) => state.scriptText);
  const setScriptText = useStoryboardStore((state) => state.setScriptText);
  const runAnalysis = useStoryboardStore((state) => state.analyzeScript);
  const isAnalyzingScript = useStoryboardStore((state) => state.isAnalyzingScript);
  const analysisStep = useStoryboardStore((state) => state.analysisStep);
  const scriptError = useStoryboardStore((state) => state.scriptError);
  const characters = useStoryboardStore((state) => state.characters);
  const scenes = useStoryboardStore((state) => state.scenes);
  const props = useStoryboardStore((state) => state.props);

  return (
    <div className="flex h-full">
      <div className="flex w-1/2 flex-col border-r p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-bold">剧本</h2>
          <button
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={() => runAnalysis()}
            disabled={isAnalyzingScript}
          >
            {isAnalyzingScript ? "解析中..." : "解析剧本"}
          </button>
        </div>
        <textarea className="min-h-0 flex-1 rounded border p-4" value={scriptText} onChange={(event) => setScriptText(event.target.value)} />
        {isAnalyzingScript && analysisStep ? <div className="mt-3 text-sm text-gray-600">当前步骤：{analysisStep}</div> : null}
        {scriptError ? <div className="mt-3 text-sm text-red-600">{scriptError}</div> : null}
      </div>
      <div className="w-1/2 space-y-4 p-4">
        <h2 className="font-bold">AI解析</h2>
        <div>
          <h3 className="font-semibold">人物</h3>
          {characters.map((character) => (
            <div key={character.id}>
              {character.name} - {character.desc}
            </div>
          ))}
        </div>
        <div>
          <h3 className="font-semibold">场景</h3>
          {scenes.map((scene) => (
            <div key={scene.id}>{scene.desc}</div>
          ))}
        </div>
        <div>
          <h3 className="font-semibold">道具</h3>
          {props.map((prop) => (
            <div key={prop.id}>
              {prop.name} - {prop.desc}
            </div>
          ))}
        </div>
        <div>
          <h3 className="font-semibold">分镜</h3>
          <div className="text-sm text-gray-500">分镜将在 Storyboard 页面按场景逐个生成。</div>
        </div>
      </div>
    </div>
  );
}
