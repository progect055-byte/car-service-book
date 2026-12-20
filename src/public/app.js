const faultInput = document.getElementById('fault-description');
const diagnoseBtn = document.getElementById('diagnose-btn');
const aiLoading = document.getElementById('ai-loading');
const aiFeedback = document.getElementById('ai-feedback');
const aiResultBox = document.getElementById('ai-result');
const aiComponentEl = document.getElementById('ai-component');
const aiUrgencyEl = document.getElementById('ai-urgency');
const aiAdviceEl = document.getElementById('ai-advice');

const recordForm = document.getElementById('record-form');
const dateInput = document.getElementById('date');
const mileageInput = document.getElementById('mileage');
const costInput = document.getElementById('cost');
const urgencySelect = document.getElementById('urgency');
const workTypeInput = document.getElementById('workType');
const notesInput = document.getElementById('notes');
const clearBtn = document.getElementById('clear-btn');
const formFeedback = document.getElementById('form-feedback');
const recordsBody = document.getElementById('records-body');

function showFeedback(el, message, type) {
  el.textContent = message;
  el.className = `feedback ${type}`;
}

function hideFeedback(el) {
  el.textContent = '';
  el.className = 'feedback hidden';
}

function setAiLoading(isLoading) {
  diagnoseBtn.disabled = isLoading;
  aiLoading.classList.toggle('hidden', !isLoading);
}

function setDefaultDate() {
  if (!dateInput.value) {
    dateInput.value = new Date().toISOString().slice(0, 10);
  }
}

diagnoseBtn.addEventListener('click', async () => {
  const description = faultInput.value.trim();
  hideFeedback(aiFeedback);

  if (!description) {
    showFeedback(aiFeedback, 'Спочатку введіть опис несправності.', 'error');
    return;
  }

  setAiLoading(true);

  try {
    const response = await fetch('/api/ai/diagnose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      showFeedback(
        aiFeedback,
        data.error || 'AI-функція тимчасово недоступна, спробуйте пізніше.',
        'error'
      );
      return;
    }

    aiComponentEl.textContent = data.component || '';
    aiUrgencyEl.textContent = data.urgency || '';
    aiAdviceEl.textContent = data.advice || '';
    aiResultBox.classList.remove('hidden');

    if (data.component) {
      workTypeInput.value = data.component;
    }
    if (['low', 'medium', 'high'].includes(data.urgency)) {
      urgencySelect.value = data.urgency;
    }
    if (data.advice) {
      notesInput.value = data.advice;
    }

    showFeedback(
      aiFeedback,
      'Результат підставлено у форму. Перевірте або відредагуйте поля перед збереженням.',
      'success'
    );
  } catch (_error) {
    showFeedback(
      aiFeedback,
      'Не вдалося з’єднатися із сервером. Спробуйте пізніше.',
      'error'
    );
  } finally {
    setAiLoading(false);
  }
});

recordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideFeedback(formFeedback);

  const workTypeBase = workTypeInput.value.trim();
  const notesText = notesInput.value.trim();
  const urgencyValue = urgencySelect.value;

  const combinedWorkType =
    notesText && urgencyValue
      ? `${workTypeBase} (${urgencyValue}) — ${notesText}`
      : notesText
        ? `${workTypeBase} — ${notesText}`
        : urgencyValue
          ? `${workTypeBase} (${urgencyValue})`
          : workTypeBase;

  const payload = {
    date: dateInput.value,
    mileage: Number(mileageInput.value),
    workType: combinedWorkType,
    cost: Number(costInput.value)
  };

  try {
    const response = await fetch('/api/service-records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      showFeedback(formFeedback, data.error || 'Не вдалося зберегти запис.', 'error');
      return;
    }

    showFeedback(formFeedback, 'Запис збережено.', 'success');
    recordForm.reset();
    setDefaultDate();
    await loadRecords();
  } catch (_error) {
    showFeedback(formFeedback, 'Помилка мережі під час збереження.', 'error');
  }
});

clearBtn.addEventListener('click', () => {
  recordForm.reset();
  aiResultBox.classList.add('hidden');
  hideFeedback(formFeedback);
  hideFeedback(aiFeedback);
  setDefaultDate();
});

function renderRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    recordsBody.innerHTML = '<tr><td colspan="5">Записів поки немає.</td></tr>';
    return;
  }

  recordsBody.innerHTML = records
    .map(
      (record) => `
        <tr>
          <td>${escapeHtml(record.date ?? '')}</td>
          <td>${escapeHtml(String(record.mileage ?? ''))}</td>
          <td>${escapeHtml(record.workType ?? '')}</td>
          <td>${escapeHtml(String(record.cost ?? ''))}</td>
          <td>
            <button type="button" class="danger" data-delete-id="${escapeHtml(String(record.id))}">
              Видалити
            </button>
          </td>
        </tr>
      `
    )
    .join('');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function loadRecords() {
  try {
    const response = await fetch('/api/service-records');
    if (!response.ok) {
      recordsBody.innerHTML = '<tr><td colspan="5">Не вдалося завантажити записи.</td></tr>';
      return;
    }
    const records = await response.json();
    renderRecords(records);
  } catch (_error) {
    recordsBody.innerHTML = '<tr><td colspan="5">Помилка завантаження записів.</td></tr>';
  }
}

recordsBody.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-delete-id]');
  if (!button) return;

  const id = button.getAttribute('data-delete-id');
  const response = await fetch(`/api/service-records/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });

  if (response.ok) {
    await loadRecords();
  }
});

setDefaultDate();
loadRecords();