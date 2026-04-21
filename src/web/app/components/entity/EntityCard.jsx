export default function EntityCard({ title, assets, selectedId, onPreviewImage }) {
  return (
    <div className="rounded border p-3">
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="flex gap-2 overflow-x-auto">
        {assets.length > 0 ? (
          assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              className={`relative shrink-0 overflow-hidden rounded border bg-gray-50 ${
                selectedId === asset.id ? "ring-2 ring-black" : "border-gray-200"
              }`}
              onClick={() => asset.url && onPreviewImage(asset)}
            >
              <img src={asset.url} alt={title} className="h-16 w-16 object-contain" />
              {selectedId === asset.id ? (
                <div className="absolute left-1 top-1 rounded bg-black px-1.5 py-0.5 text-[10px] text-white">已应用</div>
              ) : null}
            </button>
          ))
        ) : (
          <div className="text-xs text-gray-400">暂无参考图</div>
        )}
      </div>
    </div>
  );
}
