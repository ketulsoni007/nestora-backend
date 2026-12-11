import type { Prisma } from '../../generated/prisma/client.js';
import { MessageKind } from '../../generated/prisma/enums.js';
import type { MessageDto, MessagePreviewDto } from './dto/message-response.dto.js';
import type { ViewerSide } from './enquiry-access.js';

/** A sender can fix a typo for this long. */
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
/** A sender can delete for everyone for this long; after that, only "delete for me". */
export const UNSEND_WINDOW_MS = 24 * 60 * 60 * 1000;

export const messageSelect = {
  id: true,
  enquiryId: true,
  kind: true,
  body: true,
  statusChange: true,
  editedAt: true,
  originalBody: true,
  deletedAt: true,
  deletedById: true,
  hiddenForBuyerAt: true,
  hiddenForAgentAt: true,
  createdAt: true,
  senderId: true,
  sender: { select: { id: true, fullName: true, avatarUrl: true, role: true } },
  attachments: {
    orderBy: { sortOrder: 'asc' },
    select: {
      id: true,
      kind: true,
      storagePath: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      width: true,
      height: true,
    },
  },
} satisfies Prisma.EnquiryMessageSelect;

export type MessageRow = Prisma.EnquiryMessageGetPayload<{ select: typeof messageSelect }>;

export interface MessageViewer {
  id: string;
  side: ViewerSide;
}

/** Participants don't get the text or files of a message deleted for everyone. */
const showsContent = (row: Pick<MessageRow, 'deletedAt'>, side: ViewerSide) =>
  side === 'admin' || !row.deletedAt;

/** Storage paths that need a signed link for these rows. */
export function attachmentPaths(rows: MessageRow[], side: ViewerSide): string[] {
  return rows.flatMap((row) =>
    showsContent(row, side) ? row.attachments.map((a) => a.storagePath) : [],
  );
}

export function toMessage(
  row: MessageRow,
  viewer: MessageViewer,
  urls: Map<string, string>,
  now = Date.now(),
): MessageDto {
  const content = showsContent(row, viewer.side);
  const age = now - row.createdAt.getTime();
  const ownLiveText =
    viewer.side !== 'admin' &&
    row.senderId === viewer.id &&
    row.kind === MessageKind.text &&
    !row.deletedAt;

  const message: MessageDto = {
    id: row.id,
    enquiryId: row.enquiryId,
    kind: row.kind,
    body: content ? row.body : null,
    statusChange: row.statusChange,
    sender: row.sender,
    attachments: content
      ? row.attachments.map(({ storagePath, ...attachment }) => ({
          ...attachment,
          url: urls.get(storagePath) ?? null,
        }))
      : [],
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    isDeleted: !!row.deletedAt,
    deletedAt: row.deletedAt,
    canEdit: ownLiveText && age < EDIT_WINDOW_MS,
    canDeleteForEveryone: ownLiveText && age < UNSEND_WINDOW_MS,
  };

  if (viewer.side === 'admin') {
    message.moderation = {
      originalBody: row.originalBody,
      deletedById: row.deletedById,
      hiddenForBuyerAt: row.hiddenForBuyerAt,
      hiddenForAgentAt: row.hiddenForAgentAt,
    };
  }
  return message;
}

// ---------------------------------------------------------------------------
// Conversation list preview

export const previewSelect = {
  id: true,
  kind: true,
  body: true,
  statusChange: true,
  senderId: true,
  deletedAt: true,
  createdAt: true,
  _count: { select: { attachments: true } },
} satisfies Prisma.EnquiryMessageSelect;

export type PreviewRow = Prisma.EnquiryMessageGetPayload<{ select: typeof previewSelect }>;

export function toPreview(row: PreviewRow, side: ViewerSide): MessagePreviewDto {
  const content = showsContent(row, side);
  return {
    id: row.id,
    kind: row.kind,
    body: content ? row.body : null,
    statusChange: row.statusChange,
    senderId: row.senderId,
    isDeleted: !!row.deletedAt,
    attachmentCount: content ? row._count.attachments : 0,
    createdAt: row.createdAt,
  };
}

/** Messages a participant removed with "delete for me" stay out of their view. */
export function hiddenFilterFor(side: ViewerSide): Prisma.EnquiryMessageWhereInput {
  if (side === 'buyer') return { hiddenForBuyerAt: null };
  if (side === 'agent') return { hiddenForAgentAt: null };
  return {};
}
