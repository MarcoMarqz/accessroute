export class ConnectionError extends Error {
  constructor(message) { super(message); this.name = 'ConnectionError'; }
}

// Keep requests on the same origin as the app and distinguish a disconnected
// server from a provider/API error. A failed POST is never replayed automatically.
export async function requestJson(url, options = {}, fetcher = fetch) {
  const {timeoutMs = 45000, ...requestOptions} = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, {...requestOptions, signal: controller.signal});
    let data;
    try { data = await response.json(); }
    catch { throw new Error('The server returned an unexpected response. Reload AccessRoute and try again.'); }
    if (!response.ok) {
      throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (${response.status}). Please try again.`);
    }
    return data;
  } catch (error) {
    if (error instanceof TypeError || error.name === 'AbortError') {
      throw new ConnectionError(error.name === 'AbortError'
        ? 'The connection timed out. Reconnect, then try again.'
        : 'AccessRoute lost its server connection. Reconnect to continue.');
    }
    throw error;
  } finally { clearTimeout(timer); }
}
