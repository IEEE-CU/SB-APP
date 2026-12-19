import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";
import type { Channel, Message } from "@/types/models";
import { reactionRequest } from "@/lib/reactionRequest";

const channelsInFlight = new Map<
  string,
  ReturnType<typeof api.get<ApiResponse<Channel[]>>>
>();

// A channel write makes any list request still pending out of date: forget it, so the refresh
// that follows the write asks the server again.
const afterWrite = <T>(request: Promise<T>) =>
  request.finally(() => channelsInFlight.clear());

export const channelsService = {
  /**
   * Lists channels for the given society. When societyId is omitted the
   * backend falls back to the authenticated user's own society scope.
   */
  getChannels: (societyId?: string) => {
    // Channels are not cached (live data), but concurrent identical calls share one request.
    // The session is part of the key: the server picks the default society from the caller.
    const key = `${localStorage.getItem("token") ?? ""}|${societyId ?? ""}`;
    let pending = channelsInFlight.get(key);
    if (!pending) {
      pending = api
        .get<ApiResponse<Channel[]>>("/channels", {
          params: societyId ? { societyId } : undefined,
        })
        .finally(() => channelsInFlight.delete(key));
      channelsInFlight.set(key, pending);
    }
    return pending;
  },

  getChannel: (channelId: string) =>
    api.get<ApiResponse<Channel>>(`/channels/${channelId}`),

  createChannel: (data: {
    name: string;
    icon?: string;
    type?: "chat" | "board";
    categoryName?: string;
    societyId?: string;
  }) => afterWrite(api.post<ApiResponse<Channel>>("/channels", data)),

  updateChannel: (
    channelId: string,
    data: {
      name?: string;
      icon?: string;
      type?: "chat" | "board";
      categoryName?: string;
    },
  ) =>
    afterWrite(api.put<ApiResponse<Channel>>(`/channels/${channelId}`, data)),

  deleteChannel: (channelId: string) =>
    afterWrite(api.delete<ApiResponse<null>>(`/channels/${channelId}`)),

  getChannelMessages: (channelId: string) =>
    api.get<ApiResponse<Message[]>>(`/channels/${channelId}/messages`),

  getMessageReplies: (messageId: string) =>
    api.get<ApiResponse<Message[]>>(`/channels/messages/${messageId}/replies`),

  sendMessageReply: (messageId: string, body: string) =>
    api.post<ApiResponse<Message>>(`/channels/messages/${messageId}/replies`, {
      body,
      plainText: body,
    }),

  sendChannelMessage: (
    channelId: string,
    content: string,
    parentId?: string,
    attachments?: string[],
    poll?: any,
  ) =>
    api.post<ApiResponse<Message>>(`/channels/${channelId}/messages`, {
      content,
      parentId,
      attachments,
      poll,
    }),

  // Adds the reaction, or removes it if this user already has it: the server has one toggling
  // endpoint and no DELETE route (see lib/reactionRequest.ts). The response is the message's
  // list of reaction records; convert it with groupReactions before showing it.
  toggleReaction: (messageId: string, emoji: string) => {
    const { url, body } = reactionRequest(messageId, emoji);
    return api.post<ApiResponse<unknown>>(url, body);
  },

  castVote: (messageId: string, optionIndex: number) =>
    api.post<ApiResponse<Message>>(
      `/channels/messages/${messageId}/poll/vote`,
      { optionIndex },
    ),
};
