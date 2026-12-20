const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidServiceRecord, sortByMileageDesc } = require('../src/validator');

test('isValidServiceRecord_ValidRecord_ReturnsTrue', () => {
  // Arrange
  const record = {
    date: '2026-12-20',
    mileage: 150000,
    workType: 'Заміна масла',
    cost: 2500
  };
  // Act
  const result = isValidServiceRecord(record);
  // Assert
  assert.equal(result, true);
});

test('isValidServiceRecord_ZeroCost_ReturnsTrue', () => {
  // Arrange
  const record = {
    date: '2026-12-20',
    mileage: 150000,
    workType: 'Гарантійний огляд',
    cost: 0
  };
  // Act
  const result = isValidServiceRecord(record);
  // Assert
  assert.equal(result, true);
});

test('isValidServiceRecord_NegativeMileage_ReturnsFalse', () => {
  // Arrange
  const record = {
    date: '2026-12-20',
    mileage: -1,
    workType: 'Заміна фільтра',
    cost: 500
  };
  // Act
  const result = isValidServiceRecord(record);
  // Assert
  assert.equal(result, false);
});

test('isValidServiceRecord_NegativeCost_ReturnsFalse', () => {
  // Arrange
  const record = {
    date: '2026-12-20',
    mileage: 150000,
    workType: 'Діагностика',
    cost: -1
  };
  // Act
  const result = isValidServiceRecord(record);
  // Assert
  assert.equal(result, false);
});

test('sortByMileageDesc_Records_ReturnsLargestMileageFirst', () => {
  // Arrange
  const records = [
    { id: 1, mileage: 120000 },
    { id: 2, mileage: 185000 },
    { id: 3, mileage: 145000 }
  ];
  // Act
  const sorted = sortByMileageDesc(records);
  // Assert
  assert.deepEqual(sorted.map((record) => record.mileage), [185000, 145000, 120000]);
});