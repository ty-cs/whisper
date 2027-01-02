/** What the sender chose, in three columns. Null means not known yet. */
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
    <dl className="grid grid-cols-3 gap-4 py-2">
      {[
        ['Opens', opens],
        ['Expires', expires],
        ['Password', password],
      ].map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-dim">{label}</dt>
          <dd className="mt-0.5">
            {value ?? (
              <span className="my-1 block h-4 w-16 animate-pulse rounded-sm bg-control motion-reduce:animate-none" />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
