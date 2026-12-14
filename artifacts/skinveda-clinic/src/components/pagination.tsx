export const PAGE_SIZE = 10;

export function paginate<T>(items: T[], page: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  return {
    items: items.slice(startIndex, startIndex + PAGE_SIZE),
    page: currentPage,
    pageCount,
  };
}

export function Pagination({
  total,
  page,
  onPageChange,
  id,
  label,
}: {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  id: string;
  label: string;
}) {
  if (total <= PAGE_SIZE) return null;
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const firstItem = (currentPage - 1) * PAGE_SIZE + 1;
  const lastItem = Math.min(currentPage * PAGE_SIZE, total);

  return (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3" aria-label={`${label} pagination`} data-testid={`pagination-${id}`}>
      <span className="text-xs text-muted-foreground" data-testid={`text-${id}-range`}>Showing {firstItem}–{lastItem} of {total}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid={`button-${id}-previous`}
          className="button-secondary !min-h-9 !px-3 text-xs"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Previous
        </button>
        <span className="min-w-[84px] text-center text-xs text-muted-foreground" aria-live="polite">Page {currentPage} of {pageCount}</span>
        <button
          type="button"
          data-testid={`button-${id}-next`}
          className="button-secondary !min-h-9 !px-3 text-xs"
          disabled={currentPage >= pageCount}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
