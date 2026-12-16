import { expect, type BrowserContext } from "@playwright/test";

export async function openShareablePreview(context: BrowserContext, baseURL: string | undefined) {
  const shareKey = process.env.MIST_E2E_VERCEL_SHARE;
  if (!shareKey) return;
  const url = new URL("/lab/build/workspace", baseURL);
  url.searchParams.set("_vercel_share", shareKey);
  const granted = await context.request.get(url.href).catch(() => undefined);
  expect(granted?.status(), "The shareable link should open Preview without Vercel login").toBe(200);
  expect((await context.cookies(baseURL)).some(({ name }) => name === "_vercel_jwt")).toBe(true);
}
