import { useState, useEffect, useCallback } from "react";
import { Search } from "lucide-react";

interface SearchInputProps {
  onSearch: (query: string) => void;
  placeholder?: string;
  debounceMs?: number;
}

export default function SearchInput({
  onSearch,
  placeholder = "Search...",
  debounceMs = 300,
}: SearchInputProps) {
  const [value, setValue] = useState("");

  const debouncedSearch = useCallback(
    (query: string) => {
      const timer = setTimeout(() => onSearch(query), debounceMs);
      return () => clearTimeout(timer);
    },
    [onSearch, debounceMs],
  );

  useEffect(() => {
    const cleanup = debouncedSearch(value);
    return cleanup;
  }, [value, debouncedSearch]);

  return (
    <div className="relative flex items-center bg-surface border border-hairline rounded-md focus-within:border-primary">
      <Search
        size={15}
        className="absolute left-3 text-ink-muted pointer-events-none"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="w-full h-8 pl-8 pr-3 bg-transparent text-body-sm text-ink placeholder:text-ink-faint focus:outline-none"
      />
    </div>
  );
}
