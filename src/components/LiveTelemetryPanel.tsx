import React, { useEffect, useRef, useState } from 'react';
import {
  Plug,
  Unplug,
  RefreshCw,
  Send,
  Trash2,
  Clock,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import type { LogMessage } from '../../shared/types.ts';

interface SerialPortLike {
  open: (opts: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: 'none' | 'even' | 'odd';
    bufferSize?: number;
  }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface SerialApiLike {
  requestPort: () => Promise<SerialPortLike>;
  getPorts?: () => Promise<SerialPortLike[]>;
  addEventListener?: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener?: (type: string, listener: (ev: Event) => void) => void;
}

interface NavigatorWithSerial {
  serial?: SerialApiLike;
}

interface SerialSession {
  port: SerialPortLike | null;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  readLoop: Promise<void> | null;
  baudRate: number;
  connected: boolean;
  onLog: ((stream: LogMessage['stream'], text: string) => void) | null;
  onStateChange: ((connected: boolean) => void) | null;
}

// Keep active Web Serial session alive across bottom-panel tab switches
// so the button state always matches the real open port.
const serialSession: SerialSession = {
  port: null,
  reader: null,
  readLoop: null,
  baudRate: 115200,
  connected: false,
  onLog: null,
  onStateChange: null,
};

function notifyState(connected: boolean) {
  serialSession.connected = connected;
  serialSession.onStateChange?.(connected);
}

function pushSessionLog(stream: LogMessage['stream'], text: string) {
  serialSession.onLog?.(stream, text);
}

function formatSerialBytes(bytes: number[]): string {
  let hasBinary = false;
  let ascii = '';
  const hexParts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 0x20 && b <= 0x7e) || b === 0x09) {
      ascii += String.fromCharCode(b);
    } else {
      hasBinary = true;
      ascii += '.';
    }
    hexParts.push(b.toString(16).padStart(2, '0'));
  }
  return hasBinary ? `[raw ${bytes.length}B] ${hexParts.join(' ')} | ${ascii}` : ascii;
}

async function startReadLoop(port: SerialPortLike) {
  if (!port.readable) return;
  if (port.readable.locked) {
    if (!serialSession.reader) {
      pushSessionLog('info', 'Serial port stream is already locked by an active reader.');
    }
    return;
  }

  const reader = port.readable.getReader();
  serialSession.reader = reader;
  let pending: number[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const clearFlushTimer = () => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  };

  const flushPending = () => {
    clearFlushTimer();
    if (pending.length === 0) return;
    const chunk = pending;
    pending = [];
    // Trim trailing CR if present
    while (chunk.length > 0 && chunk[chunk.length - 1] === 0x0d) {
      chunk.pop();
    }
    if (chunk.length > 0) {
      pushSessionLog('stdout', `RX ← ${formatSerialBytes(chunk)}`);
    }
  };

  let overrunRecover = false;
  let loop: Promise<void> | null = null;
  loop = (async () => {
    try {
      while (serialSession.port === port && serialSession.reader === reader) {
        const { value, done } = await reader.read();
        if (done) break;
        for (let i = 0; i < value.length; i++) {
          const b = value[i];
          if (b === 0x0a) {
            flushPending();
          } else {
            pending.push(b);
            if (pending.length >= 64) {
              flushPending();
            }
          }
        }
        if (pending.length > 0 && flushTimer === null) {
          flushTimer = setTimeout(flushPending, 150);
        }
      }
    } catch (err) {
      if (serialSession.port === port) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('buffer overrun')) {
          overrunRecover = true;
          pushSessionLog('stderr', `Serial read error: ${msg} — reattaching reader (reflash latest firmware to throttle TX).`);
        } else {
          pushSessionLog('stderr', `Serial read error: ${msg}`);
        }
      }
    } finally {
      flushPending();
      clearFlushTimer();
      try {
        reader.releaseLock();
      } catch {
        // lock already released
      }
      if (serialSession.reader === reader) {
        serialSession.reader = null;
      }
      if (loop && serialSession.readLoop === loop) {
        serialSession.readLoop = null;
      }
      if (overrunRecover && serialSession.port === port && port.readable && !port.readable.locked) {
        setTimeout(() => {
          if (serialSession.port === port && port.readable && !port.readable.locked && !serialSession.reader) {
            void startReadLoop(port);
          }
        }, 50);
      }
    }
  })();

  serialSession.readLoop = loop;
}

async function closeActiveSession(): Promise<boolean> {
  const port = serialSession.port;
  const reader = serialSession.reader;
  const readLoop = serialSession.readLoop;

  // Clear references first so the read loop knows this is an intentional close.
  serialSession.port = null;
  serialSession.reader = null;
  serialSession.readLoop = null;

  if (reader) {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
    try {
      reader.releaseLock();
    } catch {
      // already released in loop finally
    }
  }

  if (readLoop) {
    await Promise.race([
      readLoop.catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 400)),
    ]);
  }

  if (port) {
    try {
      await port.close();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('already closed')) {
        pushSessionLog('stderr', `Serial close failed: ${msg}`);
        if (port.readable || port.writable) {
          serialSession.port = port;
          notifyState(true);
          return false;
        }
      }
    }
  }

  notifyState(false);
  return true;
}

interface LiveTelemetryPanelProps {
  logs: LogMessage[];
  defaultPort: string;
  defaultBaud: number;
  onPushLog: (stream: LogMessage['stream'], text: string) => void;
  onClearLogs: () => void;
}

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
let savedShowTime = false;

function formatLogTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export const LiveTelemetryPanel: React.FC<LiveTelemetryPanelProps> = ({
  logs,
  defaultPort,
  defaultBaud,
  onPushLog,
  onClearLogs,
}) => {
  const [ports, setPorts] = useState<{ path: string; label: string }[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>(defaultPort || '');
  const [baudRate, setBaudRate] = useState<number>(
    serialSession.connected ? serialSession.baudRate : defaultBaud || 115200
  );
  const [lineEnding, setLineEnding] = useState<'none' | 'nl' | 'cr' | 'nlcr'>('nlcr');
  const [showTime, setShowTime] = useState<boolean>(savedShowTime);
  const [connected, setConnected] = useState<boolean>(serialSession.connected);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [txInput, setTxInput] = useState('');
  const logEndRef = useRef<HTMLDivElement>(null);

  const handleToggleShowTime = () => {
    setShowTime((prev) => {
      savedShowTime = !prev;
      return savedShowTime;
    });
  };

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
    serialSession.onLog = onPushLog;
    serialSession.onStateChange = setConnected;
    return () => {
      if (serialSession.onLog === onPushLog) serialSession.onLog = null;
      if (serialSession.onStateChange === setConnected) serialSession.onStateChange = null;
    };
  }, [onPushLog]);

  useEffect(() => {
    scanPorts();
    setConnected(serialSession.connected);

    const serialApi = (navigator as unknown as NavigatorWithSerial).serial;
    const handleUsbDisconnect = (ev: Event) => {
      const targetPort = (ev as Event & { target?: SerialPortLike }).target;
      if (serialSession.port && (!targetPort || targetPort === serialSession.port)) {
        closeActiveSession().then(() => {
          pushSessionLog('info', 'Serial device unplugged.');
        });
      }
    };
    serialApi?.addEventListener?.('disconnect', handleUsbDisconnect);

    // Sync if a previously granted port is already open in this browser tab.
    if (!serialSession.connected && serialApi?.getPorts) {
      serialApi.getPorts().then((granted) => {
        const alreadyOpen = granted.find((p) => p.readable !== null || p.writable !== null);
        if (alreadyOpen && !serialSession.connected) {
          serialSession.port = alreadyOpen;
          notifyState(true);
          if (alreadyOpen.readable && !alreadyOpen.readable.locked) {
            startReadLoop(alreadyOpen);
          }
        }
      }).catch(() => {});
    }

    return () => {
      serialApi?.removeEventListener?.('disconnect', handleUsbDisconnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [logs]);

  const handleDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await closeActiveSession();
      if (ok) {
        onPushLog('info', 'Serial port disconnected.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    if (busy) return;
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

    setBusy(true);
    try {
      const port = await serialApi.requestPort();
      let reattached = false;

      if (port.readable !== null || port.writable !== null) {
        reattached = true;
      } else {
        try {
          await port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', bufferSize: 16384 });
        } catch (openErr) {
          const openMsg = openErr instanceof Error ? openErr.message : String(openErr);
          if (openMsg.toLowerCase().includes('already open') && (port.readable !== null || port.writable !== null)) {
            reattached = true;
          } else {
            throw openErr;
          }
        }
      }

      serialSession.port = port;
      serialSession.baudRate = baudRate;
      notifyState(true);

      if (reattached) {
        onPushLog('info', 'Reattached to already-open serial port.');
      } else {
        onPushLog('info', `Connected to serial device at ${baudRate} baud (8N1).`);
      }

      await startReadLoop(port);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('no port selected')) {
        onPushLog('stderr', `Serial connect failed: ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!txInput.length) return;
    const port = serialSession.port;
    if (!connected || !port?.writable) {
      onPushLog('stderr', 'Cannot send: no active serial port connected. Click Connect Serial first.');
      return;
    }
    const suffix =
      lineEnding === 'nlcr' ? '\r\n' : lineEnding === 'nl' ? '\n' : lineEnding === 'cr' ? '\r' : '';
    const writer = port.writable.getWriter();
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
            disabled={busy}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              connected
                ? 'border-[#000000] bg-[#000000] text-white hover:bg-[#222222]'
                : 'border-[#CC0000] bg-[#CC0000] text-white hover:bg-[#990000]'
            }`}
          >
            {connected ? <Unplug className="w-3 h-3" /> : <Plug className="w-3 h-3" />}
            {busy ? (connected ? 'Disconnecting...' : 'Connecting...') : connected ? 'Disconnect' : 'Connect Serial'}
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleShowTime}
            aria-pressed={showTime}
            title="Toggle millisecond timestamps (HH:mm:ss.SSS)"
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border cursor-pointer whitespace-nowrap ${
              showTime
                ? 'border-[#CC0000] bg-[#fdecec] text-[#CC0000] font-medium'
                : 'border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000] hover:bg-[#eaeef2]'
            }`}
          >
            <Clock className="w-3 h-3" />
            Show Time
          </button>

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
                {showTime && (
                  <span className="text-[#8c959f] tabular-nums mr-2 select-none">
                    {formatLogTime(l.timestamp)}
                  </span>
                )}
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
