const state = {
  user: null,
  canWrite: false,
  socket: null,
  total: 1_000_000,
  chunkSize: 1000,
  offset: 0,
  visible: new Map(),
};

const els = {
  authName: document.querySelector('#authName'),
  authDetail: document.querySelector('#authDetail'),
  avatar: document.querySelector('#avatar'),
  loginLink: document.querySelector('#loginLink'),
  logoutButton: document.querySelector('#logoutButton'),
  connectionState: document.querySelector('#connectionState'),
  presenceCount: document.querySelector('#presenceCount'),
  visibleRange: document.querySelector('#visibleRange'),
  prevPage: document.querySelector('#prevPage'),
  nextPage: document.querySelector('#nextPage'),
  jumpInput: document.querySelector('#jumpInput'),
  jumpButton: document.querySelector('#jumpButton'),
  grid: document.querySelector('#grid'),
  toast: document.querySelector('#toast'),
};

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => els.toast.classList.add('hidden'), 3500);
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function renderAuth() {
  if (!state.user) {
    els.authName.textContent = 'Anonymous viewer';
    els.authDetail.textContent = 'Login to toggle checkboxes.';
    els.avatar.classList.add('hidden');
    els.loginLink.classList.remove('hidden');
    els.logoutButton.classList.add('hidden');
    return;
  }

  els.authName.textContent = state.user.name || state.user.email;
  els.authDetail.textContent = state.user.email;
  if (state.user.picture) {
    els.avatar.src = state.user.picture;
    els.avatar.classList.remove('hidden');
  }
  els.loginLink.classList.add('hidden');
  els.logoutButton.classList.remove('hidden');
}

function updateRangeText() {
  const end = Math.min(state.offset + state.chunkSize - 1, state.total - 1);
  els.visibleRange.textContent = `${state.offset.toLocaleString()}-${end.toLocaleString()}`;
  els.jumpInput.value = state.offset;
}

function renderGrid(states) {
  state.visible.clear();
  els.grid.innerHTML = '';

  const fragment = document.createDocumentFragment();
  states.forEach((checked, index) => {
    const id = state.offset + index;
    const label = document.createElement('label');
    label.className = 'check-cell';
    label.title = `Checkbox ${id}`;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = !state.canWrite;
    input.dataset.id = String(id);

    const text = document.createElement('span');
    text.textContent = id;

    label.append(input, text);
    fragment.append(label);
    state.visible.set(id, input);
  });

  els.grid.append(fragment);
  updateRangeText();
}

async function loadChunk(offset) {
  const safeOffset = Math.max(0, Math.min(Number(offset) || 0, state.total - 1));
  const pageOffset = Math.floor(safeOffset / state.chunkSize) * state.chunkSize;
  const data = await fetchJson(`/api/checkboxes?offset=${pageOffset}&limit=${state.chunkSize}`);
  state.offset = data.offset;
  state.total = data.total;
  renderGrid(data.states);
}

function connectSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
  state.socket = socket;

  socket.addEventListener('open', () => {
    els.connectionState.textContent = 'Connected';
  });

  socket.addEventListener('close', () => {
    els.connectionState.textContent = 'Reconnecting';
    window.setTimeout(connectSocket, 1000);
  });

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);

    if (message.type === 'socket:ready') {
      state.user = message.user;
      state.canWrite = message.canWrite;
      els.presenceCount.textContent = message.connectedUsers || 1;
      renderAuth();
      for (const input of state.visible.values()) input.disabled = !state.canWrite;
      return;
    }

    if (message.type === 'presence:count') {
      els.presenceCount.textContent = message.connectedUsers;
      return;
    }

    if (message.type === 'checkbox:update') {
      const input = state.visible.get(message.id);
      if (input) input.checked = message.checked;
      return;
    }

    if (message.type === 'error' || message.type === 'rate-limit') {
      showToast(message.error);
    }
  });
}

els.grid.addEventListener('change', (event) => {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;

  if (!state.canWrite) {
    input.checked = !input.checked;
    showToast('Please login before changing checkboxes.');
    return;
  }

  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) {
    input.checked = !input.checked;
    showToast('Socket is not connected yet.');
    return;
  }

  state.socket.send(
    JSON.stringify({
      type: 'checkbox:toggle',
      id: Number(input.dataset.id),
      checked: input.checked,
    }),
  );
});

els.prevPage.addEventListener('click', () => loadChunk(state.offset - state.chunkSize).catch((error) => showToast(error.message)));
els.nextPage.addEventListener('click', () => loadChunk(state.offset + state.chunkSize).catch((error) => showToast(error.message)));
els.jumpButton.addEventListener('click', () => loadChunk(els.jumpInput.value).catch((error) => showToast(error.message)));
els.logoutButton.addEventListener('click', async () => {
  await fetchJson('/auth/logout', { method: 'POST' });
  window.location.reload();
});

async function boot() {
  const [me, appConfig] = await Promise.all([fetchJson('/api/me'), fetchJson('/api/config')]);
  state.user = me.user;
  state.total = appConfig.checkboxTotal;
  state.chunkSize = appConfig.chunkSize;
  renderAuth();
  await loadChunk(0);
  connectSocket();
}

boot().catch((error) => showToast(error.message));
