import { Archive, ArchiveRestore, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

export interface ArchivedItem {
  id: string;
  label: string;
  to: string;
  color?: string;
}

/** Section repliable « Archivés (n) » avec un bouton Restaurer par ligne. */
export function ArchivedList({
  title,
  items,
  onRestore,
}: {
  title: string;
  items: ArchivedItem[];
  onRestore: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <section>
      <button
        className="section-title flex items-center gap-1.5 hover:text-fg"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Archive className="h-3.5 w-3.5" />
        {title} ({items.length})
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="card divide-y divide-line">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-3 px-4 py-2.5">
              {it.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: it.color }} />}
              <Link to={it.to} className="min-w-0 flex-1 truncate text-sm text-muted hover:text-fg">
                {it.label}
              </Link>
              <button className="btn-ghost !py-1" onClick={() => onRestore(it.id)}>
                <ArchiveRestore className="h-4 w-4" /> Restaurer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
