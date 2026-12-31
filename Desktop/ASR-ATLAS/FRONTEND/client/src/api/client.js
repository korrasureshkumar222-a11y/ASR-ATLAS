export class ApiError extends Error {
  constructor(message, code, status, details = []) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const body = await response.json();
    if (!response.ok) {
      throw new ApiError(
        body.error?.message || 'The request could not be completed.',
        body.error?.code,
        response.status,
        body.error?.details
      );
    }
    return body;
  }

  if (!response.ok) throw new ApiError('The request could not be completed.', 'SERVER_ERROR', response.status);
  return response;
}

export async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers: {
      'X-Requested-With': 'asr-atlas',
      ...options.headers
    }
  });
  return parseResponse(response);
}

export async function apiJson(path, options = {}) {
  const body = options.body;
  return apiRequest(path, {
    ...options,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers
    }
  });
}

export function apiUrl(path, params = {}) {
  const url = new URL(path, window.location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  });
  return `${url.pathname}${url.search}`;
}

export async function downloadCsv(path, params = {}) {
  const response = await apiRequest(apiUrl(path, params));
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'asr-atlas-export.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
