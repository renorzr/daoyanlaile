import { useEffect, useRef, useState } from "react";

import LoadingCard from "./LoadingCard.jsx";

export default function AssetCard({
  asset,
  isSelected,
  mediaType,
  onSelect,
  onDelete,
  onPreview,
  subtitle,
  selectLabel = "设为应用",
}) {
  const selectable = asset.status === "done";
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!isMenuOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [isMenuOpen]);

  return (
    <div className={`group overflow-hidden rounded border bg-white ${isSelected ? "ring-2 ring-black" : "border-gray-200"}`}>
      <div className="relative">
        {asset.status === "done" && mediaType === "image" && (
          <button type="button" className="block h-40 w-full bg-gray-50" onClick={onPreview}>
            <img src={asset.url} alt="generated" className="h-full w-full object-contain" />
          </button>
        )}

        {asset.status === "done" && mediaType === "video" && (
          <video src={asset.url} className="h-48 w-full bg-black object-cover" controls />
        )}

        {asset.status !== "done" && <LoadingCard asset={asset} mediaType={mediaType} />}

        {isSelected && asset.status === "done" ? (
          <div className="absolute left-2 top-2 rounded bg-black px-2 py-1 text-xs text-white">已应用</div>
        ) : null}

        <div ref={menuRef} className="absolute right-2 top-2">
          <button
            type="button"
            className={`rounded bg-black/70 px-2 py-1 text-xs text-white ${
              isMenuOpen ? "opacity-100" : "opacity-0 transition group-hover:opacity-100"
            }`}
            onClick={(event) => {
              event.stopPropagation();
              setIsMenuOpen((value) => !value);
            }}
            aria-label="更多"
          >
            ...
          </button>
          {isMenuOpen ? (
            <div className="absolute right-0 top-8 z-10 min-w-28 rounded border bg-white py-1 text-sm shadow-lg">
              {selectable ? (
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left hover:bg-gray-100 disabled:text-gray-400"
                  disabled={isSelected}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect();
                    setIsMenuOpen(false);
                  }}
                >
                  {isSelected ? "已应用" : selectLabel}
                </button>
              ) : null}
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-red-600 hover:bg-gray-100"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete();
                  setIsMenuOpen(false);
                }}
              >
                删除
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <div className="space-y-1 p-3 text-sm">
        <div className="font-medium">{mediaType === "image" ? "图片候选" : "视频候选"}</div>
        <div className="text-xs uppercase tracking-wide text-gray-500">{asset.status}</div>
        {subtitle ? <div className="text-xs text-gray-500">{subtitle}</div> : null}
      </div>
    </div>
  );
}
