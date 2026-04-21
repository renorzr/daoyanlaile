export default function Card({ title, children }) {
  return (
    <div className="rounded border p-4">
      <h2 className="mb-2 font-bold">{title}</h2>
      {children}
    </div>
  );
}
