export default function LabeledTextarea({ label, value, onChange }) {
  return (
    <label className="block">
      <div className="mb-1 text-sm font-medium">{label}</div>
      <textarea className="min-h-28 w-full rounded border p-3" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
