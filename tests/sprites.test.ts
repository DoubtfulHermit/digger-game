import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('every idle and interaction uses distinct frames within its shipped WebP sheet', () => {
  const folder = resolve('src/yard/assets');
  const sheets = JSON.parse(readFileSync(resolve(folder, 'motion-frames.json'), 'utf8'));
  for (const [id, sheet] of Object.entries(sheets) as [
    string,
    {
      columns: number;
      rows: number;
      width: number;
      height: number;
      clips: Record<string, { ms: number; frames: number[]; still: number; travel?: number[]; lift?: number[] }>;
    },
  ][]) {
    const file = readFileSync(resolve(folder, id + '-motion.webp'));
    assert.equal(file.toString('ascii', 12, 16), 'VP8X');
    assert.equal(file.readUIntLE(24, 3) + 1, sheet.columns * sheet.width);
    assert.equal(file.readUIntLE(27, 3) + 1, sheet.rows * sheet.height);
    assert.ok(sheet.clips.idle && sheet.clips.greet);
    for (const clip of Object.values(sheet.clips)) {
      assert.ok(clip.ms > 0 && new Set(clip.frames).size >= 6, id);
      assert.ok(Number.isInteger(clip.still) && clip.still >= 0 && clip.still < sheet.columns * sheet.rows, id);
      if (clip.travel) {
        assert.equal(clip.travel.length, clip.frames.length, id);
        assert.equal(clip.travel[0], 0, id);
        assert.ok(clip.travel.every((x, i, path) => Number.isFinite(x) && x >= (path[i - 1] ?? 0)), id);
      }
      if (clip.lift) {
        assert.equal(clip.lift.length, clip.frames.length, id);
        assert.equal(clip.lift[0], 0, id);
        assert.equal(clip.lift[clip.lift.length - 1], 0, id);
        assert.ok(clip.lift.some((h) => h > 0) && clip.lift.every((h) => Number.isFinite(h) && h >= 0), id);
      }
      assert.ok(
        clip.frames.every((i) => Number.isInteger(i) && i >= 0 && i < sheet.columns * sheet.rows),
        id,
      );
    }
  }
  assert.equal(
    sheets.humpback.anchors.length,
    Math.max(...Object.values(sheets.humpback.clips).flatMap((c: { frames: number[] }) => c.frames)) + 1,
  );
  assert.ok(
    sheets.humpback.anchors.every((point: number[]) =>
      point.length === 4 && point.every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
    ),
  );
});
