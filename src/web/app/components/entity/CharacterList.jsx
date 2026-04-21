import EntityCard from "./EntityCard.jsx";

export default function CharacterList({ characters, onPreviewImage }) {
  return (
    <section>
      <h3 className="mb-2 font-semibold">人物</h3>
      <div className="grid gap-3 lg:grid-cols-2">
        {characters.map((character) => (
          <EntityCard
            key={character.id}
            title={character.name}
            assets={character.referenceImages ?? []}
            selectedId={character.selectedReferenceImageId}
            onPreviewImage={onPreviewImage}
          />
        ))}
      </div>
    </section>
  );
}
