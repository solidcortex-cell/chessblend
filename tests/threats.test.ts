import { describe, expect, it } from 'vitest';
import { replayUcis } from '../src/lib/chess';
import { buildThreatReport } from '../src/lib/threats';

describe('move threats report', () => {
  it('finds the new mate threat created by Qh5 in the Scholar setup', () => {
    // 1.e4 e5 2.Bc4 Nc6, before 3.Qh5.
    const before = replayUcis(['e2e4', 'e7e5', 'f1c4', 'b8c6']).finalFen;
    const report = buildThreatReport(before, 'd1h5');
    expect(report).not.toBeNull();
    expect(report!.mover).toBe('w');
    expect(report!.sideToMove).toBe('b');
    expect(report!.threats.some((t) => t.from === 'h5' && t.to === 'f7' && t.kind === 'mate')).toBe(true);
    const mate = report!.threats.find((t) => t.to === 'f7' && t.kind === 'mate')!;
    expect(mate.san).toContain('Qxf7#');
    expect(mate.label).toMatch(/checkmate on f7/);
    // Before Qh5 the bishop's capture on f7 lost material, so it was not a real
    // threat. Qh5 defends f7, so Bxf7+ becomes a second winning threat with check.
    const bishopThreat = report!.threats.find((t) => t.from === 'c4' && t.to === 'f7');
    expect(bishopThreat?.kind).toBe('check');
    expect(report!.threats.some((t) => t.kind === 'capture')).toBe(false);
    expect(report!.ongoingCount).toBe(0);
    expect(report!.dynamics.join(' ')).toMatch(/Material is level/);
    expect(report!.dynamics.join(' ')).toMatch(/Kings:/);
  });

  it('shows no new capture threat after a quiet first move and reports even material', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const report = buildThreatReport(start, 'e2e4');
    expect(report).not.toBeNull();
    expect(report!.threats).toEqual([]);
    expect(report!.givenCheck).toBe(false);
    expect(report!.dynamics[0]).toMatch(/No new capture or mate threat/);
    expect(report!.dynamics[1]).toMatch(/Material is level/);
    expect(report!.summary).toMatch(/Mobility: White/);
  });

  it('reports checkmate and gives no further threats when the game ends', () => {
    // Fool's mate: 1.f3 e5 2.g4 Qh4#.
    const before = replayUcis(['f2f3', 'e7e5', 'g2g4']).finalFen;
    const report = buildThreatReport(before, 'd8h4');
    expect(report).not.toBeNull();
    expect(report!.checkmate).toBe(true);
    expect(report!.givenCheck).toBe(true);
    expect(report!.threats).toEqual([]);
    expect(report!.dynamics[0]).toMatch(/Checkmate/);
  });

  it('rejects illegal moves safely', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(buildThreatReport(start, 'e2e5')).toBeNull();
  });
});
