/**
 * Example: project portfolio treemap.
 *
 *   pnpm add lucide-react
 *   cp components/ui/treemap-chart.tsx src/components/ui/
 *
 * The only styling the component needs is the token layer below; it uses
 * `--chart-N` for tiles, `--motion`/`--motion-ease` for transitions and the
 * global `.sr-only` utility for the hidden table.
 */
import * as React from 'react';
import { Layers, Target } from 'lucide-react';
import { TreemapChart, type TreemapDatum } from './treemap-chart';

const GROUPS = {
  ai: 'هوش مصنوعی',
  design: 'طراحی',
  ops: 'عملیات',
  study: 'پژوهش',
} as const;

const PORTFOLIO: TreemapDatum[] = [
  { id: 'p1', label: 'K18OS', value: 17, group: 'ai', note: '۹ کار باز · ۸ فاز باز' },
  { id: 'p2', label: 'آزمایشگاه NLP', value: 9, group: 'study', note: '۶ کار باز · ۳ فاز باز' },
  { id: 'p3', label: 'هویت بصری', value: 6, group: 'design', note: '۴ کار باز · ۲ فاز باز' },
  { id: 'p4', label: 'زیرساخت', value: 4, group: 'ops', note: '۲ کار باز · ۲ فاز باز' },
];

const fa = (value: number) => new Intl.NumberFormat('fa-IR').format(value);

export function ProjectPortfolioPanel() {
  const [selected, setSelected] = React.useState<string>('');

  return (
    <section className="panel" aria-labelledby="portfolio-title">
      <header className="panel-head">
        <div>
          <div className="eyebrow">PROJECT PORTFOLIO</div>
          <h2 id="portfolio-title">
            <Layers size={18} aria-hidden="true" /> ترکیب سبد پروژه‌ها
          </h2>
        </div>
        <span className="muted-chip" id="portfolio-basis">
          مساحت = کار باز + فاز باز؛ رنگ = حوزه
        </span>
      </header>

      <TreemapChart
        items={PORTFOLIO}
        groups={GROUPS}
        formatValue={fa}
        unitLabel="کار باز"
        ariaLabel="نقشهٔ درختی ترکیب سبد پروژه‌ها"
        onSelect={(item) => setSelected(item.id)}
      />

      {selected ? (
        <p className="chart-live" role="status">
          <Target size={16} aria-hidden="true" /> پروژهٔ انتخاب‌شده: {PORTFOLIO.find((item) => item.id === selected)?.label}
        </p>
      ) : null}
    </section>
  );
}

/**
 * `styles/treemap.css` — drop this next to the component. Everything is token
 * driven, so it inherits the app theme (light, dark, high contrast).
 */
export const TREEMAP_CSS = `
.treemap-legend{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.treemap-legend-item{
  display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 11px;
  border:1px solid var(--line);border-radius:999px;background:var(--surface2);
  color:var(--muted);font:inherit;font-size:12.5px;cursor:pointer
}
.treemap-legend-item[aria-pressed="true"]{color:var(--text);border-color:var(--accent);background:var(--accent-soft)}
.treemap-legend-item:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.treemap-swatch{width:10px;height:10px;border-radius:3px}
.treemap-frame{min-height:0}
.treemap svg:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:12px}
.treemap-tile{
  stroke:color-mix(in srgb,var(--bg) 46%,transparent);stroke-width:1.5;
  transition:opacity var(--motion) var(--motion-ease),filter var(--motion) var(--motion-ease)
}
.treemap-cell{cursor:pointer}
.treemap-cell:hover .treemap-tile{filter:brightness(1.12)}
.treemap-cell.is-active .treemap-tile{stroke:var(--text);stroke-width:2.5;filter:brightness(1.16)}
.treemap-label-plate{fill:color-mix(in srgb,var(--tile,#123) 42%,#04090b);opacity:.94}
.treemap-label{
  fill:#f4fbfb;font-size:11px;font-weight:700;paint-order:stroke fill;
  stroke:color-mix(in srgb,#04090b 45%,transparent);stroke-width:2.5px;stroke-linejoin:round;pointer-events:none
}
.treemap-value{fill:#d8ecee;font-size:10px;font-variant-numeric:tabular-nums;pointer-events:none}
.treemap-status{margin:8px 0 0;color:var(--muted);font-size:12px}
.treemap-empty{margin:0;padding:28px 0;text-align:center;color:var(--dim)}
@media(prefers-reduced-motion:reduce){.treemap-tile{transition:none}}
`;
