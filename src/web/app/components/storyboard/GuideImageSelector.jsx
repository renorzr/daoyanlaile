import { getSelectedAsset } from "../../lib/projectView.js";

export default function GuideImageSelector({ label, images, selectedId, onSelect, onClear, onPreviewImage }) {
  const selectedAsset = getSelectedAsset(images, selectedId);

  return (
    <div className="rounded border p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-sm font-medium">{label}</div>
        <button type="button" className="text-xs text-gray-500" onClick={onClear}>
          清空
        </button>
      </div>
      {selectedAsset ? (
        <button
          type="button"
          className="mb-2 block h-24 w-full overflow-hidden rounded bg-gray-50"
          onClick={() => onPreviewImage(selectedAsset)}
        >
          <img src={selectedAsset.url} alt={label} className="h-full w-full object-contain" />
        </button>
      ) : (
        <div className="mb-2 flex h-24 items-center justify-center rounded bg-gray-100 text-xs text-gray-400">未设置</div>
      )}
      <div className="flex gap-2 overflow-x-auto">
        {images.length > 0 ? (
          images.map((asset) => (
            <button
              key={asset.id}
              type="button"
              className={`relative shrink-0 overflow-hidden rounded border bg-gray-50 ${
                selectedId === asset.id ? "ring-2 ring-black" : "border-gray-200"
              }`}
              onClick={() => onPreviewImage(asset)}
            >
              <img src={asset.url} alt={label} className="h-14 w-14 object-contain" />
              {selectedId === asset.id ? (
                <div className="absolute left-1 top-1 rounded bg-black px-1.5 py-0.5 text-[10px] text-white">已应用</div>
              ) : null}
            </button>
          ))
        ) : (
          <div className="text-xs text-gray-400">当前分镜还没有可用图片</div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {images.map((asset) => (
          <button
            key={`${label}-${asset.id}`}
            type="button"
            className={`rounded px-2 py-1 text-xs ${selectedId === asset.id ? "bg-black text-white" : "bg-gray-200 text-gray-700"}`}
            onClick={() => onSelect(asset.id)}
          >
            {selectedId === asset.id ? "已应用" : "设为应用"}
          </button>
        ))}
      </div>
    </div>
  );
}
