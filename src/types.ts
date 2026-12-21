export type Status = 'todo' | 'doing' | 'done';
export interface FileInfo { name: string; type: string; size: number }
export interface Task {
  id: string;
  createdAt: string;
  title: string;
  description: string;
  status: Status;
  file: FileInfo | null;
}
