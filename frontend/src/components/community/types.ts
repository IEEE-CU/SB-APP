import { type Conversation, type Message } from "@/types/models";

export type MessageWithThread = Message & {
  replyCount?: number;
};

export const withParticipants = (c: any): Conversation => {
  if (c.participants) return c;
  const participants = [];
  if (c.userOneId) {
    participants.push(
      typeof c.userOneId === "object"
        ? {
            id: c.userOneId._id || c.userOneId.id,
            name: c.userOneId.name || "User",
          }
        : { id: c.userOneId, name: "User" },
    );
  }
  if (c.userTwoId) {
    participants.push(
      typeof c.userTwoId === "object"
        ? {
            id: c.userTwoId._id || c.userTwoId.id,
            name: c.userTwoId.name || "User",
          }
        : { id: c.userTwoId, name: "User" },
    );
  }
  return { ...c, participants };
};
