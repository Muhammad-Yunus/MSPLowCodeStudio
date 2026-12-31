import React, { useEffect, useRef, useState } from 'react';
import {
  Plug,
  Unplug,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import type { LogMessage } from '../../shared/types.ts';

interface SerialPortLike {
  open: (opts: { baudRate: number; dataBits?: number; stopBits?: number; parity?: 'none' | 'even' | 'odd' }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface SerialApiLike {
  requestPort: () => Promise<SerialPortLike>;
}

interface NavigatorWithSerial {
  serial?: SerialApiLike;
}

interface LiveTelemetryPanelProps {
  logs: LogMessage[];
  defaultPort: string;
  defaultBaud: number;
  onPushLog: (stream: LogMessage['stream'], text: string) => void;
  onClearLogs: () => void;
}

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];

export const LiveTelemetryPanel: React.FC<LiveTelemetryPanelProps> = ({
  logs,
  defaultPort,
  defaultBaud,
  onPushLog,
  onClearLogs,
}) => {
  const [ports, setPorts] = useState<{ path: string; label: string }[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>(defaultPort || '');
  const [baudRate, setBaudRate] = useState<number>(defaultBaud || 115200);
  const [lineEnding, setLineEnding] = useState<'none' | 'nl' | 'cr' | 'nlcr'>('nlcr');
  const [connected, setConnected] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [txInput, setTxInput] = useState('');
  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  const scanPorts = async () => {
    setScanning(true);
    try {
      const res = await api.listSerialPorts();
      setPorts(res.ports);
      if (!selectedPort && res.ports.length > 0) {
        setSelectedPort(res.ports[0].path);
      }
    } catch {
      onPushLog('stderr', 'Unable to query host OS serial ports.');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    scanPorts();
    return () => {
      readerRef.current?.cancel().catch(() => {});
      portRef.current?.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [logs]);

  const handleDisconnect = async () => {
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current = null;
      }
      if (portRef.current) {
        await portRef.current.close();
        portRef.current = null;
      }
    } catch {
      // ignore close errors
    } finally {
      setConnected(false);
      onPushLog('info', 'Serial port disconnected.');
    }
  };

  const handleConnect = async () => {
    if (connected) {
      await handleDisconnect();
      return;
    }

    const serialApi = (navigator as unknown as NavigatorWithSerial).serial;
    if (!serialApi) {
      onPushLog(
        'stderr',
        'Web Serial API is not available in this browser context. Open MSP Low Code Studio in Chrome/Edge on localhost to connect directly to a physical COM / USB-UART port.'
      );
      return;
    }

    try {
      const port = await serialApi.requestPort();
      await port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none' });
      portRef.current = port;
      setConnected(true);
      onPushLog('info', `Connected to serial device at ${baudRate} baud (8N1).`);

      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';

        (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const parts = buffer.split(/\r?\n/);
              buffer = parts.pop() || '';
              for (const line of parts) {
                if (line.length > 0) onPushLog('stdout', `RX ← ${line}`);
              }
            }
          } catch (err) {
            onPushLog('stderr', `Serial read error: ${err instanceof Error ? err.message : String(err)}`);
          } finally {
            setConnected(false);
          }
        })();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('no port selected')) {
        onPushLog('stderr', `Serial connect failed: ${msg}`);
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!txInput.length) return;
    if (!connected || !portRef.current?.writable) {
      onPushLog('stderr', 'Cannot send: no active serial port connected. Click Connect Serial first.');
      return;
    }
    const suffix =
      lineEnding === 'nlcr' ? '\r\n' : lineEnding === 'nl' ? '\n' : lineEnding === 'cr' ? '\r' : '';
    const writer = portRef.current.writable.getWriter();
    try {
      await writer.write(new TextEncoder().encode(txInput + suffix));
      onPushLog('command', `TX → ${txInput}`);
      setTxInput('');
    } catch (err) {
      onPushLog('stderr', `Serial write error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      writer.releaseLock();
    }
  };

  return (
    <div className="flex flex-col h-[142px] bg-white">
      {/* Serial Control Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-[#e8ecf0] bg-[#fbfcfd] shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleConnect}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
              connected
                ? 'border-[#000000] bg-[#000000] text-white hover:bg-[#222222]'
                : 'border-[#CC0000] bg-[#CC0000] text-white hover:bg-[#990000]'
            }`}
          >
            {connected ? <Unplug className="w-3 h-3" /> : <Plug className="w-3 h-3" />}
            {connected ? 'Disconnect' : 'Connect Serial'}
          </button>

          <select
            value={selectedPort}
            onChange={(e) => setSelectedPort(e.target.value)}
            aria-label="Serial COM port"
            className="h-6 px-1.5 text-[11px] font-mono border border-[#d0d7de] bg-white text-[#000000] min-w-[128px] focus:outline-none focus:border-[#CC0000]"
          >
            <option value="">{ports.length === 0 ? 'No OS ports detected' : 'Select COM port...'}</option>
            {ports.map((p) => (
              <option key={p.path} value={p.path}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={scanPorts}
            disabled={scanning}
            title="Refresh serial ports"
            aria-label="Refresh serial ports"
            className="h-6 w-6 flex items-center justify-center border border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
          </button>

          <select
            value={baudRate}
            onChange={(e) => setBaudRate(Number(e.target.value))}
            aria-label="Baud rate"
            disabled={connected}
            className="h-6 px-1.5 text-[11px] font-mono tabular-nums border border-[#d0d7de] bg-white text-[#000000] disabled:opacity-60 focus:outline-none focus:border-[#CC0000]"
          >
            {BAUD_RATES.map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>

          <select
            value={lineEnding}
            onChange={(e) => setLineEnding(e.target.value as 'none' | 'nl' | 'cr' | 'nlcr')}
            aria-label="Line ending"
            className="h-6 px-1.5 text-[11px] border border-[#d0d7de] bg-white text-[#000000] focus:outline-none focus:border-[#CC0000]"
          >
            <option value="nlcr">Both NL &amp; CR</option>
            <option value="nl">Newline (\n)</option>
            <option value="cr">Carriage Return (\r)</option>
            <option value="none">No line ending</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onClearLogs}
          title="Clear serial monitor"
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          Clear
        </button>
      </div>

      {/* Received / Transmitted Serial Log Output */}
      <div className="flex-1 overflow-y-auto px-3 py-1 font-mono text-[11.5px] leading-[1.5] bg-white">
        {logs.length === 0 ? (
          <div className="text-[#57606a]">
            Select a COM port and baud rate, then click Connect Serial to stream UART telemetry from WeAct Studio MSPM0G3507.
          </div>
        ) : (
          <div className="space-y-0.5">
            {logs.map((l) => (
              <div
                key={l.id}
                className={
                  l.stream === 'error' || l.stream === 'stderr'
                    ? 'text-[#cf222e]'
                    : l.stream === 'warning'
                      ? 'text-[#bc4c00]'
                      : l.stream === 'success'
                        ? 'text-[#1a7f37] font-medium'
                        : l.stream === 'info'
                          ? 'text-[#0969da]'
                          : l.stream === 'command'
                            ? 'text-[#374151]'
                            : 'text-[#4b5563]'
                }
              >
                {l.text}
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        )}
      </div>

      {/* Arduino IDE-style Send Serial Input (ONLY in Live Telemetry tab) */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-1.5 px-2.5 py-1.5 border-t border-[#e8ecf0] bg-[#f6f8fa] shrink-0"
      >
        <input
          type="text"
          value={txInput}
          onChange={(e) => setTxInput(e.target.value)}
          placeholder={`Message (Enter to send via ${baudRate} baud)...`}
          className="flex-1 h-6 px-2 text-[11.5px] font-mono border border-[#d0d7de] bg-white text-[#000000] focus:outline-none focus:border-[#CC0000]"
        />
        <button
          type="submit"
          className="h-6 inline-flex items-center gap-1 px-2.5 text-[11px] font-medium border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#fdecec] hover:text-[#CC0000] hover:border-[#CC0000] cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3 h-3" />
          Send
        </button>
      </form>
    </div>
  );
};
