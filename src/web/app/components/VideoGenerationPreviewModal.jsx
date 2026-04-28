export default function VideoGenerationPreviewModal({ data, error, confirmLabel, onConfirm, onClose }) {
  if (!data && !error) {
    return null;
  }

  const referenceImages = data?.referenceImages ?? [];
  const confirmMode = typeof onConfirm === "function";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="relative w-full max-w-5xl rounded bg-white p-4" onClick={(event) => event.stopPropagation()}>
        {!confirmMode ? (
          <button
            type="button"
            className="absolute right-3 top-3 rounded bg-black/70 px-3 py-1 text-sm text-white"
            onClick={onClose}
          >
            关闭
          </button>
        ) : null}
        <h3 className="mb-3 text-lg font-semibold">视频生成参数预览</h3>
        {error ? <div className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
        {data ? (
          <div className="space-y-4">
            <div className="grid gap-3 lg:grid-cols-4">
              <InfoCard label="模式" value={data.mode} />
              <InfoCard label="时长" value={`${data.duration}s`} />
              <InfoCard label="比例" value={data.aspectRatio} />
              <InfoCard label="声音" value={data.sound} />
            </div>

            <section>
              <div className="mb-2 text-sm font-medium">提示词</div>
              <pre className="max-h-[40vh] overflow-auto rounded bg-gray-50 p-4 text-sm whitespace-pre-wrap">{data.prompt}</pre>
            </section>

            <section>
              <div className="mb-2 text-sm font-medium">参考图</div>
              {referenceImages.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {referenceImages.map((item, index) => (
                    <ImageCard key={`${item.imageUrl}-${index}`} label={`<<<image_${index + 1}>>>`} name={item.name} imageUrl={item.imageUrl} />
                  ))}
                </div>
              ) : (
                <div className="rounded bg-gray-50 p-3 text-sm text-gray-500">未设置参考图</div>
              )}
            </section>

            <div className="grid gap-3 lg:grid-cols-2">
              <section>
                <div className="mb-2 text-sm font-medium">首帧</div>
                {data.firstFrame ? (
                  <ImageCard label="首帧" name={data.firstFrame.name} imageUrl={data.firstFrame.imageUrl} />
                ) : (
                  <div className="rounded bg-gray-50 p-3 text-sm text-gray-500">未设置</div>
                )}
              </section>
              <section>
                <div className="mb-2 text-sm font-medium">尾帧</div>
                {data.lastFrame ? (
                  <ImageCard label="尾帧" name={data.lastFrame.name} imageUrl={data.lastFrame.imageUrl} />
                ) : (
                  <div className="rounded bg-gray-50 p-3 text-sm text-gray-500">未设置</div>
                )}
              </section>
            </div>
          </div>
        ) : null}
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

function InfoCard({ label, value }) {
  return (
    <div className="rounded border p-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="mt-1 text-sm font-medium">{value}</div>
    </div>
  );
}

function ImageCard({ label, name, imageUrl }) {
  return (
    <div className="rounded border p-3">
      <div className="mb-2 text-xs text-gray-500">{label}</div>
      <div className="mb-2 text-sm font-medium">{name}</div>
      <div className="flex h-28 items-center justify-center overflow-hidden rounded bg-gray-50">
        <img src={imageUrl} alt={name} className="h-full w-full object-contain" />
      </div>
    </div>
  );
}
