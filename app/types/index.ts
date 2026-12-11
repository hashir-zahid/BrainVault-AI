export type DocumentChunk =
  | string
  | {
      index?: number;
      title?: string;
      text?: string;
    };

export type DocumentItem = {
  _id: string;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  chunks?: DocumentChunk[];
};

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
};

export type ChatSource = {
  documentId?: string;
  documentName: string;
  chunkIndex?: number;
  chunkTitle?: string;
  score: number;
};

export type ChatTurn = {
  id: string;
  question: string;
  answer: string;
  sources: ChatSource[];
  lastAskedAt: string;
  timesAsked: number;
};

export type ChatSession = {
  id: string;
  title: string;
  lastAskedAt: string;
  turns: ChatTurn[];
};
