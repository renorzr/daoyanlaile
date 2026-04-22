export function getSelectedAsset(assets, selectedId) {
  return assets.find((asset) => asset.id === selectedId);
}

export function isGenerating(assets) {
  return assets.some((asset) => asset.status === "pending" || asset.status === "running");
}
