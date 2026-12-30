import React, { useEffect, useState } from 'react';
import { X, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { DetectedToolchain, ProbeType, SettingsRecord } from '../../shared/types.ts';

interface SettingsModalProps {
  open: boolean;
  settings: SettingsRecord;
  onClose: () => void;
  onSaved: (next: SettingsRecord) => void;
}

const PROBE_OPTIONS: { value: ProbeType; label: string }[] = [
  { value: 'jlink', label: 'SEGGER J-Link (SWD)' },
  { value: 'openocd', label: 'OpenOCD (Generic SWD)' },
  { value: 'cmsis_dap', label: 'CMSIS-DAP (OpenOCD)' },
  { value: 'stlink', label: 'ST-Link (OpenOCD)' },
  { value: 'xds110', label: 'TI XDS110 (DSLite)' },
  { value: 'uart_bsl', label: 'UART BSL Bootloader' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, settings, onClose, onSaved }) => {
  const [form, setForm] = useState<SettingsRecord>(settings);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detection, setDetection] = useState<DetectedToolchain | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setError(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleDetect = async () => {
    setDetecting(true);
    setError(null);
    try {
      const res = await api.detectToolchain();
      setDetection(res);
      setForm((prev) => ({
        ...prev,
        ccsPath: res.ccsPath || prev.ccsPath,
        sdkPath: res.sdkPath || prev.sdkPath,
        sysconfigPath: res.sysconfigPath || prev.sysconfigPath,
        jlinkPath: res.jlinkPath || prev.jlinkPath,
        openocdPath: res.openocdPath || prev.openocdPath,
        dslitePath: res.dslitePath || prev.dslitePath,
        bslCliPath: res.bslCliPath || prev.bslCliPath,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan host toolchain');
    } finally {
      setDetecting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await api.saveSettings(form);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-[660px] border border-[#d0d7de] bg-white shadow-[0_8px_24px_rgba(31,35,40,0.18)] flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-[#000000]">Toolchain &amp; Hardware Probe Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-4 space-y-4 text-[12px]">
          {error && (
            <div className="border border-[#cf222e] bg-[#ffebe9] px-3 py-2 text-[#cf222e] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Auto-detect bar */}
          <div className="flex items-center justify-between border border-[#d0d7de] bg-[#f6f8fa] px-3 py-2">
            <div>
              <div className="font-medium text-[#000000]">Host OS Toolchain Discovery</div>
              <div className="text-[11px] text-[#57606a]">
                Scans standard directories and PATH for CCS 21.0.0, tiarmclang, SysConfig, SDK, and flash probes.
              </div>
            </div>
            <button
              type="button"
              onClick={handleDetect}
              disabled={detecting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-[#d0d7de] bg-white hover:bg-[#eaeef2] text-[#000000] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              {detecting ? 'Scanning...' : 'Auto-Detect'}
            </button>
          </div>

          {detection && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border border-[#d0d7de] bg-[#fbfcfd] px-3 py-2 text-[11px] font-mono">
              {Object.entries(detection.detected).map(([k, found]) => (
                <div key={k} className="flex items-center gap-1.5">
                  {found ? (
                    <CheckCircle2 className="w-3 h-3 text-[#1a7f37] shrink-0" />
                  ) : (
                    <AlertCircle className="w-3 h-3 text-[#9a6700] shrink-0" />
                  )}
                  <span className={found ? 'text-[#1a7f37]' : 'text-[#57606a]'}>
                    {k}: {found ? 'OK' : 'missing'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">Code Composer Studio 21.0.0 Path</span>
              <input
                type="text"
                placeholder="e.g. C:\ti\ccs2100 or /opt/ti/ccs2100"
                value={form.ccsPath}
                onChange={(e) => setForm({ ...form, ccsPath: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">MSPM0 SDK Path</span>
              <input
                type="text"
                placeholder="e.g. C:\ti\mspm0_sdk_2_03_00_07"
                value={form.sdkPath}
                onChange={(e) => setForm({ ...form, sdkPath: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">TI SysConfig CLI Path</span>
              <input
                type="text"
                placeholder="e.g. C:\ti\sysconfig_1.22.0\sysconfig_cli.bat"
                value={form.sysconfigPath}
                onChange={(e) => setForm({ ...form, sysconfigPath: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">
                Project Workspace Directory (Outside App Folder)
              </span>
              <input
                type="text"
                placeholder="e.g. C:\Users\YourName\MSP Low-Code Studio Workspace or ~/MSP Low-Code Studio Workspace"
                value={form.workspaceDir}
                onChange={(e) => setForm({ ...form, workspaceDir: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
              <span className="block text-[10.5px] text-[#57606a]">
                All project folders, generated DriverLib C files, SysConfig files, and build outputs are stored here — never inside the application directory.
              </span>
            </label>
          </div>

          <div className="border-t border-[#d0d7de] pt-3 grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">Active Flash Probe</span>
              <select
                value={form.defaultProbe}
                onChange={(e) => setForm({ ...form, defaultProbe: e.target.value as ProbeType })}
                className="w-full px-2.5 py-1.5 text-[12px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              >
                {PROBE_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">SWD Clock Speed (kHz)</span>
              <select
                value={form.swdClockKhz}
                onChange={(e) => setForm({ ...form, swdClockKhz: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              >
                <option value={500}>500 kHz</option>
                <option value={1000}>1000 kHz (1 MHz)</option>
                <option value={2000}>2000 kHz (2 MHz)</option>
                <option value={4000}>4000 kHz (4 MHz)</option>
                <option value={8000}>8000 kHz (8 MHz)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">JLinkExe Path</span>
              <input
                type="text"
                value={form.jlinkPath}
                onChange={(e) => setForm({ ...form, jlinkPath: e.target.value })}
                className="w-full px-2.5 py-1 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">OpenOCD Path</span>
              <input
                type="text"
                value={form.openocdPath}
                onChange={(e) => setForm({ ...form, openocdPath: e.target.value })}
                className="w-full px-2.5 py-1 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">DSLite (XDS110) Path</span>
              <input
                type="text"
                value={form.dslitePath}
                onChange={(e) => setForm({ ...form, dslitePath: e.target.value })}
                className="w-full px-2.5 py-1 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">UART Port / BSL Port</span>
              <input
                type="text"
                placeholder="COM3 or /dev/ttyACM0"
                value={form.uartPort}
                onChange={(e) => setForm({ ...form, uartPort: e.target.value })}
                className="w-full px-2.5 py-1 font-mono text-[11px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#d0d7de] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-[12px] border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#f3f5f7] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-[12px] font-medium border border-[#CC0000] bg-[#CC0000] text-white hover:bg-[#990000] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
