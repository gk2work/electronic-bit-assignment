import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function usePages<T>(items: T[], scope: string, initialSize = 25) {
  const [size, setSize] = useState(initialSize);
  const [cursor, setCursor] = useState({ scope, index: 0 });
  const pages = Math.ceil(items.length / size);
  const index =
    scope === cursor.scope ? Math.max(0, Math.min(cursor.index, pages - 1)) : 0;
  const start = index * size;
  const move = (index: number) => setCursor({ scope, index });
  const controls = items.length > initialSize && (
    <div className="pager">
      <span>
        {start + 1}–{Math.min(start + size, items.length)} of {items.length}
      </span>
      <select
        aria-label="Rows per page"
        value={size}
        onChange={(e) => {
          setSize(+e.target.value);
          move(0);
        }}
      >
        {[...new Set([initialSize, 25, 50, 100])].map((n) => (
          <option value={n} key={n}>
            {n} per page
          </option>
        ))}
      </select>
      <button
        aria-label="Previous page"
        disabled={!index}
        onClick={() => move(index - 1)}
      >
        <ChevronLeft />
      </button>
      <select
        aria-label="Go to page"
        value={index}
        onChange={(e) => move(+e.target.value)}
      >
        {Array.from({ length: pages }, (_, i) => (
          <option key={i} value={i}>
            Page {i + 1} / {pages}
          </option>
        ))}
      </select>
      <button
        aria-label="Next page"
        disabled={index + 1 >= pages}
        onClick={() => move(index + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
  return { controls, items: items.slice(start, start + size) };
}
