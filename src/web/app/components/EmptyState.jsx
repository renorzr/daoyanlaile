export default function EmptyState({ label }) {
  return (
    <div className="flex min-h-40 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-sm text-gray-500">
      {label}
    </div>
  );
}
