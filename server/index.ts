import express from 'express';
import { createServer } from 'vite';
import api from './app.js';

const app = express();
app.use(api);
const vite = await createServer({ server: { middlewareMode: true } });
app.use(vite.middlewares);

const port = Number(process.env.PORT) || 3000;
app.listen(port, '127.0.0.1', () => console.log(`Kanban em http://localhost:${port}`));
