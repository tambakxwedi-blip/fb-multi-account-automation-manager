-- CreateEnum
CREATE TYPE "SocialPlatform" AS ENUM ('INSTAGRAM', 'THREADS');

-- CreateEnum
CREATE TYPE "SocialMediaType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'CAROUSEL');

-- AlterTable
ALTER TABLE "OAuthState" ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'facebook';

-- CreateTable
CREATE TABLE "InstagramAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "facebookAccountId" TEXT NOT NULL,
    "facebookPageId" TEXT NOT NULL,
    "igUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT,
    "profilePictureUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstagramAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThreadsAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "threadsUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT,
    "profilePictureUrl" TEXT,
    "accessTokenEnc" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThreadsAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "mediaType" "SocialMediaType" NOT NULL DEFAULT 'TEXT',
    "caption" TEXT NOT NULL DEFAULT '',
    "mediaUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "recurrence" "Recurrence" NOT NULL DEFAULT 'NONE',
    "recurrenceIntervalHours" INTEGER,
    "recurrenceEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialPostTarget" (
    "id" TEXT NOT NULL,
    "socialPostId" TEXT NOT NULL,
    "instagramAccountId" TEXT,
    "threadsAccountId" TEXT,
    "status" "TargetStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "containerId" TEXT,
    "remotePostId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialPostTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialCommentRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "instagramAccountId" TEXT,
    "threadsAccountId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tone" TEXT NOT NULL DEFAULT 'ramah',
    "language" TEXT NOT NULL DEFAULT 'id',
    "maxPerHour" INTEGER NOT NULL DEFAULT 20,
    "maxPerDay" INTEGER NOT NULL DEFAULT 100,
    "bannedWords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "approvalMode" "ApprovalMode" NOT NULL DEFAULT 'MANUAL',
    "delayMinSec" INTEGER NOT NULL DEFAULT 30,
    "delayMaxSec" INTEGER NOT NULL DEFAULT 180,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialCommentRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialCommentLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "ruleId" TEXT,
    "instagramAccountId" TEXT,
    "threadsAccountId" TEXT,
    "remoteCommentId" TEXT NOT NULL,
    "remotePostId" TEXT,
    "authorId" TEXT,
    "authorName" TEXT,
    "message" TEXT NOT NULL,
    "replyText" TEXT,
    "replyId" TEXT,
    "status" "CommentLogStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "skipReason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialCommentLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstagramAccount_facebookPageId_key" ON "InstagramAccount"("facebookPageId");

-- CreateIndex
CREATE INDEX "InstagramAccount_userId_idx" ON "InstagramAccount"("userId");

-- CreateIndex
CREATE INDEX "InstagramAccount_facebookAccountId_idx" ON "InstagramAccount"("facebookAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "InstagramAccount_userId_igUserId_key" ON "InstagramAccount"("userId", "igUserId");

-- CreateIndex
CREATE INDEX "ThreadsAccount_userId_idx" ON "ThreadsAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ThreadsAccount_userId_threadsUserId_key" ON "ThreadsAccount"("userId", "threadsUserId");

-- CreateIndex
CREATE INDEX "SocialPost_userId_platform_status_idx" ON "SocialPost"("userId", "platform", "status");

-- CreateIndex
CREATE INDEX "SocialPost_status_scheduledAt_idx" ON "SocialPost"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "SocialPostTarget_instagramAccountId_idx" ON "SocialPostTarget"("instagramAccountId");

-- CreateIndex
CREATE INDEX "SocialPostTarget_threadsAccountId_idx" ON "SocialPostTarget"("threadsAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialPostTarget_socialPostId_instagramAccountId_key" ON "SocialPostTarget"("socialPostId", "instagramAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialPostTarget_socialPostId_threadsAccountId_key" ON "SocialPostTarget"("socialPostId", "threadsAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialCommentRule_instagramAccountId_key" ON "SocialCommentRule"("instagramAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialCommentRule_threadsAccountId_key" ON "SocialCommentRule"("threadsAccountId");

-- CreateIndex
CREATE INDEX "SocialCommentRule_userId_platform_enabled_idx" ON "SocialCommentRule"("userId", "platform", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "SocialCommentLog_remoteCommentId_key" ON "SocialCommentLog"("remoteCommentId");

-- CreateIndex
CREATE INDEX "SocialCommentLog_userId_platform_status_idx" ON "SocialCommentLog"("userId", "platform", "status");

-- CreateIndex
CREATE INDEX "SocialCommentLog_instagramAccountId_createdAt_idx" ON "SocialCommentLog"("instagramAccountId", "createdAt");

-- CreateIndex
CREATE INDEX "SocialCommentLog_threadsAccountId_createdAt_idx" ON "SocialCommentLog"("threadsAccountId", "createdAt");

-- AddForeignKey
ALTER TABLE "InstagramAccount" ADD CONSTRAINT "InstagramAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstagramAccount" ADD CONSTRAINT "InstagramAccount_facebookAccountId_fkey" FOREIGN KEY ("facebookAccountId") REFERENCES "FacebookAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstagramAccount" ADD CONSTRAINT "InstagramAccount_facebookPageId_fkey" FOREIGN KEY ("facebookPageId") REFERENCES "FacebookPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThreadsAccount" ADD CONSTRAINT "ThreadsAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPostTarget" ADD CONSTRAINT "SocialPostTarget_socialPostId_fkey" FOREIGN KEY ("socialPostId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPostTarget" ADD CONSTRAINT "SocialPostTarget_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPostTarget" ADD CONSTRAINT "SocialPostTarget_threadsAccountId_fkey" FOREIGN KEY ("threadsAccountId") REFERENCES "ThreadsAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentRule" ADD CONSTRAINT "SocialCommentRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentRule" ADD CONSTRAINT "SocialCommentRule_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentRule" ADD CONSTRAINT "SocialCommentRule_threadsAccountId_fkey" FOREIGN KEY ("threadsAccountId") REFERENCES "ThreadsAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLog" ADD CONSTRAINT "SocialCommentLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLog" ADD CONSTRAINT "SocialCommentLog_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "SocialCommentRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLog" ADD CONSTRAINT "SocialCommentLog_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLog" ADD CONSTRAINT "SocialCommentLog_threadsAccountId_fkey" FOREIGN KEY ("threadsAccountId") REFERENCES "ThreadsAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

