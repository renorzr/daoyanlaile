import { useEffect, useRef, useState } from "react";

import { previewReferencePrompt } from "../../../lib/taskApi.js";
import { useStoryboardStore } from "../../../store/storyboardStore.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import PromptPreviewModal from "../PromptPreviewModal.jsx";

function getSceneGenerationIssue(entity, characters, props) {
  const selectedCharacterIds = entity.characterIds ?? [];
  const selectedPropIds = entity.propIds ?? [];

  if (selectedCharacterIds.length === 0 && selectedPropIds.length === 0) {
    return "生成场景图前，至少要关联一个人物或道具。";
  }

  const missingCharacters = selectedCharacterIds.flatMap((characterId) => {
    const character = characters.find((item) => item.id === characterId);
    const hasReference = (character?.referenceImages ?? []).some(
      (asset) => asset.id === character?.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return hasReference ? [] : [character?.name ?? `人物${characterId}`];
  });

  const missingProps = selectedPropIds.flatMap((propId) => {
    const prop = props.find((item) => item.id === propId);
    const hasReference = (prop?.referenceImages ?? []).some(
      (asset) => asset.id === prop?.selectedReferenceImageId && asset.status === "done" && asset.url,
    );

    return hasReference ? [] : [prop?.name ?? `道具${propId}`];
  });

  const missingNames = [...missingCharacters, ...missingProps];
  return missingNames.length > 0 ? `这些关联实体还没有已应用参考图：${missingNames.join("、")}` : "";
}

function getCharacterLinkedProps(entity, props) {
  const selectedPropIds = entity.propIds ?? [];
  return props.filter((prop) => selectedPropIds.includes(prop.id));
}

export default function EntitySetupCard({ entityType, entity, onPreviewImage }) {
  const generateEntityReferenceImage = useStoryboardStore((state) => state.generateEntityReferenceImage);
  const removeEntityReferenceAsset = useStoryboardStore((state) => state.removeEntityReferenceAsset);
  const selectEntityReferenceAsset = useStoryboardStore((state) => state.selectEntityReferenceAsset);
  const updateEntityField = useStoryboardStore((state) => state.updateEntityField);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const generating = (entity.referenceImages ?? []).some(
    (asset) => asset.status === "pending" || asset.status === "running",
  );
  const selectedCharacterIds = entity.characterIds ?? [];
  const selectedPropIds = entity.propIds ?? [];
  const sceneGenerationIssue = entityType === "scene" ? getSceneGenerationIssue(entity, characters, props) : "";
  const generateDisabled = generating || Boolean(sceneGenerationIssue);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [promptPreview, setPromptPreview] = useState({ prompt: "", error: "" });
  const actionMenuRef = useRef(null);

  useEffect(() => {
    if (!isActionMenuOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(event.target)) {
        setIsActionMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [isActionMenuOpen]);

  function toggleRelation(field, value) {
    const current = field === "characterIds" ? selectedCharacterIds : selectedPropIds;
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    updateEntityField(entityType, entity.id, field, next);
  }

  function buildReferencePayload() {
    return {
      entityType,
      name: entity.name ?? `entity-${entity.id}`,
      desc: entity.desc,
      styleGuide: useStoryboardStore.getState().styleGuide,
      characters:
        entityType === "scene"
          ? selectedCharacterIds.map((characterId) => {
              const character = characters.find((item) => item.id === characterId);
              const selectedReference = character?.referenceImages?.find(
                (asset) => asset.id === character?.selectedReferenceImageId,
              );

              return {
                id: character?.id,
                name: character?.name ?? "",
                desc: character?.desc ?? "",
                imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
              };
            })
          : [],
      props:
        entityType === "scene"
          ? selectedPropIds.map((propId) => {
              const prop = props.find((item) => item.id === propId);
              const selectedReference = prop?.referenceImages?.find((asset) => asset.id === prop?.selectedReferenceImageId);

              return {
                id: prop?.id,
                name: prop?.name ?? "",
                desc: prop?.desc ?? "",
                imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
              };
            })
          : entityType === "character"
            ? selectedPropIds.map((propId) => {
                const prop = props.find((item) => item.id === propId);
                const selectedReference = prop?.referenceImages?.find((asset) => asset.id === prop?.selectedReferenceImageId);

                return {
                  id: prop?.id,
                  name: prop?.name ?? "",
                  desc: prop?.desc ?? "",
                  imageUrl: selectedReference?.status === "done" ? selectedReference.url : undefined,
                };
              })
          : [],
    };
  }

  async function handlePreviewPrompt() {
    const projectId = useStoryboardStore.getState().currentProjectId;
    if (!projectId) {
      setPromptPreview({ prompt: "", error: "请先选择短剧项目" });
      return;
    }

    setIsLoadingPreview(true);
    setPromptPreview({ prompt: "", error: "" });
    setIsActionMenuOpen(false);

    try {
      const result = await previewReferencePrompt(projectId, buildReferencePayload());
      setPromptPreview({ prompt: result.prompt ?? "", error: "" });
    } catch (error) {
      setPromptPreview({ prompt: "", error: error instanceof Error ? error.message : "提示词预览失败" });
    } finally {
      setIsLoadingPreview(false);
    }
  }

  return (
    <div className="rounded border p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex-1 space-y-3">
          <input
            className="w-full rounded border px-3 py-2 font-semibold"
            value={entity.name ?? ""}
            onChange={(event) => updateEntityField(entityType, entity.id, "name", event.target.value)}
            placeholder="名称"
          />
          <textarea
            className="min-h-24 w-full rounded border px-3 py-2 text-sm text-gray-700"
            value={entity.desc ?? ""}
            onChange={(event) => updateEntityField(entityType, entity.id, "desc", event.target.value)}
            placeholder="描述"
          />
          {entityType === "scene" ? (
            <div className="text-xs text-gray-500">
              场景描述可用 `[@char:id]` 和 `[@prop:id]` 引用关联实体，例如：`[@char:1]`腰上佩带的`[@prop:3]`，掉进江里。
            </div>
          ) : null}
        </div>
        <div ref={actionMenuRef} className="relative flex items-start gap-2">
          <button
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={() => generateEntityReferenceImage(entityType, entity.id)}
            disabled={generateDisabled}
            title={sceneGenerationIssue || undefined}
          >
            {generating ? "生成中..." : "生成参考图"}
          </button>
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm text-gray-700"
            onClick={() => setIsActionMenuOpen((value) => !value)}
            aria-label="更多操作"
          >
            v
          </button>
          {isActionMenuOpen ? (
            <div className="absolute right-0 top-11 z-10 min-w-36 rounded border bg-white py-1 text-sm shadow-lg">
              <button
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-gray-100 disabled:text-gray-400"
                onClick={handlePreviewPrompt}
                disabled={isLoadingPreview}
              >
                {isLoadingPreview ? "加载中..." : "预览提示词"}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {sceneGenerationIssue ? <div className="mb-3 text-sm text-amber-700">{sceneGenerationIssue}</div> : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {(entity.referenceImages ?? []).map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            isSelected={entity.selectedReferenceImageId === asset.id}
            mediaType="image"
            selectLabel="设为应用"
            onSelect={() => asset.status === "done" && selectEntityReferenceAsset(entityType, entity.id, asset.id)}
            onDelete={() => removeEntityReferenceAsset(entityType, entity.id, asset.id)}
            onPreview={() => asset.url && onPreviewImage(asset)}
          />
        ))}
        {(entity.referenceImages ?? []).length === 0 ? <EmptyState label="暂无参考图，先生成一张。" /> : null}
      </div>
      {entityType === "scene" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-sm font-medium">关联人物</div>
            <div className="mb-2 text-xs text-gray-500">场景图生成时必须选定关联实体，且这些实体都要有已应用参考图。</div>
            <div className="flex flex-wrap gap-2">
              {characters.map((character) => {
                const selected = selectedCharacterIds.includes(character.id);
                const hasReference = (character.referenceImages ?? []).some(
                  (asset) => asset.id === character.selectedReferenceImageId && asset.status === "done" && asset.url,
                );

                return (
                  <button
                    key={character.id}
                    type="button"
                    className={`rounded border px-3 py-2 text-sm ${
                      selected ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-700"
                    }`}
                    onClick={() => toggleRelation("characterIds", character.id)}
                  >
                    {character.name}
                    <span className={`ml-2 text-xs ${selected ? "text-gray-200" : "text-gray-500"}`}>
                      {hasReference ? "有参考图" : "仅文字"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-2 text-sm font-medium">关联道具</div>
            <div className="flex flex-wrap gap-2">
              {props.map((prop) => {
                const selected = selectedPropIds.includes(prop.id);
                const hasReference = (prop.referenceImages ?? []).some(
                  (asset) => asset.id === prop.selectedReferenceImageId && asset.status === "done" && asset.url,
                );

                return (
                  <button
                    key={prop.id}
                    type="button"
                    className={`rounded border px-3 py-2 text-sm ${
                      selected ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-700"
                    }`}
                    onClick={() => toggleRelation("propIds", prop.id)}
                  >
                    {prop.name}
                    <span className={`ml-2 text-xs ${selected ? "text-gray-200" : "text-gray-500"}`}>
                      {hasReference ? "有参考图" : "仅文字"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
      {entityType === "character" ? (
        <div className="mt-4">
          <div className="mb-2 text-sm font-medium">关联道具</div>
          <div className="mb-2 text-xs text-gray-500">例如人物总是带着的笔记本、佩剑、背包等固定道具。</div>
          <div className="flex flex-wrap gap-2">
            {props.map((prop) => {
              const selected = selectedPropIds.includes(prop.id);
              const hasReference = (prop.referenceImages ?? []).some(
                (asset) => asset.id === prop.selectedReferenceImageId && asset.status === "done" && asset.url,
              );

              return (
                <button
                  key={prop.id}
                  type="button"
                  className={`rounded border px-3 py-2 text-sm ${
                    selected ? "border-black bg-black text-white" : "border-gray-300 bg-white text-gray-700"
                  }`}
                  onClick={() => toggleRelation("propIds", prop.id)}
                >
                  {prop.name}
                  <span className={`ml-2 text-xs ${selected ? "text-gray-200" : "text-gray-500"}`}>
                    {hasReference ? "有参考图" : "仅文字"}
                  </span>
                </button>
              );
            })}
          </div>
          {getCharacterLinkedProps(entity, props).length > 0 ? (
            <div className="mt-2 text-xs text-gray-500">
              当前已关联：{getCharacterLinkedProps(entity, props).map((prop) => prop.name).join("、")}
            </div>
          ) : null}
        </div>
      ) : null}
      <PromptPreviewModal
        title="参考图提示词预览"
        prompt={promptPreview.prompt}
        error={promptPreview.error}
        onClose={() => setPromptPreview({ prompt: "", error: "" })}
      />
    </div>
  );
}
