import crypto from 'crypto';
import {NextRequest, NextResponse} from 'next/server';
import {SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL} from '@/lib/supabase';

const BOT_UA_PATTERN =
  /(bot|crawl|spider|slurp|headless|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|httpclient|lighthouse|pagespeed|ahrefs|semrush|bingpreview|facebookexternalhit|whatsapp|axios|node-fetch|undici)/i;

const JWT_BEARER_PATTERN =
  /^Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/;

// Signing salt stays server-only; in-memory fallback avoids exposing any literal key
const RUNTIME_HMAC_SECRET =
  process.env.AD_CLICK_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

const recentBurstMap = new Map<string, number>();
const BURST_WINDOW_MS = 3000;
const MAX_BURST_CACHE = 5000;

function hmacDigest(input: string): string {
  return crypto
    .createHmac('sha256', RUNTIME_HMAC_SECRET)
    .update(input)
    .digest('hex')
    .slice(0, 32);
}

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '';
}

function isSameOriginClick(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const expectedHost = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  if (!expectedHost) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

function isRecentBurst(key: string): boolean {
  const now = Date.now();
  const prev = recentBurstMap.get(key);
  if (prev && now - prev < BURST_WINDOW_MS) {
    return true;
  }
  if (recentBurstMap.size >= MAX_BURST_CACHE) {
    for (const [k, ts] of recentBurstMap.entries()) {
      if (now - ts >= BURST_WINDOW_MS) {
        recentBurstMap.delete(k);
      }
      if (recentBurstMap.size < MAX_BURST_CACHE * 0.8) break;
    }
    if (recentBurstMap.size >= MAX_BURST_CACHE) {
      recentBurstMap.clear();
    }
  }
  recentBurstMap.set(key, now);
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      adId?: unknown;
      placement?: unknown;
      deviceType?: unknown;
      sessionKey?: unknown;
      clientVisitorId?: unknown;
      dwellMs?: unknown;
      isTrusted?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ok: false, error: 'Invalid JSON payload'}, {status: 400});
    }

    const adId = Number(body.adId);
    if (!Number.isInteger(adId) || adId <= 0) {
      return NextResponse.json({ok: false, error: 'Invalid adId'}, {status: 400});
    }

    const placement =
      body.placement === 'sidebar' || body.placement === 'feed_card'
        ? body.placement
        : 'feed_card';
    const deviceType =
      body.deviceType === 'mobile' || body.deviceType === 'desktop'
        ? body.deviceType
        : 'desktop';

    const sessionKey =
      typeof body.sessionKey === 'string'
        ? body.sessionKey.trim().slice(0, 128) || null
        : null;
    const clientVisitorId =
      typeof body.clientVisitorId === 'string'
        ? body.clientVisitorId.trim().slice(0, 128) || ''
        : '';

    const rawDwell = Number(body.dwellMs);
    const dwellMs = Number.isFinite(rawDwell)
      ? Math.max(0, Math.min(86_400_000, Math.round(rawDwell)))
      : null;

    const ua = (req.headers.get('user-agent') || '').trim();
    const ip = getClientIp(req);

    // Build privacy-preserving hashes:
    // - networkHash groups IP+UA to stop incognito/localStorage-reset abuse
    // - visitorHash separates distinct browsers behind mobile CGNAT
    const networkHash = ip || ua ? hmacDigest(`net|${ip}|${ua}`) : null;
    const visitorHash =
      clientVisitorId || ip || ua
        ? hmacDigest(`vis|${ip}|${ua}|${clientVisitorId}`)
        : null;

    let clientValid = true;
    let clientReason: string | null = null;

    if (!isSameOriginClick(req)) {
      clientValid = false;
      clientReason = 'origin_mismatch';
    } else if (body.isTrusted === false) {
      clientValid = false;
      clientReason = 'untrusted_event';
    } else if (!ua || BOT_UA_PATTERN.test(ua)) {
      clientValid = false;
      clientReason = 'bot_suspected';
    } else if (dwellMs !== null && dwellMs < 350) {
      clientValid = false;
      clientReason = 'too_fast';
    } else if (networkHash && isRecentBurst(`${adId}:${networkHash}`)) {
      clientValid = false;
      clientReason = 'burst_debounce';
    }

    const incomingAuth = req.headers.get('authorization') || '';
    const authHeader = JWT_BEARER_PATTERN.test(incomingAuth)
      ? incomingAuth
      : `Bearer ${SUPABASE_PUBLISHABLE_KEY}`;

    const rpcResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/inbrief_record_ad_click`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          // Pass forward original IP/UA headers so DB fallback agrees if needed
          ...(ip ? {'x-forwarded-for': ip} : {}),
          ...(ua ? {'user-agent': ua} : {}),
        },
        body: JSON.stringify({
          p_ad_id: adId,
          p_device_type: deviceType,
          p_placement: placement,
          p_session_key: sessionKey,
          p_visitor_hash: visitorHash,
          p_network_hash: networkHash,
          p_dwell_ms: dwellMs,
          p_client_valid: clientValid,
          p_client_reason: clientReason,
        }),
        cache: 'no-store',
      }
    );

    if (!rpcResponse.ok) {
      return NextResponse.json(
        {ok: false, charged: false, reason: 'rpc_unavailable'},
        {status: 200}
      );
    }

    const data = await rpcResponse.json().catch(() => null);
    return NextResponse.json({ok: true, result: data}, {status: 200});
  } catch {
    return NextResponse.json(
      {ok: false, charged: false, reason: 'error'},
      {status: 200}
    );
  }
}
