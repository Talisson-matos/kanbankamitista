import './style.css';
import type { Status, Task } from './types';

const columns: [Status, string][] = [['todo', 'A Fazer'], ['doing', 'Fazendo'], ['done', 'Feito']];
let tasks: Task[] = [];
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
  node.append(actions);
  return node;
}

function render() {
  board.replaceChildren(...columns.map(([status, name]) => {
    const column = el('section', `column ${status}`);
    const items = tasks.filter((task) => task.status === status);
    const title = el('h2', '', name);
    title.append(el('span', '', String(items.length)));
    column.append(title, ...items.map(card));
    if (!items.length) column.append(el('p', 'empty', 'Arraste uma tarefa para cá ou adicione uma.'));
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
  save.disabled = true;
  if (await run(() => send(new FormData(form), editing?.id))) modal.close();
  save.disabled = false;
};
$('#new').onclick = () => open();
$('#cancel').onclick = () => modal.close();

render();
run(async () => {});
