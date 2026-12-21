import 'dotenv/config';
import dns from 'node:dns';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { type Collection, GridFSBucket, MongoClient, ObjectId } from 'mongodb';
import type { FileInfo, Status, Task } from '../src/types';

type StoredFile = FileInfo & { id: ObjectId };
type TaskDoc = Omit<Task, 'id' | 'file'> & { file: StoredFile | null; createdAt: Date };

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('A variável MONGODB_URI não está configurada');
  try {
    return await new MongoClient(uri).connect();
  } catch (error) {
    // Alguns provedores/roteadores falham no DNS do "mongodb+srv"
    if (!String(error).includes('querySrv')) throw error;
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    return new MongoClient(uri).connect();
  }
}

let tasks: Collection<TaskDoc>;
let bucket: GridFSBucket;
let ready: Promise<void> | undefined;

async function init() {
  const db = (await connect()).db(process.env.DB_NAME || 'kanban');
  tasks = db.collection<TaskDoc>('tasks');
  bucket = new GridFSBucket(db, { bucketName: 'anexos' });
}

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } }).single('file');

async function saveFile(file: Express.Multer.File): Promise<StoredFile> {
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
  const stream = bucket.openUploadStream(name);
  await pipeline(Readable.from([file.buffer]), stream);
  return { id: stream.id, name, type: file.mimetype, size: file.size };
}
const deleteFile = (file?: StoredFile | null) => file && bucket.delete(file.id).catch(console.error);

async function find(id: unknown) {
  const doc = ObjectId.isValid(String(id)) ? await tasks.findOne({ _id: new ObjectId(String(id)) }) : null;
  if (!doc) throw fail(404, 'Tarefa não encontrada');
  return doc;
}

function fields(body: Record<string, string> = {}) {
  const data: Partial<TaskDoc> = {};
  if (body.title !== undefined) {
    data.title = body.title.trim();
    if (!data.title) throw fail(400, 'O título é obrigatório');
  }
  if (body.description !== undefined) data.description = body.description.trim();
  if (body.status !== undefined) {
    if (!['todo', 'doing', 'done'].includes(body.status)) throw fail(400, 'Coluna inválida');
    data.status = body.status as Status;
  }
  return data;
}

const out = ({ _id, title, description, status, file, createdAt }: TaskDoc & { _id: ObjectId }): Task => ({
  id: String(_id), createdAt: createdAt.toISOString(), title, description, status,
  file: file && { name: file.name, type: file.type, size: file.size },
});

const app = express();

// Conecta no primeiro pedido (necessário na Vercel) e reaproveita a conexão
app.use('/api', async (_req, _res, next) => {
  await (ready ??= init().catch((error) => { ready = undefined; throw error; }));
  next();
});

app.get('/api/tasks', async (_req, res) => {
  res.json((await tasks.find().sort({ createdAt: 1 }).toArray()).map(out));
});

app.post('/api/tasks', upload, async (req, res) => {
  const data = fields(req.body);
  if (!data.title) throw fail(400, 'O título é obrigatório');
  const doc: TaskDoc = {
    title: data.title, description: data.description ?? '', status: data.status ?? 'todo',
    file: req.file ? await saveFile(req.file) : null, createdAt: new Date(),
  };
  const { insertedId } = await tasks.insertOne(doc);
  res.status(201).json(out({ ...doc, _id: insertedId }));
});

app.put('/api/tasks/:id', upload, async (req, res) => {
  const old = await find(req.params.id);
  const data = fields(req.body);
  if (req.file) data.file = await saveFile(req.file);
  else if (req.body?.removeFile) data.file = null;
  if (Object.keys(data).length) await tasks.updateOne({ _id: old._id }, { $set: data });
  if (data.file !== undefined) await deleteFile(old.file);
  res.json(out({ ...old, ...data }));
});

app.delete('/api/tasks/:id', async (req, res) => {
  const doc = await find(req.params.id);
  await tasks.deleteOne({ _id: doc._id });
  await deleteFile(doc.file);
  res.sendStatus(204);
});

app.get('/api/tasks/:id/file', async (req, res) => {
  const { file } = await find(req.params.id);
  if (!file) throw fail(404, 'Esta tarefa não tem anexo');
  // Só abre no navegador os tipos seguros; o resto é baixado
  const inline = /^(image\/(png|jpe?g|webp|gif)|application\/pdf|text\/plain)$/.test(file.type);
  res.set({
    'Content-Type': inline ? file.type : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'X-Content-Type-Options': 'nosniff',
  });
  await pipeline(bucket.openDownloadStream(file.id), res);
});

app.use((error: Error & { status?: number; code?: string }, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  if (res.headersSent) return res.end();
  const big = error.code === 'LIMIT_FILE_SIZE';
  res.status(big ? 413 : error.status ?? 500).json({ error: big ? 'O arquivo passa de 4 MB' : error.message });
});

export default app;
