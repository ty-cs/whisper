/** What the sender chose, in three columns. */
export function Facts({
  opens,
  expires,
  password,
}: {
  opens: string;
  expires: string;
  password: string;
}) {
  return (
    <dl className="grid grid-cols-3 gap-4 py-2">
      {[
        ['Opens', opens],
        ['Expires', expires],
        ['Password', password],
      ].map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-dim">{label}</dt>
          <dd className="mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
