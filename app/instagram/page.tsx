import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SocialPlatformPage } from "@/components/SocialPlatformPage";

export const dynamic = "force-dynamic";

export default async function InstagramPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const params = await searchParams;
  return (
    <SocialPlatformPage
      platform="INSTAGRAM"
      userId={user.id}
      connected={params.connected}
      error={params.error}
    />
  );
}
