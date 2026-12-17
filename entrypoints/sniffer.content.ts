// Runs in the page's MAIN world. Read-only: it observes responses Amazon already requested
// and never issues a request of its own.
export default defineContentScript({
  matches: ['https://www.amazon.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const interesting = /relatedvideos|countandstatus|vse/i;
    const post = (url: string, body: string) => {
      if (body.length > 3_000_000 || !/amzn1\.(vse|ive\.seller)\.video\./.test(body)) return;
      window.postMessage({ source: 'filmcue', url, body, page: location.href }, location.origin);
    };

    const originalFetch = window.fetch;
    window.fetch = async function (...args: Parameters<typeof fetch>) {
      const res = await originalFetch.apply(this, args);
      try {
        if (interesting.test(res.url)) res.clone().text().then((t) => post(res.url, t), () => {});
      } catch {}
      return res;
    };

    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: any[]) {
      if (interesting.test(String(args[1]))) {
        this.addEventListener('load', () => {
          try {
            if (this.responseType === '' || this.responseType === 'text') post(this.responseURL, this.responseText);
            else if (this.responseType === 'json') post(this.responseURL, JSON.stringify(this.response));
          } catch {}
        }, { once: true });
      }
      return (originalOpen as any).apply(this, args);
    };
  },
});
