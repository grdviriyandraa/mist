import { notFound } from "next/navigation";
import { Site } from "@/components/site";

export default async function Page({ params, searchParams }: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ checkpoint?: string | string[] }>;
}) {
  const path = (await params).segments ?? [];
  const [area, view, detail] = path;
  const bank = ["onboarding", "blend", "plan", "fund", "workspace", "payments", "goals", "continuity", "privacy"];
  const supported = path.length === 0 || (
    area === "demo" && path.length === 1 ||
    area === "discover" && path.length <= 2 ||
    area === "lab" && path.length <= 3 && (!view || ["explore", "build", "quests", "invite"].includes(view)) && (!detail || ["build", "invite"].includes(view)) ||
    area === "app" && path.length <= 3 && (!view || bank.includes(view)) && (!detail || ["plan", "payments", "goals"].includes(view)) ||
    area === "share" && path.length === 2
  );
  if (!supported) notFound();
  const checkpoint = area === "lab" && view === "quests" && (await searchParams).checkpoint === "station";
  return <Site path={path} checkpoint={checkpoint} />;
}
