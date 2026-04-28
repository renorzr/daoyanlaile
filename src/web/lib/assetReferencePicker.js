function makeAssetItem(asset, sourceType, title, subtitle, extra = {}) {
  return {
    id: `${sourceType}:${asset.id}`,
    assetId: asset.id,
    asset,
    sourceType,
    title,
    subtitle,
    ...extra,
  };
}

export function buildReferencePickerGroups({ shots, currentShot, scenes, currentScene, characters, props, environment }) {
  const shotBySceneId = new Map();
  for (const shot of shots) {
    if (!shotBySceneId.has(shot.sceneId)) {
      shotBySceneId.set(shot.sceneId, []);
    }
    shotBySceneId.get(shot.sceneId).push(shot);
  }

  const currentShotItems = (currentShot.images ?? [])
    .filter((asset) => asset.status === "done" && asset.url)
    .map((asset) => makeAssetItem(asset, "shot", `分镜${currentShot.order}`, currentScene?.name ?? "当前分镜", { shotId: currentShot.id, sceneId: currentShot.sceneId }));

  const currentSceneGroups = (shotBySceneId.get(currentShot.sceneId) ?? [])
    .filter((shot) => shot.id !== currentShot.id)
    .map((shot) => ({
      id: `scene-shot:${shot.id}`,
      label: `分镜${shot.order}`,
      items: (shot.images ?? [])
        .filter((asset) => asset.status === "done" && asset.url)
        .map((asset) => makeAssetItem(asset, "shot", `分镜${shot.order}`, currentScene?.name ?? "当前场景", { shotId: shot.id, sceneId: shot.sceneId })),
    }))
    .filter((group) => group.items.length > 0);

  const otherSceneGroups = scenes
    .filter((scene) => scene.id !== currentShot.sceneId)
    .map((scene) => ({
      id: `scene:${scene.id}`,
      label: scene.name ?? `场景${scene.id}`,
      children: (shotBySceneId.get(scene.id) ?? [])
        .map((shot) => ({
          id: `scene:${scene.id}:shot:${shot.id}`,
          label: `分镜${shot.order}`,
          items: (shot.images ?? [])
            .filter((asset) => asset.status === "done" && asset.url)
            .map((asset) => makeAssetItem(asset, "shot", `分镜${shot.order}`, scene.name ?? `场景${scene.id}`, { shotId: shot.id, sceneId: shot.sceneId })),
        }))
        .filter((group) => group.items.length > 0),
    }))
    .filter((group) => group.children.length > 0);

  const characterItems = characters.flatMap((character) =>
    (character.referenceImages ?? [])
      .filter((asset) => asset.status === "done" && asset.url)
      .map((asset) => makeAssetItem(asset, "character", character.name, character.desc || "人物图")),
  );

  const propItems = props.flatMap((prop) =>
    (prop.referenceImages ?? [])
      .filter((asset) => asset.status === "done" && asset.url)
      .map((asset) => makeAssetItem(asset, "prop", prop.name, prop.desc || "道具图")),
  );

  const environmentItems = (environment?.referenceImages ?? [])
    .filter((asset) => asset.status === "done" && asset.url)
    .map((asset) => makeAssetItem(asset, "environment", environment?.name ?? "环境背景", environment?.desc || "环境背景图"));

  return [
    { id: "current-shot", label: "当前分镜", items: currentShotItems },
    { id: "current-scene", label: "当前场景其它分镜", children: currentSceneGroups },
    { id: "other-scenes", label: "其它场景", children: otherSceneGroups },
    { id: "characters", label: "人物", items: characterItems },
    { id: "props", label: "道具", items: propItems },
    { id: "environment", label: "环境背景图", items: environmentItems },
  ];
}
