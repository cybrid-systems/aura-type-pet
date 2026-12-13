/* WebSocket 连接与断线重连。协议见 docs/design.md 2.1。 */
(function () {
  const TP = window.TP;

  class Net {
    constructor(onMessage, onStatus) {
      this.onMessage = onMessage;
      this.onStatus = onStatus || (() => {});
      this.ws = null;
      this.retry = 0;
      this.closedByUs = false;
      this.hello = null;
    }

    setHello(hello) {
      this.hello = hello;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.send(hello);
    }

    url() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      return proto + '//' + location.host + '/ws';
    }

    connect() {
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
      this.closedByUs = false;
      let ws;
      try {
        ws = new WebSocket(this.url());
      } catch (e) {
        this.scheduleReconnect();
        return;
      }
      this.ws = ws;
      ws.onopen = () => {
        this.retry = 0;
        this.onStatus('open');
        if (this.hello) this.send(this.hello);
      };
      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        if (msg && typeof msg === 'object') this.onMessage(msg);
      };
      ws.onclose = () => {
        this.onStatus('closed');
        if (!this.closedByUs) this.scheduleReconnect();
      };
      ws.onerror = () => {
        try { ws.close(); } catch (e) { /* ignore */ }
      };
    }

    scheduleReconnect() {
      this.retry += 1;
      const wait = Math.min(3200, 450 * Math.pow(1.7, Math.min(4, this.retry)));
      this.onStatus('retry');
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.connect(), wait);
    }

    send(obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(obj));
        return true;
      }
      return false;
    }

    close() {
      this.closedByUs = true;
      if (this.ws) this.ws.close();
    }
  }

  TP.Net = Net;
})();
