import { describe, expect, it } from 'vitest';

import { parseJoinInput } from './join-input';

describe('parseJoinInput', () => {
  it.each([
    ['k3mq-x7dp-2wzn-hb4a', 'k3mq-x7dp-2wzn-hb4a'],
    ['K3MQ-X7DP-2WZN-HB4A', 'k3mq-x7dp-2wzn-hb4a'],
    ['  k3mq x7dp 2wzn hb4a  ', 'k3mq-x7dp-2wzn-hb4a'],
    ['k3mqx7dp2wznhb4a', 'k3mq-x7dp-2wzn-hb4a'],
    ['k3-mqx7-dp2w-znhb-4a', 'k3mq-x7dp-2wzn-hb4a'],
  ])('reads the code from %j', (input, code) => {
    expect(parseJoinInput(input)).toBe(code);
  });

  it.each([
    ['http://localhost:3000/join/k3mq-x7dp-2wzn-hb4a'],
    ['https://app.example.com/join/K3MQ-X7DP-2WZN-HB4A?utm=1'],
    ['https://app.example.com/join/k3mq-x7dp-2wzn-hb4a#top'],
    ['/join/k3mq-x7dp-2wzn-hb4a'],
    ['  https://app.example.com/join/k3mq%2Dx7dp-2wzn-hb4a  '],
  ])('reads the code from the link %j', (input) => {
    expect(parseJoinInput(input)).toBe('k3mq-x7dp-2wzn-hb4a');
  });

  it.each([
    [''],
    ['   '],
    ['hello'],
    ['k3mq-x7dp-2wzn'],
    ['k3mq-x7dp-2wzn-hb4a-zzzz'],
    ['k3mq-x7dp-2wzn-hb41'], // 1 is not in the alphabet
    ['k3mq-x7dp-2wzn-hb4!'],
    ['https://app.example.com/join/'],
    ['https://app.example.com/join/%E0%A4%A'],
    ['x'.repeat(3000)],
  ])('refuses %j', (input) => {
    expect(parseJoinInput(input)).toBeNull();
  });
});
