import { describe, expect, it } from 'vitest';
import { dotFor, spreadOf, summarizeBrands, tagFor, togetherThreshold } from '../../src/lib/domain/agreement';
import { makeRecord } from './helpers';

describe('tagFor', () => {
  it('uses two thirds of the measured surfaces, rounded up', () => {
    expect(togetherThreshold(6)).toBe(4);
    expect(togetherThreshold(5)).toBe(4);
    expect(togetherThreshold(4)).toBe(3);
    expect(togetherThreshold(3)).toBe(2);
  });

  it('groups by how many surfaces named the name', () => {
    expect(tagFor(6, 6)).toBe('together');
    expect(tagFor(4, 6)).toBe('together');
    expect(tagFor(3, 6)).toBe('split');
    expect(tagFor(2, 6)).toBe('split');
    expect(tagFor(1, 6)).toBe('solo');
    expect(tagFor(4, 5)).toBe('together');
    expect(tagFor(3, 5)).toBe('split');
  });

  it('does not compare when fewer than three surfaces were measured', () => {
    expect(tagFor(1, 2)).toBe('thin');
    expect(tagFor(2, 2)).toBe('thin');
  });
});

describe('dotFor', () => {
  it('reads mentions against trials', () => {
    expect(dotFor({ trials: 4, mentions: 2 })).toBe('full');
    expect(dotFor({ trials: 4, mentions: 1 })).toBe('half');
    expect(dotFor({ trials: 4, mentions: 0 })).toBe('none');
    expect(dotFor({ trials: 0, mentions: 0 })).toBe('unmeasured');
    expect(dotFor(undefined)).toBe('unmeasured');
  });
});

describe('summarizeBrands', () => {
  it('counts surfaces and keeps the counts unchanged', () => {
    const rows = summarizeBrands(makeRecord([6, 1, 3]));
    expect(rows.map((r) => [r.id, r.saidBy, r.tag])).toEqual([
      ['e0', 6, 'together'],
      ['e2', 3, 'split'],
      ['e1', 1, 'solo'],
    ]);
    expect(rows[0]!.totalTrials).toBe(24);
    expect(rows[0]!.totalMentions).toBe(18);
    expect(rows[2]!.onlyModelId).toBe('a');
  });

  it('leaves out surfaces that were not measured and names nobody said', () => {
    const rows = summarizeBrands(makeRecord([5, 0], { panel: 5 }));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.panel).toBe(5);
    expect(rows[0]!.cells).toHaveLength(5);
  });

  it('ignores surfaces retired inside the four-week window', () => {
    const record = makeRecord([2, 1]);
    record.cells.push(
      { entityId: 'e0', modelId: 'old', trials: 1, mentions: 1, meanRank: 2, cited: null },
      { entityId: 'e1', modelId: 'old', trials: 1, mentions: 1, meanRank: 3, cited: null },
    );
    const rows = summarizeBrands(record);
    expect(rows[0]!.panel).toBe(6);
    expect(rows[0]!.saidBy).toBe(2);
    expect(rows[1]!.tag).toBe('solo');
    expect(rows[0]!.totalTrials).toBe(24);
  });

  it('summarizes the spread', () => {
    expect(spreadOf(summarizeBrands(makeRecord([6, 5, 2, 1, 1])))).toEqual({ brands: 5, together: 2, split: 1, solo: 2 });
  });
});
