import type {
  BuildResponse,
  CDiagnostic,
  CustomCPortConfig,
  DetectedToolchain,
  DiskFileEntry,
  FlashResponse,
  LogMessage,
  PinAssignmentRecord,
  ProjectDetail,
  ProjectSummary,
  SchematicGraph,
  SettingsRecord,
  ValidatePinsResponse,
  GeneratedFiles,
} from '../../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getSettings: () => requestJson<SettingsRecord>('/api/settings'),
  saveSettings: (payload: Partial<SettingsRecord>) =>
    requestJson<SettingsRecord>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  detectToolchain: () =>
    requestJson<DetectedToolchain>('/api/settings/detect-toolchain', {
      method: 'POST',
    }),
  listProjects: () => requestJson<ProjectSummary[]>('/api/projects'),
  createProject: (name: string, empty = false) =>
    requestJson<ProjectDetail>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name, empty }),
    }),
  getProject: (id: string) => requestJson<ProjectDetail>(`/api/projects/${encodeURIComponent(id)}`),
  deleteProject: (id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  saveSchematic: (id: string, schematic: SchematicGraph) =>
    requestJson<{ updatedAt: string; pinAssignments: PinAssignmentRecord[]; generatedFiles: GeneratedFiles }>(
      `/api/projects/${encodeURIComponent(id)}/schematic`,
      {
        method: 'PUT',
        body: JSON.stringify(schematic),
      }
    ),
  validatePins: (id: string) =>
    requestJson<ValidatePinsResponse>(`/api/projects/${encodeURIComponent(id)}/validate-pins`, {
      method: 'POST',
    }),
  buildProject: (id: string) =>
    requestJson<BuildResponse>(`/api/projects/${encodeURIComponent(id)}/build`, {
      method: 'POST',
    }),
  flashProject: (id: string) =>
    requestJson<FlashResponse>(`/api/projects/${encodeURIComponent(id)}/flash`, {
      method: 'POST',
    }),
  listProjectFiles: (id: string) =>
    requestJson<{ files: DiskFileEntry[] }>(`/api/projects/${encodeURIComponent(id)}/files`),
  readProjectFile: (id: string, relativePath: string) =>
    requestJson<{ relativePath: string; content: string }>(
      `/api/projects/${encodeURIComponent(id)}/file?path=${encodeURIComponent(relativePath)}`
    ),
  listSerialPorts: () =>
    requestJson<{ ports: { path: string; label: string }[]; platform: string }>('/api/serial/ports'),
  checkCSyntax: (payload: {
    label: string;
    inputs: CustomCPortConfig[];
    outputs: CustomCPortConfig[];
    code: string;
    signatureOverride?: string;
    scopeStubs?: string[];
  }) =>
    requestJson<{ ok: boolean; compiler: string | null; diagnostics: CDiagnostic[] }>('/api/check-c-syntax', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export function connectLogStream(onMessage: (msg: LogMessage) => void, onStatus?: (connected: boolean) => void): () => void {
  let active = true;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (!active) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/logs`;
    try {
      ws = new WebSocket(url);
    } catch {
      onStatus?.(false);
      reconnectTimer = setTimeout(connect, 2500);
      return;
    }

    ws.onopen = () => {
      if (!active) return;
      onStatus?.(true);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as LogMessage;
        if (parsed && parsed.text) {
          onMessage(parsed);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (!active) return;
      onStatus?.(false);
      reconnectTimer = setTimeout(connect, 2500);
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    active = false;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    ws?.close();
  };
}
