'use client';

import { useQuery } from '@tanstack/react-query';
import { checkHealth } from '@/lib/api';

const REFRESH_MS = 30_000;

/** Whether the server answers, and how fast. */
export function ServerStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const start = performance.now();
      await checkHealth();
      return { latency: Math.round(performance.now() - start) };
    },
    refetchInterval: REFRESH_MS,
    retry: false,
  });

  if (isPending) return <p className="text-faint">Checking</p>;
  return (
    <p className="flex items-center gap-2.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${isError ? 'bg-danger' : 'online-dot bg-ok'}`}
      />
      {isError ? (
        <span className="text-danger">Offline</span>
      ) : (
        <>
          <span className="text-foreground max-sm:sr-only">Online</span>
          {data.latency} ms
        </>
      )}
    </p>
  );
}
