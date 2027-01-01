/**
 * Worker BullMQ: memproses antrean publikasi posting ke Facebook Page.
 * Jalankan terpisah dari aplikasi web:  npm run worker
 *
 * - Retry otomatis (attempts & backoff diatur saat enqueue di lib/queue.ts).
 * - Scheduler ringan: setiap 30 detik memeriksa posting SCHEDULED yang sudah
 *   jatuh tempo tetapi belum masuk antrean (mis. Redis sempat mati), lalu enqueue.
 */
import { Worker } from "bullmq";
import { prisma } from "../lib/db";
import { COMMENT_QUEUE_NAME, POST_QUEUE_NAME, enqueuePost, redisConnection } from "../lib/queue";
import { publishPost } from "../lib/publish";
import { pollAllCommentRules, sendCommentReply } from "../lib/comments";

const worker = new Worker(
  POST_QUEUE_NAME,
  async (job) => {
    const postId = (job.data as { postId: string }).postId;
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
    console.log(`[worker] memproses posting ${postId} (percobaan ${job.attemptsMade + 1}/${maxAttempts})`);
    const result = await publishPost(postId, isFinalAttempt);
    console.log(`[worker] posting ${postId} selesai:`, result);
    return result;
  },
  { connection: redisConnection(), concurrency: 3 },
);

worker.on("failed", (job, err) => {
  console.error(`[worker] job ${job?.id} gagal: ${err.message}`);
});
worker.on("error", (err) => {
  console.error("[worker] kesalahan koneksi:", err.message);
});

async function schedulerTick() {
  try {
    const due = await prisma.post.findMany({
      where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
      select: { id: true },
      take: 50,
    });
    for (const post of due) {
      await prisma.post.update({ where: { id: post.id }, data: { status: "QUEUED" } });
      await enqueuePost(post.id, new Date());
      console.log(`[scheduler] posting ${post.id} jatuh tempo, masuk antrean`);
    }
  } catch (err) {
    console.error("[scheduler] gagal memeriksa jadwal:", err instanceof Error ? err.message : err);
  }
}

const commentWorker = new Worker(
  COMMENT_QUEUE_NAME,
  async (job) => {
    const commentLogId = (job.data as { commentLogId: string }).commentLogId;
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
    console.log(`[worker] mengirim balasan komentar ${commentLogId} (percobaan ${job.attemptsMade + 1}/${maxAttempts})`);
    return sendCommentReply(commentLogId, isFinalAttempt);
  },
  { connection: redisConnection(), concurrency: 2 },
);
commentWorker.on("failed", (job, err) => {
  console.error(`[worker] job komentar ${job?.id} gagal: ${err.message}`);
});
commentWorker.on("error", (err) => {
  console.error("[worker] kesalahan antrean komentar:", err.message);
});

const timer = setInterval(schedulerTick, 30_000);
void schedulerTick();

// Polling komentar baru untuk aturan auto-komentar AI yang aktif.
const commentTimer = setInterval(() => void pollAllCommentRules(), 60_000);
void pollAllCommentRules();

console.log("[worker] siap memproses antrean posting & balasan komentar…");

async function shutdown() {
  clearInterval(timer);
  clearInterval(commentTimer);
  await worker.close();
  await commentWorker.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
