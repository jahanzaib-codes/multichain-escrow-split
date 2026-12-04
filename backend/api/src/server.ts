import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { ChainAdapterRegistry } from '../../chain-adapters/src/index.ts';
import type { DoubleEntryEscrowLedger } from '../../ledger/src/index.ts';
import {
  ConflictError,
  EscrowOrderService,
  NotFoundError,
  ValidationError,
  type CreateOrderInput
} from './order-service.ts';

function serializeJson(payload: unknown): string {
  return JSON.stringify(payload, (_key, value) =>
    typeof value === 'bigint' ? value.toString() : value
  );
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  res.end(serializeJson(body));
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) {
    throw new ValidationError('Request body is required');
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ValidationError('Invalid JSON request body');
  }
}

export function createEscrowApiServer(
  registry: ChainAdapterRegistry,
  ledger: DoubleEntryEscrowLedger
): http.Server {
  const service = new EscrowOrderService(registry, ledger);

  return http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const segments = url.pathname.split('/').filter(Boolean);

    try {
      if (method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, {
          status: 'ok',
          chains: registry.listSupportedChains(),
          ledgerTrialBalance: ledger.getTrialBalance().toString()
        });
        return;
      }

      if (method === 'POST' && url.pathname === '/orders') {
        const body = await readJsonBody<CreateOrderInput>(req);
        const order = await service.createOrder(body);
        sendJson(res, 201, order);
        return;
      }

      if (segments[0] === 'orders' && segments[1]) {
        const orderId = segments[1];
        if (method === 'GET' && segments.length === 2) {
          sendJson(res, 200, service.getOrder(orderId));
          return;
        }
        if (method === 'POST' && segments[2] === 'sync-deposit') {
          sendJson(res, 200, await service.syncFinalizedDeposit(orderId));
          return;
        }
        if (method === 'POST' && segments[2] === 'settle') {
          sendJson(res, 200, await service.settleOrder(orderId));
          return;
        }
        if (method === 'POST' && segments[2] === 'refund') {
          sendJson(res, 200, await service.refundOrder(orderId));
          return;
        }
      }

      sendJson(res, 404, { error: 'Route not found' });
    } catch (err) {
      if (err instanceof ValidationError || err instanceof RangeError) {
        sendJson(res, 400, { error: err.message });
      } else if (err instanceof NotFoundError) {
        sendJson(res, 404, { error: err.message });
      } else if (err instanceof ConflictError) {
        sendJson(res, 409, { error: err.message });
      } else {
        sendJson(res, 500, { error: 'Internal server error' });
      }
    }
  });
}
