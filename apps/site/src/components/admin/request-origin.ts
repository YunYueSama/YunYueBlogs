export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  return origin === url.origin || origin === url.protocol + '//' + request.headers.get('host');
}
