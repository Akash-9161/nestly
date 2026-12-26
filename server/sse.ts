import type { ServerResponse } from 'node:http';

interface SseClient {
  id: string;
  userId: string;
  householdId: string | null;
  res: ServerResponse;
}

export class RealtimeHub {
  private clients = new Map<string, SseClient>();

  addClient(client: SseClient): void {
    this.clients.set(client.id, client);
    this.sendToClient(client, 'connected', { ok: true, timestamp: new Date().toISOString() });
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  updateClientHousehold(userId: string, householdId: string | null): void {
    for (const client of this.clients.values()) {
      if (client.userId === userId) {
        client.householdId = householdId;
      }
    }
  }

  broadcastHousehold(householdId: string, event: string, payload: unknown): void {
    for (const client of this.clients.values()) {
      if (client.householdId === householdId) {
        this.sendToClient(client, event, payload);
      }
    }
  }

  broadcastUser(userId: string, event: string, payload: unknown): void {
    for (const client of this.clients.values()) {
      if (client.userId === userId) {
        this.sendToClient(client, event, payload);
      }
    }
  }

  private sendToClient(client: SseClient, event: string, payload: unknown): void {
    try {
      client.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.clients.delete(client.id);
    }
  }
}
