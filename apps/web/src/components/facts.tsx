/**
 * What the sender chose, as the bottom row of a card. Null means not known yet.
 */
export function Facts({
  opens,
  expires,
  password,
}: {
  opens: string | null;
  expires: string | null;
  password: string | null;
}) {
  return (
    <dl className="grid grid-cols-3 divide-x divide-line/60 border-t border-line">
      {[
        ['Opens', opens],
        ['Expires', expires],
        ['Password', password],
      ].map(([label, value]) => (
        <div key={label} className="px-4 py-3">
          <dt className="text-sm text-dim">{label}</dt>
          <dd className="mt-0.5">
            {value ?? (
              <span className="my-1 block h-4 w-14 animate-pulse bg-control motion-reduce:animate-none" />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
