import { NextRequest, NextResponse } from 'next/server';
import { getServerRpcEndpoint } from '@/lib/solana/constants';
import type { SolanaNetwork } from '@/types/printr';

export const dynamic = 'force-dynamic';

interface JsonRpcRequestItem {
  jsonrpc?: string;
  id?: string | number | null;
  method?: unknown;
  params?: unknown;
}

function isValidRpcItem(item: unknown): item is JsonRpcRequestItem {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return false;
  }
  const candidate = item as JsonRpcRequestItem;
  return typeof candidate.method === 'string' && candidate.method.trim().length > 0;
}

function jsonRpcErrorResponse(
  code: number,
  message: string,
  status: number,
  id: string | number | null = null
): NextResponse {
  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id,
      error: {
        code,
        message,
      },
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const rawNetwork = request.nextUrl.searchParams.get('network');
  const network: SolanaNetwork =
    rawNetwork === 'devnet' ? 'devnet' : 'mainnet-beta';

  let payload: unknown;
  try {
    const rawBody = await request.text();
    if (!rawBody || rawBody.trim().length === 0) {
      return jsonRpcErrorResponse(-32700, 'Empty JSON-RPC request body.', 400);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return jsonRpcErrorResponse(-32700, 'Invalid JSON in RPC request.', 400);
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > 100) {
      return jsonRpcErrorResponse(
        -32600,
        'Batch JSON-RPC request must contain between 1 and 100 calls.',
        400
      );
    }
    if (!payload.every(isValidRpcItem)) {
      return jsonRpcErrorResponse(
        -32600,
        'Every item in a JSON-RPC batch must be an object with a valid method.',
        400
      );
    }
  } else if (!isValidRpcItem(payload)) {
    return jsonRpcErrorResponse(
      -32600,
      'Invalid JSON-RPC request: missing method.',
      400
    );
  }

  const upstreamUrl = getServerRpcEndpoint(network);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });

    const responseText = await upstreamRes.text();
    let responseJson: unknown;
    try {
      responseJson = JSON.parse(responseText);
    } catch {
      return jsonRpcErrorResponse(
        -32603,
        'Upstream Solana RPC returned a non-JSON response.',
        upstreamRes.ok ? 502 : upstreamRes.status
      );
    }

    return NextResponse.json(responseJson, {
      status: upstreamRes.status,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    // Never leak upstreamUrl, API keys, or raw transport errors containing query strings
    return jsonRpcErrorResponse(
      -32603,
      'Upstream Solana RPC request timed out or failed.',
      502
    );
  }
}
