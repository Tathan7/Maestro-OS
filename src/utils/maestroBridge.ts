import type { Pole, SubSphere } from '../types/maestro';
import type { AppThemeKey } from './themes';

export const BRIDGE_CHANNEL_NAME = 'maestro_os_ecosystem_bus';
export const BRIDGE_WEBHOOK_STORAGE_KEY = 'maestro_bridge_webhook_out_v1';
export const BRIDGE_ALLOWED_ORIGINS_KEY = 'maestro_bridge_allowed_origins_v1';

export type BridgePacketType =
  | 'APP_HELLO'
  | 'APP_ACK'
  | 'APP_BYE'
  | 'SPHERE_TRANSFER'
  | 'DATA_STREAM'
  | 'COMMAND_EXEC';

export type BridgeCommandName = 'addSphere' | 'setTheme' | 'askCopilot';

export type BridgeTransport = 'broadcast' | 'postMessage' | 'http' | 'webhook' | 'sdk';

export interface BridgePacket<T = unknown> {
  id: string;
  type: BridgePacketType;
  sourceAppId: string;
  sourceAppName: string;
  targetAppId?: string;
  timestamp: string;
  transport: BridgeTransport;
  payload: T;
}

export interface BridgeHelloPayload {
  appName: string;
  spaceName: string;
  theme: AppThemeKey;
  origin: string;
}

export interface BridgeSphereTransferPayload {
  title?: string;
  pole?: Pole;
  subSphere?: SubSphere;
  sourceNote?: string;
}

export interface BridgeDataStreamPayload {
  channel: string;
  data: unknown;
  moduleId?: string;
}

export interface BridgeCommandExecPayload {
  command: BridgeCommandName;
  args: Record<string, unknown>;
}

export interface BridgePeerInfo {
  appId: string;
  appName: string;
  spaceName: string;
  theme: AppThemeKey;
  lastSeenAt: number;
  origin?: string;
  transport: BridgeTransport;
}

export interface BridgeLogEntry {
  id: string;
  direction: 'in' | 'out' | 'system';
  packet: BridgePacket;
  summary: string;
  timestamp: string;
  webhookStatus?: 'ok' | 'error' | 'skipped';
}

export interface MaestroBridgeSnapshot {
  instanceId: string;
  appName: string;
  spaceName: string;
  theme: AppThemeKey;
  peers: BridgePeerInfo[];
  logs: BridgeLogEntry[];
  webhookUrl: string;
  ingestConnected: boolean;
  lastWebhookStatus: 'idle' | 'ok' | 'error';
  lastWebhookDetail: string;
}

const HEARTBEAT_INTERVAL_MS = 4500;
const PEER_TTL_MS = 14000;
const MAX_BRIDGE_LOGS = 20;
const MAX_SEEN_PACKET_IDS = 120;

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isValidHttpUrl(rawUrl: string): { valid: boolean; normalized: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { valid: false, normalized: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalized: '' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: '' };
  }
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.localhost')
  );
}

function loadPersistedWebhookUrl(): string {
  try {
    const raw = localStorage.getItem(BRIDGE_WEBHOOK_STORAGE_KEY) || '';
    const check = isValidHttpUrl(raw);
    return check.valid ? check.normalized : '';
  } catch {
    return '';
  }
}

function loadAllowedOrigins(): Set<string> {
  const set = new Set<string>();
  if (typeof window !== 'undefined' && window.location?.origin) {
    set.add(window.location.origin);
  }
  try {
    const raw = localStorage.getItem(BRIDGE_ALLOWED_ORIGINS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            const check = isValidHttpUrl(item);
            if (check.valid) {
              set.add(new URL(check.normalized).origin);
            }
          }
        }
      }
    }
  } catch {
    // Ignore invalid origin allowlist
  }
  return set;
}

function summarizePacket(packet: BridgePacket): string {
  if (packet.type === 'SPHERE_TRANSFER') {
    const p = packet.payload as Partial<BridgeSphereTransferPayload> | null;
    const name = p?.pole?.name || p?.subSphere?.name || p?.title || 'Sphere';
    return `SPHERE → ${String(name).slice(0, 64)}`;
  }
  if (packet.type === 'DATA_STREAM') {
    const p = packet.payload as Partial<BridgeDataStreamPayload> | null;
    const ch = p?.channel || 'stream';
    let preview = '';
    try {
      preview = JSON.stringify(p?.data ?? null);
    } catch {
      preview = '[data]';
    }
    return `${String(ch).slice(0, 28)} · ${preview.slice(0, 72)}`;
  }
  if (packet.type === 'COMMAND_EXEC') {
    const p = packet.payload as Partial<BridgeCommandExecPayload> | null;
    return `EXEC · ${String(p?.command || 'unknown')}`;
  }
  if (packet.type === 'APP_HELLO' || packet.type === 'APP_ACK') {
    const p = packet.payload as Partial<BridgeHelloPayload> | null;
    return `${packet.type} · ${String(p?.spaceName || packet.sourceAppName).slice(0, 40)}`;
  }
  return packet.type;
}

type StateListener = (snapshot: MaestroBridgeSnapshot) => void;
type InboundPacketListener = (packet: BridgePacket) => void;

class MaestroEcosystemBridge {
  private instanceId = generateId('maestro');
  private appName = 'MAESTRO OS';
  private spaceName = 'Maestro Workspace';
  private theme: AppThemeKey = 'white';

  private channel: BroadcastChannel | null = null;
  private eventSource: EventSource | null = null;
  private eventSourceErrors = 0;
  private heartbeatTimer: number | null = null;
  private pruneTimer: number | null = null;
  private started = false;

  private peers = new Map<string, BridgePeerInfo>();
  private logs: BridgeLogEntry[] = [];
  private seenPacketIds: string[] = [];
  private allowedOrigins = new Set<string>();

  private webhookUrl = '';
  private lastWebhookStatus: 'idle' | 'ok' | 'error' = 'idle';
  private lastWebhookDetail = '';
  private ingestConnected = false;

  private stateListeners = new Set<StateListener>();
  private inboundListeners = new Set<InboundPacketListener>();

  private messageHandler = (event: MessageEvent) => {
    this.handleWindowMessage(event);
  };
  private unloadHandler = () => {
    this.emitControlPacket('APP_BYE', { appName: this.appName });
  };

  start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.webhookUrl = loadPersistedWebhookUrl();
    this.allowedOrigins = loadAllowedOrigins();

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(BRIDGE_CHANNEL_NAME);
        this.channel.onmessage = (evt) => {
          this.handleIncomingRaw(evt.data, 'broadcast', window.location.origin);
        };
      } catch {
        this.channel = null;
      }
    }

    window.addEventListener('message', this.messageHandler);
    window.addEventListener('beforeunload', this.unloadHandler);

    this.connectIngestStream();

    // Immediate discovery announcement + periodic heartbeat
    this.announceHello();
    this.heartbeatTimer = window.setInterval(() => {
      this.announceHello();
    }, HEARTBEAT_INTERVAL_MS);

    this.pruneTimer = window.setInterval(() => {
      this.pruneStalePeers();
    }, 3000);
  }

  stop() {
    if (!this.started || typeof window === 'undefined') return;
    this.started = false;
    this.emitControlPacket('APP_BYE', { appName: this.appName });

    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // Ignore already-closed channel
      }
      this.channel = null;
    }
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // Ignore already-closed EventSource
      }
      this.eventSource = null;
    }
    this.eventSourceErrors = 0;
    this.ingestConnected = false;
    window.removeEventListener('message', this.messageHandler);
    window.removeEventListener('beforeunload', this.unloadHandler);
  }

  updateContext(opts: { spaceName?: string; theme?: AppThemeKey }) {
    let changed = false;
    if (typeof opts.spaceName === 'string' && opts.spaceName.trim() && opts.spaceName !== this.spaceName) {
      this.spaceName = opts.spaceName.trim().slice(0, 80);
      changed = true;
    }
    if (opts.theme && opts.theme !== this.theme) {
      this.theme = opts.theme;
      changed = true;
    }
    if (changed && this.started) {
      this.announceHello();
      this.notifyState();
    }
  }

  getSnapshot(): MaestroBridgeSnapshot {
    return {
      instanceId: this.instanceId,
      appName: this.appName,
      spaceName: this.spaceName,
      theme: this.theme,
      peers: Array.from(this.peers.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt),
      logs: this.logs.slice(0, 10),
      webhookUrl: this.webhookUrl,
      ingestConnected: this.ingestConnected,
      lastWebhookStatus: this.lastWebhookStatus,
      lastWebhookDetail: this.lastWebhookDetail,
    };
  }

  subscribeState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  subscribeMessages(listener: InboundPacketListener): () => void {
    this.inboundListeners.add(listener);
    return () => {
      this.inboundListeners.delete(listener);
    };
  }

  clearLogs() {
    this.logs = [];
    this.notifyState();
  }

  setWebhookUrl(rawUrl: string): { ok: boolean; normalized: string } {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      this.webhookUrl = '';
      this.lastWebhookStatus = 'idle';
      this.lastWebhookDetail = '';
      try {
        localStorage.removeItem(BRIDGE_WEBHOOK_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
      this.notifyState();
      return { ok: true, normalized: '' };
    }
    const check = isValidHttpUrl(trimmed);
    if (!check.valid) {
      return { ok: false, normalized: '' };
    }
    this.webhookUrl = check.normalized;
    this.lastWebhookStatus = 'idle';
    this.lastWebhookDetail = '';
    try {
      localStorage.setItem(BRIDGE_WEBHOOK_STORAGE_KEY, check.normalized);
    } catch {
      // Ignore storage error
    }
    this.notifyState();
    return { ok: true, normalized: check.normalized };
  }

  async testWebhookOut(): Promise<{ ok: boolean; statusText: string }> {
    if (!this.webhookUrl) {
      return { ok: false, statusText: 'No webhook URL configured' };
    }
    const packet: BridgePacket<BridgeDataStreamPayload> = {
      id: generateId('pkt'),
      type: 'DATA_STREAM',
      sourceAppId: this.instanceId,
      sourceAppName: this.appName,
      targetAppId: '*',
      timestamp: new Date().toISOString(),
      transport: 'webhook',
      payload: {
        channel: 'maestro.bridge.ping',
        data: {
          spaceName: this.spaceName,
          theme: this.theme,
          peersConnected: this.peers.size,
          pingAt: new Date().toISOString(),
        },
      },
    };
    const res = await this.dispatchWebhook(packet);
    this.appendLog('out', packet, res.ok ? 'ok' : 'error');
    this.notifyState();
    return res;
  }

  announceHello() {
    this.emitControlPacket('APP_HELLO', {
      appName: this.appName,
      spaceName: this.spaceName,
      theme: this.theme,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    } satisfies BridgeHelloPayload);
  }

  sendSphere(
    payload: BridgeSphereTransferPayload,
    targetAppId = '*'
  ): BridgePacket<BridgeSphereTransferPayload> {
    return this.publishPacket('SPHERE_TRANSFER', payload, targetAppId, 'broadcast');
  }

  broadcastData(
    channel: string,
    data: unknown,
    targetAppId = '*',
    moduleId?: string,
    transport: BridgeTransport = 'broadcast'
  ): BridgePacket<BridgeDataStreamPayload> {
    return this.publishPacket(
      'DATA_STREAM',
      { channel, data, ...(moduleId ? { moduleId } : {}) },
      targetAppId,
      transport
    );
  }

  sendCommand(
    command: BridgeCommandName,
    args: Record<string, unknown>,
    targetAppId = '*'
  ): BridgePacket<BridgeCommandExecPayload> {
    return this.publishPacket('COMMAND_EXEC', { command, args }, targetAppId, 'broadcast');
  }

  sendFromSdk(
    moduleId: string,
    targetAppId: string,
    payload: unknown
  ): BridgePacket {
    const target = targetAppId && targetAppId.trim() ? targetAppId.trim() : '*';
    if (
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      typeof (payload as Record<string, unknown>).command === 'string'
    ) {
      const rec = payload as Record<string, unknown>;
      const cmd = rec.command;
      if (cmd === 'addSphere' || cmd === 'setTheme' || cmd === 'askCopilot') {
        return this.publishPacket(
          'COMMAND_EXEC',
          {
            command: cmd,
            args:
              rec.args && typeof rec.args === 'object' && !Array.isArray(rec.args)
                ? (rec.args as Record<string, unknown>)
                : {},
          },
          target,
          'sdk'
        );
      }
    }
    return this.broadcastData(`sdk:${moduleId}`, payload, target, moduleId, 'sdk');
  }

  private emitControlPacket(type: 'APP_HELLO' | 'APP_ACK' | 'APP_BYE', payload: unknown, targetAppId?: string) {
    const packet: BridgePacket = {
      id: generateId('ctl'),
      type,
      sourceAppId: this.instanceId,
      sourceAppName: this.appName,
      ...(targetAppId ? { targetAppId } : {}),
      timestamp: new Date().toISOString(),
      transport: 'broadcast',
      payload,
    };
    this.sendOnTransports(packet);
  }

  private publishPacket<T>(
    type: 'SPHERE_TRANSFER' | 'DATA_STREAM' | 'COMMAND_EXEC',
    payload: T,
    targetAppId: string,
    transport: BridgeTransport
  ): BridgePacket<T> {
    const packet: BridgePacket<T> = {
      id: generateId('pkt'),
      type,
      sourceAppId: this.instanceId,
      sourceAppName: this.appName,
      targetAppId: targetAppId || '*',
      timestamp: new Date().toISOString(),
      transport,
      payload,
    };

    this.markPacketSeen(packet.id);
    this.sendOnTransports(packet);
    this.appendLog('out', packet, this.webhookUrl ? 'ok' : 'skipped');

    if (this.webhookUrl) {
      void this.dispatchWebhook(packet)
        .then((res) => {
          this.updateLogWebhookStatus(packet.id, res.ok ? 'ok' : 'error');
        })
        .catch(() => {
          this.updateLogWebhookStatus(packet.id, 'error');
        });
    }

    this.notifyState();
    return packet;
  }

  private sendOnTransports(packet: BridgePacket) {
    const wire = { __maestroBridge: true, packet };
    if (this.channel) {
      try {
        this.channel.postMessage(wire);
      } catch {
        // Ignore closed channel
      }
    }
    if (typeof window !== 'undefined' && window.location?.origin) {
      const origin = window.location.origin;
      try {
        if (window.opener && window.opener !== window) {
          window.opener.postMessage(wire, origin);
        }
      } catch {
        // Cross-origin opener ignored safely
      }
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(wire, origin);
        }
      } catch {
        // Cross-origin parent ignored safely
      }
    }
  }

  private handleWindowMessage(event: MessageEvent) {
    if (typeof window === 'undefined') return;
    // Strict origin validation: only accept messages from same-origin or explicitly allowlisted origins
    if (!event.origin || event.origin === 'null') return;
    const sameOrigin = event.origin === window.location.origin;
    if (!sameOrigin && !this.allowedOrigins.has(event.origin)) {
      return;
    }

    const raw = event.data;
    if (!raw || typeof raw !== 'object') return;
    if ((raw as Record<string, unknown>).__maestroBridge !== true) return;
    this.handleIncomingRaw(raw, 'postMessage', event.origin);
  }

  private handleIncomingRaw(
    raw: unknown,
    transport: BridgeTransport,
    origin?: string
  ) {
    if (!raw || typeof raw !== 'object') return;
    const envelope = raw as Record<string, unknown>;
    const candidate = (envelope.__maestroBridge === true ? envelope.packet : raw) as Partial<BridgePacket> | null;
    if (!candidate || typeof candidate !== 'object') return;

    const validTypes: BridgePacketType[] = [
      'APP_HELLO',
      'APP_ACK',
      'APP_BYE',
      'SPHERE_TRANSFER',
      'DATA_STREAM',
      'COMMAND_EXEC',
    ];
    if (!candidate.type || !validTypes.includes(candidate.type)) return;
    if (!candidate.sourceAppId || typeof candidate.sourceAppId !== 'string') return;
    if (candidate.sourceAppId === this.instanceId) return;

    const packet: BridgePacket = {
      id: typeof candidate.id === 'string' ? candidate.id : generateId('in'),
      type: candidate.type,
      sourceAppId: candidate.sourceAppId.slice(0, 80),
      sourceAppName:
        typeof candidate.sourceAppName === 'string' && candidate.sourceAppName.trim()
          ? candidate.sourceAppName.trim().slice(0, 64)
          : 'External App',
      targetAppId:
        typeof candidate.targetAppId === 'string' ? candidate.targetAppId : '*',
      timestamp:
        typeof candidate.timestamp === 'string'
          ? candidate.timestamp
          : new Date().toISOString(),
      transport: candidate.transport || transport,
      payload: candidate.payload ?? {},
    };

    if (packet.type === 'APP_HELLO' || packet.type === 'APP_ACK') {
      const info = (packet.payload || {}) as Partial<BridgeHelloPayload>;
      const isNewPeer = !this.peers.has(packet.sourceAppId);
      const theme: AppThemeKey =
        info.theme === 'white' || info.theme === 'red' || info.theme === 'green' || info.theme === 'purple'
          ? info.theme
          : 'white';

      this.peers.set(packet.sourceAppId, {
        appId: packet.sourceAppId,
        appName: String(info.appName || packet.sourceAppName).slice(0, 64),
        spaceName: String(info.spaceName || 'Maestro Workspace').slice(0, 80),
        theme,
        lastSeenAt: Date.now(),
        origin: origin || info.origin,
        transport,
      });

      if (packet.type === 'APP_HELLO') {
        this.emitControlPacket(
          'APP_ACK',
          {
            appName: this.appName,
            spaceName: this.spaceName,
            theme: this.theme,
            origin: typeof window !== 'undefined' ? window.location.origin : '',
          } satisfies BridgeHelloPayload,
          packet.sourceAppId
        );
      }

      if (isNewPeer) {
        this.appendLog('system', packet);
      }
      this.notifyState();
      return;
    }

    if (packet.type === 'APP_BYE') {
      if (this.peers.delete(packet.sourceAppId)) {
        this.notifyState();
      }
      return;
    }

    // Targeted packets not meant for this instance are ignored
    if (
      packet.targetAppId &&
      packet.targetAppId !== '*' &&
      packet.targetAppId !== this.instanceId
    ) {
      return;
    }

    if (this.hasSeenPacket(packet.id)) return;
    this.markPacketSeen(packet.id);

    this.appendLog('in', packet);
    this.notifyState();

    this.inboundListeners.forEach((listener) => {
      try {
        listener(packet);
      } catch {
        // Isolate subscriber exceptions
      }
    });
  }

  private connectIngestStream() {
    if (typeof EventSource === 'undefined') return;
    this.eventSourceErrors = 0;
    try {
      const es = new EventSource('/api/bridge/stream');
      this.eventSource = es;

      es.onopen = () => {
        this.eventSourceErrors = 0;
        this.ingestConnected = true;
        this.notifyState();
      };

      es.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as {
            type?: string;
            packet?: BridgePacket;
          };
          if (parsed && parsed.packet) {
            this.handleIncomingRaw(parsed.packet, 'http');
          }
        } catch {
          // Ignore malformed SSE payload
        }
      };

      es.onerror = () => {
        this.ingestConnected = false;
        this.eventSourceErrors += 1;
        // Stop endless browser reconnect spam if the SSE endpoint is unavailable
        if (this.eventSourceErrors >= 2 && this.eventSource === es) {
          try {
            es.close();
          } catch {
            // Ignore close error
          }
          this.eventSource = null;
        }
        this.notifyState();
      };
    } catch {
      this.ingestConnected = false;
    }
  }

  private async dispatchWebhook(
    packet: BridgePacket
  ): Promise<{ ok: boolean; statusText: string }> {
    const check = isValidHttpUrl(this.webhookUrl);
    if (!check.valid) {
      this.lastWebhookStatus = 'error';
      this.lastWebhookDetail = 'Invalid URL';
      this.notifyState();
      return { ok: false, statusText: 'Invalid URL' };
    }

    try {
      const urlObj = new URL(check.normalized);
      // Direct browser fetch for loopback servers; server-side SSRF-checked relay for external public webhooks
      if (isLoopbackHost(urlObj.hostname)) {
        const resp = await fetch(check.normalized, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(packet),
        });
        const ok = resp.ok;
        this.lastWebhookStatus = ok ? 'ok' : 'error';
        this.lastWebhookDetail = `HTTP ${resp.status}`;
        this.notifyState();
        return { ok, statusText: `HTTP ${resp.status}` };
      }

      const relayResp = await fetch('/api/bridge/webhook-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: check.normalized,
          packet,
        }),
      });
      const relayData = (await relayResp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: number;
        error?: string;
      };
      if (relayResp.ok && relayData.ok) {
        this.lastWebhookStatus = 'ok';
        this.lastWebhookDetail = `HTTP ${relayData.status || 200}`;
        this.notifyState();
        return { ok: true, statusText: `HTTP ${relayData.status || 200}` };
      }
      const errText = relayData.error || `HTTP ${relayData.status || relayResp.status}`;
      this.lastWebhookStatus = 'error';
      this.lastWebhookDetail = errText;
      this.notifyState();
      return { ok: false, statusText: errText };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      this.lastWebhookStatus = 'error';
      this.lastWebhookDetail = msg;
      this.notifyState();
      return { ok: false, statusText: msg };
    }
  }

  private pruneStalePeers() {
    const now = Date.now();
    let removed = false;
    this.peers.forEach((peer, key) => {
      if (now - peer.lastSeenAt > PEER_TTL_MS) {
        this.peers.delete(key);
        removed = true;
      }
    });
    if (removed) {
      this.notifyState();
    }
  }

  private hasSeenPacket(id: string): boolean {
    return this.seenPacketIds.includes(id);
  }

  private markPacketSeen(id: string) {
    this.seenPacketIds.push(id);
    if (this.seenPacketIds.length > MAX_SEEN_PACKET_IDS) {
      this.seenPacketIds = this.seenPacketIds.slice(-MAX_SEEN_PACKET_IDS);
    }
  }

  private appendLog(
    direction: 'in' | 'out' | 'system',
    packet: BridgePacket,
    webhookStatus?: 'ok' | 'error' | 'skipped'
  ) {
    const entry: BridgeLogEntry = {
      id: `${packet.id}_${direction}`,
      direction,
      packet,
      summary: summarizePacket(packet),
      timestamp: new Date().toLocaleTimeString(),
      ...(webhookStatus ? { webhookStatus } : {}),
    };
    this.logs = [entry, ...this.logs].slice(0, MAX_BRIDGE_LOGS);
  }

  private updateLogWebhookStatus(packetId: string, status: 'ok' | 'error') {
    let changed = false;
    this.logs = this.logs.map((entry) => {
      if (entry.packet.id === packetId) {
        changed = true;
        return { ...entry, webhookStatus: status };
      }
      return entry;
    });
    if (changed) this.notifyState();
  }

  private notifyState() {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((listener) => {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber error
      }
    });
  }
}

export const maestroBridge = new MaestroEcosystemBridge();
