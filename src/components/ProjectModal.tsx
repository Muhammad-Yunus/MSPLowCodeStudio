import React, { useState } from 'react';
import { X, FolderOpen, Plus, Trash2 } from 'lucide-react';
import type { ProjectSummary } from '../../shared/types.ts';

interface ProjectModalProps {
  open: boolean;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  onClose: () => void;
  onOpenProject: (id: string) => void;
  onCreateProject: (name: string, empty: boolean) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  open,
  projects,
  activeProjectId,
  onClose,
  onOpenProject,
  onCreateProject,
  onDeleteProject,
}) => {
  const [name, setName] = useState('');
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateProject(name.trim(), empty);
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-[540px] border border-[#d0d7de] bg-white shadow-[0_8px_24px_rgba(31,35,40,0.18)]">
        <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-[#000000]">Workspace Projects</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-[12px]">
          {error && (
            <div className="border border-[#cf222e] bg-[#ffebe9] px-3 py-2 text-[#cf222e]">{error}</div>
          )}

          <form onSubmit={handleCreate} className="space-y-2 border border-[#d0d7de] bg-[#f6f8fa] p-3">
            <div className="font-medium text-[#000000]">Create New MSPM0 Project</div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="e.g. motor_foc_controller"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 font-mono text-[12px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium bg-[#CC0000] text-white hover:bg-[#990000] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Create
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] text-[#57606a]">
              <input type="checkbox" checked={empty} onChange={(e) => setEmpty(e.target.checked)} />
              Start with blank schematic canvas
            </label>
          </form>

          <div>
            <div className="font-medium text-[#000000] mb-1.5">Recent Projects (SQLite + Disk)</div>
            <div className="max-h-[220px] overflow-y-auto border border-[#d0d7de] divide-y divide-[#e8ecf0]">
              {projects.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-3 py-2 hover:bg-[#f6f8fa] ${
                    p.id === activeProjectId ? 'bg-[#fdecec]' : 'bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenProject(p.id);
                      onClose();
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 font-medium text-[#000000] truncate">
                      <FolderOpen className="w-3.5 h-3.5 text-[#57606a] shrink-0" />
                      {p.name}
                    </div>
                    <div className="text-[10px] font-mono text-[#57606a] truncate">{p.workspacePath}</div>
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      title="Delete project from SQLite and disk"
                      className="p-1.5 text-[#57606a] hover:text-[#cf222e] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
