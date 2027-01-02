import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, Layers } from 'lucide-react';
import type { ExamplePreset } from '../../shared/examples.ts';

interface ExampleProjectModalProps {
  preset: ExamplePreset | null;
  onClose: () => void;
  onConfirm: (preset: ExamplePreset, projectName: string) => Promise<void>;
}

function previewSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.mlc$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'project';
}

export const ExampleProjectModal: React.FC<ExampleProjectModalProps> = ({
  preset,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!preset) return;
    setName(preset.title);
    setError(null);
    setBusy(false);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [preset]);

  useEffect(() => {
    if (!preset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preset, busy, onClose]);

  if (!preset) return null;

  const trimmed = name.trim();
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) {
      setError('Project name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(preset, trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project from example');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-[460px] border border-[#d0d7de] bg-white shadow-[0_8px_24px_rgba(31,35,40,0.18)]">
        <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#CC0000]" />
            <h2 className="text-[13px] font-semibold text-[#000000]">New Project from Example</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="p-1 text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-[12px]">
          <div className="border border-[#e8ecf0] bg-[#fbfcfd] px-3 py-2 space-y-0.5">
            <div className="font-medium text-[#000000]">{preset.title}</div>
            <div className="text-[11px] text-[#57606a]">{preset.summary}</div>
            <div className="text-[10.5px] font-mono text-[#57606a] pt-0.5">
              {preset.peripherals.join(' · ')}
            </div>
          </div>

          {error && (
            <div className="border border-[#cf222e] bg-[#ffebe9] px-3 py-2 text-[#cf222e]">{error}</div>
          )}

          <div className="space-y-1">
            <label htmlFor="example-project-name" className="block font-medium text-[#000000]">
              Project Name
            </label>
            <input
              id="example-project-name"
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={preset.title}
              maxLength={100}
              disabled={busy}
              className="w-full px-2.5 py-1.5 font-mono text-[12px] border border-[#d0d7de] bg-white text-[#000000] focus:outline-none focus:border-[#CC0000] disabled:opacity-60"
            />
            <div className="text-[10.5px] font-mono text-[#57606a]">
              Workspace folder: <span className="text-[#000000]">{previewSlug(trimmed || preset.title)}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e8ecf0]">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-3 py-1.5 text-[12px] border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#f6f8fa] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !trimmed}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium bg-[#CC0000] text-white hover:bg-[#990000] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
