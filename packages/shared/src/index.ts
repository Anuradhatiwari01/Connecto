export const APP_NAME = 'Connecto';

/** Account roles from PRD FR-1.4. Shared so the API and web agree on one list. */
export const USER_ROLES = ['participant', 'host', 'org_admin'] as const;

/** The data message topic that asks a participant to turn their camera off. */
export const HOST_CAMERA_OFF_REQUEST_TOPIC = 'host.camera-off-request';

export type UserRole = (typeof USER_ROLES)[number];

export type { ApiErrorBody, ApiErrorDetail } from './errors';
