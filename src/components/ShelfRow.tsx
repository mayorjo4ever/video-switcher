import type { ReactNode } from 'react';

interface ShelfRowProps {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

export function ShelfRow({ title, children, actions }: ShelfRowProps) {
  return (
    <div className="shelf-row">
      <div className="shelf-row__label">
        <span>{title}</span>
        <div className="shelf-row__actions">{actions}</div>
      </div>
      <div className="shelf-row__tiles">{children}</div>
    </div>
  );
}
