import { createSocialPost, listSocialPosts } from "@/lib/social-post-api";

export async function GET() {
  return listSocialPosts("THREADS");
}

export async function POST(req: Request) {
  return createSocialPost(req, "THREADS");
}
