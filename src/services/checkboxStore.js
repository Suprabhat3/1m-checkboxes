import { config } from '../config/env.js';
import { publisher, redis } from './redis.js';

export const CHECKBOX_BITMAP_KEY = 'checkboxes:bitmap:v1';
export const CHECKBOX_EVENTS_CHANNEL = 'checkboxes:events:v1';

export function normalizeCheckboxId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 0 || id >= config.checkboxes.total) {
    const error = new Error(`Checkbox id must be between 0 and ${config.checkboxes.total - 1}.`);
    error.status = 400;
    throw error;
  }
  return id;
}

export function normalizeBit(rawChecked) {
  if (rawChecked === true || rawChecked === 1 || rawChecked === '1') return 1;
  if (rawChecked === false || rawChecked === 0 || rawChecked === '0') return 0;

  const error = new Error('checked must be a boolean or 0/1.');
  error.status = 400;
  throw error;
}

function bitFromBuffer(buffer, checkboxId) {
  const byteIndex = Math.floor(checkboxId / 8);
  const bitIndex = 7 - (checkboxId % 8);
  const byte = buffer[byteIndex] || 0;
  return (byte >> bitIndex) & 1;
}

export async function getCheckboxChunk({ offset = 0, limit = config.checkboxes.chunkSize }) {
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeLimit = Math.min(Math.max(1, Number(limit) || config.checkboxes.chunkSize), 5000);
  const endExclusive = Math.min(safeOffset + safeLimit, config.checkboxes.total);

  if (safeOffset >= config.checkboxes.total) {
    return { offset: safeOffset, limit: 0, total: config.checkboxes.total, states: [] };
  }

  const startByte = Math.floor(safeOffset / 8);
  const endByte = Math.floor((endExclusive - 1) / 8);
  const raw = await redis.getBuffer(CHECKBOX_BITMAP_KEY);
  const buffer = raw || Buffer.alloc(0);

  const states = [];
  for (let id = safeOffset; id < endExclusive; id += 1) {
    states.push(bitFromBuffer(buffer.subarray(startByte, endByte + 1), id - startByte * 8) === 1);
  }

  return {
    offset: safeOffset,
    limit: states.length,
    total: config.checkboxes.total,
    states,
  };
}

export async function setCheckbox({ id, checked, user }) {
  const checkboxId = normalizeCheckboxId(id);
  const bit = normalizeBit(checked);
  const previous = await redis.setbit(CHECKBOX_BITMAP_KEY, checkboxId, bit);

  const event = {
    type: 'checkbox:update',
    id: checkboxId,
    checked: bit === 1,
    previous: previous === 1,
    user: user
      ? { id: user.id, name: user.name, email: user.email }
      : null,
    updatedAt: new Date().toISOString(),
  };

  await publisher.publish(CHECKBOX_EVENTS_CHANNEL, JSON.stringify(event));
  return event;
}
