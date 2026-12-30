// n5: a stand-in for the browser's XMLHttpRequest that a test finishes by hand
export class FakeXhr extends EventTarget {
  static all: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  responseText = '';
  upload = new EventTarget();
  constructor() {
    super();
    FakeXhr.all.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.dispatchEvent(new Event('abort'));
  }
  finish(status: number, response: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(response);
    this.dispatchEvent(new Event('load'));
  }
}
