import React, { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Folder,
  FolderOpen,
  FileCode2,
  FileText,
  FileJson,
  Sliders,
  Binary,
  ChevronRight,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import type { DiskFileEntry, GeneratedFiles, SchematicGraph } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

const C_KEYWORDS = new Set([
  'void', 'int', 'uint8_t', 'uint16_t', 'uint32_t', 'int32_t', 'float', 'if', 'else', 'while',
  'for', 'return', 'const', 'typedef', 'struct', 'extern', 'bool', 'true', 'false',
  'static', 'volatile',
]);

function highlightLine(line: string, fileName: string): React.ReactNode[] {
  const trimmed = line.trimStart();
  if (fileName.endsWith('.json')) {
    const parts = line.split(/("[^"]*")/g);
    return parts.map((p, i) => {
      if (p.startsWith('"')) {
        const isKey = line.slice(line.indexOf(p) + p.length).trimStart().startsWith(':');
        return <span key={i} className={isKey ? 'text-[#0550ae]' : 'text-[#0a3069]'}>{p}</span>;
      }
      return <span key={i} className="text-[#000000]">{p}</span>;
    });
  }

  if (trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('//')) {
    return [<span key="c" className="text-[#57606a] italic">{line}</span>];
  }
  if (trimmed.startsWith('#include') || trimmed.startsWith('#define') || trimmed.startsWith('#ifndef') || trimmed.startsWith('#endif')) {
    const firstSpace = line.indexOf(' ');
    if (firstSpace === -1) return [<span key="d" className="text-[#953800]">{line}</span>];
    return [
      <span key="d" className="text-[#953800] font-medium">{line.slice(0, firstSpace)}</span>,
      <span key="r" className="text-[#0a3069]">{line.slice(firstSpace)}</span>,
    ];
  }

  const parts = line.split(/(\b[A-Za-z_][A-Za-z0-9_]*\b|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?[fU]?\b)/g);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith('"') || part.startsWith("'")) {
      return <span key={i} className="text-[#0a3069]">{part}</span>;
    }
    if (/^\d+(?:\.\d+)?[fU]?$/.test(part)) {
      return <span key={i} className="text-[#0550ae]">{part}</span>;
    }
    if (C_KEYWORDS.has(part)) {
      return <span key={i} className="text-[#0550ae] font-medium">{part}</span>;
    }
    if (part.startsWith('DL_') || part.startsWith('SYSCFG_') || part.startsWith('NVIC_') || part.endsWith('_IRQHandler') || part === 'SysTick_Handler') {
      return <span key={i} className="text-[#8250df]">{part}</span>;
    }
    if (/^[A-Z][A-Z0-9_]{2,}$/.test(part)) {
      return <span key={i} className="text-[#953800]">{part}</span>;
    }
    return <span key={i} className="text-[#000000]">{part}</span>;
  });
}

function getFileIcon(name: string, kind: DiskFileEntry['kind']) {
  if (kind === 'source' || name.endsWith('.c')) return <FileCode2 className="w-3.5 h-3.5 text-[#CC0000] shrink-0" />;
  if (kind === 'header' || name.endsWith('.h')) return <FileCode2 className="w-3.5 h-3.5 text-[#8250df] shrink-0" />;
  if (kind === 'syscfg' || name.endsWith('.syscfg')) return <Sliders className="w-3.5 h-3.5 text-[#1a7f37] shrink-0" />;
  if (kind === 'schematic' || name.endsWith('.json')) return <FileJson className="w-3.5 h-3.5 text-[#9a6700] shrink-0" />;
  if (kind === 'build') return <Binary className="w-3.5 h-3.5 text-[#57606a] shrink-0" />;
  return <FileText className="w-3.5 h-3.5 text-[#57606a] shrink-0" />;
}

interface CodePreviewPanelProps {
  projectId: string | null;
  projectName: string;
  files: GeneratedFiles;
  graph: SchematicGraph;
  refreshSignal?: number;
}

export const CodePreviewPanel: React.FC<CodePreviewPanelProps> = ({
  projectId,
  projectName,
  files,
  graph,
  refreshSignal,
}) => {
  const [activePath, setActivePath] = useState<string>('ti_msp_dl_config.c');
  const [diskFiles, setDiskFiles] = useState<DiskFileEntry[]>([]);
  const [diskContent, setDiskContent] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [rootExpanded, setRootExpanded] = useState(true);
  const [buildExpanded, setBuildExpanded] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const loadFiles = async () => {
    if (!projectId) return;
    setLoadingFiles(true);
    try {
      const res = await api.listProjectFiles(projectId);
      setDiskFiles(res.files);
    } catch {
      // keep existing live generated list
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, refreshSignal]);

  const liveMap: Record<string, string> = {
    'ti_msp_dl_config.c': files.configC,
    'ti_msp_dl_config.h': files.configH,
    'main.c': files.mainC,
    'project.syscfg': files.syscfg,
    'schematic.mlc.json': JSON.stringify(graph, null, 2) + '\n',
  };

  const handleSelectFile = async (relativePath: string) => {
    setActivePath(relativePath);
    if (!(relativePath in liveMap) && projectId) {
      try {
        const res = await api.readProjectFile(projectId, relativePath);
        setDiskContent((prev) => ({ ...prev, [relativePath]: res.content }));
      } catch {
        setDiskContent((prev) => ({ ...prev, [relativePath]: '/* Unable to read file from disk */' }));
      }
    }
  };

  const content = activePath in liveMap ? liveMap[activePath] : diskContent[activePath] ?? '';
  const lines = content.split('\n');

  const rootOrder = ['ti_msp_dl_config.c', 'ti_msp_dl_config.h', 'main.c', 'project.syscfg', 'schematic.mlc.json'];
  const rootFiles = diskFiles
    .filter((f) => f.directory === '')
    .sort((a, b) => {
      const ia = rootOrder.indexOf(a.name);
      const ib = rootOrder.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  const displayRootFiles: DiskFileEntry[] =
    rootFiles.length > 0
      ? rootFiles
      : rootOrder.map((name) => ({
          name,
          relativePath: name,
          sizeBytes: (liveMap[name] || '').length,
          kind: name.endsWith('.c')
            ? 'source'
            : name.endsWith('.h')
              ? 'header'
              : name.endsWith('.syscfg')
                ? 'syscfg'
                : 'schematic',
          directory: '',
        }));
  const buildFiles = diskFiles.filter((f) => f.directory === 'build');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const folderLabel = projectName.replace(/\.mlc$/i, '') || 'project';

  return (
    <div className="flex h-full w-full bg-white overflow-hidden">
      {/* Left Side File Explorer (replaces Arduino-style horizontal tabs) */}
      <div className="w-[188px] shrink-0 border-r border-[#d0d7de] bg-[#f6f8fa] flex flex-col overflow-hidden select-none">
        <div className="h-9 px-2.5 border-b border-[#d0d7de] flex items-center justify-between shrink-0">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#57606a]">
            Explorer
          </span>
          <button
            type="button"
            onClick={loadFiles}
            title="Refresh files from disk"
            aria-label="Refresh files"
            className="p-1 text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loadingFiles ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-1 text-[11.5px]">
          <button
            type="button"
            onClick={() => setRootExpanded((e) => !e)}
            className="w-full flex items-center gap-1 px-1.5 py-1 text-left font-medium text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
          >
            {rootExpanded ? (
              <ChevronDown className="w-3 h-3 text-[#57606a] shrink-0" />
            ) : (
              <ChevronRight className="w-3 h-3 text-[#57606a] shrink-0" />
            )}
            {rootExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 text-[#57606a] shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-[#57606a] shrink-0" />
            )}
            <span className="truncate">{folderLabel}</span>
          </button>

          {rootExpanded && (
            <div className="mt-0.5">
              {displayRootFiles.map((f) => {
                const isActive = activePath === f.relativePath;
                return (
                  <button
                    key={f.relativePath}
                    type="button"
                    onClick={() => handleSelectFile(f.relativePath)}
                    className={`w-full flex items-center justify-between gap-1.5 pl-6 pr-2 py-1 text-left cursor-pointer ${
                      isActive
                        ? 'bg-[#fdecec] text-[#CC0000] font-medium'
                        : 'text-[#24292f] hover:bg-[#eaeef2]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {getFileIcon(f.name, f.kind)}
                      <span className="truncate font-mono text-[11px]">{f.name}</span>
                    </span>
                  </button>
                );
              })}

              {/* build/ folder from disk */}
              <button
                type="button"
                onClick={() => setBuildExpanded((e) => !e)}
                className="w-full flex items-center gap-1 pl-5 pr-2 py-1 mt-0.5 text-left text-[#57606a] hover:bg-[#eaeef2] cursor-pointer"
              >
                {buildExpanded ? (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronRight className="w-3 h-3 shrink-0" />
                )}
                {buildExpanded ? (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="font-mono text-[11px]">build</span>
              </button>

              {buildExpanded && (
                <div>
                  {buildFiles.length === 0 ? (
                    <div className="pl-11 pr-2 py-0.5 text-[10.5px] italic text-[#8c959f]">
                      (empty)
                    </div>
                  ) : (
                    buildFiles.map((f) => (
                      <button
                        key={f.relativePath}
                        type="button"
                        onClick={() => handleSelectFile(f.relativePath)}
                        className={`w-full flex items-center gap-1.5 pl-10 pr-2 py-1 text-left cursor-pointer ${
                          activePath === f.relativePath
                            ? 'bg-[#fdecec] text-[#CC0000] font-medium'
                            : 'text-[#57606a] hover:bg-[#eaeef2]'
                        }`}
                      >
                        {getFileIcon(f.name, f.kind)}
                        <span className="truncate font-mono text-[11px]">{f.name}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Code Viewer */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white">
        <div className="h-9 border-b border-[#d0d7de] bg-[#f6f8fa] px-3 flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {getFileIcon(activePath, activePath.startsWith('build/') ? 'build' : 'source')}
            <span className="text-[12px] font-medium text-[#000000] truncate font-mono">
              {activePath}
            </span>
            <span className="text-[11px] text-[#57606a] whitespace-nowrap hidden sm:inline">
              · {activePath in liveMap ? 'Live 1:1 Sync' : 'Disk File'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#eaeef2] shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-[#1a7f37]" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="flex-1 overflow-auto font-mono text-[12px] leading-[1.65] py-2 bg-white">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-[#f6f8fa]">
                  <td className="w-11 select-none pr-3 pl-2 text-right text-[#8c959f] tabular-nums align-top">
                    {idx + 1}
                  </td>
                  <td className="pr-4 whitespace-pre">{highlightLine(line, activePath)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
