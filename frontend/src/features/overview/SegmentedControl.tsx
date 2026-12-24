interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({ label, value, options, onChange }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-md border border-line-strong bg-white p-0.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`cursor-pointer rounded px-3 py-1.5 text-xs font-medium transition-colors ${
            value === option.id ? "bg-ink text-white" : "text-muted hover:bg-wash hover:text-ink"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
