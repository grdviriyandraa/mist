import { type NextRequest, NextResponse } from "next/server";
import {
  collaborationCookie, CollaborationError, command, readRoom, sessionSeconds,
  type VerifiedFinance,
} from "../../../features/collaboration/service";
import {
  FINANCE_COOKIE, financeSessionId, readFinanceProgress,
  readFinanceProgressByProjectionId, registerFinanceProjection,
} from "../../../features/finance/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function previewInviteUrl(invite: string | undefined) {
  const share = process.env.MIST_PREVIEW_SHARE_URL?.trim();
  if (process.env.VERCEL_ENV !== "preview" || !invite || !share) return;
  const url = URL.parse(share);
  if (url?.protocol !== "https:" || !url.searchParams.get("_vercel_share")) return;
  url.pathname = `/lab/invite/${encodeURIComponent(invite)}`;
  return url.href;
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function errorResponse(error: unknown) {
  if (error instanceof CollaborationError) return json({ notice: error.code }, error.status);
  console.error("Collaboration store unavailable", error instanceof Error ? error.name : "unknown");
  return json({ notice: "unavailable" }, 503);
}

async function readProjection(id: string, persona: "raka" | "naya") {
  return (await readFinanceProgressByProjectionId(id, persona))?.saved ?? null;
}

export async function GET(request: NextRequest) {
  try {
    return json(await readRoom(
      request.cookies.get(collaborationCookie)?.value,
      request.nextUrl.searchParams.get("roomId") ?? "",
      request.nextUrl.searchParams.get("live") === "1" ? undefined : readProjection,
    ));
  } catch (error) {
    return errorResponse(error);
  }
}

async function financeFor(
  request: NextRequest, token: string | undefined, input: Record<string, unknown>,
): Promise<VerifiedFinance | undefined> {
  if (input.action !== "consent" || input.share !== true || typeof input.roomId !== "string") return;
  const account = financeSessionId(request.cookies.get(FINANCE_COOKIE)?.value);
  if (!account) return;
  const { room } = await readRoom(token, input.roomId);
  const self = room.members.find(({ id }) => id === room.selfId);
  if (!self) return;
  const persona = self.role === "owner" ? "raka" : "naya";
  const progress = await readFinanceProgress(account, persona);
  if (progress) return { projectionId: await registerFinanceProjection(account) };
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin) {
      const authority = new URL(origin).host;
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (authority !== host) throw new CollaborationError(403, "access");
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      throw new CollaborationError(400, "invalid");
    }
    const body = await request.text();
    if (body.length > 30_000) throw new CollaborationError(413, "invalid");
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(body);
    } catch {
      throw new CollaborationError(400, "invalid");
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new CollaborationError(400, "invalid");
    }
    const token = request.cookies.get(collaborationCookie)?.value;
    const { response, cookie } = await command(token, input, await financeFor(request, token, input));
    const active = response.room;
    const refresh = active?.sharedGoalEligible && input.action !== "edit"
      && !(input.action === "heartbeat" && (input.live === true || input.avatar !== undefined || input.editing !== undefined));
    const result = json({
      ...response,
      ...(refresh ? await readRoom(cookie ?? token, active.id, readProjection) : {}),
      inviteUrl: previewInviteUrl(response.invite),
    });
    if (cookie) {
      result.cookies.set(collaborationCookie, cookie, {
        httpOnly: true, secure: request.nextUrl.protocol === "https:"
          || request.headers.get("x-forwarded-proto") === "https",
        sameSite: "lax", path: "/", maxAge: sessionSeconds,
      });
    }
    return result;
  } catch (error) {
    return errorResponse(error);
  }
}
