import type {
  ApiErrorResponse,
  CreateSecretRequest,
  CreateSecretResponse,
  DeleteSecretResponse,
  GetSecretMetaResponse,
  GetSecretResponse,
} from '@whisper/core';
import ky, { HTTPError } from 'ky';

const api = ky.create({ prefixUrl: '/api' });

/** An error response from the API, as opposed to a request that never got one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function extractError(err: unknown): Promise<never> {
  if (err instanceof HTTPError) {
    const body = await err.response.json<ApiErrorResponse>().catch(() => null);
    throw new ApiError(
      body?.error ?? `Server error [${err.response.status}]`,
      err.response.status,
    );
  }
  throw err;
}

export async function createSecret(
  body: CreateSecretRequest,
): Promise<CreateSecretResponse> {
  return api
    .post('secrets', { json: body })
    .json<CreateSecretResponse>()
    .catch(extractError);
}

/** Describes a secret without using up a view. */
export async function getSecretMeta(
  id: string,
): Promise<GetSecretMetaResponse> {
  return api
    .get(`secrets/${id}/meta`)
    .json<GetSecretMetaResponse>()
    .catch(extractError);
}

/** Fetches the ciphertext. This uses up a view, so it's never retried. */
export async function getSecret(id: string): Promise<GetSecretResponse> {
  return api
    .get(`secrets/${id}`, { retry: 0 })
    .json<GetSecretResponse>()
    .catch(extractError);
}

export async function deleteSecret(id: string): Promise<DeleteSecretResponse> {
  return api
    .delete(`secrets/${id}`)
    .json<DeleteSecretResponse>()
    .catch(extractError);
}

export async function checkHealth(): Promise<void> {
  await api.get('health', { retry: 0, timeout: 10_000 });
}
