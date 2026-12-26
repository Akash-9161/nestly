import { firebaseClient, isFirebaseConfigured } from './firebaseClient';
import { localServerClient, type NestlyClient } from './localClient';

export const dataClient: NestlyClient = isFirebaseConfigured()
  ? firebaseClient
  : localServerClient;

export type { NestlyClient, CreateTaskPayload, UpdateTaskPayload } from './localClient';
