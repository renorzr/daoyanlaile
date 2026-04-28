export default function PromptPreviewModal({ title, prompt, error, referenceImages = [], confirmLabel, onConfirm, onClose }) {
  if (!prompt && !error && referenceImages.length === 0) {
    return null;
  }

  const confirmMode = typeof onConfirm === "function";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="relative w-full max-w-3xl rounded bg-white p-4" onClick={(event) => event.stopPropagation()}>
        {!confirmMode ? (
          <button
            type="button"
            className="absolute right-3 top-3 rounded bg-black/70 px-3 py-1 text-sm text-white"
            onClick={onClose}
          >
            关闭
          </button>
        ) : null}
        <h3 className="mb-3 text-lg font-semibold">{title}</h3>
        {error ? <div className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
        {referenceImages.length > 0 ? (
          <div className="mb-4">
            <div className="mb-2 text-sm font-medium">引用参考图</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {referenceImages.map((image, index) => {
                const roleLabel = image.role === "environment" ? "环境" : image.role === "character" ? "人物" : image.role === "prop" ? "道具" : "分镜图";
                return (
                  <div key={`${image.imageUrl}-${index}`} className="overflow-hidden rounded border bg-white">
                    <div className="aspect-video bg-gray-50">
                      <img src={image.imageUrl} alt={image.name ?? roleLabel} className="h-full w-full object-contain" />
                    </div>
                    <div className="space-y-1 p-3 text-xs text-gray-600">
                      <div className="font-medium text-gray-900">{image.name ?? `未命名${roleLabel}`}</div>
                      <div>{roleLabel}</div>
                      {image.desc ? <div className="line-clamp-2">{image.desc}</div> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
        {prompt ? <pre className="max-h-[70vh] overflow-auto rounded bg-gray-50 p-4 text-sm whitespace-pre-wrap">{prompt}</pre> : null}
        {confirmMode ? (
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>
              取消
            </button>
            <button type="button" className="rounded bg-black px-3 py-2 text-sm text-white" onClick={onConfirm}>
              {confirmLabel ?? "确认生成"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
