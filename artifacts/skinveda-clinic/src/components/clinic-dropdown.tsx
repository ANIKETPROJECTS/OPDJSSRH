import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type ClinicDropdownOption = {
  value: string;
  label: string;
  searchText?: string;
};

export function ClinicDropdown({
  options,
  value,
  onChange,
  placeholder,
  searchable = false,
  searchPlaceholder = "Search options…",
  emptyMessage = "No options found.",
  ariaLabel,
  testId,
  disabled = false,
  className = "",
}: {
  options: ClinicDropdownOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  ariaLabel: string;
  testId: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = `${testId}-options`;
  const selected = options.find((option) => option.value === value);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredOptions = options.filter((option) => {
    const searchableText = `${option.label} ${option.searchText ?? ""}`.toLocaleLowerCase();
    return !normalizedQuery || searchableText.includes(normalizedQuery);
  });

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);

  useEffect(() => {
    if (open && searchable) requestAnimationFrame(() => searchRef.current?.focus());
  }, [open, searchable]);

  function closeMenu() {
    setOpen(false);
    setQuery("");
  }

  function focusOption(index: number) {
    requestAnimationFrame(() => optionRefs.current[index]?.focus());
  }

  function toggleMenu() {
    if (disabled) return;
    if (open) {
      closeMenu();
      return;
    }
    setQuery("");
    setOpen(true);
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (!open) setOpen(true);
    if (searchable) {
      requestAnimationFrame(() => searchRef.current?.focus());
    } else {
      const selectedIndex = filteredOptions.findIndex((option) => option.value === value);
      focusOption(selectedIndex >= 0 ? selectedIndex : 0);
    }
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown" && filteredOptions.length > 0) {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (normalizedQuery && filteredOptions.length === 1) chooseOption(filteredOptions[0]);
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown" && filteredOptions.length > 0) {
      event.preventDefault();
      focusOption((index + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp" && filteredOptions.length > 0) {
      event.preventDefault();
      if (index === 0 && searchable) searchRef.current?.focus();
      else focusOption((index - 1 + filteredOptions.length) % filteredOptions.length);
    }
  }

  function chooseOption(option: ClinicDropdownOption) {
    onChange(option.value);
    closeMenu();
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  return <div className={`clinic-dropdown ${className}`} ref={rootRef}>
    <button
      ref={triggerRef}
      type="button"
      className="clinic-dropdown-trigger"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={`${listboxId}-list`}
      disabled={disabled}
      data-testid={testId}
      onClick={toggleMenu}
      onKeyDown={handleTriggerKeyDown}
    >
      <span className={`clinic-dropdown-value ${selected ? "" : "clinic-dropdown-placeholder"}`}>{selected?.label ?? placeholder}</span>
      <ChevronDown size={16} aria-hidden="true" className={`clinic-dropdown-chevron ${open ? "is-open" : ""}`} />
    </button>
    {open && <div className="clinic-dropdown-panel" id={listboxId}>
      {searchable && <div className="clinic-dropdown-search-wrap">
        <Search size={15} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          role="combobox"
          aria-label={searchPlaceholder}
          aria-expanded="true"
          aria-controls={`${listboxId}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          className="clinic-dropdown-search"
          placeholder={searchPlaceholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          data-testid={`${testId}-search`}
        />
      </div>}
      <div
        id={`${listboxId}-list`}
        className="clinic-dropdown-options"
        role="listbox"
        aria-label={ariaLabel}
      >
        {filteredOptions.map((option, index) => <button
          key={option.value}
          ref={(element) => { optionRefs.current[index] = element; }}
          type="button"
          className={`clinic-dropdown-option ${option.value === value ? "is-selected" : ""}`}
          role="option"
          aria-selected={option.value === value}
          data-testid={`${testId}-option-${index}`}
          onClick={() => chooseOption(option)}
          onKeyDown={(event) => handleOptionKeyDown(event, index)}
        >
          <span className="clinic-dropdown-option-label">{option.label}</span>
          {option.value === value && <Check size={15} aria-hidden="true" className="clinic-dropdown-check" />}
        </button>)}
        {filteredOptions.length === 0 && <p className="clinic-dropdown-empty" role="status">{emptyMessage}</p>}
      </div>
    </div>}
  </div>;
}
