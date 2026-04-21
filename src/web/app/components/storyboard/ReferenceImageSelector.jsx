import { getSelectedAsset } from "../../lib/projectView.js";

export default function ReferenceImageSelector({ label, images, selectedIds, onToggle, onPreviewImage }) {
  const selectedAssets = selectedIds.map((assetId) => getSelectedAsset(images, assetId)).filter(Boolean);

  return (
    <div className="rounded border p-3">
      <div className="mb-2 text-sm font-medium">{label}</div>
      {selectedAssets.length > 0 ? (
        <div className="mb-2 grid grid-cols-3 gap-2">
          {selectedAssets.map((asset, index) => (
            <div key={asset.id} className="relative overflow-hidden rounded border">
              <button type="button" className="block h-20 w-full bg-gray-50" onClick={() => onPreviewImage(asset)}>
                <img src={asset.url} alt={`${label}-${index + 1}`} className="h-full w-full object-contain" />
              </button>
              <div className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                image_{index + 1}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mb-2 flex h-24 items-center justify-center rounded bg-gray-100 text-xs text-gray-400">未设置参考图</div>
      )}
      <div className="flex gap-2 overflow-x-auto">
        {images.length > 0 ? (
          images.map((asset) => (
            <button
              key={asset.id}
              type="button"
              className={`relative shrink-0 overflow-hidden rounded border bg-gray-50 ${
                selectedIds.includes(asset.id) ? "ring-2 ring-black" : "border-gray-200"
              }`}
              onClick={() => onPreviewImage(asset)}
            >
              <img src={asset.url} alt={label} className="h-14 w-14 object-contain" />
              {selectedIds.includes(asset.id) ? (
                <div className="absolute left-1 top-1 rounded bg-black px-1.5 py-0.5 text-[10px] text-white">已选</div>
              ) : null}
            </button>
          ))
        ) : (
          <div className="text-xs text-gray-400">当前分镜还没有可用图片</div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {images.map((asset) => {
          const selected = selectedIds.includes(asset.id);
          return (
            <button
              key={`${label}-${asset.id}`}
              type="button"
              className={`rounded px-2 py-1 text-xs ${selected ? "bg-black text-white" : "bg-gray-200 text-gray-700"}`}
              onClick={() => onToggle(asset.id)}
            >
              {selected ? "取消" : "加入参考图"}
            </button>
          );
        })}
      </div>
    </div>
  );
}
