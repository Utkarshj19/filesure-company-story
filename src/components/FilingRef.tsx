/** A filing ID that opens the underlying record in the filing history. */
export default function FilingRef({ id }: { id: string }) {
  return (
    <a
      className="ref"
      href={`#filing-${id}`}
      title={`Open filing ${id}`}
      onClick={() => window.dispatchEvent(new CustomEvent('open-filing', { detail: id }))}
    >
      {id}
    </a>
  );
}

export const FilingRefs = ({ ids }: { ids: string[] }) => (
  <span className="refs">
    {ids.map((id) => (
      <FilingRef key={id} id={id} />
    ))}
  </span>
);
