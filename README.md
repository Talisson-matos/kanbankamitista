# Kanban

Precisa do Node.js 20 ou mais novo.

- Windows: dê dois cliques em `iniciar.bat`.
- Terminal (VS Code): `npm install` e depois `npm start`, e abra http://localhost:3000

Se não conectar: no MongoDB Atlas, em **Network Access**, libere o seu IP.

Os dados ficam no banco `kanban` (coleção `tasks`; anexos em `anexos.files` e `anexos.chunks`).

**Segurança:** a senha está no arquivo `.env`. Não compartilhe nem publique esse arquivo.

## Vercel

1. Em Settings > Environment Variables, crie `MONGODB_URI` e `DB_NAME` (valores do `.env`).
2. Envie o código e faça um novo deploy.

Anexos limitados a 4 MB (a Vercel aceita pedidos de até 4,5 MB por padrão).
