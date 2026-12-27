import { perfMark } from '../perfMarks';

describe('player perf marks', () => {
  it('logs dev marks with the KisslyPerf prefix', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      perfMark('player-first-frame', { ms: 12 });
      expect(warn).toHaveBeenCalledWith('[KisslyPerf] player-first-frame {"ms":12}');
    } finally {
      warn.mockRestore();
    }
  });
});
