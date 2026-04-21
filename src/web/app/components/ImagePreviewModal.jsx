export default function ImagePreviewModal({ asset, onClose }) {
  if (!asset?.url) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="relative max-h-full max-w-6xl" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="absolute right-2 top-2 z-10 rounded bg-black/70 px-3 py-1 text-sm text-white"
          onClick={onClose}
        >
          关闭
        </button>
        <img src={asset.url} alt="preview" className="max-h-[90vh] max-w-full rounded bg-white object-contain" />
      </div>
    </div>
  );
}
