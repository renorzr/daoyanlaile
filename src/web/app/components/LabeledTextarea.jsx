import { useEffect, useState } from "react";

export default function LabeledTextarea({ label, value, onCommit }) {
  const [draft, setDraft] = useState(value ?? "");

  useEffect(() => {
    setDraft(value ?? "");
  }, [value]);

  return (
    <label className="block">
      <div className="mb-1 text-sm font-medium">{label}</div>
      <textarea
        className="min-h-28 w-full rounded border p-3"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => onCommit(draft)}
      />
    </label>
  );
}
