import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, FileText, FolderKanban, Search, X } from 'lucide-react';
import { searchWorkspace, type SearchResult } from '../domain/search';
import type { Note, Project, Task } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';

export function SearchModal({
  open,
  onClose,
  projects,
  tasks,
  notes,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  onSelect: (result: SearchResult) => void;
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open, inputRef);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const results = useMemo(
    () => searchWorkspace(query, { projects, tasks, notes }),
    [query, projects, tasks, notes],
  );

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-panel modal-search" tabIndex={-1}>
        <div className="search-modal-input-row">
          <Search size={18} className="muted-text" aria-hidden="true" />
          <label htmlFor="global-search-input" className="sr-only">
            Search projects, tasks, and notes
          </label>
          <input
            ref={inputRef}
            id="global-search-input"
            type="search"
            className="search-modal-input"
            placeholder="Search projects, tasks, or notes..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && results.length > 0) {
                onSelect(results[0]);
                onClose();
              }
            }}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close search">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="search-results" aria-live="polite" aria-atomic="true">
          {!query.trim() ? (
            <p className="search-hint">Type to search across all active projects, tasks, and Markdown notes.</p>
          ) : results.length === 0 ? (
            <p className="search-hint">No matches found for &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            results.map((res) => {
              const Icon =
                res.kind === 'project' ? FolderKanban : res.kind === 'task' ? CheckSquare : FileText;
              return (
                <button
                  key={`${res.kind}-${res.id}`}
                  type="button"
                  className="search-result-row"
                  onClick={() => {
                    onSelect(res);
                    onClose();
                  }}
                >
                  <Icon size={16} className="lime-text" aria-hidden="true" />
                  <div className="search-result-body">
                    <span className="search-result-title">{res.title}</span>
                    <span className="search-result-sub">{res.subtitle}</span>
                  </div>
                  <span className="pill-badge tone-muted">{res.meta}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
