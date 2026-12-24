-- CreateTable
CREATE TABLE "canvas_elements" (
    "id" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "authorId" UUID NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canvas_elements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "canvas_elements_channelId_createdAt_idx" ON "canvas_elements"("channelId", "createdAt");

-- AddForeignKey
ALTER TABLE "canvas_elements" ADD CONSTRAINT "canvas_elements_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
