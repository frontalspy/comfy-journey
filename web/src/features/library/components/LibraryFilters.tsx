import { Icon } from "../../../components/Icon";

export interface LibraryFilterState {
  search: string;
  kind: "all" | "image" | "video" | "audio";
  favourite: boolean;
}

interface LibraryFiltersProps {
  filters: LibraryFilterState;
  selecting: boolean;
  onChange: (next: LibraryFilterState) => void;
  onToggleSelecting: () => void;
}

const KINDS: { value: LibraryFilterState["kind"]; label: string }[] = [
  { value: "all", label: "All" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "audio", label: "Voices" },
];

export function LibraryFilters({
  filters,
  selecting,
  onChange,
  onToggleSelecting,
}: LibraryFiltersProps) {
  return (
    <search className="filters">
      <label className="sr-only" htmlFor="library-search">
        Search prompts
      </label>
      <input
        id="library-search"
        className="input"
        type="search"
        placeholder="Search prompts"
        value={filters.search}
        onChange={(event) => onChange({ ...filters, search: event.target.value })}
      />
      <fieldset className="seg" aria-label="Type">
        {KINDS.map((kind) => (
          <button
            key={kind.value}
            type="button"
            aria-pressed={filters.kind === kind.value}
            onClick={() => onChange({ ...filters, kind: kind.value })}
          >
            {kind.label}
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className="chip"
        aria-pressed={filters.favourite}
        onClick={() => onChange({ ...filters, favourite: !filters.favourite })}
      >
        <Icon name="heart" size={16} filled={filters.favourite} /> Favourites
      </button>
      <button type="button" className="chip" aria-pressed={selecting} onClick={onToggleSelecting}>
        <Icon name="check" size={16} /> Select
      </button>
    </search>
  );
}
