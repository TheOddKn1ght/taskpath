import { test, expect } from 'bun:test';
import { readRoute, routeHash, emptyRoute } from '../public/ui/routes';
test('all views round-trip through refresh and history fragments', () => {
  for (const view of ['board', 'calendar', 'time', 'stats', 'archive', 'files'] as const) {
    const route = { ...emptyRoute, view };
    expect(readRoute(routeHash(route))).toEqual(route);
  }
});
test('Legacy searches and tags are read but never serialized', () => {
  const route = {
    view: 'archive' as const,
    query: 'Private café & plans? #today + 50% / 日本語 <script> &setup=not-a-token',
    category: 'work' as const,
    tag: 'home office',
  };
  const url = new URL('/login?source=saved' + routeHash(route), 'https://test.example');
  expect(url.search).toBe('?source=saved');
  expect(url.hash).toBe('#archive?category=work');
  expect(readRoute(url.hash)).toEqual({ ...route, query: '', tag: '' });
  expect(readRoute('#archive?tag=' + encodeURIComponent(route.tag)).tag).toBe(route.tag);
  expect(readRoute('#archive?q=' + encodeURIComponent(route.query)).query).toBe(route.query);
  expect(new URLSearchParams(url.hash.slice(1)).has('setup')).toBe(false);
});
test('invalid links fall back and tags normalize', () => {
  expect(readRoute('#board?category=unknown&tag=%00')).toEqual(emptyRoute);
  expect(readRoute('#archive?tag=%20HOME%20').tag).toBe('home');
  expect(readRoute('#board?q=%ZZ').query).toBe('%ZZ');
  expect(readRoute('#main')).toEqual(emptyRoute);
});
test('view changes preserve filters while clearing filters restores the bare anchor', () => {
  const route = readRoute('#archive?q=first&category=work');
  expect(routeHash({ ...route, view: 'board' })).toBe('#board?category=work');
  expect(routeHash({ ...emptyRoute, view: 'archive' })).toBe('#archive');
  expect(routeHash(emptyRoute)).toBe('');
});
test('fragment search is absent from actual HTTP requests', async () => {
  const requests: string[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      requests.push(request.url);
      return new Response('ok');
    },
  });
  try {
    const url = new URL(
      '/login?source=saved' +
        routeHash({
          ...emptyRoute,
          query: 'PRIVATE_SEARCH_8284',
          tag: 'private-tag',
        }),
      server.url,
    );
    await fetch(url);
    await fetch(url);
    expect(requests).toHaveLength(2);
    for (const request of requests) {
      expect(new URL(request).search).toBe('?source=saved');
      expect(request).not.toContain('PRIVATE_SEARCH_8284');
      expect(request).not.toContain('private-tag');
    }
  } finally {
    await server.stop(true);
  }
});

test('Today focus round-trips with filters and is restricted to Board', () => {
  const route = {
    ...emptyRoute,
    focus: 'today' as const,
    query: 'coffee',
    category: 'work' as const,
    tag: 'home',
  };
  expect(readRoute(routeHash(route))).toEqual({ ...route, query: '', tag: '' });
  expect(readRoute('#board?focus=unknown')).toEqual(emptyRoute);
  expect(readRoute('#archive?focus=today')).toEqual({ ...emptyRoute, view: 'archive' });
  expect(readRoute('#files?focus=today')).toEqual({ ...emptyRoute, view: 'files' });
  expect(routeHash({ ...route, view: 'archive' })).not.toContain('focus');
  expect(routeHash({ ...route, view: 'files' })).toBe('#files');
});
