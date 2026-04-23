import { useEffect, useState } from "react";

import { useStoryboardStore } from "../../store/storyboardStore.js";
import Card from "../components/Card.jsx";
import EmptyState from "../components/EmptyState.jsx";
import EntitySetupCard from "../components/entity/EntitySetupCard.jsx";

export default function SetupPage({ onPreviewImage }) {
  const styleGuide = useStoryboardStore((state) => state.styleGuide);
  const setStyleGuide = useStoryboardStore((state) => state.setStyleGuide);
  const commitStyleGuide = useStoryboardStore((state) => state.commitStyleGuide);
  const generateAllReferenceImages = useStoryboardStore((state) => state.generateAllReferenceImages);
  const isGeneratingAllReferences = useStoryboardStore((state) => state.isGeneratingAllReferences);
  const bulkReferenceProgressLabel = useStoryboardStore((state) => state.bulkReferenceProgressLabel);
  const characters = useStoryboardStore((state) => state.characters);
  const environments = useStoryboardStore((state) => state.environments);
  const scenes = useStoryboardStore((state) => state.scenes);
  const props = useStoryboardStore((state) => state.props);
  const [styleGuideDraft, setStyleGuideDraft] = useState(styleGuide);
  const [activeTab, setActiveTab] = useState("style");

  const tabs = [
    { id: "style", label: "整体风格", description: "统一控制全片视觉风格" },
    { id: "characters", label: `人物设定 (${characters.length})`, description: "人物参考图与关联道具" },
    { id: "environments", label: `环境设定 (${environments.length})`, description: "环境描述与环境图" },
    { id: "scenes", label: `场景设定 (${scenes.length})`, description: "场景描述与关联环境" },
    { id: "props", label: `道具设定 (${props.length})`, description: "道具参考图" },
  ];

  useEffect(() => {
    setStyleGuideDraft(styleGuide);
  }, [styleGuide]);

  return (
    <div className="flex h-full min-h-0 max-md:flex-col">
      <div className="w-72 overflow-y-auto border-r p-2 max-md:w-full max-md:border-r-0 max-md:border-b">
        <div className="mb-2 text-sm font-semibold">设定项</div>
        <div className="space-y-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`block w-full rounded p-3 text-left ${activeTab === tab.id ? "bg-black text-white" : "bg-gray-100"}`}
            >
              <div className="text-sm font-semibold">{tab.label}</div>
              <div className="mt-1 line-clamp-2 text-xs opacity-80">{tab.description}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {activeTab === "style" ? (
          <Card title="短剧整体风格">
            <label className="block">
              <div className="mb-2 text-sm text-gray-600">这段描述会自动应用到所有图片生成和视频生成。</div>
              <textarea
                className="min-h-28 w-full rounded border p-3"
                value={styleGuideDraft}
                onChange={(event) => setStyleGuideDraft(event.target.value)}
                onBlur={() => {
                  setStyleGuide(styleGuideDraft);
                  commitStyleGuide();
                }}
                placeholder="例如：国风水彩动画，明快儿童绘本质感，柔和高饱和配色，清晨暖光，镜头语言轻松童趣。"
              />
            </label>
            <div className="mt-4 flex items-center justify-between gap-3 max-md:flex-col max-md:items-start">
              <div className="text-sm text-gray-600">可一键批量生成参考图，顺序为道具 {">"} 人物 {">"} 环境，已生成的会自动跳过。</div>
              <button
                type="button"
                className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
                onClick={() => generateAllReferenceImages()}
                disabled={isGeneratingAllReferences}
              >
                {isGeneratingAllReferences ? "批量生成中..." : "生成全部参考图"}
              </button>
            </div>
            {bulkReferenceProgressLabel ? <div className="mt-3 text-sm text-gray-600">{bulkReferenceProgressLabel}</div> : null}
          </Card>
        ) : null}

        {activeTab === "characters" ? (
          <Card title="人物设定">
            {characters.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {characters.map((character) => (
                  <EntitySetupCard key={character.id} entityType="character" entity={character} onPreviewImage={onPreviewImage} />
                ))}
              </div>
            ) : (
              <EmptyState label="还没有人物实体，先去解析剧本。" />
            )}
          </Card>
        ) : null}

        {activeTab === "environments" ? (
          <Card title="环境设定">
            {environments.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {environments.map((environment) => (
                  <EntitySetupCard key={environment.id} entityType="environment" entity={environment} onPreviewImage={onPreviewImage} />
                ))}
              </div>
            ) : (
              <EmptyState label="还没有环境实体，先去解析剧本。" />
            )}
          </Card>
        ) : null}

        {activeTab === "scenes" ? (
          <Card title="场景设定">
            {scenes.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {scenes.map((scene) => (
                  <EntitySetupCard key={scene.id} entityType="scene" entity={scene} onPreviewImage={onPreviewImage} />
                ))}
              </div>
            ) : (
              <EmptyState label="还没有场景实体，先去解析剧本。" />
            )}
          </Card>
        ) : null}

        {activeTab === "props" ? (
          <Card title="道具设定">
            {props.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {props.map((prop) => (
                  <EntitySetupCard key={prop.id} entityType="prop" entity={prop} onPreviewImage={onPreviewImage} />
                ))}
              </div>
            ) : (
              <EmptyState label="还没有道具实体，先去解析剧本。" />
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
