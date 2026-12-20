function isValidServiceRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return false;
  }

  const hasValidDate = typeof record.date === 'string' && record.date.trim().length > 0;
  const hasValidWorkType = typeof record.workType === 'string' && record.workType.trim().length > 0;
  const hasValidMileage =
    typeof record.mileage === 'number' &&
    Number.isFinite(record.mileage) &&
    record.mileage >= 0;
  const hasValidCost =
    typeof record.cost === 'number' &&
    Number.isFinite(record.cost) &&
    record.cost >= 0;

  return hasValidDate && hasValidWorkType && hasValidMileage && hasValidCost;
}

function sortByMileageDesc(records) {
  return [...records].sort((firstRecord, secondRecord) => secondRecord.mileage - firstRecord.mileage);
}

module.exports = { isValidServiceRecord, sortByMileageDesc };