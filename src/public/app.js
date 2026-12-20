const form = document.querySelector('#service-record-form');
const formTitle = document.querySelector('#form-title');
const errorMessage = document.querySelector('#error-message');
const recordList = document.querySelector('#service-record-list');
const submitButton = document.querySelector('#submit-button');
const cancelEditButton = document.querySelector('#cancel-edit-button');
const numberFormatter = new Intl.NumberFormat('uk-UA');
const currencyFormatter = new Intl.NumberFormat('uk-UA', {
  style: 'currency',
  currency: 'UAH'
});
let editingRecordId = null;

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const body = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    throw new Error(body.error || 'Не вдалося виконати запит.');
  }

  return body;
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function resetForm() {
  form.reset();
  editingRecordId = null;
  formTitle.textContent = 'Новий запис';
  submitButton.textContent = 'Зберегти запис';
  cancelEditButton.hidden = true;
  errorMessage.hidden = true;
}

function startEditing(record) {
  editingRecordId = record.id;
  form.elements.namedItem('date').value = record.date;
  form.elements.namedItem('mileage').value = record.mileage;
  form.elements.namedItem('workType').value = record.workType;
  form.elements.namedItem('cost').value = record.cost;
  formTitle.textContent = 'Редагувати запис';
  submitButton.textContent = 'Зберегти зміни';
  cancelEditButton.hidden = false;
  errorMessage.hidden = true;
  form.elements.namedItem('date').focus();
}

function renderRecords(records) {
  recordList.replaceChildren();

  if (records.length === 0) {
    const emptyState = document.createElement('li');
    emptyState.className = 'empty-state';
    emptyState.textContent = 'Записів поки немає. Додайте перший вище.';
    recordList.append(emptyState);
    return;
  }

  records.forEach((record) => {
    const item = document.createElement('li');
    item.className = 'record-card';

    const details = document.createElement('dl');
    details.className = 'record-details';

    const fields = [
      ['Вид робіт', record.workType],
      ['Дата', record.date],
      ['Пробіг', `${numberFormatter.format(record.mileage)} км`],
      ['Вартість', currencyFormatter.format(record.cost)]
    ];

    fields.forEach(([label, value]) => {
      const field = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = label;

      const description = document.createElement('dd');
      description.textContent = value;

      field.append(term, description);
      details.append(field);
    });

    const editButton = document.createElement('button');
    editButton.className = 'edit-button';
    editButton.type = 'button';
    editButton.textContent = 'Редагувати';
    editButton.addEventListener('click', () => startEditing(record));

    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Видалити';
    deleteButton.addEventListener('click', () => deleteRecord(record));

    const actions = document.createElement('div');
    actions.className = 'record-actions';
    actions.append(editButton, deleteButton);

    item.append(details, actions);
    recordList.append(item);
  });
}

async function loadRecords() {
  try {
    const records = await requestJson('/api/service-records');
    renderRecords(records);
  } catch (error) {
    showError(error.message);
  }
}

async function deleteRecord(record) {
  if (!window.confirm(`Видалити запис «${record.workType}»?`)) {
    return;
  }

  try {
    await requestJson(`/api/service-records/${encodeURIComponent(record.id)}`, {
      method: 'DELETE'
    });

    if (editingRecordId === record.id) {
      resetForm();
    }

    await loadRecords();
  } catch (error) {
    showError(error.message);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.hidden = true;

  const recordId = editingRecordId;
  const formData = new FormData(form);
  const record = {
    date: formData.get('date'),
    mileage: Number(formData.get('mileage')),
    workType: formData.get('workType'),
    cost: Number(formData.get('cost'))
  };

  try {
    await requestJson(
      recordId
        ? `/api/service-records/${encodeURIComponent(recordId)}`
        : '/api/service-records',
      {
        method: recordId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      }
    );

    resetForm();
    await loadRecords();
  } catch (error) {
    showError(error.message);
  }
});

cancelEditButton.addEventListener('click', resetForm);

loadRecords();
