"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface Point {
  label: string;
  value: number;
  /** longer label for the tooltip / table view */
  title?: string;
}

interface Colors { accent: string; muted: string; line: string; card: string; ink: string }

function readColors(): Colors {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => `rgb(${cs.getPropertyValue(n).trim().split(/\s+/).join(", ")})`;
  return { accent: v("--accent"), muted: v("--muted"), line: v("--line"), card: v("--card"), ink: v("--ink") };
}

/** SVG attributes cannot use CSS variables, so resolve the theme colors and follow theme switches. */
function useColors(): Colors | null {
  const [c, setC] = useState<Colors | null>(null);
  useEffect(() => {
    setC(readColors());
    const mo = new MutationObserver(() => setC(readColors()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return c;
}

const compact = (n: number) =>
  Math.abs(n) >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n * 10) / 10);

function Tip({ active, payload, unit, c }: { active?: boolean; payload?: { payload: Point }[]; unit: string; c: Colors }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div style={{ background: c.card, border: `1px solid ${c.line}`, color: c.ink }} className="rounded-xl px-3 py-2 text-sm shadow-card">
      <p style={{ color: c.muted }} className="text-xs">{p.title ?? p.label}</p>
      <p className="font-bold tabular-nums">{Math.round(p.value * 10) / 10} {unit}</p>
    </div>
  );
}

function DataTable({ data, unit, summary }: { data: Point[]; unit: string; summary: string }) {
  return (
    <table className="sr-only">
      <caption>{summary}</caption>
      <tbody>
        {data.map((p, i) => (
          <tr key={i}><th scope="row">{p.title ?? p.label}</th><td>{Math.round(p.value * 10) / 10} {unit}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function BarSeries({ data, unit, summary, height = 180, integer }: { data: Point[]; unit: string; summary: string; height?: number; integer?: boolean }) {
  const c = useColors();
  return (
    <figure aria-label={summary} style={{ height }} className="w-full">
      {c ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke={c.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.muted, fontSize: 11 }} interval="preserveStartEnd" minTickGap={12} />
            <YAxis width={38} tickLine={false} axisLine={false} tick={{ fill: c.muted, fontSize: 11 }} tickFormatter={compact} allowDecimals={!integer} />
            <Tooltip cursor={{ fill: c.line, opacity: 0.5 }} content={<Tip unit={unit} c={c} />} />
            <Bar dataKey="value" fill={c.accent} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      ) : null}
      <DataTable data={data} unit={unit} summary={summary} />
    </figure>
  );
}

export function LineSeries({ data, unit, summary, height = 200 }: { data: Point[]; unit: string; summary: string; height?: number }) {
  const c = useColors();
  return (
    <figure aria-label={summary} style={{ height }} className="w-full">
      {c ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={c.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.muted, fontSize: 11 }} interval="preserveStartEnd" minTickGap={24} />
            <YAxis width={38} tickLine={false} axisLine={false} tick={{ fill: c.muted, fontSize: 11 }} tickFormatter={compact}
              domain={["auto", "auto"]} />
            <Tooltip cursor={{ stroke: c.muted, strokeDasharray: "3 3" }} content={<Tip unit={unit} c={c} />} />
            <Line type="monotone" dataKey="value" stroke={c.accent} strokeWidth={2} isAnimationActive={false}
              dot={{ r: 4, fill: c.accent, stroke: c.card, strokeWidth: 2 }} activeDot={{ r: 6, stroke: c.card, strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      ) : null}
      <DataTable data={data} unit={unit} summary={summary} />
    </figure>
  );
}
