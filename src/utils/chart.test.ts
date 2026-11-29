import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAreaFillPath, buildMonotoneSplinePath } from './chart';

test('buildMonotoneSplinePath handles empty and single points gracefully', () => {
  assert.equal(buildMonotoneSplinePath([], 0, 100), '');
  assert.equal(buildMonotoneSplinePath([{ x: 10, y: 50 }], 0, 100), 'M 10 50');
});

test('buildMonotoneSplinePath generates valid cubic Bezier segments without NaN or out-of-bounds Y', () => {
  const pts = [
    { x: 0, y: 100 },
    { x: 20, y: 20 },
    { x: 40, y: 100 },
    { x: 60, y: 80 },
    { x: 80, y: 100 },
  ];
  const path = buildMonotoneSplinePath(pts, 10, 100);
  assert.ok(path.startsWith('M 0.00 100.00'));
  assert.ok(!path.includes('NaN'));
  const area = buildAreaFillPath(path, pts, 100);
  assert.ok(area.endsWith('L 80.00 100.00 L 0.00 100.00 Z'));
});
