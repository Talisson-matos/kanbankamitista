import './style.css';
import type { Status, Task } from './types';

const columns: [Status, string][] = [['todo', 'A Fazer'], ['doing', 'Fazendo'], ['done', 'Feito']];
let tasks: Task[] = [];
const filters: Record<Status, string> = { todo: '', doing: '', done: '' };
let editing: Task | undefined;

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const board = $('#board');
const modal = $<HTMLDialogElement>('#modal');
const form = $<HTMLFormElement>('#form');
const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
function button(text: string, onClick: () => void, className = '') {
  const node = el('button', className, text);
  node.type = 'button';
  node.onclick = onClick;
  return node;
}

async function request(path = '', init?: RequestInit) {
  const response = await fetch('/api/tasks' + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? 'Não foi possível falar com o servidor');
  }
  return response.status === 204 ? null : response.json();
}

async function load() {
  tasks = await request();
  render();
}

// Executa a ação, recarrega o quadro e avisa se der erro
async function run(action: () => Promise<unknown>) {
  try {
    await action();
    await load();
    return true;
  } catch (error) {
    alert((error as Error).message);
    return false;
  }
}

function send(data: FormData, id?: string) {
  return request(id ? `/${id}` : '', { method: id ? 'PUT' : 'POST', body: data });
}

function patch(id: string, key: string, value: string) {
  const data = new FormData();
  data.set(key, value);
  return run(() => send(data, id));
}

function open(task?: Task, status: Status = 'todo') {
  editing = task;
  form.reset();
  $('#heading').textContent = task ? 'Editar tarefa' : 'Nova tarefa';
  input('title').value = task?.title ?? '';
  input('description').value = task?.description ?? '';
  input('status').value = task?.status ?? status;
  $('#current').hidden = !task?.file;
  $('#current span').textContent = `Excluir o anexo “${task?.file?.name}”`;
  modal.showModal();
}

function card(task: Task) {
  const node = el('article', 'card');
  node.draggable = true;
  node.ondragstart = (event) => event.dataTransfer!.setData('text/task', task.id);
  node.append(el('h3', '', task.title));
  if (task.description) node.append(el('p', '', task.description));

  if (task.file) {
    const row = el('div', 'file');
    const link = el('a', '', `📎 ${task.file.name}`);
    link.href = `/api/tasks/${task.id}/file`;
    link.target = '_blank';
    const remove = button('✕', () => {
      if (confirm(`Excluir o anexo “${task.file!.name}”?`)) patch(task.id, 'removeFile', '1');
    });
    remove.title = 'Excluir anexo';
    row.append(link, el('small', '', `${Math.ceil(task.file.size / 1024)} KB`), remove);
    node.append(row);
  }

  const actions = el('div', 'actions');
  actions.append(
    button('Editar', () => open(task)),
    button('Excluir', () => {
      if (confirm(`Excluir a tarefa “${task.title}”?`)) run(() => request(`/${task.id}`, { method: 'DELETE' }));
    }, 'danger'),
  );
  const meta = el('div', 'meta');
  const date = new Date(task.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  meta.append(el('span', '', `#${task.id.slice(-5).toUpperCase()}`), el('time', '', `Registrada em ${date}`));
  node.prepend(meta);
  node.append(actions);
  return node;
}

function render() {
  board.replaceChildren(...columns.map(([status, name]) => {
    const column = el('section', `column ${status}`);
    const items = tasks.filter((task) => task.status === status);
    const title = el('h2', '', name);
    title.append(el('span', '', String(items.length)));
    const search = el('input', 'search');
    search.type = 'search';
    search.placeholder = 'Filtrar por título';
    search.setAttribute('aria-label', `Filtrar ${name} por título`);
    search.value = filters[status];
    const list = el('div', 'list');
    const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const fill = () => {
      const found = items.filter((task) => normalize(task.title).includes(normalize(filters[status])));
      list.replaceChildren(...found.map(card));
      if (!found.length) list.append(el('p', 'empty', items.length ? 'Nenhuma tarefa com esse título.' : 'Nenhuma tarefa. Arraste uma para cá.'));
    };
    search.oninput = () => { filters[status] = search.value; fill(); };
    fill();
    column.append(title, search, list);
    column.append(button('+ Adicionar tarefa', () => open(undefined, status), 'add'));

    column.ondragover = (event) => { event.preventDefault(); column.classList.add('over'); };
    column.ondragleave = () => column.classList.remove('over');
    column.ondrop = (event) => {
      event.preventDefault();
      column.classList.remove('over');
      const id = event.dataTransfer!.getData('text/task');
      if (id) patch(id, 'status', status);
    };
    return column;
  }));
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const save = $<HTMLButtonElement>('#save');
  if ((input('file').files?.[0]?.size ?? 0) > 4 * 1024 * 1024) return alert('O arquivo passa de 4 MB');
  save.disabled = true;
  if (await run(() => send(new FormData(form), editing?.id))) modal.close();
  save.disabled = false;
};
$('#new').onclick = () => open();
$('#cancel').onclick = () => modal.close();

render();
run(async () => {});
