const fs = require('node:fs');
const path = require('node:path');
const ServiceRecord = require('../models/serviceRecord');

const dataDirectory = path.join(__dirname, '..', 'data');
const storagePath = path.join(dataDirectory, 'service-records.json');

function initializeServiceRecordStorage() {
  fs.mkdirSync(dataDirectory, { recursive: true });

  if (!fs.existsSync(storagePath)) {
    fs.writeFileSync(storagePath, '[]\n', 'utf8');
  }
}

function getServiceRecords() {
  const records = JSON.parse(fs.readFileSync(storagePath, 'utf8'));

  if (!Array.isArray(records)) {
    throw new Error('Service record storage must contain a JSON array.');
  }

  return records.map((record) => new ServiceRecord(record));
}

function addServiceRecord(record) {
  const serviceRecord = new ServiceRecord(record);
  const records = getServiceRecords();

  records.push(serviceRecord);
  fs.writeFileSync(storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');

  return serviceRecord;
}

function updateServiceRecord(id, record) {
  const records = getServiceRecords();
  const recordIndex = records.findIndex((existingRecord) => existingRecord.id === id);

  if (recordIndex === -1) {
    return null;
  }

  const serviceRecord = new ServiceRecord({
    id,
    date: record.date,
    mileage: record.mileage,
    workType: record.workType,
    cost: record.cost
  });

  records[recordIndex] = serviceRecord;
  fs.writeFileSync(storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');

  return serviceRecord;
}

function deleteServiceRecord(id) {
  const records = getServiceRecords();
  const recordIndex = records.findIndex((record) => record.id === id);

  if (recordIndex === -1) {
    return false;
  }

  records.splice(recordIndex, 1);
  fs.writeFileSync(storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');

  return true;
}

initializeServiceRecordStorage();

module.exports = {
  addServiceRecord,
  deleteServiceRecord,
  getServiceRecords,
  initializeServiceRecordStorage,
  storagePath,
  updateServiceRecord
};
