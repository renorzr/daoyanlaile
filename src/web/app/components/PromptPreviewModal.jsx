export default function PromptPreviewModal({ title, prompt, error, onClose }) {
  if (!prompt && !error) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="relative w-full max-w-3xl rounded bg-white p-4" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="absolute right-3 top-3 rounded bg-black/70 px-3 py-1 text-sm text-white"
          onClick={onClose}
        >
          关闭
        </button>
        <h3 className="mb-3 text-lg font-semibold">{title}</h3>
        {error ? <div className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
        {prompt ? <pre className="max-h-[70vh] overflow-auto rounded bg-gray-50 p-4 text-sm whitespace-pre-wrap">{prompt}</pre> : null}
      </div>
    </div>
  );
}
