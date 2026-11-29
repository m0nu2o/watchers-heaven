export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, 'https://lostinpixels.7973monugoswami.workers.dev');
    const headers = new Headers(request.headers);
    headers.set('host', 'lostinpixels.7973monugoswami.workers.dev');
    headers.set('x-forwarded-host', url.host);
    const init = {
      method: request.method,
      headers,
      redirect: 'manual',
    };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }
    const resp = await fetch(target.toString(), init);
    const respHeaders = new Headers(resp.headers);
    const loc = respHeaders.get('location');
    if (loc && loc.startsWith('https://lostinpixels.7973monugoswami.workers.dev')) {
      respHeaders.set('location', loc.replace('https://lostinpixels.7973monugoswami.workers.dev', url.origin));
    }
    return new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: respHeaders,
    });
  },
};
