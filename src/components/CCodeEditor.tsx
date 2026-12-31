import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildCustomCFunctionSignature,
  checkCSyntax,
  formatInputParamDecl,
  formatOutputParamDecl,
  generateDefaultCustomCBody,
  resolveCustomPortCType,
  tokenizeCLine,
  type SyntaxToken,
} from '../../shared/cSyntaxCheck.ts';
import type { CDiagnostic, CustomCPortConfig, ScopeSymbol } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

export type CCodeEditorMode = 'custom_c' | 'task' | 'isr';

interface CCodeEditorProps {
  mode?: CCodeEditorMode;
  label: string;
  code: string;
  inputs: CustomCPortConfig[];
  outputs: CustomCPortConfig[];
  signatureOverride?: string;
  signatureComment?: string;
  scopeSymbols?: ScopeSymbol[];
  scopeNote?: string;
  onChange: (nextCode: string) => void;
}

const TOKEN_CLASS: Record<SyntaxToken['kind'], string> = {
  plain: 'text-[#1f2328]',
  keyword: 'text-[#cf222e] font-medium',
  type: 'text-[#0550ae] font-medium',
  number: 'text-[#953800]',
  string: 'text-[#0a3069]',
  comment: 'text-[#6e7781] italic',
  preproc: 'text-[#8250df]',
  param: 'text-[#0b7285] font-semibold',
  func: 'text-[#6639ba]',
  op: 'text-[#57606a]',
};

const KIND_BADGE: Record<ScopeSymbol['kind'], { label: string; className: string }> = {
  param: { label: 'PARAM', className: 'bg-[#e6f4f7] text-[#0b7285] border-[#9fd3dd]' },
  global: { label: 'VAR', className: 'bg-[#ddf4ff] text-[#0550ae] border-[#80ccff]' },
  instance: { label: 'INST', className: 'bg-[#fbefff] text-[#6639ba] border-[#d8b9ff]' },
  macro: { label: 'MACRO', className: 'bg-[#fff8c5] text-[#9a6700] border-[#e3c65e]' },
  func: { label: 'FN', className: 'bg-[#dafbe1] text-[#1a7f37] border-[#7ee29a]' },
};

const CHIP_CLASS: Record<ScopeSymbol['kind'], string> = {
  param: 'border-[#9fd3dd] text-[#0b7285] hover:border-[#0b7285] bg-[#f4fbfc]',
  global: 'border-[#b6e3ff] text-[#0550ae] hover:border-[#0550ae] bg-[#f0f8ff]',
  instance: 'border-[#d8b9ff] text-[#6639ba] hover:border-[#6639ba] bg-[#fbf7ff]',
  macro: 'border-[#e3c65e] text-[#9a6700] hover:border-[#9a6700] bg-[#fffdf0]',
  func: 'border-[#82e596] text-[#1a7f37] hover:border-[#1a7f37] bg-[#f2fdf4]',
};

function getWordPrefix(text: string, caret: number): { prefix: string; start: number } {
  const before = text.slice(0, caret);
  const m = before.match(/([A-Za-z_][A-Za-z0-9_]*)$/);
  if (!m) return { prefix: '', start: caret };
  return { prefix: m[1], start: caret - m[1].length };
}

function filterScopeSymbols(symbols: ScopeSymbol[], prefix: string, forceAll: boolean): ScopeSymbol[] {
  if (!symbols.length) return [];
  const q = prefix.trim().toLowerCase();
  if (!q) return forceAll ? symbols.slice(0, 12) : [];
  const starts: ScopeSymbol[] = [];
  const contains: ScopeSymbol[] = [];
  for (const s of symbols) {
    const low = s.symbol.toLowerCase();
    if (low.startsWith(q)) starts.push(s);
    else if (low.includes(q)) contains.push(s);
  }
  return [...starts, ...contains].slice(0, 12);
}

interface HighlightedAreaProps {
  code: string;
  onChange: (val: string) => void;
  highlightNames: Set<string>;
  scopeSymbols: ScopeSymbol[];
  diagnostics: CDiagnostic[];
  heightClass: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  onKeyDownExtra?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onAutocompleteOpenChange?: (open: boolean) => void;
}

const HighlightedArea: React.FC<HighlightedAreaProps> = ({
  code,
  onChange,
  highlightNames,
  scopeSymbols,
  diagnostics,
  heightClass,
  textareaRef: externalRef,
  onKeyDownExtra,
  onAutocompleteOpenChange,
}) => {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const taRef = externalRef || internalRef;
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const [acOpen, setAcOpen] = useState(false);
  const [acForce, setAcForce] = useState(false);
  const [acPrefix, setAcPrefix] = useState('');
  const [acStart, setAcStart] = useState(0);
  const [acIndex, setAcIndex] = useState(0);
  const [acPos, setAcPos] = useState<{ top: number; left: number }>({ top: 28, left: 10 });

  const lines = useMemo(() => (code || '').replace(/\r\n/g, '\n').split('\n'), [code]);

  const highlightedLines = useMemo(() => {
    let inBlock = false;
    return lines.map((line) => {
      const { tokens, endInBlockComment } = tokenizeCLine(line, inBlock, highlightNames);
      inBlock = endInBlockComment;
      return tokens;
    });
  }, [lines, highlightNames]);

  const diagByLine = useMemo(() => {
    const map = new Map<number, CDiagnostic[]>();
    for (const d of diagnostics) {
      const list = map.get(d.line) ?? [];
      list.push(d);
      map.set(d.line, list);
    }
    return map;
  }, [diagnostics]);

  const suggestions = useMemo(
    () => (acOpen ? filterScopeSymbols(scopeSymbols, acPrefix, acForce) : []),
    [acOpen, scopeSymbols, acPrefix, acForce]
  );

  const isPopupVisible = acOpen && suggestions.length > 0;

  useEffect(() => {
    onAutocompleteOpenChange?.(isPopupVisible);
  }, [isPopupVisible, onAutocompleteOpenChange]);

  const computePopupPosition = (ta: HTMLTextAreaElement, caret: number, matchCount: number) => {
    const before = ta.value.slice(0, caret);
    const lineIdx = before.split('\n').length - 1;
    const lastNl = before.lastIndexOf('\n');
    const col = caret - (lastNl + 1);
    const rawTop = 8 + (lineIdx + 1) * 19 - ta.scrollTop;
    const rawLeft = 10 + col * 6.9 - ta.scrollLeft;
    const containerH = wrapperRef.current?.clientHeight ?? 180;
    const containerW = wrapperRef.current?.clientWidth ?? 260;
    const popupH = Math.min(200, Math.max(40, matchCount * 26 + 22));
    const top =
      rawTop + popupH > containerH && rawTop - 19 - popupH > 0
        ? Math.max(4, rawTop - 19 - popupH)
        : Math.max(4, Math.min(rawTop, Math.max(4, containerH - popupH)));
    const left = Math.max(6, Math.min(rawLeft, Math.max(6, containerW - 220)));
    setAcPos({ top, left });
  };

  const closeAutocomplete = () => {
    setAcOpen(false);
    setAcForce(false);
    setAcIndex(0);
  };

  const updateAutocompleteFromCaret = (nextVal: string, caret: number, force = false) => {
    if (!scopeSymbols.length) {
      closeAutocomplete();
      return;
    }
    const { prefix, start } = getWordPrefix(nextVal, caret);
    if (!force && prefix.length < 2) {
      closeAutocomplete();
      return;
    }
    const matches = filterScopeSymbols(scopeSymbols, prefix, force);
    if (matches.length === 0) {
      closeAutocomplete();
      return;
    }
    if (!force && matches.length === 1 && matches[0].symbol === prefix) {
      closeAutocomplete();
      return;
    }
    setAcPrefix(prefix);
    setAcStart(start);
    setAcForce(force);
    setAcIndex(0);
    setAcOpen(true);
    if (taRef.current) {
      computePopupPosition(taRef.current, caret, matches.length);
    }
  };

  const applySuggestion = (sym: ScopeSymbol) => {
    const ta = taRef.current;
    const caret = ta ? ta.selectionStart ?? code.length : code.length;
    const insert = sym.insertText || sym.symbol;
    const next = code.slice(0, acStart) + insert + code.slice(caret);
    onChange(next);
    closeAutocomplete();
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      const nextCaret = acStart + insert.length;
      ta.selectionStart = ta.selectionEnd = nextCaret;
    });
  };

  const syncScroll = () => {
    const ta = taRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
    if (acOpen) closeAutocomplete();
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const caret = e.target.selectionStart ?? val.length;
    onChange(val);
    updateAutocompleteFromCaret(val, caret, false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      const ta = e.currentTarget;
      updateAutocompleteFromCaret(code, ta.selectionStart ?? code.length, true);
      return;
    }

    if (isPopupVisible) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySuggestion(suggestions[acIndex] || suggestions[0]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAutocomplete();
        return;
      }
    }

    onKeyDownExtra?.(e);
    if (e.defaultPrevented) return;
    const ta = e.currentTarget;
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const insert = '  ';
      const next = code.slice(0, start) + insert + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + insert.length;
      });
    } else if (e.key === 'Enter') {
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const before = code.slice(0, start);
      const lineStart = before.lastIndexOf('\n') + 1;
      const currentLine = before.slice(lineStart);
      const indentMatch = currentLine.match(/^\s*/);
      let indent = indentMatch ? indentMatch[0] : '';
      if (currentLine.trimEnd().endsWith('{')) indent += '  ';
      e.preventDefault();
      const next = before + '\n' + indent + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 1 + indent.length;
      });
    }
  };

  return (
    <div className={`relative flex bg-white overflow-hidden font-mono text-[11.5px] leading-[19px] ${heightClass}`}>
      {/* Line Number Gutter */}
      <div
        ref={gutterRef}
        className="w-9 shrink-0 bg-[#f6f8fa] border-r border-[#e8ecf0] py-2 select-none overflow-hidden text-right pr-1.5 text-[10.5px] text-[#8c959f] tabular-nums"
      >
        {lines.map((_, idx) => {
          const lineNum = idx + 1;
          const lineDiags = diagByLine.get(lineNum);
          const hasErr = lineDiags?.some((d) => d.severity === 'error');
          const hasWarn = !hasErr && lineDiags?.some((d) => d.severity === 'warning');
          const tip = lineDiags?.map((d) => d.message).join(' | ');
          return (
            <div
              key={lineNum}
              title={tip}
              className={`h-[19px] flex items-center justify-end gap-1 ${
                hasErr
                  ? 'text-[#cf222e] font-semibold bg-[#ffebe9]'
                  : hasWarn
                    ? 'text-[#bc4c00] font-semibold bg-[#fff8c5]'
                    : ''
              }`}
            >
              {hasErr && <span className="w-1.5 h-1.5 rounded-full bg-[#cf222e] shrink-0" />}
              {hasWarn && <span className="w-1.5 h-1.5 rounded-full bg-[#bc4c00] shrink-0" />}
              <span>{lineNum}</span>
            </div>
          );
        })}
      </div>

      {/* Overlay Highlighter + Transparent Textarea + Autocomplete */}
      <div ref={wrapperRef} className="relative flex-1 min-w-0 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="absolute inset-0 m-0 py-2 px-2.5 overflow-hidden whitespace-pre pointer-events-none font-mono text-[11.5px] leading-[19px] tab-size-2"
        >
          {highlightedLines.map((toks, idx) => (
            <div key={idx} className="h-[19px]">
              {toks.length === 0 ? '\u200b' : toks.map((t, ti) => (
                <span key={ti} className={TOKEN_CLASS[t.kind]}>
                  {t.text}
                </span>
              ))}
            </div>
          ))}
        </pre>
        <textarea
          ref={taRef}
          value={code}
          onChange={handleChange}
          onScroll={syncScroll}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(closeAutocomplete, 120)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className="relative z-10 w-full h-full m-0 py-2 px-2.5 resize-none bg-transparent text-transparent caret-[#000000] focus:outline-none whitespace-pre overflow-auto font-mono text-[11.5px] leading-[19px] selection:bg-[#b6d4fe]/60"
        />

        {/* Expression Autocomplete Popup */}
        {isPopupVisible && (
          <div
            style={{ top: acPos.top, left: acPos.left }}
            className="absolute z-30 w-64 max-w-[calc(100%-12px)] max-h-[200px] overflow-y-auto bg-white border border-[#d0d7de] shadow-lg text-[11px]"
          >
            <div className="px-2 py-0.5 bg-[#f6f8fa] border-b border-[#e8ecf0] flex items-center justify-between text-[9.5px] text-[#57606a]">
              <span>Scope Suggestions</span>
              <span>↑↓ Enter/Tab</span>
            </div>
            {suggestions.map((sym, idx) => {
              const badge = KIND_BADGE[sym.kind];
              const active = idx === acIndex;
              return (
                <button
                  key={`${sym.kind}-${sym.symbol}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(sym);
                  }}
                  title={`${sym.detail} (${sym.type})`}
                  className={`w-full px-2 py-1 flex items-center gap-1.5 text-left cursor-pointer ${
                    active ? 'bg-[#ddf4ff]' : 'hover:bg-[#f6f8fa]'
                  }`}
                >
                  <span className={`px-1 py-0 text-[9px] font-sans font-semibold border shrink-0 ${badge.className}`}>
                    {badge.label}
                  </span>
                  <span className="font-mono text-[#1f2328] truncate flex-1">{sym.symbol}</span>
                  <span className="font-mono text-[9.5px] text-[#57606a] truncate max-w-[78px]">{sym.type}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const CCodeEditor: React.FC<CCodeEditorProps> = ({
  mode = 'custom_c',
  label,
  code,
  inputs,
  outputs,
  signatureOverride,
  signatureComment,
  scopeSymbols = [],
  scopeNote,
  onChange,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [compilerDiags, setCompilerDiags] = useState<CDiagnostic[]>([]);
  const [compilerName, setCompilerName] = useState<string | null>(null);
  const [compilerStatus, setCompilerStatus] = useState<'idle' | 'checking' | 'ok' | 'unavailable' | 'error'>('idle');
  const [scopeQuery, setScopeQuery] = useState('');
  const modalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const modalAcOpenRef = useRef(false);

  const signature = useMemo(
    () => signatureOverride || buildCustomCFunctionSignature(label, inputs, outputs),
    [signatureOverride, label, inputs, outputs]
  );

  const highlightNames = useMemo(() => {
    const names = new Set<string>();
    for (const p of [...inputs, ...outputs]) {
      if (p.name) names.add(p.name);
    }
    for (const sym of scopeSymbols) {
      if (sym.kind !== 'func') names.add(sym.symbol);
    }
    return names;
  }, [inputs, outputs, scopeSymbols]);

  const externalScopeSymbols = useMemo(
    () => scopeSymbols.filter((s) => s.kind !== 'param'),
    [scopeSymbols]
  );

  const filteredModalScope = useMemo(() => {
    const q = scopeQuery.trim().toLowerCase();
    if (!q) return externalScopeSymbols;
    return externalScopeSymbols.filter(
      (s) => s.symbol.toLowerCase().includes(q) || s.detail.toLowerCase().includes(q)
    );
  }, [externalScopeSymbols, scopeQuery]);

  // Instant live client-side C/C++ syntax & semantic check
  const liveDiags = useMemo(
    () => checkCSyntax(code, inputs, outputs),
    [code, inputs, outputs]
  );

  // Reset stale compiler diagnostics whenever code or signature changes
  useEffect(() => {
    setCompilerDiags([]);
    setCompilerStatus('idle');
  }, [code, signature]);

  // Close expanded modal on Escape (unless autocomplete popup handled it)
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modalAcOpenRef.current) {
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const allDiags = useMemo(() => [...liveDiags, ...compilerDiags], [liveDiags, compilerDiags]);
  const errorCount = allDiags.filter((d) => d.severity === 'error').length;
  const warnCount = allDiags.filter((d) => d.severity === 'warning').length;

  const editorLabel =
    mode === 'task'
      ? 'Task C Body'
      : mode === 'isr'
        ? 'ISR Hook C Code'
        : 'C/C++ Implementation';

  const modalTitle =
    mode === 'task'
      ? `${label} — Periodic Task C Editor`
      : mode === 'isr'
        ? `${label} — Hardware Interrupt C Editor`
        : `${label} — C/C++ Function Editor`;

  const runCompilerCheck = async () => {
    setCompilerStatus('checking');
    try {
      const scopeStubs = scopeSymbols
        .map((s) => s.declStub)
        .filter((s): s is string => Boolean(s));
      const res = await api.checkCSyntax({
        label,
        inputs,
        outputs,
        code,
        signatureOverride,
        scopeStubs,
      });
      setCompilerName(res.compiler);
      setCompilerDiags(res.diagnostics);
      if (!res.compiler) {
        setCompilerStatus('unavailable');
      } else {
        setCompilerStatus(res.diagnostics.some((d) => d.severity === 'error') ? 'error' : 'ok');
      }
    } catch {
      setCompilerStatus('unavailable');
    }
  };

  const insertSnippet = (snippet: string, target: 'inline' | 'modal') => {
    const ta = target === 'modal' ? modalTextareaRef.current : inlineTextareaRef.current;
    if (!ta) {
      onChange(code + snippet);
      return;
    }
    const start = ta.selectionStart ?? code.length;
    const end = ta.selectionEnd ?? code.length;
    const next = code.slice(0, start) + snippet + code.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + snippet.length;
    });
  };

  const focusLine = (lineNum: number) => {
    const ta = modalTextareaRef.current;
    if (!ta) return;
    const lines = code.replace(/\r\n/g, '\n').split('\n');
    const clamped = Math.max(1, Math.min(lines.length, lineNum));
    let offset = 0;
    for (let i = 0; i < clamped - 1; i++) offset += lines[i].length + 1;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = offset;
    ta.scrollTop = Math.max(0, (clamped - 3) * 19);
  };

  const handleResetTemplate = () => {
    onChange(generateDefaultCustomCBody(inputs, outputs));
  };

  return (
    <div className="space-y-1.5">
      {/* Header row with title + status + expand */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#57606a]">{editorLabel}</span>
        <div className="flex items-center gap-1.5">
          {errorCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#cf222e]">
              <AlertCircle className="w-3 h-3" /> {errorCount} err
            </span>
          ) : warnCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#bc4c00]">
              <AlertTriangle className="w-3 h-3" /> {warnCount} warn
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#1a7f37]">
              <CheckCircle2 className="w-3 h-3" /> OK
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded(true)}
            title="Expand C/C++ editor"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] border border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000] hover:border-[#CC0000] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            Expand
          </button>
        </div>
      </div>

      {/* Inline Editor Frame */}
      <div className={`border ${errorCount > 0 ? 'border-[#cf222e]' : 'border-[#d0d7de]'} bg-white overflow-hidden`}>
        <div
          title={signatureComment ? `${signature} ${signatureComment}` : signature}
          className="px-2 py-1 bg-[#f6f8fa] border-b border-[#e8ecf0] font-mono text-[10.5px] text-[#0550ae] truncate"
        >
          {signature} {'{'}
          {signatureComment && (
            <span className="text-[#6e7781] italic ml-1">{signatureComment}</span>
          )}
        </div>
        <HighlightedArea
          code={code}
          onChange={onChange}
          highlightNames={highlightNames}
          scopeSymbols={scopeSymbols}
          diagnostics={allDiags}
          heightClass="h-36"
          textareaRef={inlineTextareaRef}
        />
        <div className="px-2 py-0.5 bg-[#f6f8fa] border-t border-[#e8ecf0] flex items-center justify-between font-mono text-[10px] text-[#57606a]">
          <span>{'}'}</span>
          <span className="font-sans text-[9.5px] text-[#8c959f]">
            {scopeSymbols.length > 0 ? 'Ctrl+Space autocomplete' : 'No scope symbols'}
          </span>
        </div>
      </div>

      {/* Accessible Scope Hints (clickable chips to insert public runtime symbols) */}
      {externalScopeSymbols.length > 0 && (
        <div className="border border-[#e8ecf0] bg-[#f8fafc] p-1.5 space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-medium text-[#57606a]">
              Accessible Scope ({externalScopeSymbols.length})
            </span>
            <span className="text-[#8c959f]">Click to insert</span>
          </div>
          <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
            {externalScopeSymbols.map((sym) => (
              <button
                key={`${sym.kind}-${sym.symbol}`}
                type="button"
                onClick={() => insertSnippet(sym.insertText || sym.symbol, 'inline')}
                title={`${sym.detail} — ${sym.type}`}
                className={`px-1.5 py-0.5 font-mono text-[10px] border cursor-pointer transition-colors ${CHIP_CLASS[sym.kind]}`}
              >
                {sym.symbol}
              </button>
            ))}
          </div>
          {scopeNote && (
            <div className="text-[9.5px] text-[#6e7781] leading-snug">{scopeNote}</div>
          )}
        </div>
      )}

      {/* Compact inline diagnostics summary */}
      {allDiags.length > 0 && (
        <div className="border border-[#e8ecf0] bg-[#f8fafc] divide-y divide-[#e8ecf0] max-h-24 overflow-y-auto">
          {allDiags.slice(0, 5).map((d, idx) => (
            <div
              key={`${d.line}-${idx}`}
              className={`px-2 py-1 text-[10.5px] flex items-start gap-1.5 ${
                d.severity === 'error'
                  ? 'text-[#cf222e]'
                  : d.severity === 'warning'
                    ? 'text-[#bc4c00]'
                    : 'text-[#0969da]'
              }`}
            >
              {d.severity === 'error' ? (
                <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
              ) : d.severity === 'warning' ? (
                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-3 h-3 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug">
                <strong className="font-mono">L{d.line}:</strong> {d.message}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Expanded Full-Size Code Editor Modal */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setExpanded(false);
          }}
        >
          <div className="w-full max-w-4xl h-[84vh] bg-white border border-[#d0d7de] shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="h-11 px-4 bg-[#CC0000] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-[13px] truncate">{modalTitle}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {mode === 'custom_c' && (
                  <button
                    type="button"
                    onClick={handleResetTemplate}
                    title="Generate default template body from current inputs/outputs"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Template
                  </button>
                )}
                <button
                  type="button"
                  onClick={runCompilerCheck}
                  disabled={compilerStatus === 'checking'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white text-[#CC0000] hover:bg-[#fdecec] disabled:opacity-60 cursor-pointer"
                >
                  {compilerStatus === 'checking' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3 h-3" />
                  )}
                  Check with Compiler
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Close expanded editor"
                  className="p-1 text-white/90 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Parameter / Signature Helper Bar */}
            {mode === 'custom_c' ? (
              <div className="px-4 py-2 bg-[#f6f8fa] border-b border-[#e8ecf0] flex flex-wrap items-center gap-2 text-[11px] shrink-0">
                <span className="text-[#57606a] font-medium">Inputs:</span>
                {inputs.length === 0 ? (
                  <span className="text-[#8c959f] italic">none</span>
                ) : (
                  inputs.map((inp) => {
                    const info = resolveCustomPortCType(inp);
                    const snippet =
                      info.isString && inp.arrayLen && inp.arrayLen > 1
                        ? `${inp.name}[0]`
                        : info.isCustom && !info.isPointer && (!inp.arrayLen || inp.arrayLen <= 1)
                          ? `${inp.name}->`
                          : inp.arrayLen && inp.arrayLen > 1
                            ? `${inp.name}[0]`
                            : inp.name;
                    return (
                      <button
                        key={inp.id}
                        type="button"
                        onClick={() => insertSnippet(snippet, 'modal')}
                        className="px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-[#d0d7de] text-[#0550ae] hover:border-[#0550ae] cursor-pointer"
                        title="Click to insert input reference at cursor"
                      >
                        {formatInputParamDecl(inp)}
                      </button>
                    );
                  })
                )}
                <span className="text-[#d0d7de]">|</span>
                <span className="text-[#57606a] font-medium">Outputs:</span>
                {outputs.length === 0 ? (
                  <span className="text-[#8c959f] italic">none</span>
                ) : (
                  outputs.map((out) => {
                    const info = resolveCustomPortCType(out);
                    const snippet = info.isString
                      ? `${out.name}[0] = '\\0';`
                      : info.isCustom && !info.isPointer && (!out.arrayLen || out.arrayLen <= 1)
                        ? `${out.name}->`
                        : out.arrayLen && out.arrayLen > 1
                          ? `${out.name}[0] = `
                          : `*${out.name} = `;
                    return (
                      <button
                        key={out.id}
                        type="button"
                        onClick={() => insertSnippet(snippet, 'modal')}
                        className="px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-[#d0d7de] text-[#1a7f37] hover:border-[#1a7f37] cursor-pointer"
                        title="Click to insert output assignment at cursor"
                      >
                        {formatOutputParamDecl(out)}
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="px-4 py-1.5 bg-[#f6f8fa] border-b border-[#e8ecf0] flex items-center justify-between text-[11px] text-[#57606a] shrink-0">
                <span>
                  Fixed signature ({mode === 'task' ? 'non-blocking SysTick task' : 'hardware interrupt hook'}).
                </span>
                <span className="text-[10.5px] text-[#8c959f]">Press Ctrl+Space for scope autocomplete</span>
              </div>
            )}

            {/* Accessible Scope Symbol Bar (searchable) */}
            {externalScopeSymbols.length > 0 && (
              <div className="px-4 py-1.5 bg-[#f8fafc] border-b border-[#e8ecf0] space-y-1.5 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10.5px] font-medium text-[#57606a] shrink-0">
                    Canvas Scope ({filteredModalScope.length}/{externalScopeSymbols.length})
                  </span>
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3 h-3 text-[#8c959f] absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={scopeQuery}
                      onChange={(e) => setScopeQuery(e.target.value)}
                      placeholder="Filter globals, instances, functions..."
                      className="w-full pl-6 pr-2 py-0.5 text-[10.5px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
                    />
                  </div>
                  {scopeNote && (
                    <span className="text-[10px] text-[#6e7781] truncate hidden md:inline">{scopeNote}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                  {filteredModalScope.length === 0 ? (
                    <span className="text-[10px] text-[#8c959f] italic">No matching scope symbols</span>
                  ) : (
                    filteredModalScope.map((sym) => {
                      const badge = KIND_BADGE[sym.kind];
                      return (
                        <button
                          key={`${sym.kind}-${sym.symbol}`}
                          type="button"
                          onClick={() => insertSnippet(sym.insertText || sym.symbol, 'modal')}
                          title={`${sym.detail} — ${sym.type}`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] border cursor-pointer ${CHIP_CLASS[sym.kind]}`}
                        >
                          <span className="font-sans text-[8.5px] font-semibold opacity-75">{badge.label}</span>
                          {sym.symbol}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Locked Function Signature */}
            <div className="px-4 py-1.5 bg-[#f8fafc] border-b border-[#e8ecf0] font-mono text-[12px] text-[#0550ae] shrink-0 overflow-x-auto whitespace-nowrap">
              {signature} {'{'}
              {signatureComment && (
                <span className="text-[#6e7781] italic ml-2">{signatureComment}</span>
              )}
            </div>

            {/* Full Editor Area */}
            <div className="flex-1 min-h-0 flex flex-col">
              <HighlightedArea
                code={code}
                onChange={onChange}
                highlightNames={highlightNames}
                scopeSymbols={scopeSymbols}
                diagnostics={allDiags}
                heightClass="flex-1 min-h-0"
                textareaRef={modalTextareaRef}
                onAutocompleteOpenChange={(open) => {
                  modalAcOpenRef.current = open;
                }}
              />
            </div>

            <div className="px-4 py-1 bg-[#f8fafc] border-t border-b border-[#e8ecf0] font-mono text-[12px] text-[#57606a] shrink-0">
              {'}'}
            </div>

            {/* Diagnostics Pane */}
            <div className="h-36 flex flex-col bg-white shrink-0">
              <div className="px-4 py-1.5 bg-[#f6f8fa] border-b border-[#e8ecf0] flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[#000000]">Diagnostics</span>
                  <span className={errorCount > 0 ? 'text-[#cf222e] font-medium' : 'text-[#57606a]'}>
                    {errorCount} error{errorCount === 1 ? '' : 's'}
                  </span>
                  <span className={warnCount > 0 ? 'text-[#bc4c00] font-medium' : 'text-[#57606a]'}>
                    {warnCount} warning{warnCount === 1 ? '' : 's'}
                  </span>
                  {compilerStatus === 'ok' && compilerName && (
                    <span className="text-[#1a7f37]">Verified with {compilerName}</span>
                  )}
                  {compilerStatus === 'unavailable' && (
                    <span className="text-[#57606a]">No local C compiler detected; using live built-in checker</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
                >
                  <Minimize2 className="w-3 h-3" />
                  Done
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-1.5 font-mono text-[11px] space-y-1">
                {allDiags.length === 0 ? (
                  <div className="text-[#1a7f37] flex items-center gap-1.5 py-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    No syntax or interface issues detected.
                  </div>
                ) : (
                  allDiags.map((d, idx) => (
                    <button
                      key={`${d.source}-${d.line}-${idx}`}
                      type="button"
                      onClick={() => focusLine(d.line)}
                      className={`w-full text-left flex items-start gap-2 px-1.5 py-0.5 hover:bg-[#f6f8fa] cursor-pointer ${
                        d.severity === 'error'
                          ? 'text-[#cf222e]'
                          : d.severity === 'warning'
                            ? 'text-[#bc4c00]'
                            : 'text-[#0969da]'
                      }`}
                    >
                      <span className="uppercase text-[10px] font-semibold shrink-0">
                        [{d.source || 'check'}] L{d.line}{d.column ? `:${d.column}` : ''}
                      </span>
                      <span>{d.message}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
