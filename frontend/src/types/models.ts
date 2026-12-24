export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  societyId?: string;
  roleId?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OfficeBearer {
  name: string;
  position: string;
  email?: string;
  phone?: string;
}

export type SocietyType =
  "SOCIETY" | "COUNCIL" | "CHAPTER" | "AFFINITY_GROUP" | "BRANCH";

export interface Society {
  id: string;
  name: string;
  shortName?: string; // e.g. "CS", "WIE" — used in society logo cards
  logoSlug?: string; // lowercase slug matching /public/logos/{slug}_logo.{ext}
  description?: string;
  type?: SocietyType;
  isActive?: boolean;
  chairId?: string;
  budget?: number;
  balance?: number;
  officeBearers?: OfficeBearer[];
  memberIds: string[];
  createdAt: string;
  slug?: string;
  category?: string;
  websiteUrl?: string;
}

export type EventType =
  | "Workshop"
  | "Seminar"
  | "Conference"
  | "Competition"
  | "Field Trip"
  | "Outreach"
  | "Social Event"
  | "Other";

export type EventStatus =
  | "DRAFT"
  | "PROPOSED"
  | "APPROVED"
  | "PUBLISHED"
  | "REGISTRATION_OPEN"
  | "ONGOING"
  | "COMPLETED"
  | "ARCHIVED"
  | "CANCELLED";

export interface EventSpeaker {
  id?: string;
  name: string;
  designation?: string;
  role?: string;
  organization?: string;
  presentationTitle?: string;
  profileText?: string;
}

export type PopulatedSocietyRef =
  | string
  | { id?: string; _id?: string; name?: string; shortName?: string }
  | null;

export interface Event {
  id: string;
  title: string;
  slug?: string;
  description?: string;
  societyId?: PopulatedSocietyRef;
  societyName?: string;
  date?: string;
  time?: string;
  venue?: string;
  location?: string;
  eventType?: EventType;
  type?: EventType;
  participants?: number;
  status: EventStatus | "upcoming" | "ongoing" | "completed" | "cancelled";
  createdAt: string;
  capacity?: number;
  rsvpCount?: number;
  speakers?: EventSpeaker[];
  budget?: number;
  category?: string;
}

export interface CreateEventPayload {
  societyId?: string;
  title: string;
  date: string;
  time?: string;
  venue: string;
  eventType: EventType;
  status?: EventStatus;
  participants: number;
  description: string;
  speakers?: {
    name: string;
    designation: string;
    organization: string;
    presentationTitle: string;
    profileText?: string;
  }[];
}

export type UpdateEventPayload = Partial<CreateEventPayload>;

export type ProjectCategory =
  "TECHNICAL_PROJECT" | "TRAVEL_GRANT" | "SCHOLARSHIP" | "AWARD";

export type ProjectStatus =
  "PROPOSED" | "ONGOING" | "COMPLETED" | "CANCELLED" | "ANNOUNCED" | "AWARDED";

export interface Project {
  id: string;
  title: string;
  slug?: string;
  description?: string;
  societyId?: PopulatedSocietyRef;
  societyName?: string;
  category?: ProjectCategory;
  sanctioningBody?: string;
  amountSanctioned?: number;
  startDate?: string;
  status: ProjectStatus | "planning" | "active" | "completed" | "on_hold";
  memberIds?: string[];
  createdAt: string;
  techStack?: string[];
  githubUrl?: string;
  demoUrl?: string;
  progress?: number;
  milestones?: { title: string; completed: boolean }[];
}

export interface CreateProjectPayload {
  societyId?: string;
  title: string;
  category: ProjectCategory;
  sanctioningBody: string;
  amountSanctioned: number;
  startDate: string;
  status: ProjectStatus;
  description: string;
}

export type UpdateProjectPayload = Partial<CreateProjectPayload>;

export interface Report {
  id: string;
  title: string;
  slug?: string;
  content?: string;
  societyId?: string;
  societyName?: string;
  authorId?: string;
  authorName?: string;
  type?: "financial" | "activity" | "general";
  createdAt: string;
  status?: "draft" | "under_review" | "approved" | "archived";
  downloadUrl?: string;
  summary?: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  societyId?:
    | string
    | { id?: string; _id?: string; name?: string; shortName?: string }
    | null;
  targetAudience?: "ALL" | "SOCIETY" | "LEADERSHIP";
  authorId?: string;
  priority: "low" | "medium" | "high";
  createdAt: string;
}

export interface CommunityMessage {
  id: string;
  content: string;
  authorId: string;
  societyId?: string;
  createdAt: string;
}

export interface Permission {
  module: string;
  action?: string;
  accessLevel: AccessLevel;
}

export type AccessLevel = "none" | "read" | "write" | "admin" | "superadmin";

// Channels and Messaging types
export interface Reaction {
  emoji: string;
  users: string[]; // User IDs who reacted
}

export interface MessagePoll {
  question: string;
  /** `votes` are user ids. */
  options: { text: string; votes: string[] }[];
}

export interface Message {
  poll?: MessagePoll;
  id: string;
  channelId?: string;
  conversationId?: string;
  sender: {
    id: string;
    name: string;
    avatarUrl?: string;
  };
  content: string;
  attachments?: string[];
  parentId?: string; // For replies / thread support
  replies?: Message[];
  reactions: Reaction[];
  createdAt: string;
  updatedAt: string;
}

export interface Channel {
  id: string;
  name: string;
  description?: string;
  societyId?: string; // Optional links to societies
  /** Discriminates chat channels from kanban board channels. Backend defaults to "chat". */
  type?: "chat" | "board";
  icon?: string;
  categoryName?: string;
  isPrivate: boolean;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  participants: {
    id: string;
    name: string;
    avatarUrl?: string;
  }[];
  createdAt: string;
  updatedAt: string;
  lastMessage?: Message;
}

// Unified Calendar types
export interface UnifiedCalendarEvent {
  id: string;
  title: string;
  description?: string;
  date: string; // ISO string format
  time?: string;
  venue?: string;
  source?: "CalendarEvent" | "Event" | "Message" | "BoardCard" | "Task";
  sourceType?: string;
  status?: string;
  priority?: string;
  society?: { id: string; name: string; shortName?: string };
  metadata?: Record<string, any>;
}
