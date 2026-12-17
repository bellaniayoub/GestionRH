import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

export type SearchableOption = {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
};

type SearchableSelectProps = {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  required?: boolean;
  disabled?: boolean;
  noResultsText?: string;
  title?: string;
};

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Tapez pour rechercher...",
  emptyOptionLabel,
  required = false,
  disabled = false,
  noResultsText = "Aucune proposition",
  title,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hasTyped, setHasTyped] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setHasTyped(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const cleanQuery = hasTyped ? query.trim().toLowerCase() : "";
    if (!cleanQuery) return options;

    const startsWithMatches: SearchableOption[] = [];
    const containsMatches: SearchableOption[] = [];

    for (const opt of options) {
      const labelLower = opt.label.toLowerCase();
      const hay = `${opt.label} ${opt.sublabel ?? ""} ${opt.keywords ?? ""}`.toLowerCase();
      if (!hay.includes(cleanQuery)) continue;

      if (labelLower.startsWith(cleanQuery)) {
        startsWithMatches.push(opt);
      } else {
        containsMatches.push(opt);
      }
    }

    return [...startsWithMatches, ...containsMatches];
  }, [options, hasTyped, query]);

  const menuItems = useMemo(() => {
    const items: Array<{
      value: string;
      label: string;
      sublabel?: string;
      isEmpty?: boolean;
    }> = [];

    if (emptyOptionLabel && (!hasTyped || query.trim() === "")) {
      items.push({
        value: "",
        label: emptyOptionLabel,
        isEmpty: true,
      });
    }

    for (const opt of filteredOptions) {
      items.push(opt);
    }

    return items;
  }, [emptyOptionLabel, filteredOptions, hasTyped, query]);

  const displayValue = isOpen
    ? hasTyped
      ? query
      : selectedOption?.label ?? ""
    : selectedOption?.label ?? "";

  function openDropdown(selectText = true) {
    if (disabled) return;
    setIsOpen(true);
    setHasTyped(false);
    setQuery(selectedOption?.label ?? "");
    setActiveIndex(0);
    if (selectText) {
      setTimeout(() => {
        inputRef.current?.select();
      }, 0);
    }
  }

  function commitSelection(nextValue: string) {
    onChange(nextValue);
    setIsOpen(false);
    setHasTyped(false);
    setQuery("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;

    if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      openDropdown(false);
      return;
    }

    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        menuItems.length === 0 ? 0 : (prev + 1) % menuItems.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        menuItems.length === 0
          ? 0
          : (prev - 1 + menuItems.length) % menuItems.length
      );
    } else if (e.key === "Enter") {
      if (menuItems.length > 0) {
        e.preventDefault();
        const safeIndex = Math.min(activeIndex, menuItems.length - 1);
        commitSelection(menuItems[safeIndex].value);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
      setHasTyped(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className={`searchable-select ${isOpen ? "is-open" : ""}`}
      title={title}
    >
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          className="searchable-select-validator"
          required
          value={value}
          onChange={() => {}}
        />
      )}

      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        className="searchable-select-input"
        placeholder={placeholder}
        value={displayValue}
        disabled={disabled}
        autoComplete="off"
        onFocus={() => openDropdown(true)}
        onClick={() => {
          if (!isOpen) openDropdown(true);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setIsOpen(true);
          setHasTyped(true);
          setQuery(next);
          setActiveIndex(0);
          if (next === "" && value !== "") {
            onChange("");
          }
        }}
        onKeyDown={handleKeyDown}
      />

      {value && !disabled ? (
        <button
          type="button"
          className="searchable-select-clear"
          title="Effacer la sélection"
          aria-label="Effacer la sélection"
          onMouseDown={(e) => {
            e.preventDefault();
            onChange("");
            setQuery("");
            setHasTyped(true);
            setIsOpen(true);
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : (
        <span className="searchable-select-chevron" aria-hidden="true">
          ▾
        </span>
      )}

      {isOpen && !disabled && (
        <ul id={listId} role="listbox" className="searchable-select-menu">
          {menuItems.length === 0 ? (
            <li className="searchable-select-empty">{noResultsText}</li>
          ) : (
            menuItems.map((item, index) => {
              const isSelected = item.value === value;
              const isHighlighted = index === activeIndex;
              return (
                <li
                  key={item.isEmpty ? "__empty__" : item.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`searchable-select-option ${
                    isSelected ? "is-selected" : ""
                  } ${isHighlighted ? "is-highlighted" : ""} ${
                    item.isEmpty ? "is-empty-option" : ""
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(item.value);
                  }}
                >
                  <span className="searchable-select-option-label">
                    {item.label}
                  </span>
                  {item.sublabel && (
                    <small className="searchable-select-option-sub">
                      {item.sublabel}
                    </small>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
