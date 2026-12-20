const fs = require('node:fs');
const path = require('node:path');

const dataDirectory = path.join(__dirname, '..', 'data');
const storagePath = path.join(dataDirectory, 'service-records.json');

function initializeServiceRecordStorage() {
  fs.mkdirSync(dataDirectory, { recursive: true });

  if (!fs.existsSync(storagePath)) {
    fs.writeFileSync(storagePath, '[]\n', 'utf8');
  }
}

initializeServiceRecordStorage();

module.exports = {
  initializeServiceRecordStorage,
  storagePath
};
