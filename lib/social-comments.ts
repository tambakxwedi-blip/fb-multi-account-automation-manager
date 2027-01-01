import { prisma } from "./db";
import { decryptToken } from "./crypto";
import { graphGet, graphPostForm } from "./meta";
import { threadsGet, threadsPostForm } from "./threads";
import { aiChat } from "./ai";
import { enqueueSocialCommentReply } from "./queue";
import { audit } from "./audit";

/**
 * Auto-komentar AI Instagram & auto-balasan AI Threads (API resmi Meta).
 * - Instagram: baca komentar media (instagram_manage_comments), balas via
 *   POST /{ig-comment-id}/replies memakai Page Access Token terkait.
 * - Threads: baca replies posting sendiri (threads_read_replies), balas
 *   dengan container reply_to_id + threads_publish (threads_manage_replies).
 *
 * Anti-spam sama seperti Facebook: tidak membalas komentar sendiri,
 * idempotensi via remoteCommentId unik, batas per jam/hari, jeda acak,
 * kata terlarang -> persetujuan manual, mode manual adalah default.
 */

function containsAny(text: string, words: string[]) {
  const lower = text.toLowerCase();
  return words.some((w) => w.trim() && lower.includes(w.trim().toLowerCase()));
}

async function generateReply(params: {
  userId: string;
  platformLabel: string;
  accountLabel: string;
  postText: string;
  commentText: string;
  authorName?: string;
  tone: string;
  language: string;
}): Promise<{ text: string; source: string }> {
  const system =
    `Kamu admin akun ${params.platformLabel} ${params.accountLabel} yang membalas komentar pengunjung. ` +
    `Balas dengan gaya ${params.tone}, bahasa ${params.language}, singkat (maksimal 3 kalimat), ` +
    `sopan, kontekstual terhadap posting dan komentar. Jangan mengarang harga/promo/janji yang tidak ada di posting. ` +
    `Jangan menyebut bahwa kamu AI. Balas HANYA teks balasan, tanpa tanda kutip.`;
  const user =
    `Isi posting:\n${params.postText || "(posting media tanpa teks)"}\n\n` +
    `Komentar dari ${params.authorName || "pengunjung"}:\n${params.commentText}`;

  const ai = await aiChat(params.userId, system, user).catch(() => null);
  if (ai) return { text: ai.text, source: `${ai.provider}:${ai.model}` };

  const name = params.authorName ? ` @${params.authorName}` : "";
  return {
    text: `Halo${name}, terima kasih sudah berkomentar! 🙏 Admin akan membantu lebih lanjut ya.`,
    source: "template",
  };
}

interface IncomingComment {
  remoteCommentId: string;
  remotePostId: string;
  postText: string;
  authorId: string | null;
  authorName: string | null;
  message: string;
}

type RuleWithAccounts = NonNullable<Awaited<ReturnType<typeof loadRule>>>;

async function loadRule(ruleId: string) {
  return prisma.socialCommentRule.findUnique({
    where: { id: ruleId },
    include: {
      instagramAccount: {
        include: { facebookPage: true, facebookAccount: { select: { isActive: true } } },
      },
      threadsAccount: true,
    },
  });
}

async function countRecentReplies(ruleId: string, since: Date) {
  return prisma.socialCommentLog.count({
    where: { ruleId, status: "SENT", repliedAt: { gte: since } },
  });
}

async function processIncoming(rule: RuleWithAccounts, incoming: IncomingComment[]) {
  const accountLabel =
    rule.platform === "INSTAGRAM"
      ? `@${rule.instagramAccount?.username ?? ""}`
      : `@${rule.threadsAccount?.username ?? ""}`;
  let created = 0;
  let queued = 0;
  let pending = 0;
  let skipped = 0;

  for (const item of incoming) {
    const existing = await prisma.socialCommentLog.findUnique({
      where: { remoteCommentId: item.remoteCommentId },
    });
    if (existing) continue;

    const base = {
      userId: rule.userId,
      platform: rule.platform,
      ruleId: rule.id,
      instagramAccountId: rule.instagramAccountId,
      threadsAccountId: rule.threadsAccountId,
      remoteCommentId: item.remoteCommentId,
      remotePostId: item.remotePostId,
      authorId: item.authorId,
      authorName: item.authorName,
      message: item.message,
    };

    if (rule.keywords.length > 0 && !containsAny(item.message, rule.keywords)) {
      await prisma.socialCommentLog.create({
        data: { ...base, status: "SKIPPED", skipReason: "Tidak mengandung kata kunci pemicu" },
      });
      created += 1;
      skipped += 1;
      continue;
    }

    const reply = await generateReply({
      userId: rule.userId,
      platformLabel: rule.platform === "INSTAGRAM" ? "Instagram" : "Threads",
      accountLabel,
      postText: item.postText,
      commentText: item.message,
      authorName: item.authorName ?? undefined,
      tone: rule.tone,
      language: rule.language,
    });

    const hasBanned =
      containsAny(item.message, rule.bannedWords) || containsAny(reply.text, rule.bannedWords);
    const now = Date.now();
    const sentLastHour = await countRecentReplies(rule.id, new Date(now - 60 * 60 * 1000));
    const sentLastDay = await countRecentReplies(rule.id, new Date(now - 24 * 60 * 60 * 1000));
    const overLimit = sentLastHour >= rule.maxPerHour || sentLastDay >= rule.maxPerDay;

    const needsApproval = rule.approvalMode === "MANUAL" || hasBanned || overLimit;
    const delaySec =
      rule.delayMinSec + Math.random() * Math.max(0, rule.delayMaxSec - rule.delayMinSec);

    const log = await prisma.socialCommentLog.create({
      data: {
        ...base,
        replyText: reply.text,
        status: needsApproval ? "PENDING_APPROVAL" : "QUEUED",
        skipReason: hasBanned
          ? "Mengandung kata terlarang, perlu persetujuan manual"
          : overLimit
            ? "Batas balasan per jam/hari tercapai, menunggu persetujuan"
            : null,
        scheduledFor: needsApproval ? null : new Date(now + delaySec * 1000),
      },
    });
    created += 1;

    if (needsApproval) {
      pending += 1;
    } else {
      await enqueueSocialCommentReply(log.id, delaySec * 1000);
      queued += 1;
    }

    await audit({
      userId: rule.userId,
      facebookAccountId: rule.instagramAccount?.facebookAccountId ?? null,
      action: needsApproval
        ? `${rule.platform.toLowerCase()}.reply_pending`
        : `${rule.platform.toLowerCase()}.reply_queued`,
      entity: "SocialCommentLog",
      entityId: log.id,
      metadata: { account: accountLabel, source: reply.source },
    });
  }

  return { checked: incoming.length, created, queued, pending, skipped };
}

async function fetchInstagramComments(rule: RuleWithAccounts): Promise<IncomingComment[]> {
  const ig = rule.instagramAccount;
  if (!ig || !ig.isActive || !ig.facebookAccount.isActive || !ig.facebookPage.isEnabled) return [];
  const pageToken = decryptToken(ig.facebookPage.accessTokenEnc);

  const media = await graphGet<{ data: { id: string; caption?: string }[] }>(
    `/${ig.igUserId}/media`,
    pageToken,
    { fields: "id,caption,timestamp", limit: "10" },
  );

  const incoming: IncomingComment[] = [];
  for (const item of media.data ?? []) {
    const comments = await graphGet<{
      data: { id: string; text?: string; username?: string; timestamp?: string }[];
    }>(`/${item.id}/comments`, pageToken, {
      fields: "id,text,username,timestamp",
      limit: "50",
    });
    for (const comment of comments.data ?? []) {
      const message = (comment.text ?? "").trim();
      // Jangan balas komentar akun sendiri / komentar kosong.
      if (!message) continue;
      if (comment.username && comment.username.toLowerCase() === ig.username.toLowerCase()) continue;
      incoming.push({
        remoteCommentId: comment.id,
        remotePostId: item.id,
        postText: item.caption ?? "",
        authorId: null,
        authorName: comment.username ?? null,
        message,
      });
    }
  }
  return incoming;
}

async function fetchThreadsReplies(rule: RuleWithAccounts): Promise<IncomingComment[]> {
  const th = rule.threadsAccount;
  if (!th || !th.isActive) return [];
  const accessToken = decryptToken(th.accessTokenEnc);

  const posts = await threadsGet<{ data: { id: string; text?: string }[] }>(
    `/${th.threadsUserId}/threads`,
    accessToken,
    { fields: "id,text,timestamp", limit: "10" },
  );

  const incoming: IncomingComment[] = [];
  for (const post of posts.data ?? []) {
    const replies = await threadsGet<{
      data: { id: string; text?: string; username?: string; timestamp?: string }[];
    }>(`/${post.id}/replies`, accessToken, {
      fields: "id,text,username,timestamp",
      limit: "50",
    });
    for (const reply of replies.data ?? []) {
      const message = (reply.text ?? "").trim();
      if (!message) continue;
      if (reply.username && reply.username.toLowerCase() === th.username.toLowerCase()) continue;
      incoming.push({
        remoteCommentId: reply.id,
        remotePostId: post.id,
        postText: post.text ?? "",
        authorId: null,
        authorName: reply.username ?? null,
        message,
      });
    }
  }
  return incoming;
}

/** Periksa komentar/balasan baru untuk satu aturan IG/Threads. */
export async function pollSocialCommentsForRule(ruleId: string) {
  const rule = await loadRule(ruleId);
  if (!rule || !rule.enabled) return { checked: 0, created: 0, queued: 0, pending: 0, skipped: 0 };
  const incoming =
    rule.platform === "INSTAGRAM"
      ? await fetchInstagramComments(rule)
      : await fetchThreadsReplies(rule);
  return processIncoming(rule, incoming);
}

/** Polling semua aturan IG/Threads aktif (dipanggil worker berkala). */
export async function pollAllSocialCommentRules() {
  const rules = await prisma.socialCommentRule.findMany({
    where: { enabled: true },
    select: { id: true },
  });
  for (const rule of rules) {
    try {
      await pollSocialCommentsForRule(rule.id);
    } catch (err) {
      console.error(
        `[social-comments] polling aturan ${rule.id} gagal:`,
        err instanceof Error ? err.message : err,
      );
    }
  }
}

/** Kirim balasan IG/Threads yang sudah diantrekan/disujui. Dipanggil worker. */
export async function sendSocialCommentReply(logId: string, isFinalAttempt: boolean) {
  const log = await prisma.socialCommentLog.findUnique({
    where: { id: logId },
    include: {
      instagramAccount: {
        include: { facebookPage: true, facebookAccount: { select: { isActive: true } } },
      },
      threadsAccount: true,
    },
  });
  if (!log) return { skipped: true };
  if (log.status === "SENT" || log.status === "REJECTED" || log.status === "SKIPPED") {
    return { skipped: true };
  }
  if (!log.replyText) throw new Error("Teks balasan kosong");

  const accountInactive =
    log.platform === "INSTAGRAM"
      ? !log.instagramAccount?.isActive ||
        !log.instagramAccount.facebookAccount.isActive ||
        !log.instagramAccount.facebookPage.isEnabled
      : !log.threadsAccount?.isActive;
  if (accountInactive) {
    await prisma.socialCommentLog.update({
      where: { id: log.id },
      data: { status: "PENDING_APPROVAL", skipReason: "Akun nonaktif saat pengiriman" },
    });
    return { skipped: true };
  }

  await prisma.socialCommentLog.update({
    where: { id: log.id },
    data: { attempts: { increment: 1 } },
  });

  try {
    let replyId: string;
    if (log.platform === "INSTAGRAM") {
      const pageToken = decryptToken(log.instagramAccount!.facebookPage.accessTokenEnc);
      const result = await graphPostForm<{ id: string }>(
        `/${log.remoteCommentId}/replies`,
        pageToken,
        { message: log.replyText },
      );
      replyId = result.id;
    } else {
      const th = log.threadsAccount!;
      const accessToken = decryptToken(th.accessTokenEnc);
      // Balasan Threads: container teks dengan reply_to_id, lalu publish.
      const container = await threadsPostForm<{ id: string }>(
        `/${th.threadsUserId}/threads`,
        accessToken,
        { media_type: "TEXT", text: log.replyText, reply_to_id: log.remoteCommentId },
      );
      const published = await threadsPostForm<{ id: string }>(
        `/${th.threadsUserId}/threads_publish`,
        accessToken,
        { creation_id: container.id },
      );
      replyId = published.id;
    }

    await prisma.socialCommentLog.update({
      where: { id: log.id },
      data: { status: "SENT", replyId, repliedAt: new Date(), lastError: null },
    });
    await audit({
      userId: log.userId,
      facebookAccountId: log.instagramAccount?.facebookAccountId ?? null,
      action: `${log.platform.toLowerCase()}.reply_sent`,
      entity: "SocialCommentLog",
      entityId: log.id,
      metadata: {
        account:
          log.platform === "INSTAGRAM"
            ? `@${log.instagramAccount?.username}`
            : `@${log.threadsAccount?.username}`,
      },
    });
    return { sent: true, replyId };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengirim balasan";
    await prisma.socialCommentLog.update({
      where: { id: log.id },
      data: {
        status: isFinalAttempt ? "FAILED" : "QUEUED",
        lastError: message.slice(0, 1000),
      },
    });
    throw err; // BullMQ retry dengan backoff
  }
}
