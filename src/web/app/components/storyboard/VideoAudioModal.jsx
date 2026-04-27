import { useEffect, useState } from "react";

export default function VideoAudioModal({ open, asset, onClose, onSubmit }) {
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setPrompt("");
      setError("");
      setSubmitting(false);
    }
  }, [open, asset?.id]);

  if (!open || !asset) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-lg bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 text-lg font-semibold">生成音效</div>
        <div className="mb-2 text-sm text-gray-600">可留空，留空时直接让模型为当前视频补足环境/动作音效。</div>
        <textarea
          className="min-h-32 w-full rounded border p-3 text-sm"
          placeholder="例如：风声夹杂木门轻响，脚步踩过石地，远处稀疏鸟鸣"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
        {error ? <div className="mt-3 text-sm text-red-600">{error}</div> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rounded border px-4 py-2 text-sm" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            type="button"
            className="rounded bg-black px-4 py-2 text-sm text-white disabled:bg-gray-300"
            disabled={submitting}
            onClick={async () => {
              const nextPrompt = prompt;
              setSubmitting(true);
              setError("");
              onClose();
              try {
                await onSubmit(nextPrompt);
              } catch (submitError) {
                setError(submitError instanceof Error ? submitError.message : "音效生成失败");
              } finally {
                setSubmitting(false);
              }
            }}
          >
            {submitting ? "生成中..." : "确定"}
          </button>
        </div>
      </div>
    </div>
  );
}
