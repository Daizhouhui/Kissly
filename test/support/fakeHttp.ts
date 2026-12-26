import type { HttpClient, RequestOptions, HttpResponse } from '../../src/core/foundation/http';

export type HttpCall = {
  url: string;
  init: RequestOptions;
};

export type FakeHttpHandler = (call: HttpCall) => HttpResponse | Promise<HttpResponse>;

export function response(
  status: number,
  text: string,
  url = 'https://example.test/',
): HttpResponse {
  return { status, headers: {}, text, url };
}

export function createFakeHttp(handler: FakeHttpHandler): {
  http: HttpClient;
  calls: HttpCall[];
} {
  const calls: HttpCall[] = [];
  const http: HttpClient = {
    async request(url, init) {
      const call = { url, init };
      calls.push(call);
      return handler(call);
    },
  };
  return { http, calls };
}
