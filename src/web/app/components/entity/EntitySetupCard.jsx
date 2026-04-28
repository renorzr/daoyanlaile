import { useEffect, useRef, useState } from "react";

import { previewReferencePrompt } from "../../../lib/taskApi.js";
import { useStoryboardStore } from "../../../store/storyboardStore.js";
import AssetCard from "../AssetCard.jsx";
import EmptyState from "../EmptyState.jsx";
import EnvironmentPanoramaGenerateModal from "./EnvironmentPanoramaGenerateModal.jsx";
import PanoramaCameraModal from "../panorama/PanoramaCameraModal.jsx";
import PromptPreviewModal from "../PromptPreviewModal.jsx";

function getCharacterLinkedProps(entity, props) {
  const selectedPropIds = entity.propIds ?? [];
  return props.filter((prop) => selectedPropIds.includes(prop.id));
}

export default function EntitySetupCard({ entityType, entity, onPreviewImage }) {
  const generateEntityReferenceImage = useStoryboardStore((state) => state.generateEntityReferenceImage);
  const removeEntityReferenceAsset = useStoryboardStore((state) => state.removeEntityReferenceAsset);
  const selectEntityReferenceAsset = useStoryboardStore((state) => state.selectEntityReferenceAsset);
  const selectEnvironmentPanoramaAsset = useStoryboardStore((state) => state.selectEnvironmentPanoramaAsset);
  const createEnvironmentBackgroundImage = useStoryboardStore((state) => state.createEnvironmentBackgroundImage);
  const previewEnvironmentPanoramaPrompt = useStoryboardStore((state) => state.previewEnvironmentPanoramaPrompt);
  const generateEnvironmentPanorama = useStoryboardStore((state) => state.generateEnvironmentPanorama);
  const getEnvironmentPanoramaRegenerateConfig = useStoryboardStore((state) => state.getEnvironmentPanoramaRegenerateConfig);
  const retryEnvironmentPanorama = useStoryboardStore((state) => state.retryEnvironmentPanorama);
  const updateEntityField = useStoryboardStore((state) => state.updateEntityField);
  const commitEntityField = useStoryboardStore((state) => state.commitEntityField);
  const environments = useStoryboardStore((state) => state.environments);
  const characters = useStoryboardStore((state) => state.characters);
  const props = useStoryboardStore((state) => state.props);
  const generating = (entityType === "environment" ? entity.panoramaImages : entity.referenceImages ?? []).some(
    (asset) => asset.status === "pending" || asset.status === "running",
  );
  const selectedCharacterIds = entity.characterIds ?? [];
  const selectedPropIds = entity.propIds ?? [];
  const sceneGenerationIssue = "";
  const generateDisabled = entityType === "scene" ? true : generating || Boolean(sceneGenerationIssue);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [promptPreview, setPromptPreview] = useState({ prompt: "", error: "" });
  const [nameDraft, setNameDraft] = useState(entity.name ?? "");
  const [descDraft, setDescDraft] = useState(entity.desc ?? "");
  const [cameraAsset, setCameraAsset] = useState(null);
  const [panoramaModalOpen, setPanoramaModalOpen] = useState(false);
  const [panoramaModalSeed, setPanoramaModalSeed] = useState({ description: "", referenceAssetIds: [] });
  const actionMenuRef = useRef(null);

  useEffect(() => {
    setNameDraft(entity.name ?? "");
    setDescDraft(entity.desc ?? "");
  }, [entity.desc, entity.name]);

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
      characters: [],
      props:
        entityType === "character"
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
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => {
              updateEntityField(entityType, entity.id, "name", nameDraft);
              commitEntityField(entityType, entity.id, "name");
            }}
            placeholder="名称"
          />
          <textarea
            className="min-h-24 w-full rounded border px-3 py-2 text-sm text-gray-700"
            value={descDraft}
            onChange={(event) => setDescDraft(event.target.value)}
            onBlur={() => {
              updateEntityField(entityType, entity.id, "desc", descDraft);
              commitEntityField(entityType, entity.id, "desc");
            }}
            placeholder={entityType === "scene" ? "场景整体描述" : "描述"}
          />
          {entityType === "scene" ? (
            <div className="rounded border p-3 text-sm text-gray-700">
              <div className="mb-2 font-medium">关联环境</div>
              <select
                className="w-full rounded border px-3 py-2"
                value={entity.environmentId ?? ""}
                onChange={(event) => {
                  const nextValue = event.target.value ? Number(event.target.value) : undefined;
                  updateEntityField(entityType, entity.id, "environmentId", nextValue);
                  commitEntityField(entityType, entity.id, "environmentId");
                }}
              >
                <option value="">未关联环境</option>
                {environments.map((environment) => (
                  <option key={environment.id} value={environment.id}>
                    {environment.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <div ref={actionMenuRef} className="relative flex items-start gap-2">
          {entityType !== "scene" && entityType !== "environment" ? (
          <button
            className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
            onClick={() => generateEntityReferenceImage(entityType, entity.id)}
            disabled={generateDisabled}
            title={sceneGenerationIssue || undefined}
          >
            {generating ? "生成中..." : entityType === "environment" ? "生成环境图" : "生成参考图"}
          </button>
          ) : null}
          {entityType !== "scene" ? (
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm text-gray-700"
            onClick={() => setIsActionMenuOpen((value) => !value)}
            aria-label="更多操作"
          >
            v
          </button>
          ) : null}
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
      {entityType === "environment" ? (
        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">全景图</div>
                  <div className="text-xs text-gray-500">生成 360 全景环境图时使用弹窗里的生成描述。卡片描述只作为设定参考，点击图片进入相机拍摄背景图。</div>
                </div>
              <button
                type="button"
                className="rounded bg-black px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-gray-300"
                onClick={() => {
                  setPanoramaModalSeed({ description: entity.lastPanoramaDescription ?? "", referenceAssetIds: [] });
                  setPanoramaModalOpen(true);
                }}
                disabled={generateDisabled}
                title={sceneGenerationIssue || undefined}
              >
                {generating ? "生成中..." : "生成全景图"}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {(entity.panoramaImages ?? []).map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  isSelected={entity.selectedPanoramaImageId === asset.id}
                  mediaType="image"
                  selectLabel="设为主全景图"
                  onSelect={() => asset.status === "done" && selectEnvironmentPanoramaAsset(entity.id, asset.id)}
                  onDelete={() => removeEntityReferenceAsset(entityType, entity.id, asset.id)}
                  onPreview={() => asset.url && setCameraAsset(asset)}
                  menuActions={[
                    ...(asset.status === "done"
                      ? [
                          {
                            label: "重新生成",
                            disabled: !asset.taskId,
                            onClick: async () => {
                              try {
                                const config = await getEnvironmentPanoramaRegenerateConfig(entity.id, asset.id);
                                setPanoramaModalSeed({
                                  description: config.description ?? "",
                                  referenceAssetIds: config.referenceAssetIds ?? [],
                                });
                                setPanoramaModalOpen(true);
                              } catch (error) {
                                window.alert(error instanceof Error ? error.message : "找不到这张全景图的原始生成参数");
                              }
                            },
                          },
                        ]
                      : []),
                    ...(asset.status === "failed"
                      ? [
                          {
                            label: "重试生成",
                            disabled: !asset.taskId,
                            onClick: async () => {
                              try {
                                await retryEnvironmentPanorama(entity.id, asset.id);
                              } catch (error) {
                                window.alert(error instanceof Error ? error.message : "重试生成失败");
                              }
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              ))}
              {(entity.panoramaImages ?? []).length === 0 ? <EmptyState label="暂无全景图，先生成一张。" /> : null}
            </div>
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">背景图</div>
            <div className="mb-2 text-xs text-gray-500">背景图会像现在的环境图一样，被分镜参考图、首帧、尾帧和视频参考模式使用。</div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {(entity.referenceImages ?? []).map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  isSelected={entity.selectedReferenceImageId === asset.id}
                  mediaType="image"
                  selectLabel="设为默认背景图"
                  onSelect={() => asset.status === "done" && selectEntityReferenceAsset(entityType, entity.id, asset.id)}
                  onDelete={() => removeEntityReferenceAsset(entityType, entity.id, asset.id)}
                  onPreview={() => asset.url && onPreviewImage(asset)}
                />
              ))}
              {(entity.referenceImages ?? []).length === 0 ? <EmptyState label="还没有背景图，先打开全景相机拍一张。" /> : null}
            </div>
          </div>
        </div>
      ) : null}
      {entityType !== "scene" && entityType !== "environment" ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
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
      </div> : null}
      {entityType === "scene" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-sm font-medium">关联人物</div>
            <div className="mb-2 text-xs text-gray-500">用于该场景的分镜拆解，不影响场景环境图生成。</div>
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
      <PanoramaCameraModal
        asset={cameraAsset}
        open={Boolean(cameraAsset)}
        environmentName={entity.name ?? "环境"}
        onClose={() => setCameraAsset(null)}
        onCapture={async (imageBase64) => {
          await createEnvironmentBackgroundImage(entity.id, imageBase64);
        }}
      />
      {entityType === "environment" ? (
        <EnvironmentPanoramaGenerateModal
          open={panoramaModalOpen}
          environment={entity}
          environments={environments}
          initialDescription={panoramaModalSeed.description}
          initialReferenceAssetIds={panoramaModalSeed.referenceAssetIds}
          onClose={() => setPanoramaModalOpen(false)}
          onPreviewImage={onPreviewImage}
          onPreviewPrompt={(desc, referenceAssetIds) => previewEnvironmentPanoramaPrompt(entity.id, desc, referenceAssetIds)}
          onGenerate={(desc, referenceAssetIds) => generateEnvironmentPanorama(entity.id, desc, referenceAssetIds)}
        />
      ) : null}
    </div>
  );
}
