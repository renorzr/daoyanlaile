import EntityCard from "./EntityCard.jsx";

export default function PropList({ props, onPreviewImage }) {
  return (
    <section>
      <h3 className="mb-2 font-semibold">道具</h3>
      <div className="grid gap-3 lg:grid-cols-2">
        {props.map((prop) => (
          <EntityCard
            key={prop.id}
            title={prop.name}
            assets={prop.referenceImages ?? []}
            selectedId={prop.selectedReferenceImageId}
            onPreviewImage={onPreviewImage}
          />
        ))}
      </div>
    </section>
  );
}
