import { describe, expect, it } from 'vitest';

import { APP_NAME, USER_ROLES } from './index';

describe('shared constants', () => {
  it('exposes the product name', () => {
    expect(APP_NAME).toBe('Connecto');
  });

  it('lists the three account roles from the PRD', () => {
    expect(USER_ROLES).toEqual(['participant', 'host', 'org_admin']);
  });
});
