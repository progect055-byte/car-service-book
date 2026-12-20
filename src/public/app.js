const form = document.querySelector('#service-record-form');
const errorMessage = document.querySelector('#error-message');
const recordList = document.querySelector('#service-record-list');
const numberFormatter = new Intl.NumberFormat('uk-UA');
const currencyFormatter = new Intl.NumberFormat('uk-UA', {
  style: 'currency',
  currency: 'UAH'
});

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();

  if (!response.ok) {
    throw new Error(body.error || 'Не вдалося виконати запит.');
  }

  return body;
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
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

    const heading = document.createElement('h3');
    heading.textContent = record.workType;

    const details = document.createElement('p');
    details.textContent = `${record.date} · ${numberFormatter.format(record.mileage)} км · ${currencyFormatter.format(record.cost)}`;

    item.append(heading, details);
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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.hidden = true;

  const formData = new FormData(form);
  const record = {
    date: formData.get('date'),
    mileage: Number(formData.get('mileage')),
    workType: formData.get('workType'),
    cost: Number(formData.get('cost'))
  };

  try {
    await requestJson('/api/service-records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });

    form.reset();
    await loadRecords();
  } catch (error) {
    showError(error.message);
  }
});

loadRecords();
