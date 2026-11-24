import type { ReactNode } from 'react';

export function ContentLayer({ children }: { children: ReactNode }) {
  return <div className="content-layer">{children}</div>;
}
