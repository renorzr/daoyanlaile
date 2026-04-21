export function getSelectedAsset(assets, selectedId) {
  return assets.find((asset) => asset.id === selectedId);
}

export function isGenerating(assets) {
  return assets.some((asset) => asset.status === "pending" || asset.status === "running");
}

export function toPersistableProject(state) {
  return {
    scriptText: state.scriptText,
    styleGuide: state.styleGuide,
    characters: state.characters,
    scenes: state.scenes,
    props: state.props,
    shots: state.shots,
  };
}
