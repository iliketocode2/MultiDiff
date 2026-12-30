'use strict';

const MAX_FILES = 10;
const ROWS_PER_CHUNK = 100;

const $ = (id) => document.getElementById(id);
const view = $('view');
const dialog = $('paste-dialog');

// The first file is the baseline. Each file is { name, lines, pasted }.
let files = [];
let pasteCount = 0;
let editing = null; // The file open in the dialog, or null when pasting a new one.

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, label, onClick) {
  const node = el('button', '', text);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.addEventListener('click', onClick);
  return node;
}

// Returns the file's text, or null if it looks binary.
async function readText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let encoding = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
  const text = new TextDecoder(encoding).decode(bytes);
  return text.includes('\0') ? null : text;
}

async function addFiles(list) {
  const problems = [];
  const loaded = await Promise.all(
    list.map(async (file) => {
      try {
        const text = await readText(file);
        if (text === null) problems.push(`${file.name} is not a text file.`);
        return text === null ? null : { name: file.name, lines: splitLines(text) };
      } catch {
        problems.push(`Could not read ${file.name}.`);
        return null;
      }
    })
  );
  addToView(loaded.filter(Boolean), problems);
}

function addToView(added, problems = []) {
  const room = MAX_FILES - files.length;
  if (added.length > room) {
    const skipped = added.slice(room).map((f) => f.name).join(', ');
    problems.push(`The limit is ${MAX_FILES} files. Skipped: ${skipped}.`);
  }
  files.push(...added.slice(0, room));
  $('message').textContent = problems.join(' ');
  render();
}

function renderHead(file, index) {
  const cell = el('div', 'cell');
  if (file.pasted) {
    const input = el('input', 'name');
    input.value = file.name;
    input.setAttribute('aria-label', 'Name');
    input.addEventListener('input', () => (file.name = input.value));
    cell.append(input);
  } else {
    const name = el('span', 'name', file.name);
    name.title = file.name;
    cell.append(name);
  }
  if (index === 0) {
    cell.append(el('span', 'tag', 'Baseline'));
  } else {
    cell.append(
      button('Make baseline', `Make ${file.name} the baseline`, () => {
        files.splice(index, 1);
        files.unshift(file);
        render();
      })
    );
  }
  cell.append(
    button('Edit', `Edit ${file.name}`, () => openDialog(file)),
    button('×', `Remove ${file.name}`, () => {
      files.splice(index, 1);
      $('message').textContent = '';
      render();
    })
  );
  return cell;
}

function renderCell(cell, file, baseLine, ignoreWhitespace) {
  const node = el('div', `cell ${cell.type}`);
  if (cell.line === undefined) return node;
  node.dataset.line = cell.line + 1;
  if (cell.type === 'changed') {
    for (const part of diffWords(baseLine, file.lines[cell.line], ignoreWhitespace)) {
      node.append(part.changed ? el('mark', '', part.text) : part.text);
    }
  } else {
    node.textContent = file.lines[cell.line];
  }
  return node;
}

function render() {
  const { scrollLeft, scrollTop } = view;
  view.replaceChildren();
  $('export').disabled = files.length < 2;
  if (!files.length) {
    view.append(el('p', 'hint', 'Drop up to 10 text files here, or use the buttons above. Files stay in your browser.'));
    return;
  }

  const ignoreWhitespace = $('ignore-ws').checked;
  const allRows = buildRows(files.map((f) => f.lines), ignoreWhitespace);
  const onlyDiff = $('only-diff').checked && files.length > 1;
  const rows = onlyDiff ? allRows.filter((r) => !r.same) : allRows;

  const table = el('div', 'table');
  table.style.setProperty('--files', files.length);
  const head = el('div', 'row head');
  head.append(...files.map(renderHead));
  table.append(head);

  for (let start = 0; start < rows.length; start += ROWS_PER_CHUNK) {
    const chunk = el('div', 'chunk');
    for (const { cells } of rows.slice(start, start + ROWS_PER_CHUNK)) {
      const row = el('div', 'row');
      const baseLine = files[0].lines[cells[0].line];
      row.append(...cells.map((c, i) => renderCell(c, files[i], baseLine, ignoreWhitespace)));
      chunk.append(row);
    }
    table.append(chunk);
  }
  view.append(table);
  if (onlyDiff && !rows.length) view.append(el('p', 'hint', 'No differences.'));
  view.scrollTo(scrollLeft, scrollTop);
}

// Builds a standalone page showing the comparison as it is on screen now.
function buildExport(date) {
  const content = view.cloneNode(true);
  content.querySelectorAll('button').forEach((node) => node.remove());
  content.querySelectorAll('.head .cell').forEach((cell, i) => {
    const name = el('span', 'name', files[i].name);
    name.title = files[i].name;
    cell.querySelector('.name').replaceWith(name);
  });

  const notes = [`Baseline: ${files[0].name}`, `Exported ${date.toLocaleString()}`];
  if ($('only-diff').checked) notes.push('Only differences shown');
  if ($('ignore-ws').checked) notes.push('Whitespace ignored');
  const header = el('header');
  header.append(el('h1', '', 'MultiDiff'), el('span', 'tag', notes.join(' · ')));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MultiDiff export</title>
${$('styles').outerHTML}
</head>
<body>
${header.outerHTML}
${content.outerHTML}
</body>
</html>
`;
}

function exportFile() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const day = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  const time = pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([buildExport(now)], { type: 'text/html' }));
  link.download = `multidiff-${day}-${time}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

$('export').addEventListener('click', exportFile);
$('add').addEventListener('click', () => $('picker').click());
$('picker').addEventListener('change', (event) => {
  addFiles([...event.target.files]);
  event.target.value = '';
});

// Opens the dialog to edit a file, or to paste a new one if no file is given.
function openDialog(file = null) {
  const text = $('paste-text');
  editing = file;
  $('paste-title').textContent = file ? 'Edit file' : 'Paste text';
  $('paste-save').textContent = file ? 'Save' : 'Add';
  $('paste-name').value = file ? file.name : `Pasted ${pasteCount + 1}`;
  text.value = file ? file.lines.join('\n') : '';
  // splitLines drops one final line break, so keep a blank last line.
  if (file?.lines.at(-1) === '') text.value += '\n';
  dialog.showModal();
  // Select everything so pasting replaces the old text.
  text.focus();
  text.select();
  text.scrollTop = 0;
}

$('paste').addEventListener('click', () => openDialog());
$('paste-cancel').addEventListener('click', () => dialog.close());
// Runs on save only. The form then closes the dialog by itself.
$('paste-form').addEventListener('submit', () => {
  if (editing) {
    editing.name = $('paste-name').value.trim() || editing.name;
    editing.lines = splitLines($('paste-text').value);
    $('message').textContent = '';
    render();
    return;
  }
  pasteCount++;
  const name = $('paste-name').value.trim() || `Pasted ${pasteCount}`;
  addToView([{ name, lines: splitLines($('paste-text').value), pasted: true }]);
});

$('clear').addEventListener('click', () => {
  files = [];
  $('message').textContent = '';
  render();
});
$('only-diff').addEventListener('change', render);
$('ignore-ws').addEventListener('change', render);

const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
document.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('dragging');
});
document.addEventListener('drop', (event) => {
  document.body.classList.remove('dragging');
  if (!hasFiles(event)) return;
  event.preventDefault();
  addFiles([...event.dataTransfer.files]);
});

render();
