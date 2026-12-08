export type ReviewStatus = 'pendente' | 'aprovado' | 'reprovado';
export type ChecklistStatus = 'em_andamento' | 'concluido';

export interface TemplateItem {
  id: string;
  section: string;
  title: string;
  description: string;
  required: boolean;
  order: number;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  category: string;
  createdAt: string;
  updatedAt: string;
  items: TemplateItem[];
}

export type AttachmentKind = 'image' | 'video' | 'file';

export interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  driveFileId: string;
  driveUrl: string;
  kind: AttachmentKind;
  createdAt: string;
  uploadedBy: string;
  dataUrl?: string;
  thumbnailDataUrl?: string;
}

export interface ChecklistItem {
  id: string;
  templateItemId: string;
  section: string;
  title: string;
  description: string;
  required: boolean;
  order: number;
  status: ReviewStatus;
  reason: string;
  reviewedBy: string;
  reviewedAt: string;
  attachments: Attachment[];
}

export interface Checklist {
  id: string;
  templateId: string;
  templateName: string;
  title: string;
  aflCode: string;
  oc: string;
  siteId: string;
  assignee: string;
  notes: string;
  status: ChecklistStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string;
  items: ChecklistItem[];
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  entityType: 'template' | 'checklist';
  entityId: string;
  entityName: string;
  details: Record<string, unknown>;
}

export interface TemplateItemInput {
  id?: string;
  section?: string;
  title: string;
  description?: string;
  required?: boolean;
  order?: number;
}

export interface TemplateInput {
  id?: string;
  name: string;
  description?: string;
  category?: string;
  items: TemplateItemInput[];
  actor?: string;
}

export interface ChecklistInput {
  templateId: string;
  title: string;
  aflCode?: string;
  oc?: string;
  siteId?: string;
  assignee?: string;
  notes?: string;
  actor?: string;
}

export interface ChecklistUpdateInput {
  id: string;
  title: string;
  aflCode?: string;
  oc?: string;
  siteId?: string;
  assignee?: string;
  notes?: string;
  actor?: string;
}

export interface ReviewInput {
  checklistId: string;
  itemId: string;
  status: Exclude<ReviewStatus, 'pendente'>;
  reason?: string;
  actor?: string;
}

export interface UploadAttachmentInput {
  checklistId: string;
  itemId: string;
  fileName: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  actor?: string;
}

export interface DeleteAttachmentInput {
  checklistId: string;
  itemId: string;
  attachmentId: string;
  actor?: string;
}

export interface ChecklistApi {
  readonly demoMode: boolean;
  listTemplates(): Promise<Template[]>;
  getTemplate(id: string): Promise<Template | null>;
  saveTemplate(input: TemplateInput): Promise<Template>;
  deleteTemplate(id: string, actor?: string): Promise<void>;
  listChecklists(): Promise<Checklist[]>;
  getChecklist(id: string): Promise<Checklist | null>;
  createChecklist(input: ChecklistInput): Promise<Checklist>;
  updateChecklist(input: ChecklistUpdateInput): Promise<Checklist>;
  reviewItem(input: ReviewInput): Promise<Checklist>;
  uploadAttachment(input: UploadAttachmentInput): Promise<Checklist>;
  deleteAttachment(input: DeleteAttachmentInput): Promise<Checklist>;
  completeChecklist(id: string, actor?: string): Promise<Checklist>;
  reopenChecklist(id: string, actor?: string): Promise<Checklist>;
  deleteChecklist(id: string, actor?: string): Promise<void>;
  listHistory(limit?: number): Promise<HistoryEntry[]>;
}
