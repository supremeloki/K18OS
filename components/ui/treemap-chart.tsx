/**
 * TreemapChart — squarified treemap for RTL product dashboards.
 *
 * Design contract (mirrors the shipped K18OS chart):
 *  - Squarified layout (Bruls, Huizing & van Wijk) so tiles stay close to square.
 *  - Pure SVG in real pixels: the chart measures its own box with a
 *    ResizeObserver and never relies on a viewBox, so labels do not stretch.
 *  - Right-to-left: the largest tile starts at the top-right and each row
 *    advances toward the left.
 *  - Labels are drawn only when the tile can actually hold them, on a plate in
 *    the tile's own colour so contrast stays readable.
 *  - Keyboard: Arrow keys move the cursor, Home/End jump to the ends, Enter or
 *    Space selects, Escape clears. The cursor state is announced through an
 *    aria-live region, and the data is also exposed as a visually hidden table.
 *  - Motion is driven by `--motion` / `--motion-ease` and switched off under
 *    `prefers-reduced-motion: reduce`.
 *
 * Dependencies: React and `lucide-react` only. No chart library.
 */
import * as React from 'react';

export type TreemapDatum = {
  /** Stable identity of the tile. */
  id: string;
  /** Human label shown inside the tile and in the legend. */
  label: string;
  /** Area weight. Values ≤ 0 are skipped. */
  value: number;
  /** Optional grouping key; tiles of one group share a colour token. */
  group?: string;
  /** Optional extra line for the hidden table (owner, status, …). */
  note?: string;
};

export type TreemapChartProps = {
  items: TreemapDatum[];
  /** Format a raw value for display, e.g. `fa(value)` or `value.toLocaleString('fa-IR')`. */
  formatValue?: (value: number) => string;
  /** Unit shown next to the value inside a tile (`کار باز`, `واحد`, `تومان`, …). */
  unitLabel?: string;
  /** Group key → legend label. Order defines colour tokens. */
  groups?: Record<string, string>;
  /** Height cap in pixels. Width always follows the container. */
  maxHeight?: number;
  ariaLabel?: string;
  /** Extra class on the figure element. */
  className?: string;
  onSelect?: (item: TreemapDatum) => void;
};

type Cell = {
  id: string;
  label: string;
  group?: string;
  note?: string;
  value: number;
  share: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

// --- geometry ---------------------------------------------------------------

function worstAspect(row: { area: number }[], side: number): number {
  let sum = 0;
  let max = 0;
  let min = Infinity;
  for (const item of row) {
    const area = Math.max(Number.EPSILON, item.area);
    sum += area;
    if (area > max) max = area;
    if (area < min) min = area;
  }
  if (!sum || !min || !side) return Infinity;
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

type Rect = { x: number; y: number; w: number; h: number };

function placeRow(row: (TreemapDatum & { area: number })[], rect: Rect, out: Cell[], total: number): Rect {
  const rowArea = row.reduce((sum, item) => sum + item.area, 0);
  if (!rowArea) return rect;
  if (rect.w <= 0 || rect.h <= 0) return rect;

  const push = (item: TreemapDatum & { area: number }, x: number, y: number, w: number, h: number) => {
    out.push({
      id: item.id,
      label: item.label,
      group: item.group,
      note: item.note,
      value: item.value,
      share: total ? item.value / total : 0,
      x,
      y,
      w,
      h,
    });
  };

  // A rectangle that is wider than tall gets a vertical column on the left;
  // otherwise the row becomes a horizontal strip on top. Coordinates are
  // mirrored to right-to-left after layout, once, so the geometry stays simple.
  if (rect.w >= rect.h) {
    const thickness = rowArea / rect.h;
    let y = rect.y;
    for (const item of row) {
      const height = (item.area / rowArea) * rect.h;
      push(item, rect.x, y, thickness, height);
      y += height;
    }
    return { x: rect.x + thickness, y: rect.y, w: Math.max(0, rect.w - thickness), h: rect.h };
  }
  const thickness = rowArea / rect.w;
  let x = rect.x;
  for (const item of row) {
    const width = (item.area / rowArea) * rect.w;
    push(item, x, rect.y, width, thickness);
    x += width;
  }
  return { x: rect.x, y: rect.y + thickness, w: rect.w, h: Math.max(0, rect.h - thickness) };
}

export function layoutTreemap(items: TreemapDatum[], width: number, height: number): Cell[] {
  const w = Math.max(1, Math.round(width || 0));
  const h = Math.max(1, Math.round(height || 0));
  const source = (items || [])
    .filter((item) => item && Number(item.value) > 0)
    .map((item) => ({ ...item, value: Number(item.value) }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'fa'));
  if (!source.length) return [];

  const total = source.reduce((sum, item) => sum + item.value, 0);
  const scale = (w * h) / total;
  const scaled = source.map((item) => ({ ...item, area: item.value * scale }));
  const cells: Cell[] = [];
  let rect: Rect = { x: 0, y: 0, w, h };
  let row: (TreemapDatum & { area: number })[] = [];

  for (const item of scaled) {
    if (!row.length) {
      row.push(item);
      continue;
    }
    const side = Math.min(rect.w, rect.h);
    if (worstAspect(row, side) >= worstAspect([...row, item], side)) row.push(item);
    else {
      rect = placeRow(row, rect, cells, total);
      row = [item];
    }
  }
  if (row.length) placeRow(row, rect, cells, total);

  // Mirror horizontally: reading starts at the right edge.
  for (const cell of cells) cell.x = w - cell.x - cell.w;
  return cells;
}

// --- helpers ----------------------------------------------------------------

const CHART_TOKENS = 6;

function colorForGroup(groups: Record<string, string>, group?: string): string {
  if (!group) return 'var(--chart-1, var(--accent))';
  const index = Object.keys(groups).indexOf(group);
  if (index >= 0) return `var(--chart-${(index % CHART_TOKENS) + 1}, var(--accent))`;
  let hash = 0;
  for (let i = 0; i < group.length; i += 1) hash = (hash * 31 + group.charCodeAt(i)) % 997;
  return `var(--chart-${(hash % CHART_TOKENS) + 1}, var(--accent))`;
}

const DEFAULT_FORMAT = (value: number) => new Intl.NumberFormat('fa-IR').format(value);

// --- component --------------------------------------------------------------

export function TreemapChart({
  items,
  formatValue = DEFAULT_FORMAT,
  unitLabel = '',
  groups = {},
  maxHeight = 360,
  ariaLabel = 'نقشهٔ درختی سبد',
  className = '',
  onSelect,
}: TreemapChartProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [width, setWidth] = React.useState(0);
  const [cursor, setCursor] = React.useState(-1);
  const [activeGroup, setActiveGroup] = React.useState<string | null>(null);

  // Real measured width; the SVG is never scaled by a viewBox.
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    let last = 0;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width || 0);
      if (Math.abs(next - last) <= 1) return;
      last = next;
      setWidth(next);
    });
    observer.observe(host);
    setWidth(Math.round(host.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);

  const visibleItems = React.useMemo(
    () => (activeGroup ? items.filter((item) => (item.group || '') === activeGroup) : items),
    [items, activeGroup]
  );

  const height = Math.round(Math.max(240, Math.min(maxHeight, width * 0.54)));
  const cells = React.useMemo(
    () => (width >= 80 ? layoutTreemap(visibleItems, width, height) : []),
    [visibleItems, width, height]
  );

  React.useEffect(() => {
    if (cursor >= cells.length) setCursor(-1);
  }, [cells, cursor]);

  const focused = cursor >= 0 && cursor < cells.length ? cells[cursor] : null;

  const move = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (!cells.length) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape', 'Enter', ' '];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      if (event.key === 'Escape') setCursor(-1);
      else if (focused && onSelect) onSelect({ ...focused, value: focused.value });
      return;
    }
    if (event.key === 'Home') return setCursor(0);
    if (event.key === 'End') return setCursor(cells.length - 1);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = cursor < 0 ? (step > 0 ? 0 : cells.length - 1) : cursor + step;
    setCursor(Math.max(0, Math.min(cells.length - 1, next)));
  };

  return (
    <figure className={`treemap ${className}`.trim()} style={{ margin: 0 }}>
      {Object.keys(groups).length ? (
        <div className="treemap-legend" role="group" aria-label="حوزه‌ها">
          {Object.entries(groups).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="treemap-legend-item"
              aria-pressed={activeGroup === key}
              onClick={() => setActiveGroup(activeGroup === key ? null : key)}
            >
              <span className="treemap-swatch" style={{ background: colorForGroup(groups, key) }} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      ) : null}

      <div ref={hostRef} className="treemap-frame">
        {cells.length ? (
          <svg
            ref={svgRef}
            width={width}
            height={height}
            role="listbox"
            aria-label={ariaLabel}
            aria-describedby="treemap-status"
            tabIndex={0}
            onKeyDown={move}
            style={{ width, height, display: 'block', maxWidth: '100%' }}
          >
            {cells.map((cell, index) => {
              const showName = cell.w >= 58 && cell.h >= 34;
              const showValue = cell.w >= 78 && cell.h >= 56;
              const maxChars = Math.max(2, Math.floor((cell.w - 26) / 6.9));
              const name = cell.label.length > maxChars ? `${cell.label.slice(0, Math.max(1, maxChars - 1))}…` : cell.label;
              const plateW = Math.min(cell.w - 12, Math.max(44, Math.round(Math.min(maxChars, name.length) * 6.9) + 18));
              const plateH = showValue ? 44 : 26;
              const color = colorForGroup(groups, cell.group);
              const share = Math.round(cell.share * 100);
              const label = `${cell.label}، ${formatValue(cell.value)} ${unitLabel}، ${share}٪`;
              return (
                <g
                  key={cell.id}
                  className={`treemap-cell${cursor === index ? ' is-active' : ''}`}
                  role="option"
                  aria-selected={cursor === index}
                  aria-label={label}
                  onClick={() => onSelect?.(cell)}
                >
                  <rect className="treemap-tile" x={cell.x} y={cell.y} width={cell.w} height={cell.h} rx={9} fill={color} />
                  {showName ? (
                    <>
                      <rect
                        className="treemap-label-plate"
                        x={cell.x + cell.w - plateW - 7}
                        y={cell.y + 7}
                        width={plateW}
                        height={plateH}
                        rx={7}
                        style={{ ['--tile' as string]: color }}
                      />
                      <text className="treemap-label" x={cell.x + cell.w - 14} y={cell.y + 23} textAnchor="start" direction="rtl">
                        {name}
                      </text>
                    </>
                  ) : null}
                  {showValue ? (
                    <text className="treemap-value" x={cell.x + cell.w - 14} y={cell.y + 41} textAnchor="start" direction="rtl">
                      {`${formatValue(cell.value)} ${unitLabel}`}
                    </text>
                  ) : null}
                  <title>{label}</title>
                </g>
              );
            })}
          </svg>
        ) : (
          <p className="treemap-empty">داده‌ای برای نمایش نیست.</p>
        )}
      </div>

      <p id="treemap-status" className="treemap-status" role="status" aria-live="polite">
        {focused
          ? `${focused.label} · ${formatValue(focused.value)} ${unitLabel} · ${Math.round(focused.share * 100)}٪ از سبد`
          : 'برای مرور خانه‌ها از کلیدهای جهت‌نما استفاده کن؛ Enter انتخاب می‌کند و Escape انتخاب را پاک می‌کند.'}
      </p>

      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">خانه</th>
            <th scope="col">حوزه</th>
            <th scope="col">{unitLabel || 'مقدار'}</th>
            <th scope="col">سهم</th>
          </tr>
        </thead>
        <tbody>
          {cells.map((cell) => (
            <tr key={cell.id}>
              <th scope="row">{cell.label}</th>
              <td>{cell.group ? groups[cell.group] || cell.group : '—'}</td>
              <td>{formatValue(cell.value)}</td>
              <td>{Math.round(cell.share * 100)}٪</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export default TreemapChart;
