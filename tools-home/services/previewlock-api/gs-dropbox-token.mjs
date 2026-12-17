// Bounded refresh, including body reads. Late responses cannot replace a cache
// after its deadline, and an expired pending promise cannot freeze all storage.
export function createDropboxToken({key, secret, refresh, request = fetch, clock = Date.now, timeoutMs = 20000}) {
 let value = '', expiry = 0, pending = null;
 return function token() {
  if (value && expiry > clock() + 30000) return Promise.resolve(value);
  if (pending) return pending;
  const controller = new AbortController(); let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => {
   controller.abort(); reject(Error('Dropbox authorization timed out'));
  }, timeoutMs); });
  const load = (async () => {
   const body = new URLSearchParams({grant_type: 'refresh_token', refresh_token: refresh, client_id: key, client_secret: secret});
   const response = await request('https://api.dropbox.com/oauth2/token', {method: 'POST', body, signal: controller.signal});
   if (!response.ok) throw Error('Dropbox authorization failed');
   const data = await response.json();
   if (typeof data?.access_token !== 'string' || !data.access_token || data.access_token.length > 8192) throw Error('Dropbox authorization invalid');
   return {value: data.access_token, seconds: Math.max(60, Math.min(86400, Number(data.expires_in) || 3600))};
  })();
  pending = Promise.race([load, deadline]).then(data => { value = data.value; expiry = clock() + data.seconds * 1000; return value; })
   .finally(() => { clearTimeout(timer); pending = null; });
  return pending;
 };
}
