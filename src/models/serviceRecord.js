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
      throw new TypeError('Service record id must be a non-empty string.');
    }

    if (!isValidDate(date)) {
      throw new TypeError('Service record date must be a valid YYYY-MM-DD date.');
    }

    if (typeof mileage !== 'number' || !Number.isFinite(mileage) || mileage < 0) {
      throw new TypeError('Service record mileage must be a non-negative number.');
    }

    if (typeof workType !== 'string' || workType.trim() === '') {
      throw new TypeError('Service record workType must be a non-empty string.');
    }

    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
      throw new TypeError('Service record cost must be a non-negative number.');
    }

    this.id = id.trim();
    this.date = date;
    this.mileage = mileage;
    this.workType = workType.trim();
    this.cost = cost;
  }
}

module.exports = ServiceRecord;
