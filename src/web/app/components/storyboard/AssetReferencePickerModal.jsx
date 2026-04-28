function renderItem(item, mode, selectedAssetIds, onToggle, allowItem, onPreviewImage) {
  const disabled = !allowItem(item);
  const checked = selectedAssetIds.includes(item.assetId);

  return (
    <label
      key={item.id}
      className={`flex items-start gap-3 rounded border p-2 ${disabled ? "bg-gray-50 text-gray-400" : "bg-white"}`}
    >
      <input
        type={mode === "single" ? "radio" : "checkbox"}
        name={mode === "single" ? "asset-reference-single" : undefined}
        checked={checked}
        disabled={disabled}
        onChange={() => onToggle(item.assetId)}
      />
      <button type="button" className="aspect-video w-28 overflow-hidden rounded bg-gray-50" onClick={() => onPreviewImage(item.asset)} disabled={disabled}>
        <img src={item.asset.url} alt={item.title} className="h-full w-full object-contain" />
      </button>
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium text-gray-900">{item.title}</div>
        <div className="text-xs text-gray-500">{item.subtitle}</div>
      </div>
    </label>
  );
}

function GroupTree({ group, mode, selectedAssetIds, onToggle, allowItem, onPreviewImage }) {
  if (group.items?.length) {
    return (
      <details open className="rounded border bg-gray-50 p-3">
        <summary className="cursor-pointer text-sm font-medium">{group.label}</summary>
        <div className="mt-3 space-y-2">
          {group.items.map((item) => renderItem(item, mode, selectedAssetIds, onToggle, allowItem, onPreviewImage))}
        </div>
      </details>
    );
  }

  if (group.children?.length) {
    return (
      <details open className="rounded border bg-gray-50 p-3">
        <summary className="cursor-pointer text-sm font-medium">{group.label}</summary>
        <div className="mt-3 space-y-3">
          {group.children.map((child) => (
            <GroupTree
              key={child.id}
              group={child}
              mode={mode}
              selectedAssetIds={selectedAssetIds}
              onToggle={onToggle}
              allowItem={allowItem}
              onPreviewImage={onPreviewImage}
            />
          ))}
        </div>
      </details>
    );
  }

  return null;
}

export default function AssetReferencePickerModal({
  open,
  title,
  groups,
  mode = "multiple",
  selectedAssetIds,
  onToggle,
  allowItem = () => true,
  onClose,
  onConfirm,
  onPreviewImage,
}) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-xl bg-white p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">{title}</h3>
          <div className="flex gap-2">
            <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>取消</button>
            <button type="button" className="rounded bg-black px-3 py-2 text-sm text-white" onClick={onConfirm}>确定</button>
          </div>
        </div>
        <div className="space-y-3">
          {groups.map((group) => (
            <GroupTree
              key={group.id}
              group={group}
              mode={mode}
              selectedAssetIds={selectedAssetIds}
              onToggle={onToggle}
              allowItem={allowItem}
              onPreviewImage={onPreviewImage}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
