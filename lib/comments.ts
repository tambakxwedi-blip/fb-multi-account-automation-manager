import { prisma } from "./db";
import { decryptToken } from "./crypto";
import { graphGet, graphPostForm } from "./meta";
import { aiChat } from "./ai";
import { enqueueCommentReply } from "./queue";
import { audit } from "./audit";

/**
 * Auto-komentar AI pada posting Facebook Page (Graph API resmi).
 * Membaca komentar: pages_read_engagement.
 * Membalas sebagai Page: pages_manage_engagement / pages_manage_posts
 * (sesuai izin yang disetujui App Review Meta).
 *
 * Anti-spam:
 * - Tidak membalas komentar Page sendiri.
 * - Idempotensi via fbCommentId unik: komentar sama tidak dibalas dua kali.
 * - Batas balasan per jam/hari per aturan, jeda acak sebelum mengirim.
 * - Kata terlarang pada komentar/balasan -> menunggu persetujuan manual.
 * - Mode persetujuan manual tersedia dan menjadi default.
 */

interface GraphComment {
  id: string;
  message?: string;
  created_time?: string;
  from?: { id: string; name?: string };
  parent?: { id: string };
}

function containsAny(text: string, words: string[]) {
  const lower = text.toLowerCase();
  return words.some((w) => w.trim() && lower.includes(w.trim().toLowerCase()));
}

async function generateReply(params: {
  userId: string;
  pageName: string;
  postMessage: string;
  commentMessage: string;
  authorName?: string;
  tone: string;
  language: string;
}): Promise<{ text: string; source: string }> {
  const system =
    `Kamu admin Facebook Page "${params.pageName}" yang membalas komentar pengunjung. ` +
    `Balas dengan gaya ${params.tone}, bahasa ${params.language}, singkat (maksimal 3 kalimat), ` +
    `sopan, kontekstual terhadap posting dan komentar. Jangan mengarang harga/promo/janji yang tidak ada di posting. ` +
    `Jangan menyebut bahwa kamu AI. Balas HANYA teks balasan, tanpa tanda kutip.`;
  const user =
    `Isi posting Page:\n${params.postMessage || "(posting media tanpa teks)"}\n\n` +
    `Komentar dari ${params.authorName || "pengunjung"}:\n${params.commentMessage}`;

  const ai = await aiChat(params.userId, system, user).catch(() => null);
  if (ai) return { text: ai.text, source: `${ai.provider}:${ai.model}` };

  // Fallback template lokal — jujur dilabeli bukan AI di UI/log.
  const name = params.authorName ? ` ${params.authorName.split(" ")[0]}` : "";
  return {
    text: `Halo${name}, terima kasih sudah berkomentar! 🙏 Admin akan membantu lebih lanjut, silakan kirim pesan ke Page ini ya.`,
    source: "template",
  };
}

async function countRecentReplies(ruleId: string, since: Date) {
  return prisma.commentLog.count({
    where: { ruleId, status: "SENT", repliedAt: { gte: since } },
  });
}

/** Periksa komentar baru untuk satu aturan/Page. Mengembalikan ringkasan. */
export async function pollCommentsForRule(ruleId: string) {
  const rule = await prisma.commentRule.findUnique({
    where: { id: ruleId },
    include: { page: { include: { facebookAccount: true } } },
  });
  if (!rule || !rule.enabled) return { checked: 0, created: 0, queued: 0, pending: 0, skipped: 0 };
  const page = rule.page;
  if (!page.isEnabled || !page.facebookAccount.isActive) {
    return { checked: 0, created: 0, queued: 0, pending: 0, skipped: 0 };
  }
  const pageToken = decryptToken(page.accessTokenEnc);

  const posts = await graphGet<{ data: { id: string; message?: string }[] }>(
    `/${page.pageId}/posts`,
    pageToken,
    { fields: "id,message,created_time", limit: "10" },
  );

  let checked = 0;
  let created = 0;
  let queued = 0;
  let pending = 0;
  let skipped = 0;

  for (const post of posts.data ?? []) {
    const comments = await graphGet<{ data: GraphComment[] }>(`/${post.id}/comments`, pageToken, {
      fields: "id,message,from,created_time,parent",
      order: "reverse_chronological",
      limit: "50",
    });

    for (const comment of comments.data ?? []) {
      checked += 1;
      const message = (comment.message ?? "").trim();
      // Jangan balas komentar Page sendiri / balasan atas balasan / komentar kosong.
      if (!message || comment.from?.id === page.pageId || comment.parent) {
        skipped += 1;
        continue;
      }
      // Idempotensi: komentar yang sudah tercatat tidak diproses lagi.
      const existing = await prisma.commentLog.findUnique({ where: { fbCommentId: comment.id } });
      if (existing) continue;

      // Kata kunci pemicu (bila diatur).
      if (rule.keywords.length > 0 && !containsAny(message, rule.keywords)) {
        await prisma.commentLog.create({
          data: {
            userId: rule.userId,
            pageId: page.id,
            ruleId: rule.id,
            fbCommentId: comment.id,
            fbPostId: post.id,
            authorId: comment.from?.id ?? null,
            authorName: comment.from?.name ?? null,
            message,
            status: "SKIPPED",
            skipReason: "Tidak mengandung kata kunci pemicu",
          },
        });
        created += 1;
        skipped += 1;
        continue;
      }

      const reply = await generateReply({
        userId: rule.userId,
        pageName: page.name,
        postMessage: post.message ?? "",
        commentMessage: message,
        authorName: comment.from?.name,
        tone: rule.tone,
        language: rule.language,
      });

      const hasBanned =
        containsAny(message, rule.bannedWords) || containsAny(reply.text, rule.bannedWords);

      const now = Date.now();
      const sentLastHour = await countRecentReplies(rule.id, new Date(now - 60 * 60 * 1000));
      const sentLastDay = await countRecentReplies(rule.id, new Date(now - 24 * 60 * 60 * 1000));
      const overLimit = sentLastHour >= rule.maxPerHour || sentLastDay >= rule.maxPerDay;

      const needsApproval = rule.approvalMode === "MANUAL" || hasBanned || overLimit;
      const delaySec =
        rule.delayMinSec + Math.random() * Math.max(0, rule.delayMaxSec - rule.delayMinSec);
      const scheduledFor = needsApproval ? null : new Date(now + delaySec * 1000);

      const log = await prisma.commentLog.create({
        data: {
          userId: rule.userId,
          pageId: page.id,
          ruleId: rule.id,
          fbCommentId: comment.id,
          fbPostId: post.id,
          authorId: comment.from?.id ?? null,
          authorName: comment.from?.name ?? null,
          message,
          replyText: reply.text,
          status: needsApproval ? "PENDING_APPROVAL" : "QUEUED",
          skipReason: hasBanned
            ? "Mengandung kata terlarang, perlu persetujuan manual"
            : overLimit
              ? "Batas balasan per jam/hari tercapai, menunggu persetujuan"
              : null,
          scheduledFor,
        },
      });
      created += 1;

      if (needsApproval) {
        pending += 1;
      } else {
        await enqueueCommentReply(log.id, delaySec * 1000);
        queued += 1;
      }

      await audit({
        userId: rule.userId,
        facebookAccountId: page.facebookAccountId,
        action: needsApproval ? "comment.reply_pending" : "comment.reply_queued",
        entity: "CommentLog",
        entityId: log.id,
        metadata: { pageName: page.name, source: reply.source },
      });
    }
  }

  return { checked, created, queued, pending, skipped };
}

/** Polling semua aturan aktif (dipanggil worker berkala). */
export async function pollAllCommentRules() {
  const rules = await prisma.commentRule.findMany({ where: { enabled: true }, select: { id: true } });
  for (const rule of rules) {
    try {
      await pollCommentsForRule(rule.id);
    } catch (err) {
      console.error(
        `[comments] polling aturan ${rule.id} gagal:`,
        err instanceof Error ? err.message : err,
      );
    }
  }
}

/** Kirim balasan yang sudah diantrekan/disujui. Dipanggil worker. */
export async function sendCommentReply(commentLogId: string, isFinalAttempt: boolean) {
  const log = await prisma.commentLog.findUnique({
    where: { id: commentLogId },
    include: { page: { include: { facebookAccount: true } } },
  });
  if (!log) return { skipped: true };
  if (log.status === "SENT" || log.status === "REJECTED" || log.status === "SKIPPED") {
    return { skipped: true };
  }
  if (!log.replyText) throw new Error("Teks balasan kosong");

  const page = log.page;
  if (!page.isEnabled || !page.facebookAccount.isActive) {
    await prisma.commentLog.update({
      where: { id: log.id },
      data: { status: "PENDING_APPROVAL", skipReason: "Page/akun nonaktif saat pengiriman" },
    });
    return { skipped: true };
  }

  await prisma.commentLog.update({
    where: { id: log.id },
    data: { attempts: { increment: 1 } },
  });

  try {
    const pageToken = decryptToken(page.accessTokenEnc);
    const result = await graphPostForm<{ id: string }>(`/${log.fbCommentId}/comments`, pageToken, {
      message: log.replyText,
    });
    await prisma.commentLog.update({
      where: { id: log.id },
      data: { status: "SENT", replyId: result.id, repliedAt: new Date(), lastError: null },
    });
    await audit({
      userId: log.userId,
      facebookAccountId: page.facebookAccountId,
      action: "comment.reply_sent",
      entity: "CommentLog",
      entityId: log.id,
      metadata: { pageName: page.name },
    });
    return { sent: true, replyId: result.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengirim balasan";
    await prisma.commentLog.update({
      where: { id: log.id },
      data: {
        status: isFinalAttempt ? "FAILED" : "QUEUED",
        lastError: message.slice(0, 1000),
      },
    });
    throw err; // BullMQ retry dengan backoff
  }
}
