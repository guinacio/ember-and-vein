/** Strike v2 phase C: the split gate on a break, and what is said (docs/16 Decisions 1, docs/17 §4.6–4.7). */
import { describe, expect, it } from 'vitest';
import {
  breakOutcome, CRACK_OPENING, CRACK_SEEN, crackSeenRemark, NEARLY_THROUGH_REMARK, OPENING_REMARK, partRemark,
  WOULD_BREAK_REMARK, type BreakFacts,
} from '../src/game/breaking';

const facts = (over: Partial<BreakFacts> = {}): BreakFacts => ({
  cause: undefined, realDamage: false, crackBefore: 0, crackAfter: 0, cold: false, falls: 'tip', keepable: true, ...over,
});

describe('the split gate', () => {
  it('parts a web driven through, whatever the Real damage setting', () => {
    for (const realDamage of [false, true]) {
      const out = breakOutcome(facts({ cause: 'through', realDamage }));
      expect(out.parts).toBe(true);
      expect(out.remark?.text).toBe('The tip parts and falls: you drove it through.');
      expect(out.remark?.key).toBeUndefined();
    }
  });

  it('parts a fracture only with Real damage on', () => {
    const on = breakOutcome(facts({ cause: 'fracture', realDamage: true, crackBefore: 0.9, crackAfter: 1, cold: true }));
    expect(on.parts).toBe(true);
    expect(on.remark?.text).toBe('It snaps, worked too cold. The tip falls.');

    const off = breakOutcome(facts({ cause: 'fracture', realDamage: false, crackBefore: 0.9, crackAfter: 1 }));
    expect(off.parts).toBe(false);
    expect(off.remark).toEqual({ text: WOULD_BREAK_REMARK, key: 'wouldBreak', everyS: 20 });
  });

  it('names the end that falls, and blames the cold only for a cold blow', () => {
    expect(partRemark('through', 'tang end', true)).toBe('The tang end parts and falls: you drove it through.');
    expect(partRemark('fracture', 'tang end', false)).toBe('It snaps. The tang end falls.');
  });

  it('refuses a part that would leave too little in the tongs, and says so', () => {
    for (const [cause, realDamage] of [['through', false], ['fracture', true]] as const) {
      const out = breakOutcome(facts({ cause, realDamage, keepable: false }));
      expect(out.parts).toBe(false);
      expect(out.remark).toEqual({ text: NEARLY_THROUGH_REMARK, key: 'nearlyThrough', everyS: 10 });
    }
    // Real damage off holds a fracture back before the length matters.
    expect(breakOutcome(facts({ cause: 'fracture', keepable: false })).remark?.text).toBe(WOULD_BREAK_REMARK);
  });
});

describe('the crack, said as it grows', () => {
  it('says hairline cracks once the crack crosses the seen line, blaming the cold only for a cold blow', () => {
    const cold = breakOutcome(facts({ crackBefore: 0.25, crackAfter: CRACK_SEEN, cold: true }));
    expect(cold).toEqual({ parts: false, remark: { text: crackSeenRemark(true), key: 'crackSeen', everyS: 20 } });
    expect(cold.remark!.text).toContain('too cold');
    expect(breakOutcome(facts({ crackBefore: 0.2, crackAfter: 0.35 })).remark!.text).toBe('Hairline cracks along the edge.');
  });

  it('says the crack is opening once it crosses the opening line, over the seen line in the same blow', () => {
    expect(breakOutcome(facts({ crackBefore: 0.6, crackAfter: CRACK_OPENING })).remark)
      .toEqual({ text: OPENING_REMARK, key: 'crackOpening', everyS: 20 });
    expect(breakOutcome(facts({ crackBefore: 0.1, crackAfter: 0.8 })).remark!.text).toBe(OPENING_REMARK);
  });

  it('says nothing for a crack that crosses no line, or that was already past it', () => {
    for (const [before, after] of [[0, 0.1], [0.31, 0.5], [0.71, 0.95], [0.5, 0.5]]) {
      expect(breakOutcome(facts({ crackBefore: before, crackAfter: after }))).toEqual({ parts: false, remark: null });
    }
  });
});
