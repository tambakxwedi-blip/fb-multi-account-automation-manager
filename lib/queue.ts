import { Queue } from "bullmq";
import IORedis from "ioredis";

const globalForQueue = globalThis as unknown as {
  redis?: IORedis;
  postQueue?: Queue;
  commentQueue?: Queue;
  socialPostQueue?: Queue;
  socialCommentQueue?: Queue;
};

export function redisConnection() {
  if (!globalForQueue.redis) {
    globalForQueue.redis = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", {
      maxRetriesPerRequest: null,
    });
  }
  return globalForQueue.redis;
}

export const POST_QUEUE_NAME = "post-publish";

export function postQueue() {
  if (!globalForQueue.postQueue) {
    globalForQueue.postQueue = new Queue(POST_QUEUE_NAME, { connection: redisConnection() });
  }
  return globalForQueue.postQueue;
}

export const COMMENT_QUEUE_NAME = "comment-reply";

export function commentQueue() {
  if (!globalForQueue.commentQueue) {
    globalForQueue.commentQueue = new Queue(COMMENT_QUEUE_NAME, { connection: redisConnection() });
  }
  return globalForQueue.commentQueue;
}

/** Enqueue pengiriman balasan komentar dengan jeda (anti-spam) + retry backoff. */
export async function enqueueCommentReply(commentLogId: string, delayMs: number) {
  await commentQueue().add(
    "reply",
    { commentLogId },
    {
      jobId: `comment-${commentLogId}`,
      delay: Math.max(0, delayMs),
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}

/** Enqueue publikasi posting. Retry otomatis 3x dengan exponential backoff. */
export async function enqueuePost(postId: string, runAt?: Date | null) {
  const delay = runAt ? Math.max(0, runAt.getTime() - Date.now()) : 0;
  await postQueue().add(
    "publish",
    { postId },
    {
      jobId: `post-${postId}-${runAt ? runAt.getTime() : Date.now()}`,
      delay,
      attempts: 3,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}

export const SOCIAL_POST_QUEUE_NAME = "social-post-publish";

export function socialPostQueue() {
  if (!globalForQueue.socialPostQueue) {
    globalForQueue.socialPostQueue = new Queue(SOCIAL_POST_QUEUE_NAME, { connection: redisConnection() });
  }
  return globalForQueue.socialPostQueue;
}

/** Enqueue publikasi posting Instagram/Threads. Retry 3x exponential backoff. */
export async function enqueueSocialPost(socialPostId: string, runAt?: Date | null) {
  const delay = runAt ? Math.max(0, runAt.getTime() - Date.now()) : 0;
  await socialPostQueue().add(
    "publish",
    { socialPostId },
    {
      jobId: `social-post-${socialPostId}-${runAt ? runAt.getTime() : Date.now()}`,
      delay,
      attempts: 3,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}

export const SOCIAL_COMMENT_QUEUE_NAME = "social-comment-reply";

export function socialCommentQueue() {
  if (!globalForQueue.socialCommentQueue) {
    globalForQueue.socialCommentQueue = new Queue(SOCIAL_COMMENT_QUEUE_NAME, {
      connection: redisConnection(),
    });
  }
  return globalForQueue.socialCommentQueue;
}

/** Enqueue balasan komentar IG / balasan Threads dengan jeda anti-spam + retry. */
export async function enqueueSocialCommentReply(socialCommentLogId: string, delayMs: number) {
  await socialCommentQueue().add(
    "reply",
    { socialCommentLogId },
    {
      jobId: `social-comment-${socialCommentLogId}`,
      delay: Math.max(0, delayMs),
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}
