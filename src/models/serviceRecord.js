function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime())
    && parsedDate.toISOString().slice(0, 10) === value;
}

class ServiceRecord {
  constructor({ id, date, mileage, workType, cost } = {}) {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new TypeError('ID запису має бути непорожнім рядком.');
    }

    if (!isValidDate(date)) {
      throw new TypeError('Вкажіть коректну дату у форматі YYYY-MM-DD.');
    }

    if (typeof mileage !== 'number' || !Number.isFinite(mileage) || mileage < 0) {
      throw new TypeError("Пробіг має бути числом і не може бути від'ємним.");
    }

    if (typeof workType !== 'string' || workType.trim() === '') {
      throw new TypeError('Вкажіть вид виконаних робіт.');
    }

    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
      throw new TypeError("Вартість має бути числом і не може бути від'ємною.");
    }

    this.id = id.trim();
    this.date = date;
    this.mileage = mileage;
    this.workType = workType.trim();
    this.cost = cost;
  }
}

module.exports = ServiceRecord;
