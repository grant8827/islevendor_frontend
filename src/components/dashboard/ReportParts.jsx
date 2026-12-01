// Shared pieces for the shipping reports: stat tiles and plain tables, in
// the dashboard's own styling. Numbers are text — no colour carries meaning.

export const jmd = (v) => (v === null || v === undefined ? '—' : `J$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
export const isoDay = (d) => d.toISOString().slice(0, 10);

export function StatTile({ label, value, note }) {
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-4 min-w-0">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="text-lg font-black text-slate-900 mt-0.5 truncate">{value}</p>
      {note && <p className="text-[11px] text-slate-400 mt-0.5">{note}</p>}
    </div>
  );
}

export function StatGrid({ children }) {
  return <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{children}</div>;
}

/** columns: [{ key, label, align?: 'right', render?: (row) => node }] */
export function ReportTable({ title, columns, rows, empty = 'Nothing in this period.' }) {
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-xl overflow-hidden">
      {title && <h3 className="px-4 pt-3 pb-2 font-bold text-navy text-sm">{title}</h3>}
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-xs text-slate-500">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-surface text-slate-500">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`px-4 py-2 font-semibold ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, i) => (
                <tr key={row.key ?? i}>
                  {columns.map((c) => (
                    <td key={c.key} className={`px-4 py-2 text-slate-800 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                      {c.render ? c.render(row) : row[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
