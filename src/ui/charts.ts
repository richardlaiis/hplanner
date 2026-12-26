import type { TrendPoint } from '../core/projectAnalytics.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
  text?: string
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * Renders a crisp inline SVG circular progress ring with centered percentage text.
 */
export function createProgressRingSvg(
  percent: number,
  color: string,
  size = 68,
  strokeWidth = 7
): SVGSVGElement {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  const svg = svgEl('svg', {
    width: size,
    height: size,
    viewBox: `0 0 ${size} ${size}`,
    class: 'progress-ring-svg',
    role: 'img',
    'aria-label': `${clamped}% complete`,
  });

  svg.append(
    svgEl('circle', {
      cx: center,
      cy: center,
      r: radius,
      fill: 'none',
      stroke: 'var(--border-subtle)',
      'stroke-width': strokeWidth,
    })
  );

  svg.append(
    svgEl('circle', {
      cx: center,
      cy: center,
      r: radius,
      fill: 'none',
      stroke: color,
      'stroke-width': strokeWidth,
      'stroke-linecap': 'round',
      'stroke-dasharray': circumference.toFixed(2),
      'stroke-dashoffset': dashOffset.toFixed(2),
      transform: `rotate(-90 ${center} ${center})`,
    })
  );

  svg.append(
    svgEl(
      'text',
      {
        x: center,
        y: center + 4,
        'text-anchor': 'middle',
        class: 'progress-ring-text',
      },
      `${clamped}%`
    )
  );

  return svg;
}

/**
 * Renders a responsive 14-day completed-tasks vertical bar chart in pure inline SVG.
 */
export function createCompletionTrendSvg(points: readonly TrendPoint[]): SVGSVGElement {
  const width = 360;
  const height = 112;
  const padLeft = 24;
  const padRight = 8;
  const padTop = 14;
  const padBottom = 22;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxCount = Math.max(1, ...points.map((p) => p.count));
  const step = points.length > 0 ? plotW / points.length : plotW;
  const barW = Math.max(8, Math.min(18, step - 6));

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'trend-chart-svg',
    role: 'img',
    'aria-label': '14-day completed tasks trend',
  });

  // Horizontal baseline + top guide
  svg.append(
    svgEl('line', {
      x1: padLeft,
      y1: padTop + plotH,
      x2: width - padRight,
      y2: padTop + plotH,
      stroke: 'var(--border-strong)',
      'stroke-width': 1,
    })
  );

  svg.append(
    svgEl('line', {
      x1: padLeft,
      y1: padTop,
      x2: width - padRight,
      y2: padTop,
      stroke: 'var(--border-subtle)',
      'stroke-dasharray': '3 3',
      'stroke-width': 1,
    })
  );

  // Y-axis max and zero labels
  svg.append(
    svgEl(
      'text',
      {
        x: padLeft - 5,
        y: padTop + 4,
        'text-anchor': 'end',
        class: 'trend-axis-label',
      },
      String(maxCount)
    )
  );
  svg.append(
    svgEl(
      'text',
      {
        x: padLeft - 5,
        y: padTop + plotH + 3,
        'text-anchor': 'end',
        class: 'trend-axis-label',
      },
      '0'
    )
  );

  points.forEach((pt, idx) => {
    const xCenter = padLeft + idx * step + step / 2;
    const barHeight = pt.count > 0 ? Math.max(4, (pt.count / maxCount) * plotH) : 2;
    const y = padTop + plotH - barHeight;

    const group = svgEl('g');
    group.append(
      svgEl(
        'title',
        {},
        `${pt.dateStr}: ${pt.count} completed (${pt.weightedCount} weight)`
      )
    );

    group.append(
      svgEl('rect', {
        x: (xCenter - barW / 2).toFixed(1),
        y: y.toFixed(1),
        width: barW.toFixed(1),
        height: barHeight.toFixed(1),
        rx: 3,
        fill: pt.count > 0 ? 'var(--accent)' : 'var(--border-subtle)',
      })
    );

    if (pt.count > 0) {
      group.append(
        svgEl(
          'text',
          {
            x: xCenter.toFixed(1),
            y: Math.max(10, y - 3).toFixed(1),
            'text-anchor': 'middle',
            class: 'trend-bar-value',
          },
          String(pt.count)
        )
      );
    }

    // Show date labels at start, middle, and today to prevent crowding
    if (idx === 0 || idx === 6 || idx === points.length - 1) {
      group.append(
        svgEl(
          'text',
          {
            x: xCenter.toFixed(1),
            y: height - 5,
            'text-anchor': 'middle',
            class: 'trend-axis-label',
          },
          idx === points.length - 1 ? 'Today' : pt.shortLabel
        )
      );
    }

    svg.append(group);
  });

  return svg;
}
