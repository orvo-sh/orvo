import { and, eq, sql, type DB, type Tx } from "@repo/db";
import { chatRunLease } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { lt } from "drizzle-orm";

const leaseExpiry = (leaseMs: number) =>
  sql`now() + make_interval(secs => ${leaseMs / 1000})`;

// Claims the single writer slot for a chat. Competing claims serialize on a per-chat
// advisory lock; an expired lease from a crashed or stalled run may be taken over.
const claimChatRun = async (db: DB, chatId: string, leaseMs: number) => {
  const runId = genId("chatrun");
  const claimed = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`scout-chat-run:${chatId}`}, 0))`,
    );
    await tx
      .delete(chatRunLease)
      .where(
        and(
          eq(chatRunLease.chatId, chatId),
          lt(chatRunLease.expiresAt, sql`now()`),
        ),
      );
    const [row] = await tx
      .insert(chatRunLease)
      .values({ chatId, runId, expiresAt: leaseExpiry(leaseMs) })
      .onConflictDoNothing()
      .returning({ runId: chatRunLease.runId });
    return !!row;
  });
  return claimed ? runId : null;
};

// Renews the lease and proves ownership. Inside a transaction the row lock is held until
// commit, so a takeover cannot interleave with the owner's final writes.
const renewChatRun = async (
  db: DB | Tx,
  chatId: string,
  runId: string,
  leaseMs: number,
) => {
  const [row] = await db
    .update(chatRunLease)
    .set({ expiresAt: leaseExpiry(leaseMs) })
    .where(and(eq(chatRunLease.chatId, chatId), eq(chatRunLease.runId, runId)))
    .returning({ runId: chatRunLease.runId });
  return !!row;
};

const assertChatRunOwner = async (
  tx: Tx,
  chatId: string,
  runId: string,
  leaseMs: number,
) => {
  if (!(await renewChatRun(tx, chatId, runId, leaseMs)))
    throw new Error("Chat run lease was lost before persistence.");
};

const releaseChatRun = async (db: DB, chatId: string, runId: string) => {
  await db
    .delete(chatRunLease)
    .where(and(eq(chatRunLease.chatId, chatId), eq(chatRunLease.runId, runId)));
};

export { assertChatRunOwner, claimChatRun, releaseChatRun, renewChatRun };
