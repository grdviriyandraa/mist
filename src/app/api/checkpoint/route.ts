import QRCode from "qrcode";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const checkpoint = new URL("/lab/quests?checkpoint=station", url.origin);
  const png = await QRCode.toBuffer(checkpoint.toString(), { margin: 1, width: 184, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}
